import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '../passat/node_modules/@gltf-transform/core/dist/index.js';
import { ALL_EXTENSIONS, KHRMaterialsClearcoat } from '../passat/node_modules/@gltf-transform/extensions/dist/index.js';
import { dedup, meshopt, prune, simplifyPrimitive, weld } from '../passat/node_modules/@gltf-transform/functions/dist/index.js';
import { MeshoptDecoder } from '../passat/node_modules/meshoptimizer/meshopt_decoder.mjs';
import { MeshoptEncoder } from '../passat/node_modules/meshoptimizer/meshopt_encoder.js';
import { MeshoptSimplifier } from '../passat/node_modules/meshoptimizer/meshopt_simplifier.js';
import { Color, Matrix3, Matrix4, Triangle, Vector3 } from '../../dist/assets/three.module.js';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
});
const project = new URL('../../', import.meta.url);
const rgb = hex => new Color(hex).toArray();
const doc = await io.read(fileURLToPath(new URL('model-sources/univ/source.glb', project)));
const root = doc.getRoot(), oldScenes = root.listScenes();
const sourceMaterials = root.listMaterials();
const sourceNodes = root.listNodes().filter(node => node.getMesh());
const scene = doc.createScene('Changan UNI-V 2023');
root.setDefaultScene(scene);
const buffer = doc.createBuffer('Prepared UNI-V');
const point = new Vector3(), normalVector = new Vector3(), value = [];
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
const sources = sourceNodes.map(node => ({ node, matrix: new Matrix4().fromArray(node.getWorldMatrix()) }));
for (const { node, matrix } of sources) for (const prim of node.getMesh().listPrimitives()) {
  const pos = prim.getAttribute('POSITION');
  for (let i = 0; i < pos.getCount(); i++) {
    pos.getElement(i, value); point.fromArray(value).applyMatrix4(matrix);
    for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], point.getComponent(c)); max[c] = Math.max(max[c], point.getComponent(c)); }
  }
}
const length = 4.68, scale = length / (max[2] - min[2]);
const normalization = new Matrix4().makeScale(scale, scale, scale).multiply(
  new Matrix4().makeTranslation(-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2));
