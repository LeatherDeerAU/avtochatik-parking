import * as THREE from 'three';

const corten = ['#9a5737', '#a6623e', '#87492f', '#955334'].map(color => new THREE.MeshStandardMaterial({ color, roughness: .54, metalness: .43 }));
const glass = ['#365664', '#2d4c59', '#42636d', '#294753'].map(color => new THREE.MeshStandardMaterial({ color, roughness: .18, metalness: .48 }));
const frame = new THREE.MeshStandardMaterial({ color: '#807557', roughness: .34, metalness: .7 });
const topBand = new THREE.MeshStandardMaterial({ color: '#aa8a4d', roughness: .65, metalness: .3 });
const roof = new THREE.MeshStandardMaterial({ color: '#666c69', roughness: .9, metalness: .08 });
const equipment = new THREE.MeshStandardMaterial({ color: '#929994', roughness: .68, metalness: .32 });

const suites=[];
function suite(index){
  if(suites[index])return suites[index];
  const canvas=document.createElement('canvas');
  canvas.width=128;canvas.height=128;
  const ctx=canvas.getContext('2d'),gradient=ctx.createLinearGradient(0,0,0,128);
  gradient.addColorStop(0,'#705843');gradient.addColorStop(.24,'#c7ae94');gradient.addColorStop(.78,'#786553');gradient.addColorStop(1,'#252432');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  ctx.fillStyle='#fffbec';ctx.fillRect(12,30,102,3);
  ctx.fillStyle='#35323b';ctx.fillRect(16+index*39,49,6,79);
  ctx.fillRect(103-index*46,64,23,64);
  ctx.fillRect(9,88,87,6);
  if(index===1)for(let y=0;y<84;y+=5)ctx.fillRect(0,y,128,2);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const pane=glass[index].clone();
  pane.emissiveMap=map;pane.emissive.set(index===2?'#9dc8ff':'#ffce99');
  return suites[index]=pane;
}

function box(group, dimensions, material, position, axis) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...dimensions), material);
  mesh.position.set(...position);
  if (axis) mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

export function addFerrumElevation({ group, ring, height, levels, edgeIndex, edge, name, sign, main }) {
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
  const columns = edge?.bayCount ?? Math.max(1, Math.round(length / 3.15)), bay = length / columns;
  const groundFloor = Math.min(4.2, height * .18), upperFloor = (height - groundFloor) / (levels - 1);
  const floor = row => row === 0 ? groundFloor : upperFloor;
  const low = row => .1 + (row === 0 ? 0 : groundFloor + (row - 1) * upperFloor);

  // The corten changes depth at each crossing. Follow a half cosine
  // through one bay so adjacent ribbon sections meet with a flat tangent.
  function ribbon(u, y, span, vertical, phase, tint) {
    const width=vertical ? .91:.84;
    const geo=new THREE.BoxGeometry(vertical?width:span,vertical?span:width,.195,vertical?1:6,vertical?6:1,1);
    const pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++){
      const t=(vertical?pos.getY(i):pos.getX(i))/span+.5;
      const offset=.57+phase*.218*Math.cos(t*Math.PI);
      pos.setZ(i,pos.getZ(i)+offset);
    }
    geo.computeVertexNormals();
    const m=new THREE.Mesh(geo,corten[tint%corten.length]);
    m.position.set(...at(u,y,0));m.rotation.y=yaw;
    m.receiveShadow=m.castShadow=true;
    group.add(m);
  }

  for (let row = 0; row < levels; row++) {
    const y0 = low(row), floorHeight = floor(row), y1 = y0 + floorHeight;
    for (let column = 0; column <= columns; column++) {
      const phase=(row+column)%2===0?1:-1;
      ribbon(column*bay,(y0+y1)/2,floorHeight,true,phase,column+row);
    }
    for (let column = 0; column < columns; column++) {
      const windowHeight = floorHeight * .76;
      const center = (column + .5) * bay, windowY = y0 + floorHeight * .46;
      const office=Math.sin(Math.floor(column/2)*42.13+row*19.81+edgeIndex*37.42)*4732.27;
      const pane=office-Math.floor(office)<(row===0?.55:.21)?suite((column+row)%3):glass[(column+row*3+edgeIndex)%glass.length];
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(bay - .43, windowHeight),pane);
      wall.position.set(...at(center, windowY, .055));
      wall.rotation.y = yaw;
      wall.receiveShadow = true;
      group.add(wall);

      const mullion = at(center, windowY, .105);
      const divider = box(group, [.045, windowHeight, .075], frame, mullion);
      divider.rotation.y = yaw;

      const phase=(row+column)%2===0?1:-1;
      ribbon(center,y1,bay,false,phase,column+row+1);
    }
  }

  const crown = at(length / 2, height - .19, .34);
  const crownMesh = box(group, [length + .08, .62, .64], topBand, crown);
  crownMesh.rotation.y = yaw;

  if (main) {
    const center = length / 2;
    for (let door = -1; door <= 1; door++) {
      const u = center + door * 1.48;
      const p = at(u, 1.52, .18);
      const mesh = box(group, [1.38, 2.84, .1], glass[(door + 4) % glass.length], p);
      mesh.rotation.y = yaw;
      for (const side of [-1, 1]) {
        const jamb = at(u + side * .71, 1.52, .24);
        const frameMesh = box(group, [.045, 2.9, .07], frame, jamb);
        frameMesh.rotation.y = yaw;
      }
    }
    const labelPosition = at(center, Math.min(groundFloor - .35, 3.72), .24);
    const label = sign(group, name.toUpperCase(), 5.8, .38, ...labelPosition, { color: '#e8e2d3', size: 58 });
    label.rotation.y = yaw;
  }
}

export function addFerrumRoof({ group, ring, holes = [], height, center, variant }) {
  const shape = new THREE.Shape(ring.slice(0, -1).map(p => new THREE.Vector2(p[0], -p[1])));
  for(const hole of holes)shape.holes.push(new THREE.Path(hole.map(p=>new THREE.Vector2(p[0],-p[1]))));
  const surface = new THREE.Mesh(new THREE.ShapeGeometry(shape), roof);
  surface.rotation.x = -Math.PI / 2; surface.position.y = height + .16; surface.receiveShadow = true; group.add(surface);
  for (let unit = 0; unit < 3; unit++) {
    const p = [center[0] + (unit - 1) * 3.2, height + .85, center[1] + (variant % 2 ? 1.5 : -1.5)];
    box(group, [2.5, 1.35, 2.1], equipment, p);
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(.58, .58, .12, 16), frame);
    fan.position.set(p[0], height + 1.57, p[2]); group.add(fan);
  }
}
