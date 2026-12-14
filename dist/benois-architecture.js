import * as THREE from 'three';

const frameMaterial = new THREE.MeshStandardMaterial({ color: '#1d3039', roughness: .38, metalness: .62 });
const mullionMaterial = new THREE.MeshStandardMaterial({ color: '#425965', roughness: .3, metalness: .72 });
const steelMaterial = new THREE.MeshStandardMaterial({ color: '#94a5aa', roughness: .32, metalness: .78 });
const canopyMaterial = new THREE.MeshStandardMaterial({ color: '#273c44', roughness: .32, metalness: .58 });
const doorMaterial = new THREE.MeshStandardMaterial({ color: '#294b59', roughness: .16, metalness: .48 });
const roofMaterial = new THREE.MeshStandardMaterial({ color: '#66767a', roughness: .88, metalness: .08 });
const equipmentMaterial = new THREE.MeshStandardMaterial({ color: '#9aa6a5', roughness: .62, metalness: .35 });
const equipmentDarkMaterial = new THREE.MeshStandardMaterial({ color: '#435358', roughness: .58, metalness: .48 });

function facadeBox(group, width, height, depth, material, x, y, z, yaw) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function beam(group, a, b, thickness = .055) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, direction.length(), thickness), steelMaterial);
  mesh.position.copy(start).add(end).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  group.add(mesh);
}

export function addBenoisElevation({ group, ring, height, edgeIndex, edge, rear, facadeTexture, sign }) {
  const a = edge?.a || ring[edgeIndex], b = edge?.b || ring[edgeIndex + 1];
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  const area = ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const yaw = edge?.yaw ?? Math.atan2(-dz, dx) + (area > 0 ? Math.PI : 0);
  const normal = [Math.sin(yaw), Math.cos(yaw)];
  const ux = dx / length, uz = dz / length;
  const at = (u, y, offset = 0) => [a[0] + ux * u + normal[0] * offset, y, a[1] + uz * u + normal[1] * offset];
  const place = (u, y, offset = 0) => {
    const p = at(u, y, offset);
    return { x: p[0], y: p[1], z: p[2] };
  };
  const columns = rear ? Math.max(1,Math.round(length / 1.76)) : edge?.bayCount ?? Math.max(2, Math.round(length / 2.35));
  const rows = 8, floor = height / rows, bay = length / columns;
  const atrium = length < 20 && Math.abs(normal[0]) > .75;
  const {texture,lightMap} = facadeTexture(rear && !atrium, edgeIndex, columns, atrium, -Math.max(a[0],b[0]));
  const glazing = new THREE.MeshStandardMaterial({
    map: texture,
    emissiveMap: lightMap || null,
    emissive: lightMap ? '#ffeacc' : '#000000',
    emissiveIntensity: 0,
    color: atrium ? '#b8d2d5' : '#d5e0df',
    roughness: atrium ? .19 : .27,
    metalness: atrium ? .42 : .34,
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(length, height), glazing);
  wall.position.set(...at(length / 2, height / 2 + .1, .035));
  wall.rotation.y = yaw;
  wall.receiveShadow = true;
  group.add(wall);

  for (let column = 0; column <= columns; column++) {
    const major = column % 2 === 0;
    const p = place(column * bay, height / 2 + .1, major ? .15 : .095);
    facadeBox(group, major ? .105 : .055, height, major ? .24 : .13,
      major ? frameMaterial : mullionMaterial, p.x, p.y, p.z, yaw);
  }
  for (let row = 0; row <= rows; row++) {
    const p = place(length / 2, .1 + row * floor, .105);
    facadeBox(group, length, row === 0 || row === rows ? .15 : .065, .16,
      row === 0 || row === rows ? frameMaterial : mullionMaterial, p.x, p.y, p.z, yaw);
  }

  if (!atrium && !rear) {
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < rows - 1; row++) {
        if ((column + row * 3 + edgeIndex) % 5 !== 0) continue;
        const p = place((column + .5) * bay, .1 + row * floor + .32, .09);
        facadeBox(group, bay - .12, .46, .1, frameMaterial, p.x, p.y, p.z, yaw);
      }
    }
  } else if (atrium) {
    for (let column = 0; column < columns; column += 2) {
      for (let row = 0; row < rows; row += 2) {
        const left = column * bay + .12, right = Math.min((column + 2) * bay - .12, length - .12);
        const low = .22 + row * floor, high = Math.min(low + floor * 2 - .2, height - .1);
        beam(group, at(left, low, .24), at(right, high, .24));
        beam(group, at(right, low, .24), at(left, high, .24));
      }
    }
    const spine = place(length / 2, height / 2 + .1, .29);
    facadeBox(group, .32, height + .25, .38, steelMaterial, spine.x, spine.y, spine.z, yaw);
  }

  if (rear) {
    const lintel=place(length/2,3.04,.22);
    facadeBox(group,length,.86,.27,frameMaterial,lintel.x,lintel.y,lintel.z,yaw);
  }
  // The cleaned contour joins the wings at the head of the central walk.
  // Place the entrance once, on the bisector of the two glazed walls.
  if (rear && Math.abs(a[0]-4.21)<.1 && Math.abs(a[1]-61.66)<.1) {
    const [x,z]=a;
    const lobby=(dx,y,inset,w,h,d,mat)=>facadeBox(group,w,h,d,mat,x+dx,y,z-inset,0);
    lobby(0,1.42,.97,7.6,2.7,.28,frameMaterial);
    for(let i=0;i<6;i++) {
      const dt=(i-2.5)*1.24;
      lobby(dt,1.43,1.17,1.16,2.53,.1,doorMaterial);
      if(i===2||i===3)lobby(dt-Math.sign(dt)*.47,1.32,1.27,.042,.82,.055,steelMaterial);
    }
    lobby(0,3.05,1.92,9.3,.19,3.65,canopyMaterial);
    lobby(0,2.97,3.76,9.3,.59,.13,frameMaterial);
    for(const side of [-1,1])lobby(side*4.22,1.49,3.32,.14,2.84,.14,steelMaterial);
    lobby(0,.15,2.36,9.48,.1,2.88,equipmentMaterial);
    const label=sign(group,'Б Е Н У А',4.2,.6,x,2.97,z-3.85,{color:'#f9f8ef',size:92});
    label.rotation.y=Math.PI;
  }

  const cap = place(length / 2, height + .24, .02);
  facadeBox(group, length + .08, .42, .34, frameMaterial, cap.x, cap.y, cap.z, yaw);
  const rail = place(length / 2, height + .61, .02);
  facadeBox(group, length, .055, .07, steelMaterial, rail.x, rail.y, rail.z, yaw);
}

