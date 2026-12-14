import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '../passat/node_modules/@gltf-transform/core/dist/index.js';
import { ALL_EXTENSIONS, KHRMaterialsClearcoat } from '../passat/node_modules/@gltf-transform/extensions/dist/index.js';
import { dedup, meshopt, prune, simplifyPrimitive, weld } from '../passat/node_modules/@gltf-transform/functions/dist/index.js';
import { MeshoptDecoder } from '../passat/node_modules/meshoptimizer/meshopt_decoder.mjs';
import { MeshoptEncoder } from '../passat/node_modules/meshoptimizer/meshopt_encoder.js';
import { MeshoptSimplifier } from '../passat/node_modules/meshoptimizer/meshopt_simplifier.js';
import { Color, ExtrudeGeometry, Matrix3, Matrix4, Shape, ShapePath, Triangle, Vector3 } from '../../dist/assets/three.module.js';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
});
const project = new URL('../../', import.meta.url);
const at = path => fileURLToPath(new URL(path, project));
const debugAssembly = process.env.A4_STAGE === 'assembled';
const doc = await io.read(at('model-sources/a4/source.glb'));
const root = doc.getRoot(), oldScenes = root.listScenes(), sourceMaterials = root.listMaterials();
const sourceNodes = root.listNodes(), sourceMeshes = root.listMeshes(), sourceBuffers = root.listBuffers();
const hiddenPart = /_dam|_vlo|\.dff\./;
const carRoot = name => oldScenes[0].listChildren().find(node => node.getName() === name);

function localMatrix(carName, node) {
  return new Matrix4().fromArray(carRoot(carName).getWorldMatrix()).invert().multiply(new Matrix4().fromArray(node.getWorldMatrix()));
}
function origin(carName, partName) {
  let found = null;
  carRoot(carName).traverse(node => { if (node.getName() === partName) found = node; });
  assert(found, `Missing ${partName}`);
  return new Vector3().applyMatrix4(localMatrix(carName, found)).toArray();
}
function gather(carName, accept) {
  const triangles = [], value = [], point = new Vector3(), direction = new Vector3();
  carRoot(carName).traverse(node => {
    const mesh = node.getMesh(), part = node.getName();
    if (!mesh || hiddenPart.test(part) || !accept(part)) return;
    const matrix = localMatrix(carName, node), normalMatrix = new Matrix3().getNormalMatrix(matrix);
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute('POSITION'), normal = prim.getAttribute('NORMAL');
      assert(normal, `${part} has no normals`);
      const indices = prim.getIndices()?.getArray() || Uint32Array.from({ length: position.getCount() }, (_, i) => i);
      const material = sourceMaterials.indexOf(prim.getMaterial());
      for (let t = 0; t < indices.length; t += 3) {
        const v = [], n = [];
        for (let k = 0; k < 3; k++) {
          position.getElement(indices[t + k], value); v.push(point.fromArray(value).applyMatrix4(matrix).toArray());
          normal.getElement(indices[t + k], value); n.push(direction.fromArray(value).applyMatrix3(normalMatrix).normalize().toArray());
        }
        triangles.push({ car: carName, part, material, v, n, c: [0, 1, 2].map(c => (v[0][c] + v[1][c] + v[2][c]) / 3) });
      }
    }
  });
  return triangles;
}

function components(triangles) {
  const key = p => p.map(x => Math.round(x * 2000)).join(',');
  const parent = triangles.map((_, i) => i), find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const owner = new Map();
  triangles.forEach((t, i) => t.v.forEach(p => {
    const k = key(p);
    if (owner.has(k)) parent[find(i)] = find(owner.get(k));
    else owner.set(k, i);
  }));
  const groups = new Map();
  triangles.forEach((t, i) => {
    const group = find(i);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(t);
  });
  return [...groups.values()];
}
function bounds(triangles) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const t of triangles) for (const p of t.v) for (let c = 0; c < 3; c++) {
    lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]);
  }
  return { lo, hi };
}

const facelift = 'regina.003', prefacelift = 'Audi A4 B8';
const faceliftFront = new Set(['bump_front_ok.006', 'bfgls.003']);
const shell = gather(facelift, part => !faceliftFront.has(part) && !/^(wheel|hub_)/.test(part))
  .filter(t => !(t.part === 'lightlod.003' && t.c[2] < -1.9) && t.material !== 350);