const primitives = [];
for (const { node, matrix } of sources) for (const prim of node.getMesh().listPrimitives()) {
  const world = normalization.clone().multiply(matrix), normalMatrix = new Matrix3().getNormalMatrix(world);
  const position = prim.getAttribute('POSITION'), normal = prim.getAttribute('NORMAL');
  const positions = new Float32Array(position.getCount() * 3), normals = new Float32Array(position.getCount() * 3);
  for (let i = 0; i < position.getCount(); i++) {
    position.getElement(i, value); point.fromArray(value).applyMatrix4(world); point.toArray(value);
    positions.set(value.slice(0, 3), i * 3);
    normal.getElement(i, value); normalVector.fromArray(value).applyMatrix3(normalMatrix).normalize();
    normals.set([normalVector.x, normalVector.y, normalVector.z], i * 3);
  }
  primitives.push({
    nodeName: node.getName(), materialIndex: sourceMaterials.indexOf(prim.getMaterial()), positions, normals,
    indices: prim.getIndices()?.getArray() || Uint32Array.from({ length: position.getCount() }, (_, i) => i),
  });
}
// Keep the authored hood on top: the front clip and main shell contain
// covered duplicate panels close enough to cause visible z-fighting.
const hoodPrimitives = primitives.filter(prim => prim.nodeName === 'Hood_BodyAo_0');
const hoodPoints = [], hoodTriangles = [];
for (const prim of hoodPrimitives) {
  for (let i = 0; i < prim.positions.length; i += 3) hoodPoints.push(Array.from(prim.positions.subarray(i, i + 3)));
  for (let t = 0; t < prim.indices.length; t += 3) {
    const ids = Array.from(prim.indices.subarray(t, t + 3));
    hoodTriangles.push(new Triangle(...ids.map(id => new Vector3().fromArray(prim.positions, id * 3))));
  }
}
const hoodBox = bounds(hoodPoints), hoodCenter = new Vector3(), hoodNearest = new Vector3();
let coveredHoodTriangles = 0;
for (const prim of primitives.filter(p => ['FB1_BodyAo_0', 'L_001_001_BodyAo_0'].includes(p.nodeName))) {
  const kept = [];
  for (let t = 0; t < prim.indices.length; t += 3) {
    const ids = Array.from(prim.indices.subarray(t, t + 3));
    const xyz = ids.map(id => Array.from(prim.positions.subarray(id * 3, id * 3 + 3)));
    hoodCenter.set(0, 0, 0); for (const v of xyz) hoodCenter.add(new Vector3(...v)); hoodCenter.multiplyScalar(1 / 3);
    let covered = [0, 1, 2].every(c => hoodCenter.getComponent(c) >= hoodBox.min[c] - .002 && hoodCenter.getComponent(c) <= hoodBox.max[c] + .002);
    if (covered) {
      let distance = Infinity;
      for (const triangle of hoodTriangles) {
        triangle.closestPointToPoint(hoodCenter, hoodNearest);
        distance = Math.min(distance, hoodCenter.distanceTo(hoodNearest));
        if (distance < .02) break;
      }
      covered = distance < .02;
    }
    if (covered) coveredHoodTriangles++;
    else kept.push(...ids);
  }
  prim.indices = new Uint32Array(kept);
}
function bounds(points) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]); }
  return { min: lo, max: hi, center: lo.map((v, i) => (v + hi[i]) / 2) };
}
const rawWheelPoints = Array.from({ length: 4 }, () => []);
for (const prim of primitives.filter(p => p.materialIndex === 1)) {
  for (let i = 0; i < prim.positions.length; i += 3) {
    const v = Array.from(prim.positions.subarray(i, i + 3));
    rawWheelPoints[(v[0] > 0 ? 1 : 0) + (v[2] > 0 ? 2 : 0)].push(v);
  }
}
const rawCenters = rawWheelPoints.map(points => bounds(points).center);
const rawRear = (rawCenters[0][2] + rawCenters[1][2]) / 2, rawFront = (rawCenters[2][2] + rawCenters[3][2]) / 2;
const shift = (2.75 - (rawFront - rawRear)) / 2;
const knots = [-length / 2, rawRear - .4, rawRear + .4, rawFront - .4, rawFront + .4, length / 2];
const offsets = [0, -shift, -shift, shift, shift, 0];
for (const prim of primitives) {
  for (let i = 0; i < prim.positions.length; i += 3) {
    const z = prim.positions[i + 2];
    let segment = 0;
    while (segment < knots.length - 2 && z > knots[segment + 1]) segment++;
    const width = knots[segment + 1] - knots[segment], t = Math.max(0, Math.min(1, (z - knots[segment]) / width));
    const slope = (offsets[segment + 1] - offsets[segment]) / width;
    prim.positions[i + 2] = z + offsets[segment] + (offsets[segment + 1] - offsets[segment]) * t;
    normalVector.set(prim.normals[i], prim.normals[i + 1], prim.normals[i + 2] / (1 + slope)).normalize();
    prim.normals.set([normalVector.x, normalVector.y, normalVector.z], i);
  }
}
const corners = ['RL', 'RR', 'FL', 'FR'], wheelPoints = Array.from({ length: 4 }, () => []);
for (const prim of primitives.filter(p => p.materialIndex === 1)) {
  for (let i = 0; i < prim.positions.length; i += 3) {
    const v = Array.from(prim.positions.subarray(i, i + 3));
    wheelPoints[(v[0] > 0 ? 1 : 0) + (v[2] > 0 ? 2 : 0)].push(v);
  }
}
const wheels = wheelPoints.map((points, i) => {
  assert(points.length > 0, `Missing UNI-V tyre ${corners[i]}`);
  const b = bounds(points), radius = (b.max[1] - b.min[1]) / 2;
  const node = doc.createNode(`${corners[i]} wheel`).setTranslation(b.center).setExtras({ wheel: true, corner: corners[i], front: i >= 2, radius });
  const caliper = doc.createNode(`${corners[i]} brake caliper`).setTranslation(b.center).setExtras({ caliperFor: corners[i] });
  scene.addChild(node); scene.addChild(caliper);
  return { ...b, radius, node, caliper };
});
const clearcoat = doc.createExtension(KHRMaterialsClearcoat);
function setMaterial(index, name, color, roughness = .6, metalness = 0, alpha = 1, role = null) {
  const material = sourceMaterials[index].setName(name).setBaseColorFactor([...rgb(color), alpha])
    .setRoughnessFactor(roughness).setMetallicFactor(metalness).setAlphaMode(alpha < 1 ? 'BLEND' : 'OPAQUE');
  if (role) material.setExtras({ lightRole: role });
  return material;
}
function paint(material) {
  return material.setExtension('KHR_materials_clearcoat', clearcoat.createClearcoat().setClearcoatFactor(.85).setClearcoatRoughnessFactor(.2));
}
setMaterial(0, 'UNI-V brake discs', '#4c5356', .48, .7);
setMaterial(1, 'UNI-V tyre rubber', '#161a1c', .95);
setMaterial(2, 'UNI-V valve caps', '#20272b', .7);
setMaterial(3, 'UNI-V alloy wheels', '#747d82', .28, .8);
setMaterial(4, 'UNI-V brake calipers', '#333a3d', .5, .35);
setMaterial(5, 'UNI-V suspension', '#20272b', .78);
setMaterial(6, 'UNI-V brake apertures', '#111618', .9);
setMaterial(7, 'UNI-V front brake discs', '#535b5e', .44, .72);
setMaterial(8, 'UNI-V small emblems', '#b7c0c2', .26, .85);
setMaterial(9, 'UNI-V rim hardware', '#747d82', .3, .8);
setMaterial(10, 'UNI-V number plates', '#e4e6e0', .78);
paint(setMaterial(11, 'UNI-V dark grey paint', '#41484d', .28, .35));
setMaterial(12, 'UNI-V dark trim', '#20272b', .68);
setMaterial(13, 'UNI-V black exterior plastic', '#20262a', .62);
setMaterial(14, 'UNI-V cabin seats', '#292d2f', .9);
setMaterial(15, 'UNI-V cabin headliner', '#24292b', .9);
setMaterial(16, 'UNI-V glazing', '#30464d', .14, .12, .68);
setMaterial(17, 'UNI-V clear lamp lenses', '#a9c1c8', .1, .08, .22);
setMaterial(18, 'UNI-V exterior plastic', '#252c30', .64);
paint(setMaterial(19, 'UNI-V dark grey bumper paint', '#41484d', .28, .35));
setMaterial(20, 'UNI-V plate backing', '#e4e6e0', .78);
setMaterial(21, 'UNI-V gloss black trim', '#11181b', .22, .2);
setMaterial(22, 'UNI-V Changan emblems', '#b7c0c2', .24, .85);
setMaterial(23, 'UNI-V cabin door panels', '#2d3234', .88);
setMaterial(24, 'UNI-V turn signals', '#e7821f', .25, .08);
setMaterial(25, 'UNI-V inner glazing', '#30464d', .16, .08, .52);
setMaterial(26, 'UNI-V brake lights', '#c3231b', .2, .08, 1, 'brake');
setMaterial(27, 'UNI-V LED headlights', '#d5e4e7', .18, .15, 1, 'headlight');
setMaterial(28, 'UNI-V brightwork', '#b7c0c2', .25, .85);
setMaterial(29, 'UNI-V mirror glass', '#b7c5c9', .12, .9);
setMaterial(30, 'UNI-V instrument panel', '#292f32', .82);
function materialFor(prim) {
  if (prim.materialIndex === 18) {
    if (/^Chrome/.test(prim.nodeName)) return sourceMaterials[28];
    if (/^Light2/.test(prim.nodeName)) return sourceMaterials[27];
    if (/^OrangePart/.test(prim.nodeName)) return sourceMaterials[24];
  }
  return sourceMaterials[prim.materialIndex];
}
const buckets = new Map();
let beforeTriangles = 0;
for (const prim of primitives) {
  for (let t = 0; t < prim.indices.length; t += 3) {
    const ids = Array.from(prim.indices.subarray(t, t + 3));
    const xyz = ids.map(id => Array.from(prim.positions.subarray(id * 3, id * 3 + 3)));
    let wheel = -1, caliper = false;
    if (prim.materialIndex <= 9) {
      const wi = (xyz[0][0] > 0 ? 1 : 0) + (xyz[0][2] > 0 ? 2 : 0), w = wheels[wi];
      if (xyz.every(v => Math.abs(v[0] - w.center[0]) < .2 && Math.hypot(v[1] - w.center[1], v[2] - w.center[2]) < w.radius + .02)) {
        wheel = wi; caliper = [4, 5, 6].includes(prim.materialIndex);
      }
    }
    const surface = materialFor(prim), key = `${wheel}|${caliper}|${surface.getName()}`;
    if (!buckets.has(key)) buckets.set(key, { wheel, caliper, surface, positions: [], normals: [] });
    const bucket = buckets.get(key), origin = wheel >= 0 ? wheels[wheel].center : [0, 0, 0];
    ids.forEach((id, j) => {
      for (let c = 0; c < 3; c++) {
        bucket.positions.push(xyz[j][c] - origin[c]);
        bucket.normals.push(prim.normals[id * 3 + c]);
      }
    });
    beforeTriangles++;
  }
}
for (const bucket of buckets.values()) {
  const out = doc.createPrimitive().setMaterial(bucket.surface)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(bucket.positions)).setBuffer(buffer))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(bucket.normals)).setBuffer(buffer));
  const mesh = doc.createMesh(`UNI-V ${bucket.surface.getName()}`).addPrimitive(out);
  const node = doc.createNode(mesh.getName()).setMesh(mesh);
  (bucket.wheel < 0 ? scene : bucket.caliper ? wheels[bucket.wheel].caliper : wheels[bucket.wheel].node).addChild(node);
}
for (const old of oldScenes) old.dispose();
await doc.transform(prune(), weld());
for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
  const name = prim.getMaterial().getName();
  if (/cabin|instrument panel/.test(name)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: .4, error: .0008, lockBorder: true });
  else if (/trim|plastic|suspension/.test(name)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: .65, error: .0003, lockBorder: true });
  else if (/tyre/.test(name)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: .75, error: .0002, lockBorder: true });
  else if (/alloy|brake discs|brake calipers|rim hardware/.test(name)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: .7, error: .0002, lockBorder: true });
  else if (/paint/.test(name)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: .75, error: .0001, lockBorder: true });
}
await doc.transform(dedup(), prune());
scene.setExtras({
  wheelRadius: wheels[0].radius, sourceYear: 2023, displayYear: 2023,
  source: 'https://sketchfab.com/3d-models/changan-uni-v-b79fd15aeb454b49bc428030ed6afc44',
  author: 'MattDoesBlender', license: 'CC BY 4.0',
  modifications: 'Metric scale; dark grey clearcoat; PBR materials; independent wheels and fixed calipers; covered duplicate hood panels removed; material batching; meshopt compression.',
});
const afterTriangles = root.listMeshes().reduce((sum, mesh) => sum + mesh.listPrimitives().reduce((n, p) => n + (p.getIndices()?.getCount() || p.getAttribute('POSITION').getCount()) / 3, 0), 0);
await io.write(fileURLToPath(new URL('model-sources/univ/prepared.glb', project)), doc);
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
const output = new URL('dist/assets/models/univ.glb', project);
await io.write(fileURLToPath(output), doc);
const check = await io.read(fileURLToPath(output));
const finalWheels = check.getRoot().listNodes().filter(node => node.getExtras().wheel);
assert.equal(finalWheels.length, 4); assert.equal(finalWheels.filter(node => node.getExtras().front).length, 2);
const round = x => +x.toFixed(5);
const report = {
  length, scale, trianglesBefore: beforeTriangles, trianglesAfter: afterTriangles, coveredHoodTriangles,
  meshes: check.getRoot().listMeshes().length, bytes: (await fs.stat(output)).size,
  wheels: wheels.map((w, i) => ({ corner: corners[i], center: w.center.map(round), radius: round(w.radius) })),
  wheelbase: round(wheels[2].center[2] - wheels[0].center[2]),
  requiredExtensions: check.getRoot().listExtensionsRequired().map(e => e.extensionName),
};
await fs.writeFile(new URL('outputs/univ-preparation.json', project), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
