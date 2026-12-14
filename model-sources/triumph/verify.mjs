import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '../passat/node_modules/@gltf-transform/core/dist/index.js';
import { ALL_EXTENSIONS } from '../passat/node_modules/@gltf-transform/extensions/dist/index.js';
import { Matrix4, Vector3 } from '../../dist/assets/three.module.js';

const document = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(fileURLToPath(new URL('./candidate.glb', import.meta.url)));
const root = document.getRoot(), scene = root.getDefaultScene();
const wheels = root.listNodes().filter(node => node.getExtras().wheel);
assert.equal(wheels.length, 2);
assert.equal(wheels.filter(node => node.getExtras().front).length, 1);
assert.equal(scene.getExtras().wheelRadius, .30);
const materials = root.listMaterials();
assert.equal(materials.filter(material => material.getExtras().lightRole === 'headlight').length, 1);
assert.equal(materials.filter(material => material.getExtras().lightRole === 'brake').length, 1);
const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity], point = new Vector3();
let triangles = 0;
for (const node of root.listNodes()) {
  if (!node.getMesh()) continue;
  const world = new Matrix4().fromArray(node.getWorldMatrix());
  for (const primitive of node.getMesh().listPrimitives()) {
    const positions = primitive.getAttribute('POSITION').getArray(), indices = primitive.getIndices().getArray();
    triangles += indices.length / 3;
    for (const index of indices) {
      assert.ok(index < positions.length / 3);
      point.fromArray(positions,index*3).applyMatrix4(world);
      for (let c=0;c<3;c++) { min[c]=Math.min(min[c],point.getComponent(c));max[c]=Math.max(max[c],point.getComponent(c)); }
    }
  }
}
const length = max[2]-min[2], height = max[1]-min[1];
assert.ok(Math.abs(length-2.065)<.01);
assert.ok(height>1.05&&height<1.2);
assert.ok(min[1]>=0&&min[1]<.01);
const defects=[];
const front=wheels.find(node=>node.getExtras().front);
const frontWheelSectors=Array(12).fill(0);
for(const primitive of front.getMesh().listPrimitives()){
  const positions=primitive.getAttribute('POSITION').getArray(),indices=primitive.getIndices().getArray();
  for(let i=0;i<indices.length;i+=3){
    const center=[0,1,2].map(c=>(positions[indices[i]*3+c]+positions[indices[i+1]*3+c]+positions[indices[i+2]*3+c])/3);
    const radius=Math.hypot(center[1]-.3,center[2]-.75);
    if(Math.abs(center[0])>.15||radius<.18)continue;
    const angle=Math.atan2(center[1]-.3,center[2]-.75);
    const sector=Math.floor((angle+Math.PI)/(Math.PI*2)*12)%12;
    frontWheelSectors[sector]++;
  }
}
const missingSectors=frontWheelSectors.flatMap((count,index)=>count<10?[index]:[]);
if(missingSectors.length)defects.push(`Front wheel sectors are missing: ${missingSectors.join(', ')}`);
for(const side of [-1,1]){
  const node=root.listNodes().find(candidate=>candidate.getName()===`Triumph RS headlight ${side}`);
  const ys=[];
  for(const primitive of node.getMesh().listPrimitives()){
    const positions=primitive.getAttribute('POSITION').getArray();
    for(let i=1;i<positions.length;i+=3)ys.push(positions[i]);
  }
  const diameter=Math.max(...ys)-Math.min(...ys);
  if(diameter>.15)defects.push(`Headlight ${side} is too large: ${diameter.toFixed(3)} m`);
}
assert.deepEqual(defects,[]);
const report = {bytes:fs.statSync(new URL('./candidate.glb',import.meta.url)).size,triangles,length,height,ground:min[1],wheels:wheels.map(node=>node.getExtras()),frontWheelSectors,headlights:1,brakeLights:1};
fs.writeFileSync(new URL('./verification.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