const roofAntenna = components(shell.filter(t => t.part === 'chassis.010')).filter(group => {
  const { lo, hi } = bounds(group);
  return Math.max(-lo[0], hi[0]) < .04 && lo[1] > .87;
});
assert.equal(roofAntenna.length, 1);
const stockTailpipe = t => t.part === 'smisc.003' && [317, 329].includes(t.material) && t.c[1] < -.29 && t.c[2] > 2.39;
const tailpipes = [shell.filter(t => stockTailpipe(t) && t.material === 317 && t.c[0] < -.65), shell.filter(t => stockTailpipe(t) && t.material === 317 && t.c[0] >= -.65)]
  .map(pipe => {
    const { lo, hi } = bounds(pipe);
    return { center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], end: hi[2] };
  });
const removed = new Set(roofAntenna[0]);
const body = shell.filter(t => !removed.has(t) && !stockTailpipe(t));

const doorGlass = body.filter(t => t.material === 313 && /^door_/.test(t.part)).map(t => new Triangle(...t.v.map(p => new Vector3(...p))));
const glassDistance = t => {
  const centroid = new Vector3(...t.c), nearest = new Vector3();
  return Math.min(...doorGlass.map(glass => glass.closestPointToPoint(centroid, nearest).distanceTo(centroid)));
};
const mirrorSail = t => /^door_.f_/.test(t.part) && t.c[2] < -.6 && t.c[1] > .4;
const pillarFrame = t => {
  const top = [.548, -.615], bottom = [.405, -.81], along = [bottom[0] - top[0], bottom[1] - top[1]], offset = [t.c[1] - top[0], t.c[2] - top[1]];
  const k = Math.max(0, Math.min(1, (offset[0] * along[0] + offset[1] * along[1]) / (along[0] ** 2 + along[1] ** 2)));
  return Math.hypot(offset[0] - k * along[0], offset[1] - k * along[1]) < .025;
};
const beltEnd = t => t.c[1] < .45 && (t.c[2] < -.6 || t.c[2] > 1);
const doorPost = t => t.c[1] > .45 && t.c[1] < .8 && (/^door_.f_/.test(t.part) ? t.c[2] > .2 : t.c[2] < .52 || t.c[2] > 1.15);
const windowFrame = t => Math.abs(t.c[0]) < .93 && !doorPost(t) && (mirrorSail(t) ? pillarFrame(t) : glassDistance(t) < .04 || beltEnd(t));
let roofRails = 0;
for (const part of ['chassis.010', 'door_lf_ok.008', 'door_rf_ok.008', 'door_lr_ok.007', 'door_rr_ok.007']) {
  for (const group of components(body.filter(t => t.part === part && t.material === 316))) {
    const { lo, hi } = bounds(group), inner = Math.min(Math.abs(lo[0]), Math.abs(hi[0])), outer = Math.max(Math.abs(lo[0]), Math.abs(hi[0]));
    if (part === 'chassis.010' && inner > .55 && outer < .7 && lo[1] > .8 && hi[2] - lo[2] > 1.5) {
      group.forEach(t => { t.finish = 'rails'; });
      roofRails++;
    } else if (part === 'chassis.010' && group.length > 200) {
      group.filter(t => t.c[2] > 1.4 || t.c[1] > .78 && t.c[2] > 1.16).forEach(t => { t.finish = 'chrome'; });
    } else if (part !== 'chassis.010' && group.length > 50) {
      group.filter(windowFrame).forEach(t => { t.finish = 'chrome'; });
    }
  }
}
assert.equal(roofRails, 2);
const prefaceliftHeadlight = t => t.part === 'chassis' && t.c[2] < -2.12 && t.c[1] > -.16 && Math.abs(t.c[0]) > .4 && ![1, 14].includes(t.material);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
function fitPrefacelift(t) {
  const sx = [], v = t.v.map(([x, y, z]) => {
    const fy = -.512 + 1.016 * (y + .592), s = 1.055 - .033 * clamp((fy + .1) / .08, 0, 1);
    sx.push(s);
    return [x * s, fy, -2.636 + .954 * (z + 2.701)];
  });
  const n = t.n.map(([x, y, z], k) => new Vector3(x / sx[k], y / 1.016, z / .954).normalize().toArray());
  return { ...t, v, n };
}
const front = gather(prefacelift, part => ['bump_front_ok', 'chassis', 'glass_ok'].includes(part))
  .filter(t => t.part === 'bump_front_ok' || (t.part === 'glass_ok' && t.c[2] < -2.1) || prefaceliftHeadlight(t))
  .map(fitPrefacelift);

