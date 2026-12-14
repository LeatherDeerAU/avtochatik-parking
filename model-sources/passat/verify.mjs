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
    const buffer=fs.readFileSync(fileURLToPath(url));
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
const report={length:size.z,width:size.x,height:size.y,ground:box.min.y,wheelRadius:car.wheelRadius,wheels:wheelCenters,headlightMaterials:car.headlights.map(m=>m.name),brakeLightMaterials:car.brakeLights.map(m=>m.name),renderTriangles,drawCalls,uniqueGeometries:geometries.size,materials:materials.size};
fs.writeFileSync(new URL('./verification.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
