// Check the actual indexed coachwork of every shipping detail level.
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1});
registerHooks({resolve(id,context,next){
  if(id==='three')return {url:new URL('../../dist/assets/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,context);
}});
const T=await import('three');
const {GLTFLoader}=await import('../../dist/assets/GLTFLoader.js');
const {MeshoptDecoder}=await import('../../dist/assets/meshopt_decoder.module.js');
const {cleanJimnyShell}=await import('../../dist/jimny-detail.js');
const {rigWheels}=await import('../../dist/fleet-cars.js');
for(const file of ['models/jimny-jb74','lod/jimny-jb74-l1','rain/jimny-jb74','lod/jimny-jb74-l3']){
  const data=readFileSync(new URL('../../dist/assets/'+file+'.glb',import.meta.url));
  const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  const group=new T.Group(),parts=[],calipers=[];
  group.add(scene);
  scene.traverse(o=>{
    if(o.userData.wheel)parts.push(o);
    if(o.userData.caliperFor)calipers.push(o);
  });
  const wheels=rigWheels(group,scene,parts,calipers);
  const position=new T.Vector3(),v=new T.Vector3();
  function count(){
    const total=[0,0,0,0];
    scene.traverse(o=>{
      if(!o.isMesh||o.material.name==='Satin graphite')return;
      const {index,attributes}=o.geometry;
      for(let j=0;j<index.count;j+=3){
        position.set(0,0,0);
        for(let k=0;k<3;k++)position.add(v.fromBufferAttribute(attributes.position,index.getX(j+k)));
        position.multiplyScalar(1/3).applyMatrix4(o.matrixWorld);
        wheels.forEach(({pivot:{position:c}},i)=>{
          const radius=Math.hypot(position.y-c.y,position.z-c.z);
          if(radius>.17&&radius<.255&&Math.abs(position.x-c.x)<.15)total[i]++;
        });
      }
    });
    return total;
  }
  const before=count();
  cleanJimnyShell(scene,wheels,file.startsWith('models/'));
  const after=count();
  console.log(file,before,'=>',after);
  assert.ok(before.every(n=>n>0));
  assert.deepEqual(after,[0,0,0,0]);
}