const wheelOrigin = origin(facelift, 'wheel.007');
const wheelMesh = gather(facelift, part => part === 'wheel.007');
const axleHeight = (origin(facelift, 'wheel_rf_dummy.008')[1] + origin(facelift, 'wheel_rb_dummy.008')[1]) / 2;
const sourceCorners = [
  { dummy: 'wheel_rf_dummy.008', hub: 'hub_rf.001', mirror: false },
  { dummy: 'wheel_lf_dummy.008', hub: 'hub_lf.001', mirror: true },
  { dummy: 'wheel_rb_dummy.008', hub: 'hub_rr.001', mirror: false },
  { dummy: 'wheel_lb_dummy.008', hub: 'hub_lr.001', mirror: true },
].map(corner => ({ ...corner, at: origin(facelift, corner.dummy) }));
const track = z => sourceCorners.filter(c => Math.sign(c.at[2]) === Math.sign(z)).reduce((s, c) => s + Math.abs(c.at[0]), 0) / 2 + Math.abs(wheelOrigin[0] - sourceCorners[0].at[0]);
for (const corner of sourceCorners) {
  const side = corner.mirror ? -1 : 1, outward = side * Math.abs(wheelOrigin[0] - sourceCorners[0].at[0]);
  corner.center = [side * track(corner.at[2]), axleHeight, corner.at[2]];
  const mirror = ([x, y, z]) => [corner.mirror ? -x : x, y, z];
  corner.wheel = wheelMesh.map(t => {
    const order = corner.mirror ? [0, 2, 1] : [0, 1, 2];
    return { ...t, v: order.map(k => mirror(t.v[k].map((p, c) => p - wheelOrigin[c]))), n: order.map(k => mirror(t.n[k])) };
  });
  corner.caliper = gather(facelift, part => part === corner.hub)
    .map(t => ({ ...t, v: t.v.map(p => [p[0] - corner.at[0] - outward, p[1] - corner.at[1], p[2] - corner.at[2]]) }));
}

const toGame = ([x, y, z]) => [-x, y, -z];
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
const extend = p => { for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], p[c]); max[c] = Math.max(max[c], p[c]); } };
for (const t of [...body, ...front]) t.v.forEach(p => extend(toGame(p)));
for (const corner of sourceCorners) corner.wheel.forEach(t => t.v.forEach(p => extend(toGame(p.map((q, c) => q + corner.center[c])))));
const length = 4.703, scale = length / (max[2] - min[2]);
const place = p => toGame(p).map((q, c) => (q - [0, min[1], (min[2] + max[2]) / 2][c]) * scale);
const placeRelative = p => toGame(p).map(q => q * scale);
const metre = 1 / scale;

