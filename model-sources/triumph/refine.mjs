import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '../passat/node_modules/@gltf-transform/core/dist/index.js';
import { ALL_EXTENSIONS } from '../passat/node_modules/@gltf-transform/extensions/dist/index.js';
import { dedup, prune, simplifyPrimitive, transformMesh, weld, weldPrimitive } from '../passat/node_modules/@gltf-transform/functions/dist/index.js';
import { MeshoptSimplifier } from '../passat/node_modules/meshoptimizer/meshopt_simplifier.js';
import { BoxGeometry, CylinderGeometry, Matrix4, TorusGeometry } from '../../dist/assets/three.module.js';

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const document = await io.read(fileURLToPath(new URL('./source.glb', import.meta.url)));
const root = document.getRoot();
const sourceScene = root.getDefaultScene();
const originalNodes = root.listNodes();
const meshNodes = originalNodes.filter(node => node.getMesh());
const retained = meshNodes.filter(node => root.listMeshes().indexOf(node.getMesh()) !== 6);
const scene = document.createScene('Triumph Street Triple 765 RS adaptation');
root.setDefaultScene(scene);

for (const node of retained) {
  transformMesh(node.getMesh(), node.getWorldMatrix());
  node.setTranslation([0,0,0]).setRotation([0,0,0,1]).setScale([1,1,1]);
  scene.addChild(node);
  for (const primitive of node.getMesh().listPrimitives()) weldPrimitive(primitive);
}

function bounds() {
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (const node of retained) for (const primitive of node.getMesh().listPrimitives()) {
    const positions = primitive.getAttribute('POSITION').getArray();
    for (let i=0;i<positions.length;i+=3) for (let c=0;c<3;c++) {
      min[c]=Math.min(min[c],positions[i+c]); max[c]=Math.max(max[c],positions[i+c]);
    }
  }
  return {min,max};
}
const before = bounds();
const scale = 2.065 / (before.max[2] - before.min[2]);
const center = [(before.min[0]+before.max[0])/2,before.min[1],(before.min[2]+before.max[2])/2];
const normalize = new Matrix4().makeScale(scale,scale,scale).multiply(new Matrix4().makeTranslation(-center[0],-center[1],-center[2]));
for (const node of retained) transformMesh(node.getMesh(),normalize.toArray());

const wheelMeshes = {
  front: document.createMesh('Triumph front wheel'),
  rear: document.createMesh('Triumph rear wheel'),
};
let oldLampTriangles = 0;
function subsetPrimitive(primitive, indices) {
  if (!indices.length) return null;
  const remap = new Map(), vertices = [];
  const remapped = indices.map(index => {
    if (!remap.has(index)) { remap.set(index, vertices.length); vertices.push(index); }
    return remap.get(index);
  });
  const result = document.createPrimitive().setMaterial(primitive.getMaterial());
  for (const semantic of primitive.listSemantics()) {
    const source = primitive.getAttribute(semantic), itemSize = source.getElementSize(), sourceArray = source.getArray();
    const values = new sourceArray.constructor(vertices.length * itemSize);
    vertices.forEach((sourceIndex, targetIndex) => {
      for (let component=0;component<itemSize;component++) values[targetIndex*itemSize+component]=source.getArray()[sourceIndex*itemSize+component];
    });
    result.setAttribute(semantic,document.createAccessor().setType(source.getType()).setArray(values));
  }
  result.setIndices(document.createAccessor().setType('SCALAR').setArray(new Uint32Array(remapped)));
  return result;
}
for (const node of retained) for (const primitive of [...node.getMesh().listPrimitives()]) {
  const positions = primitive.getAttribute('POSITION').getArray();
  const sourceIndices = primitive.getIndices()?.getArray() || Array.from({length:positions.length/3},(_,i)=>i);
  const parts = {body:[],front:[],rear:[]};
  for (let i=0;i<sourceIndices.length;i+=3) {
    const ids = [sourceIndices[i],sourceIndices[i+1],sourceIndices[i+2]];
    const center = [0,1,2].map(c=>(positions[ids[0]*3+c]+positions[ids[1]*3+c]+positions[ids[2]*3+c])/3);
    const [x,y,z] = center;
    const front = Math.hypot(y-.30,z-.75)<.315;
    const rear = Math.hypot(y-.32,z+.75)<.33;
    const oldLamp = z>.68 && y>.42 && y<.78 && Math.abs(x)<.23;
    if (oldLamp && !front && !rear) { oldLampTriangles++; continue; }
    if (front) parts.front.push(...ids);
    else if (rear) parts.rear.push(...ids);
    else parts.body.push(...ids);
  }
  node.getMesh().removePrimitive(primitive);
  const body = subsetPrimitive(primitive,parts.body);
  if (body) node.getMesh().addPrimitive(body);
  for (const axle of ['front','rear']) {
    const wheel = subsetPrimitive(primitive,parts[axle]);
    if (wheel) wheelMeshes[axle].addPrimitive(wheel);
  }
}
for (const [axle,mesh] of Object.entries(wheelMeshes)) {
  const front = axle==='front';
  scene.addChild(document.createNode(mesh.getName()).setMesh(mesh).setExtras({wheel:true,front,center:[0,front?.30:.32,front?.75:-.75]}));
}

