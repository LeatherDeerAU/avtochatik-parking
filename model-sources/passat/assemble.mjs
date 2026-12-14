import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { dedup, join, joinPrimitives, prune, simplifyPrimitive, transformMesh, weld, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Matrix4, Vector3 } from '../../dist/assets/three.module.js';

await MeshoptSimplifier.ready;
const io = new NodeIO();
const document = await io.read(fileURLToPath(new URL('./source.glb', import.meta.url)));
const simplifyEnabled = !process.env.PASSAT_KEEP_DETAIL;
const root = document.getRoot();
const sourceScene = root.getDefaultScene();
const originalNodes = root.listNodes();
const nodeByName = new Map(originalNodes.map(node => [node.getName(), node]));
const keepNames = new Set([
  'paccat_body_trim_chm', 'paccat_engine_i4_na_downpipe',
  'paccat_trunk', 'paccat_hood',
  'paccat_doorpanel_RR', 'paccat_door_RR_trim', 'paccat_doorglass_RR', 'paccat_door_RR',
  'paccat_doorglass_RL', 'paccat_door_RL_trim', 'paccat_door_RL',
  'paccat_doorpanel_FR', 'paccat_mirror_R', 'paccat_doorglass_FR', 'paccat_door_FR_trim', 'paccat_door_FR',
  'paccat_doorpanel_FL', 'paccat_mirror_L', 'paccat_doorglass_FL', 'paccat_door_FL_trim', 'paccat_door_FL',
  'paccat_standard_bumper_R_trim', 'paccat_standard_bumper_R',
  'paccat_standard_bumper_F_trim', 'paccat_standard_bumper_F',
  'paccat_body', 'paccat_dashboard', 'paccat_headlight_R', 'paccat_taillight_R',
  'paccat_panoramic_2', 'paccat_windshield', 'paccat_standard_grille',
  'paccat_fender_FL', 'paccat_fender_FR', 'paccat_headlight_L', 'paccat_taillight_L',
  'paccat_shifter_A', 'paccat_radio_1', 'paccat_gauges', 'paccat_wood_1',
  'paccat_backlight', 'paccat_wipers', 'paccat_mirror_int',
  'paccat_sunvisor', 'paccat_doorpanel_RL', 'paccat_dash_panel_1',
  'paccat_wood_door_1', 'paccat_wood_door_2', 'paccat_wood_door_3', 'paccat_wood_door_4',
  'paccat_door_RR_trim.001',
]);
const excluded = new Set([
  'paccat_trunklight_glass_L_ton', 'paccat_trunklight_glass_R_ton',
  'paccat_taillight_glass_L_ton', 'paccat_taillight_glass_R_ton',
  'paccat_headlight_glass_L_ton', 'paccat_headlight_glass_R_ton',
]);

// The source is an exploded parts catalogue. These three panels retain their
// correct modelling coordinates; only their presentation offsets need removal.
for (const name of ['paccat_hood', 'paccat_headlight_glass_R', 'paccat_headlight_glass_L']) {
  nodeByName.get(name).setTranslation([0, 0, 0]);
}

const bodyRecords = [];
function collect(node, owner) {
  if (excluded.has(node.getName())) return;
  if (node.getMesh()) {
    const mesh = node.getMesh();
    for (const primitive of [...mesh.listPrimitives()]) {
      if (primitive.getMode() !== 4) mesh.removePrimitive(primitive);
    }
    if (mesh.listPrimitives().length) bodyRecords.push({ mesh, matrix: node.getWorldMatrix(), owner });
  }
  for (const child of node.listChildren()) collect(child, owner);
}
for (const name of keepNames) collect(nodeByName.get(name), name);
const wheelRecords = ['wheelv2', 'wheelv4'].flatMap(name => {
  const group = nodeByName.get(name);
  return group.listChildren().map(node => ({ mesh: node.getMesh(), matrix: node.getWorldMatrix(), owner: name }));
});

const scene = document.createScene('Passat CC facelift 2012');
root.setDefaultScene(scene);
const body = document.createNode('PassatBody');
scene.addChild(body);