function probe(triangles, x, y, side) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  let best = null;
  for (const t of triangles) {
    const [a, b, c] = t.v, area = cross(a, b, c);
    if (Math.abs(area) < 1e-12) continue;
    const w = [cross(b, c, [x, y]) / area, cross(c, a, [x, y]) / area];
    w.push(1 - w[0] - w[1]);
    if (w.some(k => k < 0)) continue;
    const z = w[0] * a[2] + w[1] * b[2] + w[2] * c[2];
    if (best && side * z <= side * best.point.z) continue;
    const normal = new Vector3(...[0, 1, 2].map(i => w[0] * t.n[0][i] + w[1] * t.n[1][i] + w[2] * t.n[2][i])).normalize();
    best = { point: new Vector3(x, y, z), normal };
  }
  return best;
}
function surface(triangles, x, y, side) {
  const best = probe(triangles, x, y, side);
  assert(best, `No surface at ${x}, ${y}`);
  return best;
}
function flush(triangles, side) {
  return (x, y, width, height) => {
    const { point, normal } = surface(triangles, x, y, side);
    let reach = point.dot(normal);
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 4; j++) {
      const hit = probe(triangles, x + (i / 12 - .5) * width, y + (j / 4 - .5) * height, side);
      if (hit) reach = Math.max(reach, hit.point.dot(normal));
    }
    return { point: point.addScaledVector(normal, reach - point.dot(normal)), normal };
  };
}
function addFace(triangles, v, n, part, finish) {
  const e1 = v[1].map((x, c) => x - v[0][c]), e2 = v[2].map((x, c) => x - v[0][c]);
  const face = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const facing = [0, 1, 2].reduce((sum, c) => sum + face[c] * (n[0][c] + n[1][c] + n[2][c]), 0);
  const order = facing < 0 ? [0, 2, 1] : [0, 1, 2];
  const vertices = order.map(k => v[k]);
  triangles.push({ car: 'added', part, finish, v: vertices, n: order.map(k => n[k]), c: [0, 1, 2].map(c => (vertices[0][c] + vertices[1][c] + vertices[2][c]) / 3) });
}
function exhaustTip({ center, end }, side) {
  const triangles = [], segments = 40, slant = Math.tan(22 * Math.PI / 180);
  const inlet = .037 * metre, outlet = .043 * metre, wall = .0025 * metre, lip = end + .012 * metre;
  const x0 = center[0] + side * .003 * metre, y0 = center[1];
  const angles = Array.from({ length: segments }, (_, i) => i / segments * Math.PI * 2);
  const ring = (radius, depth) => angles.map(a => [x0 + Math.cos(a) * radius, y0 + Math.sin(a) * radius, lip - depth * metre + slant * Math.sin(a) * radius]);
  const straight = (radius, depth) => angles.map(a => [x0 + Math.cos(a) * radius, y0 + Math.sin(a) * radius, lip - depth * metre]);
  const radial = sign => i => [sign * Math.cos(angles[i]), sign * Math.sin(angles[i]), 0];
  const band = (a, b, normal, finish) => {
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments, n = [normal(i), normal(j), normal(j), normal(i)];
      addFace(triangles, [a[i], a[j], b[j]], [n[0], n[1], n[2]], 'exhaust tip', finish);
      addFace(triangles, [a[i], b[j], b[i]], [n[0], n[2], n[3]], 'exhaust tip', finish);
    }
  };
  const flare = (outlet - inlet) / (.025 * metre);
  const cone = i => new Vector3(Math.cos(angles[i]), Math.sin(angles[i]), -flare).normalize().toArray();
  const face = new Vector3(0, -slant, 1).normalize().toArray();
  band(straight(inlet, .15), straight(inlet, .1), radial(1), 'chrome');
  band(straight(inlet, .1), straight(outlet, .075), cone, 'chrome');
  band(straight(outlet, .075), ring(outlet, 0), radial(1), 'chrome');
  band(ring(outlet, 0), ring(outlet - wall, 0), () => face, 'chrome');
  band(ring(outlet - wall, 0), ring(outlet - wall, .02), radial(-1), 'chrome');
  band(ring(outlet - wall, .02), ring(outlet - wall, .07), radial(-1), 'soot');
  const bottom = ring(outlet - wall, .07), middle = [x0, y0, lip - .07 * metre];
  for (let i = 0; i < segments; i++) addFace(triangles, [bottom[i], bottom[(i + 1) % segments], middle], [[0, 0, 1], [0, 0, 1], [0, 0, 1]], 'exhaust tip', 'soot');
  return triangles;
}
const lettering = JSON.parse(await fs.readFile(at('model-sources/a4/badges.json'), 'utf8'));
function glyphRun(text, size, metric) {
  const font = lettering[text], unit = size / font[metric];
  const advance = font.glyphs.reduce((sum, glyph) => sum + glyph.advance, 0);
  const low = Math.min(0, ...font.glyphs.flatMap(glyph => glyph.contours.flat().flatMap(([, ...values]) => values.filter((_, i) => i % 2))));
  const shapes = (x0, y0) => {
    let pen = 0;
    return font.glyphs.flatMap(glyph => {
      const path = new ShapePath();
      for (const contour of glyph.contours) for (const [command, ...values] of contour) {
        const p = values.map((value, i) => i % 2 ? y0 + value * unit : x0 + (value + pen) * unit);
        if (command === 'M') path.moveTo(...p);
        else if (command === 'L') path.lineTo(...p);
        else if (command === 'Q') path.quadraticCurveTo(...p);
        else path.bezierCurveTo(...p);
      }
      pen += glyph.advance;
      return path.toShapes();
    });
  };
  return { width: advance * unit, height: size, descent: -low * unit, shapes };
}
function roundedRect(left, bottom, width, height, radius) {
  const shape = new Shape(), right = left + width, top = bottom + height;
  shape.moveTo(left + radius, bottom);
  shape.lineTo(right - radius, bottom);
  shape.quadraticCurveTo(right, bottom, right, bottom + radius);
  shape.lineTo(right, top - radius);
  shape.quadraticCurveTo(right, top, right - radius, top);
  shape.lineTo(left + radius, top);
  shape.quadraticCurveTo(left, top, left, top - radius);
  shape.lineTo(left, bottom + radius);
  shape.quadraticCurveTo(left, bottom, left + radius, bottom);
  return shape;
}
function mount(surfaceAt, centre, width, height, reading) {
  const { point, normal } = surfaceAt(centre[0], centre[1], width, height);
  const right = new Vector3(reading, 0, 0).addScaledVector(normal, -reading * normal.x).normalize();
  return { point, right, up: new Vector3().crossVectors(normal, right), normal };
}
function extrude({ point, right, up, normal }, shapes, { depth, bevel = 0, bevelSize = 0, base, finish, part }) {
  const geometry = new ExtrudeGeometry(shapes, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize, bevelSegments: 3, curveSegments: 6 });
  const position = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
  const toBody = k => point.clone().addScaledVector(right, position.getX(k)).addScaledVector(up, position.getY(k)).addScaledVector(normal, base + bevel + position.getZ(k)).toArray();
  const toBodyNormal = k => new Vector3().addScaledVector(right, normals.getX(k)).addScaledVector(up, normals.getY(k)).addScaledVector(normal, normals.getZ(k)).normalize();
  const triangles = [];
  for (let i = 0; i < position.count; i += 3) {
    const corners = [i, i + 1, i + 2], n = corners.map(toBodyNormal);
    if (n.every(d => d.dot(normal) < -.9)) continue;
    addFace(triangles, corners.map(toBody), n.map(d => d.toArray()), part, finish);
  }
  geometry.dispose();
  return triangles;
}
const sink = -.0008 * metre;
function quattroBar(frame, left, bottom, length) {
  const height = length / 6, bevel = .0006 * metre, bevelSize = .0005 * metre, depth = .0024 * metre;
  const size = .72 * length / glyphRun('quattro', 1, 'xHeight').width, text = glyphRun('quattro', size, 'xHeight');
  const baseline = bottom + (height - text.height - text.descent) / 2 + text.descent;
  return [
    ...extrude(frame, [roundedRect(left + bevelSize, bottom + bevelSize, length - 2 * bevelSize, height - 2 * bevelSize, .0012 * metre)], { depth, bevel, bevelSize, base: sink, finish: 'chrome', part: 'quattro badge' }),
    ...extrude(frame, text.shapes(left + (length - text.width) / 2, baseline), { depth: .0002 * metre, base: sink + depth + 2 * bevel + .00003 * metre, finish: 'ink', part: 'quattro badge' }),
  ];
}
function tailgateBadge(surfaceAt, outerEdge, middle) {
  const letters = glyphRun('TDI', .024 * metre, 'capHeight'), bar = .98 * letters.width, barHeight = bar / 6, gap = .18 * letters.height;
  const width = 1.06 * letters.width, height = barHeight + gap + letters.height;
  const frame = mount(surfaceAt, [outerEdge - width / 2, middle], width, height, 1);
  return [
    ...extrude(frame, letters.shapes(-width / 2, -height / 2 + barHeight + gap), { depth: .003 * metre, bevel: .0009 * metre, bevelSize: .0006 * metre, base: sink, finish: 'chrome', part: 'TDI badge' }),
    ...quattroBar(frame, -width / 2 + .08 * letters.width, -height / 2, bar),
  ];
}
function grilleBadge(surfaceAt, centre, length) {
  const height = length / 6;
  return quattroBar(mount(surfaceAt, [centre[0], centre[1] + height / 2], length, height, -1), -length / 2, -height / 2, length);
}
const rearPanel = body.filter(t => t.part === 'boot_ok.008' && t.material === 301);
const grille = front.filter(t => t.part === 'bump_front_ok' && [0, 10].includes(t.material));
const tailgateAt = (x, y) => surface(rearPanel, x, y, 1), grilleAt = flush(grille, -1);
const added = [
  ...tailpipes.flatMap((pipe, i) => exhaustTip(pipe, i ? 1 : -1)),
  ...tailgateBadge(tailgateAt, .4994, .0995),
  ...grilleBadge(grilleAt, [.3293, -.0107], .095 * metre),
];