const housingMaterial = document.createMaterial('TriumphHeadlightHousing').setBaseColorFactor([.018,.022,.024,1]).setRoughnessFactor(.32).setMetallicFactor(.62);
const lensMaterial = document.createMaterial('TriumphHeadlightLED').setBaseColorFactor([.82,.9,.93,1]).setRoughnessFactor(.16).setMetallicFactor(.08).setEmissiveFactor([.3,.34,.36]).setExtras({lightRole:'headlight'});
const ringMaterial = document.createMaterial('TriumphHeadlightRing').setBaseColorFactor([.58,.62,.64,1]).setRoughnessFactor(.24).setMetallicFactor(.82);
function addGeometry(mesh, geometry, material) {
  mesh.addPrimitive(document.createPrimitive()
    .setAttribute('POSITION',document.createAccessor().setType('VEC3').setArray(geometry.attributes.position.array))
    .setAttribute('NORMAL',document.createAccessor().setType('VEC3').setArray(geometry.attributes.normal.array))
    .setIndices(document.createAccessor().setType('SCALAR').setArray(geometry.index.array))
    .setMaterial(material));
  geometry.dispose();
}
for (const side of [-1,1]) {
  const x=side*.092,y=.62,z=.84;
  const housing=new CylinderGeometry(.068,.072,.07,32); housing.rotateX(Math.PI/2); housing.translate(x,y,z);
  const housingMesh=document.createMesh(`Triumph RS headlight ${side}`); addGeometry(housingMesh,housing,housingMaterial); scene.addChild(document.createNode(housingMesh.getName()).setMesh(housingMesh));
  const lens=new CylinderGeometry(.052,.052,.012,32); lens.rotateX(Math.PI/2); lens.translate(x,y,z+.041);
  const lensMesh=document.createMesh(`Triumph RS LED ${side}`); addGeometry(lensMesh,lens,lensMaterial); scene.addChild(document.createNode(lensMesh.getName()).setMesh(lensMesh));
  const ring=new TorusGeometry(.0605,.0055,8,32); ring.translate(x,y,z+.049);
  const ringMesh=document.createMesh(`Triumph RS headlight ring ${side}`); addGeometry(ringMesh,ring,ringMaterial); scene.addChild(document.createNode(ringMesh.getName()).setMesh(ringMesh));
}
const brakeMaterial = document.createMaterial('TriumphBrakeLED').setBaseColorFactor([.42,.005,.008,1]).setRoughnessFactor(.2).setEmissiveFactor([.25,.001,.002]).setExtras({lightRole:'brake'});
const brakeMesh = document.createMesh('Triumph rear brake LED');
addGeometry(brakeMesh,new BoxGeometry(.12,.035,.025),brakeMaterial);
const brakeNode = document.createNode(brakeMesh.getName()).setMesh(brakeMesh).setTranslation([0,.68,-.97]);
scene.addChild(brakeNode);
for (const material of root.listMaterials()) {
  material.setExtension('KHR_materials_unlit',null);
  if (!['TriumphHeadlightLED'].includes(material.getName())) material.setRoughnessFactor(.58).setMetallicFactor(.12);
}
for (const node of retained) for (const primitive of node.getMesh().listPrimitives()) simplifyPrimitive(primitive,{simplifier:MeshoptSimplifier,ratio:.3,error:.0015});
for (const mesh of Object.values(wheelMeshes)) for (const primitive of mesh.listPrimitives()) simplifyPrimitive(primitive,{simplifier:MeshoptSimplifier,ratio:.5,error:.001});
for (const node of meshNodes.filter(node=>!retained.includes(node))) node.dispose();
sourceScene.dispose();
scene.setExtras({title:'Triumph Street Triple 765 RS visual adaptation',source:'https://sketchfab.com/3d-models/2013-triumph-street-triple-675-fb5cf269c2da4049ba3b61e35a2ed723',author:'johnnokomis',license:'CC BY 4.0',length:2.065,scale,wheelRadius:.30,oldLampTriangles,modifications:'Ground removed; metric scale; independent wheel geometry; twin RS-style headlights; PBR materials.'});
await document.transform(prune(),dedup({keepNames:true}),weld(),prune());
const output=fileURLToPath(new URL('./candidate.glb',import.meta.url));
await io.write(output,document);
console.log(JSON.stringify({bytes:fs.statSync(output).size,scale,before,after:bounds(),meshes:root.listMeshes().length,nodes:root.listNodes().length},null,2));