function configureMaterial(material) {
  const name = material.getName();
  material.setDoubleSided(true).setAlphaMode('OPAQUE').setMetallicFactor(0).setRoughnessFactor(0.64);
  if (name === 'midsize_body') material.setBaseColorFactor([0.89, 0.91, 0.92, 1]).setMetallicFactor(0.16).setRoughnessFactor(0.3);
  else if (name === 'paccat_blk') material.setBaseColorFactor([0.012, 0.015, 0.018, 1]).setRoughnessFactor(0.74);
  else if (name === 'paccat_Chrm') material.setBaseColorFactor([0.61, 0.65, 0.67, 1]).setMetallicFactor(0.72).setRoughnessFactor(0.23);
  else if (name === 'paccat_mat_chrm' || name === 'mirror') material.setBaseColorFactor([0.48, 0.52, 0.55, 1]).setMetallicFactor(0.65).setRoughnessFactor(0.29);
  else if (name === 'paccat_glcbk') material.setBaseColorFactor([0.008, 0.015, 0.02, 1]).setRoughnessFactor(0.22).setMetallicFactor(0.15);
  else if (name === 'paccat_koz') material.setBaseColorFactor([0.038, 0.029, 0.022, 1]).setRoughnessFactor(0.82);
  else if (name === 'paccat_drevesen') material.setBaseColorFactor([0.065, 0.037, 0.019, 1]).setRoughnessFactor(0.4);
  else if (name === 'paccat_red_glc' || name === 'paccat_zadn') material.setBaseColorFactor([0.36, 0.005, 0.008, 1]).setRoughnessFactor(0.24).setEmissiveFactor([0.035, 0.0004, 0.0005]);
  else if (name === 'paccat_fara' || name === 'paccat_hod' || name === 'paccat_fogn') material.setBaseColorFactor([0.78, 0.84, 0.87, 1]).setMetallicFactor(0.18).setRoughnessFactor(0.2).setEmissiveFactor([0.055, 0.06, 0.062]);
  else if (name === 'paccat_Lsignal' || name === 'paccat_Rsignal') material.setBaseColorFactor([0.62, 0.3, 0.015, 1]).setRoughnessFactor(0.3);
  else if (name === 'paccat_glass') material.setBaseColorFactor([0.075, 0.13, 0.16, 0.6]).setAlphaMode('BLEND').setMetallicFactor(0.2).setRoughnessFactor(0.14);
  return material;
}
for (const material of root.listMaterials()) configureMaterial(material);

const sourceGlass = root.listMaterials().find(material => material.getName() === 'paccat_glass');
const lampGlass = document.createMaterial('PassatLampGlass').copy(sourceGlass)
  .setName('PassatLampGlass').setBaseColorFactor([0.72, 0.8, 0.84, 0.13]).setAlphaMode('BLEND').setMetallicFactor(0.02).setRoughnessFactor(0.1);
for (const { mesh, matrix, owner } of bodyRecords) {
  transformMesh(mesh, matrix);
  for (const primitive of mesh.listPrimitives()) {
    // This version has no retained image textures. Dropping unused UV/tangent
    // streams avoids keeping seams that inhibit simplification.
    for (const semantic of primitive.listSemantics()) if (!['POSITION', 'NORMAL'].includes(semantic)) primitive.setAttribute(semantic, null);
    if (/headlight|taillight|trunk/.test(owner) && primitive.getMaterial() === sourceGlass) primitive.setMaterial(lampGlass);
    weldPrimitive(primitive);
    const interior = /dashboard|doorpanel|wood|gauges|radio|shifter|sunvisor|mirror_int|dash_panel/.test(owner);
    const lamp = /headlight|taillight/.test(owner);
    const paint = primitive.getMaterial().getName() === 'midsize_body';
    const normals = primitive.getAttribute('NORMAL')?.getArray();
    // Positional error alone produces visible shading dents on broad painted
    // panels. Include their normal field in the simplification error metric.
    const simplifier = paint && normals ? {
      simplify(indices,positions,stride,target,error,flags) {
        return MeshoptSimplifier.simplifyWithAttributes(indices,positions,stride,normals,3,[0.15,0.15,0.15],null,target,error,flags);
      },
    } : MeshoptSimplifier;
    if (simplifyEnabled) simplifyPrimitive(primitive, { simplifier, ratio: interior ? 0.12 : lamp ? 0.2 : 0.34, error: interior ? 0.005 : lamp ? 0.005 : paint ? 0.002 : 0.0016 });
  }
}