const scene = doc.createScene('Audi A4 Avant B8 2008');
root.setDefaultScene(scene);
const buffer = doc.createBuffer('Prepared A4 Avant');
const corners = ['RL', 'RR', 'FL', 'FR'];
const wheels = sourceCorners.map(corner => {
  const center = place(corner.center), index = (center[0] > 0 ? 1 : 0) + (center[2] > 0 ? 2 : 0);
  const ys = corner.wheel.flatMap(t => t.v.map(p => p[1])), radius = (Math.max(...ys) - Math.min(...ys)) / 2 * scale;
  return { ...corner, index, name: corners[index], center, radius };
}).sort((a, b) => b.center[2] - a.center[2] || a.center[0] - b.center[0]);
assert.deepEqual(wheels.map(w => w.name), ['FL', 'FR', 'RL', 'RR']);

const clearcoat = doc.createExtension(KHRMaterialsClearcoat);
const finishes = {
  paint: ['A4 Quarzgrau paint', '#7b8281', .3, .45],
  trim: ['A4 black trim', '#15191b', .58],
  chrome: ['A4 brightwork', '#c9cfd1', .16, .95],
  slats: ['A4 grille slats', '#8c9497', .32, .75],
  underbody: ['A4 underbody', '#1b1e20', .86],
  arches: ['A4 wheel arch liners', '#111314', .92],
  glazing: ['A4 glazing', '#24333a', .08, .1, .62],
  lens: ['A4 clear lamp lenses', '#c5d4d9', .06, .05, .24],
  reflector: ['A4 lamp reflectors', '#9aa3a6', .22, .85],
  headlight: ['A4 headlights', '#e2eaed', .18, .15, 1, 'headlight'],
  brake: ['A4 brake lights', '#b3171b', .2, .08, 1, 'brake'],
  tail: ['A4 tail lights', '#701015', .24, .05],
  reverse: ['A4 reversing lights', '#e4e8e9', .2, .05],
  indicator: ['A4 turn signals', '#e5841f', .25, .08],
  plate: ['A4 number plates', '#e4e6e0', .78],
  engine: ['A4 engine bay', '#25282a', .7, .2],
  cabin: ['A4 cabin', '#1c1f21', .86],
  cabinTrim: ['A4 cabin trim', '#2c3033', .7, .1],
  cabinMetal: ['A4 cabin brightwork', '#8d9497', .3, .8],
  tyre: ['A4 tyre rubber', '#161a1c', .95],
  alloy: ['A4 alloy wheels', '#aab1b4', .27, .85],
  disc: ['A4 brake discs', '#5a6164', .45, .7],
  rails: ['A4 roof rails', '#b4babd', .3, .9],
  soot: ['A4 exhaust interior', '#0d0e0f', .85],
  ink: ['A4 badge lettering', '#0a0b0c', .4, .1],
};
const surfaces = Object.fromEntries(Object.entries(finishes).map(([key, [name, color, roughness, metalness = 0, alpha = 1, role = null]]) => {
  const material = doc.createMaterial(name).setBaseColorFactor([...new Color(color).toArray(), alpha])
    .setRoughnessFactor(roughness).setMetallicFactor(metalness).setAlphaMode(alpha < 1 ? 'BLEND' : 'OPAQUE');
  if (role) material.setExtras({ lightRole: role });
  if (key === 'paint') material.setExtension('KHR_materials_clearcoat', clearcoat.createClearcoat().setClearcoatFactor(.85).setClearcoatRoughnessFactor(.2));
  return [key, material];
}));
const faceliftFinish = {
  301: 'paint', 302: 'trim', 303: 'paint', 304: 'reflector', 305: 'tail', 306: 'tail', 307: 'brake', 308: 'brake',
  309: 'reverse', 310: 'reverse', 311: 'indicator', 312: 'indicator', 313: 'glazing', 314: 'trim', 315: 'glazing',
  316: 'trim', 317: 'chrome', 318: 'plate', 319: 'plate', 320: 'underbody', 324: 'engine', 325: 'paint',
  326: 'engine', 327: 'engine', 328: 'engine', 329: 'arches', 331: 'cabinTrim', 332: 'trim', 333: 'indicator',
  334: 'cabin', 335: 'cabinTrim', 336: 'cabinMetal', 337: 'cabin', 338: 'cabinTrim', 339: 'cabinTrim', 340: 'cabin',
  341: 'cabin', 342: 'indicator', 343: 'cabinTrim', 344: 'cabinTrim', 345: 'cabin', 351: 'glazing',
};
const prefaceliftFinish = { 0: 'slats', 1: 'paint', 3: 'reflector', 4: 'chrome', 7: 'plate', 8: 'plate', 9: 'lens', 10: 'trim', 11: 'headlight', 12: 'headlight', 13: 'reflector', 14: 'paint', 15: 'trim' };
const prefaceliftHeadlightFinish = { 0: 'trim', 10: 'reflector' };
const wheelFinish = { 316: 'disc', 352: 'alloy', 353: 'tyre', 354: 'tyre', 355: 'alloy' };
function finishFor(t, role) {
  if (t.finish) return t.finish;
  if (role === 'wheel') return wheelFinish[t.material];
  if (role === 'caliper') return 'disc';
  if (t.car === prefacelift) {
    if (t.part === 'bump_front_ok' && [11, 12].includes(t.material)) return 'reflector';
    if (t.part === 'chassis' && t.material in prefaceliftHeadlightFinish) return prefaceliftHeadlightFinish[t.material];
    return prefaceliftFinish[t.material];
  }
  return faceliftFinish[t.material];
}

