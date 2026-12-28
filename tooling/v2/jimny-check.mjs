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

const {rigWheels}=await import('../../dist/fleet-cars.js');
const EPS=.0001;
for(const mini of [false,true]){
  const name=mini?'pajero-h58a':'jimny-jb74',radius=mini?.3305:.345;
  for(const [tier,dir] of ['models','lod','rain','lod'].entries()){
    const file=dir+'/'+name+(dir==='lod'?'-l'+tier:'')+'.glb';
    const data=readFileSync(new URL('../../dist/assets/'+file,import.meta.url));
    const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
    const group=new T.Group(),parts=[],calipers=[],lights=new Set();
    group.add(scene);
    let tris=0,rest=0;
    scene.traverse(o=>{
      if(o.userData.wheel)parts.push(o);
      if(o.userData.suspension)rest++;
      if(o.userData.caliperFor)calipers.push(o);
      if(o.isMesh){
        tris+=o.geometry.index.count/3;
        if(o.material.userData.lightRole)lights.add(o.material.userData.lightRole);
        if(['Color_F03','H58A White Pearl','H58A pearl cladding','Grained polymer','Obsidian roof'].includes(o.material.name))
          assert(o.geometry.attributes.uv);
      }
    });
    assert.equal(rest,1);assert.equal(calipers.length,4);
    assert.deepEqual(lights,new Set(['headlight','brake']));
    const wheels=rigWheels(group,scene,parts,calipers);
    const bounds=new T.Box3().setFromObject(group,true),size=bounds.getSize(new T.Vector3());
    assert.deepEqual(wheels.map(w=>w.corner),['FL','FR','RL','RR']);
    assert(Math.abs(size.z-(mini?3.395:3.625))<.001);
    if(!tier){
      assert(tris<120000&&tris>50000);
      assert(Math.abs(bounds.min.y)<EPS);
      assert(Math.abs(size.z-(mini?3.395:3.625))<EPS);
      assert(Math.abs(size.y-(mini?1.635:1.73))<.001);
    }
    const p=new T.Vector3(),axis=new T.Vector3();
    for(const w of wheels){
      const s=w.pivot.position.x>0?1:-1;
      const z=mini?(w.front?1.145:-1.135):(w.front?1.095:-1.155);
      const x=s*(mini?.635:w.front?.6975:.7025);
      const c=calipers.find(o=>o.userData.caliperFor===w.corner);
      assert.equal(c.parent,w.pivot);
      assert(w.pivot.position.distanceTo(new T.Vector3(x,radius,z))<1e-6);
      assert.equal(w.radius,radius);
      let peak=0,inner=Infinity,outer=-Infinity;
      w.spin.traverse(o=>{
        if(!o.isMesh||o.material.name!=='Tyre')return;
        for(let i=0;i<o.geometry.attributes.position.count;i++){
          p.fromBufferAttribute(o.geometry.attributes.position,i).applyMatrix4(o.matrixWorld);
          peak=Math.max(peak,Math.hypot(p.y-radius,p.z-z));
          inner=Math.min(inner,s*p.x);outer=Math.max(outer,s*p.x);
        }
      });
      assert(Math.abs(peak-radius)<.001);
      if(!mini && !tier){
        assert(Math.abs(outer-inner-.195)<EPS);
        assert(Math.abs(outer-(w.front?.795:.8))<EPS);
      }
      const q=c.quaternion.clone();
      for(const steer of [-.47,0,.47]){
        w.pivot.rotation.y=w.front?steer:0;w.spin.rotation.x+=1.063;
        group.updateMatrixWorld(true);
        assert(c.quaternion.angleTo(q)<1e-6);
        assert(w.spin.getWorldPosition(axis).distanceTo(w.pivot.position)<1e-6);
        assert(c.getWorldPosition(p).distanceTo(axis)<1e-6);
      }
    }
    console.log(file,tris,'tri',size.toArray().map(x=>x.toFixed(5)),'m');
  }
}
