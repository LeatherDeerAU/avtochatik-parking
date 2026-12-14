import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

// Exercise the actual browser loader in Node. The final model has no textures,
// so only file transport and ProgressEvent need local substitutes.
registerHooks({
  resolve(specifier,context,nextResolve) {
    if(specifier==='three')return {url:new URL('../../dist/assets/three.module.js',import.meta.url).href,shortCircuit:true};
    return nextResolve(specifier,context);
  },
});
const originalFetch=globalThis.fetch;
globalThis.fetch=async input=>{
  const url=typeof input==='string'?input:input.url;
  if(url.startsWith('file:')){
    const path=url.endsWith('/assets/models/passat.glb') ? fileURLToPath(new URL('./refined.glb',import.meta.url)) : fileURLToPath(url);
    const buffer=fs.readFileSync(path);
    return new Response(buffer,{headers:{'Content-Type':'model/gltf-binary','Content-Length':String(buffer.length)}});
  }
  return originalFetch(input);
};
globalThis.ProgressEvent=class ProgressEvent { constructor(type,values){this.type=type;Object.assign(this,values);} };

const THREE=await import('../../dist/assets/three.module.js');
const {loadPassat}=await import('../../dist/passat.js');
const car=await loadPassat();
assert.equal(car.wheels.length,4,'Four independently animated road wheels');
assert.equal(car.wheels.filter(w=>w.front).length,2,'Only the front axle steers');
assert.ok(car.headlights.length>0,'Headlights are exposed to the world controls');
assert.ok(car.brakeLights.length>0,'Brake lights are exposed to the world controls');
assert.ok(car.wheelRadius>.3 && car.wheelRadius<.35,'Wheel radius is in metres');
const box=new THREE.Box3().setFromObject(car.group),size=box.getSize(new THREE.Vector3());
assert.ok(Math.abs(size.z-4.802)<.00001,'Overall length is 4.802 m');
assert.ok(Math.abs(size.y-1.417)<.00001,'Overall height is 1.417 m');
assert.ok(Math.abs(box.min.y)<.00001,'Tyres rest on Y=0');
assert.ok(Math.abs((box.min.x+box.max.x)/2)<.00001,'X origin is centered');
assert.ok(Math.abs((box.min.z+box.max.z)/2)<.00001,'Z origin is centered');
const wheelCenters=[];
for(const wheel of car.wheels){
  assert.equal(wheel.spin.parent,wheel.pivot);
  assert.ok((wheel.front?1:-1)*wheel.pivot.position.z>0,'Front axle is +Z');
  const center=wheel.pivot.getWorldPosition(new THREE.Vector3());
  wheel.spin.rotation.x=.8;
  if(wheel.front)wheel.pivot.rotation.y=.3;
  car.group.updateMatrixWorld(true);
  assert.ok(center.distanceTo(wheel.pivot.getWorldPosition(new THREE.Vector3()))<.000001,'Animating a wheel keeps its axle fixed');
  wheelCenters.push({front:wheel.front,center:center.toArray()});
}
const geometries=new Set(),materials=new Set();let renderTriangles=0,drawCalls=0;
car.group.traverse(object=>{
  if(!object.isMesh)return;
  geometries.add(object.geometry);
  for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);
  renderTriangles+=(object.geometry.index?.count||object.geometry.attributes.position.count)/3;
  drawCalls++;
});
const paint=[...materials].find(m=>m.name==='midsize_body');
assert.ok(paint.isMeshPhysicalMaterial,'GLTFLoader reads the clearcoat extension');
assert.equal(paint.clearcoat,1);
const brakeLed=[...materials].filter(m=>m.userData.lightRole==='brake');
const tailLens=[...materials].filter(m=>m.userData.surfaceRole==='tailLens');
assert.equal(brakeLed.length,1,'Dedicated LED material is retained');
assert.equal(tailLens.length,1,'Dedicated lamp lens material is retained');
let vertexCount=0,maxNormalLengthError=0;
for(const geometry of geometries){
  const positions=geometry.attributes.position,normals=geometry.attributes.normal;
  for(let i=0;i<positions.count;i++){
    assert.ok(Number.isFinite(positions.getX(i)) && Number.isFinite(positions.getY(i)) && Number.isFinite(positions.getZ(i)));
    const length=Math.hypot(normals.getX(i),normals.getY(i),normals.getZ(i));
    assert.ok(Number.isFinite(length) && length>.99 && length<1.01,'Normals are finite and normalized');
    maxNormalLengthError=Math.max(maxNormalLengthError,Math.abs(length-1));
  }
  for(let i=0;i<geometry.index.count;i++)assert.ok(geometry.index.getX(i)<positions.count,'Triangle index is valid');
  vertexCount+=positions.count;
}
const report={length:size.z,width:size.x,height:size.y,ground:box.min.y,wheelRadius:car.wheelRadius,wheels:wheelCenters,headlightMaterials:car.headlights.map(m=>m.name),currentLoaderBrakeMaterials:car.brakeLights.map(m=>m.name),recommendedBrakeMaterials:brakeLed.map(m=>m.name),tailLensMaterials:tailLens.map(m=>m.name),paint:{type:paint.type,clearcoat:paint.clearcoat,clearcoatRoughness:paint.clearcoatRoughness,metalness:paint.metalness,roughness:paint.roughness},renderTriangles,drawCalls,uniqueGeometries:geometries.size,materials:materials.size,vertexCount,maxNormalLengthError};
fs.writeFileSync(new URL('./refined-verification.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