const buckets = new Map(), unmapped = new Set();
let trianglesBefore = 0;
function add(t, wheel, role) {
  const finish = finishFor(t, role), label = t.car === 'added' ? finish : sourceMaterials[t.material].getName();
  if (!finish) unmapped.add(`${t.car}:${t.material}:${label}`);
  const key = debugAssembly ? `${wheel}|${role}|${t.car}|${t.part}|${t.material}` : `${wheel}|${role}|${finish}`;
  if (!buckets.has(key)) {
    const material = debugAssembly ? doc.createMaterial(label) : surfaces[finish];
    buckets.set(key, { wheel, role, material, name: debugAssembly ? `${t.car === prefacelift ? 'pre' : 'fl'} ${t.part}` : finish, positions: [], normals: [] });
  }
  const bucket = buckets.get(key), mapPoint = wheel === 'body' ? place : placeRelative;
  t.v.forEach((p, k) => {
    bucket.positions.push(...mapPoint(p));
    bucket.normals.push(...toGame(t.n[k]));
  });
  trianglesBefore++;
}
for (const t of [...body, ...front, ...added]) add(t, 'body', 'body');
for (const w of wheels) {
  for (const t of w.wheel) add(t, w.name, 'wheel');
  for (const t of w.caliper) add(t, w.name, 'caliper');
}
assert.equal(unmapped.size, 0, `Unmapped materials: ${[...unmapped].join(', ')}`);