// Keep one mesh per material: transparent glazing remains a separate draw call,
// and the wheel prototype is shared by its four animated instances.
function mergedMesh(name, records) {
  const byMaterial = new Map();
  for (const { mesh } of records) for (const primitive of mesh.listPrimitives()) {
    const material = primitive.getMaterial();
    if (!byMaterial.has(material)) byMaterial.set(material, []);
    byMaterial.get(material).push(primitive);
  }
  const result = document.createMesh(name);
  for (const primitives of byMaterial.values()) result.addPrimitive(joinPrimitives(primitives));
  return result;
}
const bodyMesh = mergedMesh('Passat exterior and interior', bodyRecords);
body.setMesh(bodyMesh);

// The original contains a single unmounted tyre and two alternative wheel
// designs. Keep the multi-spoke alloy, resize it to the road tyre diameter,
// and share that complete wheel between all four pivots.
const tyreBounds = { min: [Infinity,Infinity,Infinity], max: [-Infinity,-Infinity,-Infinity] };
const tyreWorld = new Matrix4().fromArray(wheelRecords[0].matrix);
const tyrePoint = new Vector3();
for (const primitive of wheelRecords[0].mesh.listPrimitives()) {
  const positions = primitive.getAttribute('POSITION').getArray();
  for (let i=0;i<positions.length;i+=3) {
    tyrePoint.fromArray(positions,i).applyMatrix4(tyreWorld);
    for (let c=0;c<3;c++) { tyreBounds.min[c]=Math.min(tyreBounds.min[c],tyrePoint.getComponent(c));tyreBounds.max[c]=Math.max(tyreBounds.max[c],tyrePoint.getComponent(c)); }
  }
}
const wheelRadius = 0.325;
const wheelScale = wheelRadius / ((tyreBounds.max[1]-tyreBounds.min[1])/2);
const tyreCenter = tyreBounds.min.map((x,i)=>(x+tyreBounds.max[i])/2);
const wheelNormalization = new Matrix4().makeScale(0.235/(tyreBounds.max[0]-tyreBounds.min[0]), wheelScale, wheelScale)
  .multiply(new Matrix4().makeTranslation(...tyreCenter.map(x=>-x)));
const tyreMaterial = document.createMaterial('PassatTyre').setBaseColorFactor([0.009, 0.011, 0.013, 1]).setRoughnessFactor(0.92).setMetallicFactor(0).setDoubleSided(true);
const wheelMaterial = document.createMaterial('PassatAlloy').setBaseColorFactor([0.53, 0.56, 0.6, 1]).setRoughnessFactor(0.27).setMetallicFactor(0.75).setDoubleSided(true);
for (const { mesh, matrix, owner } of wheelRecords) {
  const wheelMatrix = wheelNormalization.clone();
  if (owner === 'wheelv4') wheelMatrix.multiply(new Matrix4().makeTranslation(0.045,0,0));
  transformMesh(mesh, wheelMatrix.multiply(new Matrix4().fromArray(matrix)).toArray());
  for (const primitive of mesh.listPrimitives()) {
    for (const semantic of primitive.listSemantics()) if (!['POSITION', 'NORMAL'].includes(semantic)) primitive.setAttribute(semantic, null);
    primitive.setMaterial(owner === 'wheelv2' ? tyreMaterial : wheelMaterial);
    weldPrimitive(primitive);
    if (simplifyEnabled) simplifyPrimitive(primitive, { simplifier: MeshoptSimplifier, ratio: owner === 'wheelv2' ? 0.1 : 0.2, error: 0.007 });
  }
}
const wheelMesh = mergedMesh('Passat complete wheel', wheelRecords);

