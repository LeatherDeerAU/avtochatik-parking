/**
 * Original, clean game geometry for the 2023–2026 Street Triple 765 RS.
 * Proportions and Silver Ice bodywork reference Triumph's MY23 press kit.
 * This is an authored approximation, not a factory CAD model or a scanned mesh.
 * X = lateral, Y = up, Z = forward. Everything is measured in metres.
 */
export function createTriumphModel(THREE, { batch = true } = {}) {
  const group = new THREE.Group();
  group.name = 'Triumph_Street_Triple_765_RS_MY23';
  group.userData.modelYear = '2023–2026';
  group.userData.originalGeometry = true;
  const P = (hex, roughness = .48, metalness = .15, extra = {}) =>
    new THREE.MeshStandardMaterial({ color: hex, roughness, metalness, ...extra });
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x939c9c, roughness: .34, metalness: .38, clearcoat: .6, clearcoatRoughness: .28 });
  const frame = P(0x22292b, .47, .48);
  const carbon = P(0x171c1e, .64, .12);
  const rubber = P(0x16191b, .93, .02);
  const seatMat = P(0x24292b, .86, .02);
  const rimMat = P(0x22292b, .33, .7);
  const steel = P(0x7c898c, .35, .82);
  const bright = P(0xb2bec0, .27, .82);
  const engineMat = P(0x414b4d, .66, .43);
  const bronze = P(0x857c67, .54, .75);
  const orange = P(0xee621e, .44, .08);
  const yellow = P(0xe5c025, .43, .32);
  const lens = P(0x294047, .14, .45);
  const headlight = P(0xdce9e8, .25, .1, { emissive: 0xdcefff, emissiveIntensity: .45 });
  const brake = P(0x8c1315, .28, .06, { emissive: 0xff1712, emissiveIntensity: .2 });
  const indicator = P(0xf57d1a, .3, .1, { emissive: 0xf76810, emissiveIntensity: .12 });
  const frontZ = .699, rearZ = -.700;
  const frontRadius = .2999, rearRadius = .3149, rimRadius = .2159;
  const rake = THREE.MathUtils.degToRad(23.2);
  const forkZ = y => frontZ - (y - frontRadius) * Math.tan(rake);
  const bolts = [];
  const V = p => new THREE.Vector3(...p);

  function mesh(parent, geometry, material, name, position = [0, 0, 0]) {
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    m.position.set(...position);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function box(parent, size, position, material, name, bevel = 0) {
    if (!bevel) return mesh(parent, new THREE.BoxGeometry(...size), material, name, position);
    const [w, h, d] = size, r = Math.min(bevel, w / 3, h / 3, d / 3);
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -h / 2);
    s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const geo = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r / 2, bevelSegments: 2, steps: 1, curveSegments: 3 });
    geo.translate(0, 0, -(d - 2 * r) / 2);
    return mesh(parent, geo, material, name, position);
  }
  function rod(parent, a, b, r, material, name, r2 = r, sides = 12) {
    const av = V(a), bv = V(b), direction = bv.clone().sub(av);
    const m = mesh(parent, new THREE.CylinderGeometry(r2, r, direction.length(), sides), material, name);
    m.position.copy(av.add(bv).multiplyScalar(.5));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    return m;
  }
  function tube(parent, points, radius, material, name, segments = 32) {
    const curve = new THREE.CatmullRomCurve3(points.map(V));
    return mesh(parent, new THREE.TubeGeometry(curve, segments, radius, 8, false), material, name);
  }
  function cylinderX(parent, radius, length, position, material, name, sides = 40) {
    const m = mesh(parent, new THREE.CylinderGeometry(radius, radius, length, sides), material, name, position);
    m.rotation.z = Math.PI / 2;
    return m;
  }
  function torusX(parent, radius, tubeRadius, position, material, name, segments = 64) {
    const m = mesh(parent, new THREE.TorusGeometry(radius, tubeRadius, 8, segments), material, name, position);
    m.rotation.y = Math.PI / 2;
    return m;
  }
  function bolt(parent, point, radius = .006, length = .004) {
    const b = cylinderX(parent, radius, length, point, steel, 'fastener', 6);
    bolts.push(b);
    return b;
  }
  // An extruded polygon in the Y/Z plane, with correct closed end faces.
  function sidePanel(parent, profile, x, thickness, material, name) {
    const outline = profile.map(([z, y]) => new THREE.Vector2(z, y));
    const faces = THREE.ShapeUtils.triangulateShape(outline, []);
    const n = profile.length, v = [], idx = [];
    for (const xx of [x - thickness / 2, x + thickness / 2])
      for (const [z, y] of profile) v.push(xx, y, z);
    for (const [a, b, c] of faces) idx.push(a, b, c, n + c, n + b, n + a);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, n + i, j, j, n + i, n + j); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx);
    // The profile can be clockwise or anticlockwise: repair using signed volume.
    const pos = g.attributes.position;
    let signed = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, idx[i]);
      const b = new THREE.Vector3().fromBufferAttribute(pos, idx[i + 1]);
      const c = new THREE.Vector3().fromBufferAttribute(pos, idx[i + 2]);
      signed += a.dot(b.cross(c));
    }
    if (signed < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    const flat = g.toNonIndexed(); flat.computeVertexNormals(); g.dispose();
    return mesh(parent, flat, material, name);
  }
  // Lofts deliberately retain broad shoulders and an angular lower knee cutout.
  function loft(parent, rings, material, name, creaseSides = false) {
    const contour = [[0, 1], [.43, 1], [.76, .92], [.96, .74], [1, .53], [.91, .24], [.58, .035], [0, 0], [-.58, .035], [-.91, .24], [-1, .53], [-.96, .74], [-.76, .92], [-.43, 1]];
    const n = contour.length, positions = [], indices = [];
    for (const [z, bottom, top, width] of rings)
      for (const [xx, yy] of contour) positions.push(xx * width, bottom + yy * (top - bottom), z);
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
      const a = j * n + i, b = j * n + (i + 1) % n, c = (j + 1) * n + i, d = (j + 1) * n + (i + 1) % n;
      indices.push(a, c, b, b, c, d);
    }
    for (const end of [0, rings.length - 1]) {
      const [z, bottom, top] = rings[end], center = positions.length / 3;
      positions.push(0, (bottom + top) / 2, z);
      for (let i = 0; i < n; i++) {
        const a = end * n + i, b = end * n + (i + 1) % n;
        if (end === 0) indices.push(center, a, b); else indices.push(center, b, a);
      }
    }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); g.setIndex(indices); g.computeVertexNormals();
    if (creaseSides) {
      // Split only normals at actual panel-angle changes. Longitudinal curves
      // remain smooth, while broad MY23 shoulder planes retain their edges.
      const flat = g.toNonIndexed(), p = flat.attributes.position, normals = [], adjacency = new Map(), keys = [];
      for (let i = 0; i < p.count; i++) { const key = `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`; keys.push(key); if (!adjacency.has(key)) adjacency.set(key, []); adjacency.get(key).push(Math.floor(i / 3)); }
      for (let i = 0; i < p.count; i += 3) {
        const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
        normals.push(b.sub(a).cross(c.sub(a)).normalize());
      }
      const output = new Float32Array(p.count * 3), threshold = Math.cos(THREE.MathUtils.degToRad(25));
      for (let i = 0; i < p.count; i++) {
        const base = normals[Math.floor(i / 3)], n = new THREE.Vector3();
        for (const index of adjacency.get(keys[i])) if (normals[index].dot(base) >= threshold) n.add(normals[index]);
        n.normalize().toArray(output, i * 3);
      }
      flat.setAttribute('normal', new THREE.BufferAttribute(output, 3)); g.dispose(); g = flat;
    }
    return mesh(parent, g, material, name);
  }
  function decal(text, width, height, color, font = 'italic 700 70px sans-serif', outline = false) {
    // Geometry tests run in Node; labels are optional, not a dependency of the rig.
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = 512; c.height = 160;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (outline) { ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeText(text, 256, 83); }
    else { ctx.fillStyle = color; ctx.fillText(text, 256, 83); }
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    return new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  }
  function sideLabel(parent, text, position, width, height, side, outline = false, rings = null) {
    const m = decal(text, width, height, '#283335', 'italic 700 100px sans-serif', outline);
    if (!m) return;
    m.name = 'painted_' + text;
    if (rings) {
      const g = new THREE.PlaneGeometry(width, height, 24, 8), p = g.attributes.position;
      const surface = (z, y) => {
        let a = rings[0], b = rings[1];
        for (let i = 0; i < rings.length - 1; i++) if (z >= rings[i][0]) { a = rings[i]; b = rings[i + 1]; }
        const t = THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
        const bottom = THREE.MathUtils.lerp(a[1], b[1], t), top = THREE.MathUtils.lerp(a[2], b[2], t), w = THREE.MathUtils.lerp(a[3], b[3], t);
        const f = THREE.MathUtils.clamp((y - bottom) / (top - bottom), 0, 1);
        const contour = [[0, 0], [.035, .58], [.24, .91], [.53, 1], [.74, .96], [.92, .76], [1, .43]];
        let pa = contour[0], pb = contour[1];
        for (let i = 0; i < contour.length - 1; i++) if (f >= contour[i][0]) { pa = contour[i]; pb = contour[i + 1]; }
        return w * THREE.MathUtils.lerp(pa[1], pb[1], (f - pa[0]) / (pb[0] - pa[0]));
      };
      for (let i = 0; i < p.count; i++) {
        const y = position[1] + p.getY(i), z = position[2] - side * p.getX(i);
        p.setXYZ(i, side * (surface(z, y) + .0015), y, z);
      }
      g.computeVertexNormals(); m.geometry.dispose(); m.geometry = g;
    } else { m.position.set(...position); m.rotation.y = side * Math.PI / 2; }
    parent.add(m);
  }
  function tankSurfacePatch(parent, profile, side, rings, material, name) {
    const outline = profile.map(([z, y]) => new THREE.Vector2(z, y));
    const faces = THREE.ShapeUtils.triangulateShape(outline, []), vertices = [];
    const surface = ([z, y]) => {
      let a = rings[0], b = rings[1];
      for (let i = 0; i < rings.length - 1; i++) if (z >= rings[i][0]) { a = rings[i]; b = rings[i + 1]; }
      const t = THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1), bottom = THREE.MathUtils.lerp(a[1], b[1], t), top = THREE.MathUtils.lerp(a[2], b[2], t), width = THREE.MathUtils.lerp(a[3], b[3], t);
      const f = THREE.MathUtils.clamp((y - bottom) / (top - bottom), 0, 1), contour = [[0, 0], [.035, .58], [.24, .91], [.53, 1], [.74, .96], [.92, .76], [1, .43]];
      let u = contour[0], v = contour[1];
      for (let i = 0; i < contour.length - 1; i++) if (f >= contour[i][0]) { u = contour[i]; v = contour[i + 1]; }
      return new THREE.Vector3(side * (width * THREE.MathUtils.lerp(u[1], v[1], (f - u[0]) / (v[0] - u[0])) + .0025), y, z);
    };
    const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    function triangle(a, b, c, depth) {
      if (depth) { const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a); triangle(a, ab, ca, depth - 1); triangle(ab, b, bc, depth - 1); triangle(ca, bc, c, depth - 1); triangle(ab, bc, ca, depth - 1); return; }
      const aa = surface(a), bb = surface(b), cc = surface(c);
      if (bb.clone().sub(aa).cross(cc.clone().sub(aa)).x * side < 0) vertices.push(...aa.toArray(), ...cc.toArray(), ...bb.toArray());
      else vertices.push(...aa.toArray(), ...bb.toArray(), ...cc.toArray());
    }
    for (const [a, b, c] of faces) triangle(profile[a], profile[b], profile[c], 3);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geometry.computeVertexNormals();
    return mesh(parent, geometry, material, name);
  }
  function rotor(parent, x, radius, name) {
    // Polygon loops avoid duplicate end vertices and excessive tessellation of
    // 4 mm holes. The outer braking edge stays smooth; small holes use 8 sides.
    const loop = (path, cx, cy, r, count, clockwise) => {
      for (let i = 0; i < count; i++) {
        const a = (clockwise ? -1 : 1) * i * Math.PI * 2 / count;
        const xx = cx + Math.cos(a) * r, yy = cy + Math.sin(a) * r;
        if (i) path.lineTo(xx, yy); else path.moveTo(xx, yy);
      }
      path.closePath();
      return path;
    };
    const outer = loop(new THREE.Shape(), 0, 0, radius, 64, false);
    outer.holes.push(loop(new THREE.Path(), 0, 0, radius * .66, 48, true));
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, rr = radius * (i % 2 ? .89 : .79), h = new THREE.Path();
      loop(h, Math.cos(a) * rr, Math.sin(a) * rr, .0041, 8, true); outer.holes.push(h);
    }
    const g = new THREE.ExtrudeGeometry(outer, { depth: .0032, bevelEnabled: false, curveSegments: 1, steps: 1 });
    const m = mesh(parent, g, steel, name, [x - .0016, 0, 0]); m.rotation.y = Math.PI / 2;
    torusX(parent, radius * .64, .004, [x, 0, 0], frame, name + '_carrier');
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, p = [x, Math.cos(a) * radius * .58, Math.sin(a) * radius * .58];
      rod(parent, [x, 0, 0], p, .009, frame, name + '_carrier_arm', .007, 8);
      bolt(parent, [x, Math.cos(a) * radius * .65, Math.sin(a) * radius * .65], .005, .005);
    }
  }

  const tyreRubber = rubber.clone();
  // Fine tread is a mipmapped color/roughness cue, not tubes that raise the
  // tyre's envelope or shimmer against the contact patch.
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#24282a'; ctx.fillRect(0, 0, 1024, 128);
      ctx.strokeStyle = '#101416'; ctx.lineWidth = 2.5;
      for (let i = -1; i <= 24; i++) for (const side of [-1, 1]) {
        const u = i * 1024 / 24;
        ctx.beginPath(); ctx.moveTo(u, 64 + side * 9);
        ctx.quadraticCurveTo(u + side * 7, 64 + side * 26, u + side * 12, 64 + side * 42); ctx.stroke();
      }
      const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      tyreRubber.map = texture; tyreRubber.color.setHex(0xffffff);
    }
  }
  const wheels = [];
  function wheel(front, z, radius, width) {
    const pivot = new THREE.Group(); pivot.name = front ? 'steering_front_axle' : 'rear_axle'; pivot.position.set(0, radius, z); group.add(pivot);
    const spin = new THREE.Group(); spin.name = front ? 'front_wheel_rotating_only' : 'rear_wheel_rotating_only'; pivot.add(spin);
    const profile = [
      [rimRadius, -width * .42], [radius * .83, -width * .50], [radius * .91, -width * .49],
      [radius * .972, -width * .35], [radius * .997, -width * .13], [radius, 0],
      [radius * .997, width * .13], [radius * .972, width * .35], [radius * .91, width * .49],
      [radius * .83, width * .50], [rimRadius, width * .42]
    ].map(([r, x]) => new THREE.Vector2(r, x));
    const tyreGeometry = new THREE.LatheGeometry(profile, 64);
    tyreGeometry.normalizeNormals();
    const tyre = mesh(spin, tyreGeometry, tyreRubber, front ? 'front_tyre' : 'rear_tyre'); tyre.rotation.z = -Math.PI / 2;
    for (const s of [-1, 1]) {
      torusX(spin, rimRadius, .008, [s * width * .42, 0, 0], rimMat, 'rim_lip', 48);
      torusX(spin, radius * .837, .0014, [s * width * .498, 0, 0], carbon, 'tyre_sidewall_seam', 40);
    }
    cylinderX(spin, .038, width * .64, [0, 0, 0], steel, 'wheel_hub');
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5;
      const mid = [0, Math.cos(a) * .115, Math.sin(a) * .115];
      rod(spin, [0, Math.cos(a) * .028, Math.sin(a) * .028], mid, .015, rimMat, 'cast_spoke', .013, 8);
      for (const offset of [-.16, .16]) rod(spin, mid, [0, Math.cos(a + offset) * rimRadius, Math.sin(a + offset) * rimRadius], .011, rimMat, 'split_spoke', .008, 8);
    }
    if (front) { rotor(spin, -.073, .155, 'front_disc_left'); rotor(spin, .073, .155, 'front_disc_right'); }
    else { rotor(spin, .078, .110, 'rear_disc'); }
    wheels.push({ pivot, spin, front, radius });
    return pivot;
  }
  const rear = wheel(false, rearZ, rearRadius, .18);
  const front = wheel(true, frontZ, frontRadius, .12);
  const steering = new THREE.Group(); steering.name = 'fork_fender_lamps_bars_fixed_to_steering'; steering.position.set(0, -frontRadius, -frontZ); front.add(steering);

  // The axle is the only rotating wheel parent. These pieces follow steering only.
  for (const side of [-1, 1]) {
    rod(steering, [side * .092, .315, forkZ(.315)], [side * .092, .679, forkZ(.679)], .0155, bright, 'fork_stanchion', .0155, 20);
    rod(steering, [side * .092, .611, forkZ(.611)], [side * .092, .972, forkZ(.972)], .0255, frame, 'showa_fork_outer', .0255, 20);
    rod(steering, [side * .092, .305, forkZ(.305)], [side * .092, .388, forkZ(.388)], .022, frame, 'fork_axle_casting', .023, 16);
    cylinderX(steering, .016, .025, [side * .108, frontRadius, frontZ], steel, 'front_axle_bolt', 6);
    const caliper = box(steering, [.043, .106, .051], [side * .088, .367, .599], frame, 'brembo_stylema_fixed_caliper', .009); caliper.rotation.x = -.28;
    bolt(steering, [side * .113, .392, .603]); bolt(steering, [side * .113, .343, .590]);
    cylinderX(steering, .013, .005, [side * .12, .443, forkZ(.443)], orange, 'fork_reflector', 20);
    tube(steering, [[side * .10, .36, .60], [side * .12, .52, forkZ(.52)], [side * .12, .81, forkZ(.81)], [side * .22, 1.02, .39]], .003, rubber, 'brake_hose', 20);
  }
  rod(steering, [-.115, .865, forkZ(.865)], [.115, .865, forkZ(.865)], .021, frame, 'lower_triple_clamp');
  rod(steering, [-.12, .974, forkZ(.974)], [.12, .974, forkZ(.974)], .022, steel, 'upper_triple_clamp');

  function fender(parent, z, cy, radius, halfWidth, start, end, mat, name) {
    const vertices = [], indices = [], rows = 24, cols = 8;
    for (let i = 0; i <= rows; i++) {
      const t = start + (end - start) * i / rows;
      for (let j = 0; j <= cols; j++) {
        const xx = (j / cols * 2 - 1), r = radius - .017 * xx * xx;
        vertices.push(xx * halfWidth, cy + Math.cos(t) * r, z + Math.sin(t) * r);
      }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j; indices.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); g.setIndex(indices); g.computeVertexNormals();
    const shellMat = mat.clone(); shellMat.side = THREE.DoubleSide;
    return mesh(parent, g, shellMat, name);
  }
  fender(steering, frontZ, frontRadius, .326, .075, -.87, .75, paint, 'front_mudguard_fixed');
  for (const side of [-1, 1]) sidePanel(steering, [[.62, .590], [.69, .595], [.68, .43], [.644, .40]], side * .075, .009, carbon, 'fender_mount');
  fender(group, rearZ, rearRadius, .343, .093, -.05, .90, carbon, 'rear_hugger_fixed');

  // MY23 low twin LED eyes, a slim finisher and central air inlet.
  function lampFace(points, z, depth, material, name, smooth = false) {
    const shape = new THREE.Shape();
    if (smooth) {
      const contour = points.map(([x, y]) => new THREE.Vector2(x, y));
      shape.setFromPoints(new THREE.SplineCurve([...contour, contour[0]]).getPoints(48));
    } else points.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y));
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: .004, bevelThickness: .003, bevelSegments: 2, steps: 1 });
    return mesh(steering, geo, material, name, [0, 0, z]);
  }
  for (const side of [-1, 1]) {
    const eye = [[.024, .839], [.051, .865], [.113, .883], [.177, .887], [.163, .825], [.144, .808], [.062, .805]].map(([x, y]) => [x * side, y]);
    lampFace(eye, .614, .071, carbon, 'LED_eye_housing', true);
    const cx = .095 * side, cy = .844;
    const inset = eye.map(([x, y]) => [cx + (x - cx) * .83, cy + (y - cy) * .76]);
    lampFace(inset, .687, .006, lens, 'sealed_LED_lens', true);
    const outline = inset.map(([x, y]) => [x, y, .698]); outline.push(outline[0]);
    for (let i = 0; i < outline.length - 1; i++) rod(steering, outline[i], outline[i + 1], .0032, headlight, 'LED_daytime_running_outline', .0032, 8);
    const projector = box(steering, [.043, .014, .004], [side * .117, .836, .699], headlight, 'LED_projector_segment', .003); projector.rotation.z = side * .12;
    box(steering, [.028, .009, .004], [side * .070, .840, .699], bright, 'LED_reflector', .002);
    rod(steering, [side * .12, .806, .57], [side * .226, .795, .58], .006, carbon, 'front_indicator_stalk');
    box(steering, [.046, .013, .015], [side * .225, .795, .59], indicator, 'front_indicator', .003);
  }
  loft(steering, [[.451, .822, .898, .071], [.493, .800, .916, .106], [.574, .790, .900, .160], [.635, .797, .888, .166]], carbon, 'headlamp_rear_shell');
  box(steering, [.142, .047, .045], [0, .858, .470], frame, 'headlamp_lower_clamp_bracket', .005);
  for (const side of [-1, 1]) rod(steering, [side * .078, .865, forkZ(.865)], [side * .080, .848, .486], .008, steel, 'headlamp_mounting_bolt');
  lampFace([[-.108, .890], [-.072, .941], [.072, .941], [.108, .890], [.052, .873], [-.052, .873]], .586, .058, paint, 'MY23_headlight_finisher');
  lampFace([[-.058, .902], [-.044, .924], [.044, .924], [.058, .902], [.028, .890], [-.028, .890]], .647, .004, carbon, 'central_air_intake');
  for (let i = -2; i <= 2; i++) box(steering, [.003, .018, .002], [i * .016, .908, .654], frame, 'intake_grille');

  // Wide tapered handlebar and bar-end mirrors, above a small TFT instrument.
  tube(steering, [[-.375, 1.010, .380], [-.255, 1.014, .396], [-.130, 1.039, .383], [0, 1.033, .375], [.130, 1.039, .383], [.255, 1.014, .396], [.375, 1.010, .380]], .011, steel, 'handlebar', 36);
  for (const side of [-1, 1]) {
    rod(steering, [side * .289, 1.012, .392], [side * .384, 1.008, .377], .017, rubber, 'grip', .017, 16);
    cylinderX(steering, .0185, .012, [side * .390, 1.007, .376], frame, 'bar_end');
    box(steering, [.025, .027, .035], [side * .268, 1.019, .390], carbon, 'switchgear', .004);
    tube(steering, [[side * .266, 1.014, .422], [side * .330, 1.014, .437], [side * .385, 1.009, .425]], .0035, steel, 'control_lever', 12);
    tube(steering, [[side * .386, 1.01, .376], [side * .398, 1.055, .372], [side * .404, 1.131, .378]], .005, frame, 'mirror_stalk', 12);
    const housing = mesh(steering, new THREE.SphereGeometry(1, 16, 8), carbon, 'bar_end_mirror', [side * .404, 1.142, .376]); housing.scale.set(.046, .028, .013);
    const glass = mesh(steering, new THREE.SphereGeometry(1, 16, 8), bright, 'mirror_glass', [side * .404, 1.142, .365]); glass.scale.set(.039, .022, .002);
    rod(steering, [side * .065, .974, forkZ(.974)], [side * .065, 1.035, .375], .012, frame, 'handlebar_riser');
  }
  const dash = box(steering, [.143, .071, .025], [0, .994, .429], carbon, 'TFT_instrument', .008); dash.rotation.x = -.48;
  const screen = box(steering, [.119, .052, .002], [0, .992, .415], lens, 'TFT_glass', .003); screen.rotation.x = -.48;
  box(steering, [.033, .037, .029], [.225, 1.045, .412], carbon, 'brake_reservoir', .003);

  // Compact inline triple, visible cast covers and individual exhaust headers.
  sidePanel(group, [[.214, .586], [.112, .615], [-.047, .578], [-.186, .551], [-.235, .462], [-.214, .334], [-.135, .278], [.079, .282], [.217, .339], [.258, .466]], 0, .259, engineMat, 'crankcase_cast_envelope');
  const cylinderBlock = box(group, [.259, .174, .155], [0, .626, .157], engineMat, 'three_cylinder_block', .015); cylinderBlock.rotation.x = -.16;
  box(group, [.285, .044, .173], [0, .721, .171], frame, 'cylinder_head', .01);
  for (let i = 0; i < 5; i++) box(group, [.27, .004, .16], [0, .596 + i * .024, .174], frame, 'engine_cast_seam');
  for (const side of [-1, 1]) {
    const x = side * .153;
    cylinderX(group, side > 0 ? .102 : .087, .036, [x, .410, -.063], frame, 'engine_side_cover');
    cylinderX(group, side > 0 ? .084 : .071, .005, [x + side * .020, .410, -.063], engineMat, 'engine_cover_inset');
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; bolt(group, [x + side * .023, .410 + Math.cos(a) * .077, -.063 + Math.sin(a) * .077], .005); }
    cylinderX(group, .059, .021, [side * .158, .470, .114], frame, 'generator_cover');
    cylinderX(group, .039, .023, [side * .163, .377, .122], engineMat, 'water_pump');
  }
  for (const x of [-.082, 0, .082]) {
    tube(group, [[x, .665, .251], [x, .588, .304], [x, .391, .323], [x, .245, .273], [x * .65, .178, .095], [.062, .191, -.148]], .017, bronze, 'individual_header', 28);
    rod(group, [x, .651, .251], [x, .636, .269], .024, steel, 'exhaust_flange', .024, 16);
  }
  // Radiator fins are real geometry rather than flickering overlapping decals.
  const radiator = box(group, [.317, .259, .043], [0, .574, .366], carbon, 'radiator_core', .008); radiator.rotation.x = -.08;
  for (let i = 0; i < 19; i++) box(group, [.289, .003, .003], [0, .463 + i * .0121, .391 - i * .0009], engineMat, 'radiator_fin');
  for (let i = -4; i <= 4; i++) box(group, [.0025, .228, .004], [i * .032, .573, .394], frame, 'radiator_grille_wire');
  tube(group, [[.151, .657, .344], [.177, .622, .307], [.164, .519, .238]], .012, rubber, 'coolant_hose', 20);

  // Twin spar frame and the open triangular rear subframe.
  for (const side of [-1, 1]) {
    sidePanel(group, [[.399, .800], [.342, .723], [-.170, .573], [-.292, .605], [-.221, .664], [.310, .819]], side * .145, .049, frame, 'main_frame_spar');
    rod(group, [side * .149, .631, -.248], [side * .145, .449, -.267], .031, frame, 'frame_pivot_leg', .027);
    cylinderX(group, .029, .016, [side * .176, .451, -.268], steel, 'swingarm_pivot');
    rod(group, [side * .120, .801, -.235], [side * .104, .861, -.748], .013, steel, 'upper_subframe', .011);
    rod(group, [side * .140, .650, -.240], [side * .111, .740, -.598], .010, steel, 'lower_subframe', .010);
    rod(group, [side * .111, .740, -.598], [side * .108, .861, -.748], .009, steel, 'subframe_brace');
    rod(group, [side * .14, .65, -.24], [side * .12, .801, -.235], .013, frame, 'subframe_front_seat_support');
    sidePanel(group, [[-.275, .468], [-.370, .397], [-.735, .328], [-.742, .278], [-.670, .286], [-.331, .350]], side * .109, .047, frame, 'gullwing_swingarm_fixed');
    cylinderX(group, .018, .029, [side * .136, rearRadius, rearZ], steel, 'rear_axle_adjuster', 6);
    const heel = sidePanel(group, [[-.214, .493], [-.315, .450], [-.335, .360], [-.295, .355]], side * .183, .012, steel, 'rider_heel_guard');
    rod(group, [side * .181, .361, -.300], [side * .260, .361, -.300], .011, steel, 'rider_footpeg');
    rod(group, [side * .113, .850, -.652], [side * .181, .636, -.558], .007, steel, 'pillion_footpeg_hanger');
    rod(group, [side * .177, .636, -.558], [side * .236, .636, -.558], .009, rubber, 'pillion_footpeg');
  }
  // The yellow Öhlins spring is attached to the suspension, never to wheel spin.
  const shock = new THREE.Group(); shock.name = 'ohlins_rear_shock'; shock.position.set(0, .456, -.457);
  const shockAxis = new THREE.Vector3(0, .19, .107).normalize(); shock.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), shockAxis); group.add(shock);
  rod(shock, [0, 0, 0], [0, .218, 0], .013, bright, 'shock_damper');
  class Coil extends THREE.Curve { getPoint(t, target = new THREE.Vector3()) { return target.set(Math.cos(t * Math.PI * 15) * .030, .030 + t * .158, Math.sin(t * Math.PI * 15) * .030); } }
  mesh(shock, new THREE.TubeGeometry(new Coil(), 100, .0055, 7, false), yellow, 'shock_spring');
  cylinderX(rear.children[0], .107, .007, [-.122, 0, 0], steel, 'rear_sprocket');
  const chainPoints = [[-.133, .417, -.700], [-.133, .467, -.278], [-.133, .441, -.232], [-.133, .395, -.259], [-.133, .200, -.700], [-.133, .207, -.749], [-.133, .248, -.793], [-.133, .307, -.808], [-.133, .369, -.784], [-.133, .411, -.733], [-.133, .417, -.700]];
  tube(group, chainPoints, .0045, steel, 'drive_chain_fixed', 64);
  sidePanel(group, [[-.285, .482], [-.697, .451], [-.734, .432], [-.698, .424], [-.29, .460]], -.127, .015, carbon, 'upper_chain_guard');
  rod(group, [-.22, .342, -.30], [-.21, .328, -.19], .005, steel, 'gear_shift_lever');

  // The new 15 litre tank: broad planar shoulders, a short angular nose and knee relief.
  const tankRings = [[-.215, .785, .845, .098], [-.155, .772, .910, .145], [-.075, .758, .985, .198], [.045, .766, 1.003, .203], [.205, .782, 1.003, .203], [.295, .803, .971, .183], [.375, .817, .928, .122], [.405, .827, .899, .085]];
  loft(group, tankRings, paint, 'MY23_angular_15L_fuel_tank', true);
  for (const side of [-1, 1]) {
    tankSurfacePatch(group, [[-.195, .814], [-.134, .891], [-.015, .891], [.070, .827], [-.018, .779], [-.148, .792]], side, tankRings, carbon, 'tank_knee_grip');
    sidePanel(group, [[.415, .807], [.337, .849], [.071, .775], [-.070, .748], [.213, .744], [.398, .771]], side * .181, .026, paint, 'MY23_radiator_shroud');
    sidePanel(group, [[.403, .809], [.338, .829], [.292, .808], [.368, .789]], side * .198, .003, orange, 'baja_orange_shroud_graphic');
    sidePanel(group, [[.280, .774], [.072, .752], [.101, .738], [.324, .757]], side * .198, .003, carbon, 'shroud_dark_graphic');
    // Labels conform to the tank, so neither clipping nor a floating text plane is needed.
    sideLabel(group, 'RS', [side * .212, .913, .035], .182, .065, side, true, tankRings);
    sideLabel(group, 'TRIUMPH', [side * .198, .877, .218], .130, .039, side, false, tankRings);
    sidePanel(group, [[.254, .250], [.101, .200], [-.279, .187], [-.327, .230], [-.192, .262], [.165, .294]], side * .133, .022, paint, 'angular_belly_pan');
    sidePanel(group, [[.142, .246], [.057, .225], [-.050, .226], [.020, .248]], side * .146, .003, carbon, 'belly_pan_vent');
    sidePanel(group, [[-.082, .218], [-.122, .208], [-.211, .213], [-.170, .226]], side * .147, .003, orange, 'belly_orange_stripe');
  }
  const cap = mesh(group, new THREE.CylinderGeometry(.038, .038, .004, 32), steel, 'fuel_cap_outer', [0, 1.004, .138]);
  mesh(group, new THREE.CylinderGeometry(.029, .029, .005, 32), carbon, 'fuel_cap_inner', [0, 1.007, .138]);
  box(group, [.023, .002, .012], [0, 1.010, .138], steel, 'fuel_cap_latch', .002);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; mesh(group, new THREE.CylinderGeometry(.0027, .0027, .0015, 6), carbon, 'cap_fastener', [Math.sin(a) * .033, 1.008, .138 + Math.cos(a) * .033]); }

  loft(group, [[-.520, .831, .866, .090], [-.460, .810, .858, .118], [-.350, .800, .846, .132], [-.260, .803, .836, .123], [-.180, .814, .835, .096]], seatMat, 'rider_saddle');
  loft(group, [[-.533, .813, .840, .106], [-.457, .793, .814, .130], [-.350, .789, .806, .142], [-.260, .791, .807, .131], [-.179, .803, .819, .098]], carbon, 'saddle_support_base');
  const tailRings = [[-.910, .948, .956, .018], [-.875, .929, .972, .048], [-.815, .891, .986, .073], [-.735, .858, .968, .095], [-.645, .832, .928, .101], [-.555, .822, .887, .092], [-.485, .826, .858, .078]];
  loft(group, tailRings, paint, 'MY23_raised_tail_cowl');
  loft(group, [[-.841, .971, .978, .051], [-.765, .966, .982, .071], [-.682, .932, .946, .076], [-.618, .903, .916, .067]], seatMat, 'pillion_cowl_pad');
  for (const side of [-1, 1]) {
    sidePanel(group, [[-.873, .929], [-.780, .887], [-.626, .840], [-.626, .825], [-.800, .871]], side * .078, .01, carbon, 'tail_undertray');
    sidePanel(group, [[-.222, .806], [-.366, .817], [-.508, .848], [-.533, .806], [-.372, .751], [-.258, .750]], side * .120, .008, carbon, 'underseat_side_panel');
    rod(group, [side * .118, .815, -.360], [side * .111, .740, -.598], .009, steel, 'middle_subframe_brace');
    sideLabel(group, '765', [side * .113, .912, -.733], .103, .037, side, false, tailRings);
  }
  box(group, [.062, .012, .012], [0, .951, -.907], brake, 'slim_tail_brake_light', .005);
  rod(group, [0, .891, -.823], [0, .744, -1.039], .009, carbon, 'rear_plate_bracket');
  const plate = box(group, [.117, .078, .006], [0, .714, -1.0407], carbon, 'number_plate_holder', .003); plate.rotation.x = -.24;
  for (const side of [-1, 1]) {
    rod(group, [0, .784, -.98], [side * .130, .784, -.98], .0045, carbon, 'rear_indicator_arm');
    box(group, [.042, .012, .014], [side * .13, .784, -.989], indicator, 'rear_indicator', .003);
  }
  // Short right-side silencer, with an open dark outlet and separate heat shield.
  tube(group, [[.062, .191, -.148], [.110, .196, -.120], [.183, .225, -.105]], .027, bronze, 'silencer_inlet', 16);
  rod(group, [.183, .225, -.105], [.183, .273, -.447], .063, steel, 'low_short_silencer', .042, 32);
  sidePanel(group, [[-.126, .279], [-.190, .307], [-.382, .315], [-.414, .284], [-.376, .253], [-.151, .237]], .247, .008, paint, 'silencer_heatshield');
  const outlet = mesh(group, new THREE.CylinderGeometry(.038, .034, .036, 24), carbon, 'exhaust_outlet', [.183, .273, -.447]); outlet.rotation.x = Math.PI / 2;
  const rim = mesh(group, new THREE.TorusGeometry(.038, .003, 8, 24), steel, 'exhaust_outlet_rim', [.183, .273, -.466]);
  bolt(group, [.255, .285, -.20], .005); bolt(group, [.255, .277, -.35], .005);

  // A motorcycle steers around the inclined headstock, never around the tyre.
  // The axle group remains the spin parent, but setSteering owns articulation.
  const headstockY = .845;
  const axisGroundZ = frontZ + .0969; // MY23 RS mechanical trail, ground datum.
  const axisZ = y => axisGroundZ - y * Math.tan(rake);
  const headstockPoint = new THREE.Vector3(0, headstockY, axisZ(headstockY));
  const steeringAxis = new THREE.Vector3(0, Math.cos(rake), -Math.sin(rake));
  const headTubeStart = headstockPoint.clone().addScaledVector(steeringAxis, -.075);
  const headTubeEnd = headstockPoint.clone().addScaledVector(steeringAxis, .075);
  rod(group, headTubeStart.toArray(), headTubeEnd.toArray(), .035, frame, 'frame_headstock_socket', .035, 20);
  rod(steering, headstockPoint.clone().addScaledVector(steeringAxis, -.105).toArray(), headstockPoint.clone().addScaledVector(steeringAxis, .155).toArray(), .014, steel, 'steering_stem', .014, 16);
  for (const side of [-1, 1]) rod(group, [side * .142, .800, .399], headstockPoint.toArray(), .027, frame, 'headstock_frame_gusset', .024, 10);
  for (const y of [.865, .974]) rod(steering, [0, y, axisZ(y)], [0, y, forkZ(y)], .021, frame, 'clamp_to_steering_stem');

  const headstockAnchor = new THREE.Object3D(); headstockAnchor.name = 'headstock_rest_socket';
  headstockAnchor.position.copy(headstockPoint); headstockAnchor.rotation.x = -rake; group.add(headstockAnchor);
  const steeringMount = new THREE.Group(); steeringMount.name = 'headstock_rake_frame';
  steeringMount.position.copy(headstockPoint); steeringMount.rotation.x = -rake; group.add(steeringMount);
  const steeringPivot = new THREE.Group(); steeringPivot.name = 'steering_hinge'; steeringMount.add(steeringPivot);
  group.updateMatrixWorld(true);
  steeringPivot.attach(front); // Preserve the authored rest pose; no doubled socket offset.
  steeringPivot.userData.attachment = { parent: 'headstock_rest_socket', type: 'hinge', localAxis: [0, 1, 0], limits: [-.55, .55], rakeDegrees: 23.2, maxGapMetres: .00001 };
  function setSteering(angle) {
    if (!Number.isFinite(angle)) throw new TypeError('Steering angle must be finite radians');
    steeringPivot.rotation.y = THREE.MathUtils.clamp(angle, -.55, .55);
    return steeringPivot.rotation.y;
  }

  const body = new THREE.Group(); body.name = 'body_static';
  for (const child of [...group.children]) if (child !== rear && child !== steeringMount && child !== headstockAnchor) body.add(child);
  group.add(body); group.updateMatrixWorld(true);
  const semanticParts = [], nameCounts = new Map();
  function batchOwner(owner) {
    const sources = []; owner.traverse(node => { if (node.isMesh) sources.push(node); });
    const ownerInverse = owner.matrixWorld.clone().invert(), buckets = new Map();
    for (const source of sources) {
      const key = owner.name + '/' + source.name, occurrence = nameCounts.get(key) || 0; nameCounts.set(key, occurrence + 1);
      const id = key + '/' + occurrence;
      source.userData.semanticId = id;
      const local = ownerInverse.clone().multiply(source.matrixWorld);
      const part = { id, name: source.name, owner: owner.name, matrix: local.toArray(), triangles: (source.geometry.index?.count || source.geometry.attributes.position.count) / 3 };
      semanticParts.push(part);
      if (!batch || source.material.transparent) continue;
      const materialKey = source.material.uuid + '/' + source.castShadow + '/' + source.receiveShadow;
      if (!buckets.has(materialKey)) buckets.set(materialKey, { material: source.material, sources: [], chunks: [], vertexCount: 0, parts: [] });
      const bucket = buckets.get(materialKey);
      let geometry = source.geometry.index ? source.geometry.toNonIndexed() : source.geometry.clone();
      geometry.applyMatrix4(local); geometry.normalizeNormals();
      part.vertexOffset = bucket.vertexCount; part.vertexCount = geometry.attributes.position.count;
      bucket.vertexCount += part.vertexCount; bucket.chunks.push(geometry); bucket.sources.push(source); bucket.parts.push(part);
      // Zero-draw logical nodes preserve names and attachment/picking identities.
      const marker = new THREE.Object3D(); marker.name = source.name; marker.userData.semanticId = id;
      local.decompose(marker.position, marker.quaternion, marker.scale); owner.add(marker);
    }
    let bucketIndex = 0;
    for (const bucket of buckets.values()) {
      const positions = new Float32Array(bucket.vertexCount * 3), normals = new Float32Array(bucket.vertexCount * 3), uvs = new Float32Array(bucket.vertexCount * 2);
      let offset = 0;
      for (const g of bucket.chunks) {
        positions.set(g.attributes.position.array, offset * 3); normals.set(g.attributes.normal.array, offset * 3);
        if (g.attributes.uv) uvs.set(g.attributes.uv.array, offset * 2);
        offset += g.attributes.position.count; g.dispose();
      }
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3)); geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      const merged = mesh(owner, geometry, bucket.material, owner.name + '_material_' + bucketIndex++);
      merged.userData.semanticRanges = bucket.parts.map(({id, vertexOffset, vertexCount}) => ({id, vertexOffset, vertexCount}));
      for (const source of bucket.sources) { source.removeFromParent(); source.geometry.dispose(); }
    }
  }
  // Batching never crosses a transform owner or combines differently moving parts.
  for (const owner of [body, steering, wheels[0].spin, wheels[1].spin]) batchOwner(owner);
  group.userData.semanticParts = semanticParts;
  let drawables = 0, triangles = 0;
  group.traverse(node => { if (node.isMesh) { drawables++; triangles += (node.geometry.index?.count || node.geometry.attributes.position.count) / 3; } });
  group.userData.optimization = { logicalParts: semanticParts.length, drawableMeshes: drawables, triangles, batched: batch };
  group.userData.rigContract = { units: 'metres', admittedScale: 'positive-uniform', wheelbase: frontZ - rearZ, steeringOwner: 'setSteering', groundY: 0 };
  group.updateMatrixWorld(true);
  return { group, wheels, headlights: [headlight], brakeLights: [brake], wheelRadius: frontRadius, motorcycle: true, setSteering, steeringPivot, parkedParts: [], anchors: { headstock: headstockAnchor, steeringRoot: steeringPivot, frontAxle: front, rearAxle: rear } };
}