const wheelNodes = Object.fromEntries(wheels.map(w => {
  const node = doc.createNode(`${w.name} wheel`).setTranslation(w.center).setExtras({ wheel: true, corner: w.name, front: w.center[2] > 0, radius: w.radius });
  const caliper = doc.createNode(`${w.name} brake caliper`).setTranslation(w.center).setExtras({ caliperFor: w.name });
  scene.addChild(node); scene.addChild(caliper);
  return [w.name, { node, caliper }];
}));
for (const bucket of buckets.values()) {
  const prim = doc.createPrimitive().setMaterial(bucket.material)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(bucket.positions)).setBuffer(buffer))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(bucket.normals)).setBuffer(buffer));
  const mesh = doc.createMesh(`A4 ${bucket.name}`).addPrimitive(prim);
  const node = doc.createNode(mesh.getName()).setMesh(mesh);
  (bucket.wheel === 'body' ? scene : bucket.role === 'caliper' ? wheelNodes[bucket.wheel].caliper : wheelNodes[bucket.wheel].node).addChild(node);
}
for (const old of [...oldScenes, ...sourceNodes, ...sourceMeshes]) old.dispose();
await doc.transform(prune());
for (const old of sourceBuffers) old.dispose();
await doc.transform(weld());
if (debugAssembly) {
  await fs.mkdir(at('outputs/a4-review'), { recursive: true });
  await io.write(at('outputs/a4-review/assembled.glb'), doc);
  console.log(JSON.stringify({ trianglesBefore, scale, wheels: wheels.map(w => ({ corner: w.name, center: w.center, radius: w.radius })) }));
  process.exit(0);
}
for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
  const name = prim.getMaterial().getName();
  if (/cabin/.test(name)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: .45, error: .0008, lockBorder: true });
  else if (/engine|underbody|arch/.test(name)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: .5, error: .0006, lockBorder: true });
  else if (/trim|reflector/.test(name)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: .75, error: .0003, lockBorder: true });
  else if (/tyre|alloy|brake discs/.test(name)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: .75, error: .0002, lockBorder: true });
}
await doc.transform(dedup(), prune());
scene.setExtras({
  wheelRadius: wheels[0].radius, sourceYear: 2011, displayYear: 2008,
  source: 'https://sketchfab.com/3d-models/audi-a4-b8-2007-2015-92c5c5ff3f624e8091d0103624257d43',
  author: 'Merc_TV', license: 'CC BY 4.0',
  modifications: 'Facelift Avant body combined with the pre-facelift front bumper, grille and headlights from the sedan in the same kit; metric scale; Quarzgrau clearcoat; chrome window surrounds and aluminium roof rails; roof antenna removed; slash-cut twin exhaust tips; chrome TDI lettering in Orbitron and quattro bars lettered in Michroma (SIL OFL 1.1); PBR materials; four independent wheels and fixed brake hubs; GTA damage and LOD parts removed; material batching; meshopt compression.',
});
const trianglesAfter = root.listMeshes().reduce((sum, mesh) => sum + mesh.listPrimitives().reduce((n, p) => n + (p.getIndices()?.getCount() || p.getAttribute('POSITION').getCount()) / 3, 0), 0);
await io.write(at('model-sources/a4/prepared.glb'), doc);
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
const output = at('dist/assets/models/a4-b8.glb');
await io.write(output, doc);
const check = await io.read(output);
const finalWheels = check.getRoot().listNodes().filter(node => node.getExtras().wheel);
assert.equal(finalWheels.length, 4); assert.equal(finalWheels.filter(node => node.getExtras().front).length, 2);
for (const extension of check.getRoot().listExtensionsUsed()) if (extension.extensionName === 'EXT_meshopt_compression') extension.dispose();
const validator = createRequire(import.meta.url)('../passat/node_modules/gltf-validator');
const validation = await validator.validateBytes(await io.writeBinary(check), { maxIssues: 20 });
assert.equal(validation.issues.numErrors, 0, JSON.stringify(validation.issues.messages));
const round = x => +x.toFixed(5);
const report = {
  length, scale, trianglesBefore, trianglesAfter, meshes: check.getRoot().listMeshes().length, bytes: (await fs.stat(output)).size,
  size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]].map(v => round(v * scale)),
  wheels: wheels.map(w => ({ corner: w.name, center: w.center.map(round), radius: round(w.radius) })),
  wheelbase: round(wheels[0].center[2] - wheels[2].center[2]),
  validation: { errors: validation.issues.numErrors, warnings: validation.issues.numWarnings },
};
await fs.mkdir(at('outputs'), { recursive: true });
await fs.writeFile(at('outputs/a4-preparation.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));