export function addBenoisRoof({ group, ring, holes = [], height, center }) {
  const shape = new THREE.Shape(ring.slice(0, -1).map(p => new THREE.Vector2(p[0], -p[1])));
  for(const hole of holes)shape.holes.push(new THREE.Path(hole.map(p=>new THREE.Vector2(p[0],-p[1]))));
  const roof = new THREE.Mesh(new THREE.ShapeGeometry(shape), roofMaterial);
  roof.rotation.x = -Math.PI / 2;
  roof.position.y = height + .16;
  roof.receiveShadow = true;
  group.add(roof);

  const penthouse = new THREE.Mesh(new THREE.BoxGeometry(8.4, 2.5, 5.2), equipmentMaterial);
  penthouse.position.set(center[0], height + 1.37, center[1]);
  penthouse.castShadow = penthouse.receiveShadow = true;
  group.add(penthouse);
  for (let side = -1; side <= 1; side += 2) {
    for (let row = 0; row < 8; row++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(7.7, .09, .07), equipmentDarkMaterial);
      slat.position.set(center[0], height + .55 + row * .23, center[1] + side * 2.64);
      group.add(slat);
    }
  }
  for (let fan = -1; fan <= 1; fan++) {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(.68, .68, .18, 20), equipmentDarkMaterial);
    housing.position.set(center[0] + fan * 2.25, height + 2.72, center[1]);
    housing.castShadow = true;
    group.add(housing);
    const grille = new THREE.Mesh(new THREE.TorusGeometry(.48, .025, 6, 24), steelMaterial);
    grille.rotation.x = Math.PI / 2;
    grille.position.set(center[0] + fan * 2.25, height + 2.83, center[1]);
    group.add(grille);
  }
}