// Bumper extremes determine the specified overall length. Ground is set by the
// road wheels; x/z origin is the vehicle's horizontal bounding-box centre.
const bodyPositions = bodyMesh.listPrimitives().map(p => p.getAttribute('POSITION').getArray());
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
for (const positions of bodyPositions) for (let i = 0; i < positions.length; i += 3) for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], positions[i+c]); max[c] = Math.max(max[c], positions[i+c]); }
const scale = 4.802 / (max[2] - min[2]);
const center = [(min[0]+max[0])/2, 0, (min[2]+max[2])/2];
let wheelMinY = Infinity;
for (const primitive of wheelMesh.listPrimitives()) {
  const positions = primitive.getAttribute('POSITION').getArray();
  for (let i=1;i<positions.length;i+=3) wheelMinY=Math.min(wheelMinY,positions[i]);
}
const floor = 0.328 + wheelMinY;
const normalize = new Matrix4().makeScale(scale, scale, scale).multiply(new Matrix4().makeTranslation(-center[0], -floor, -center[2]));
transformMesh(bodyMesh, normalize.toArray());
transformMesh(wheelMesh, new Matrix4().makeScale(scale,scale,scale).toArray());
const placements = [
  { name: 'WheelFR', x: -0.76, z: 1.281, front: true, mirrored: true },
  { name: 'WheelFL', x: 0.76, z: 1.281, front: true, mirrored: false },
  { name: 'WheelRR', x: -0.765, z: -1.417, front: false, mirrored: true },
  { name: 'WheelRL', x: 0.765, z: -1.417, front: false, mirrored: false },
];
for (const placement of placements) {
  const node = document.createNode(placement.name).setMesh(wheelMesh)
    .setTranslation([(placement.x-center[0])*scale,(0.328-floor)*scale,(placement.z-center[2])*scale])
    .setExtras({ wheel: true, front: placement.front });
  if (placement.mirrored) node.setRotation([0,1,0,0]);
  scene.addChild(node);
}
scene.setExtras({
  title: 'Volkswagen Passat CC facelift 2012',
  source: 'https://sketchfab.com/3d-models/volkswagen-passat-facelift-cc-2008-2016-0c91dd904d43473bb60f68be0137b0ca',
  author: 'Merc_TV', license: 'CC BY 4.0',
  modifications: 'Assembled panels; removed alternative parts; white paint; simplified meshes; mounted four animated wheel instances.',
  length: 4.802, wheelRadius: wheelRadius * scale,
});

sourceScene.dispose();
for (const node of originalNodes) node.dispose();
await document.transform(prune(), dedup(), join({keepMeshes:true}), weld(), prune());
const output = fileURLToPath(new URL(process.env.PASSAT_OUTPUT || '../../dist/assets/models/passat.glb', import.meta.url));
await io.write(output, document);
const uniqueTriangles = root.listMeshes().reduce((sum,mesh) => sum + mesh.listPrimitives().reduce((n,p) => n + p.getIndices().getCount()/3,0),0);
const renderedTriangles = root.listNodes().reduce((sum,node) => sum + (node.getMesh()?.listPrimitives().reduce((n,p) => n + p.getIndices().getCount()/3,0) || 0),0);
const metrics = { bytes: fs.statSync(output).size, uniqueTriangles, renderedTriangles, meshes: root.listMeshes().length, materials: root.listMaterials().length, nodes: root.listNodes().length, wheelRadius: wheelRadius * scale, scale, sourceBounds: { min, max }, wheelCenters: placements.map(p => ({ name:p.name, x:(p.x-center[0])*scale, y:(0.328-floor)*scale, z:(p.z-center[2])*scale })) };
fs.writeFileSync(new URL(simplifyEnabled ? './metrics.json' : './full-detail-metrics.json', import.meta.url), JSON.stringify(metrics,null,2));
console.log(JSON.stringify(metrics,null,2));
