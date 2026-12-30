// Check the actual indexed coachwork of every shipping detail level.
import {readFileSync} from 'node:fs';
import {PNG} from 'pngjs';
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
// Probe the rear quarter in vehicle coordinates. The UV islands can move
// between exports. Open paint next to the lid and arch should stay bright,
// but a white (disabled) AO map must fail the contact check too.
function checkQuarterShade(scene,mini){
  const model=mini?'pajero-h58a':'jimny-jb74';
  const img=PNG.sync.read(readFileSync(new URL('../../dist/assets/surface/'+model+'-orm.png',import.meta.url)));
  const paint=[];
  scene.updateMatrixWorld(true);
  scene.traverse(o=>{if(o.isMesh&&o.material.name===(mini?'H58A White Pearl':'Color_F03'))paint.push(o)});
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(1,0,0),0,.45);
  function visibility(z,y){
    ray.ray.origin.set(-1,y,z);
    const hit=ray.intersectObjects(paint,false)[0];
    assert(hit?.uv,'Missing panel at '+[z,y]);
    const x=Math.floor(hit.uv.x*img.width),row=Math.floor(hit.uv.y*img.height);
    return img.data[4*(row*img.width+x)];
  }
  if(mini){
    for(const z of [-1.25,-1.12,-.913,-.895,-.86,-.72,-.63]){
      for(const y of [.86,.875,.92,.959,.99,1.016]){
        assert(visibility(z,y)>198,'Dark H58A quarter panel at '+[z,y]);
      }
    }
    for(const z of [-1.092,-1.02,-.94]){
      assert(visibility(z,.92)-visibility(z,.898)>55,'Lost H58A filler lid contact');
    }
    assert(visibility(-.414,.898)-visibility(-.414,.936)>70,'Lost H58A handle contact');
    return;
  }
  for(const z of [-1.435,-1.41,-.90,-.88,-.865]){
    for(const y of [.94,.96,.98,.99]){
      assert(visibility(z,y)>198,'Dark AO streak on rear quarter at '+[z,y]);
    }
  }
  assert(visibility(-.865,.98)-visibility(-.846,.98)>35,'Lost filler lid contact');
  assert(visibility(-1.25,.98)-visibility(-1.25,.93)>24,'Lost fender contact');
}

const EPS=.0001;
for(const mini of [false,true]){
  const name=mini?'pajero-h58a':'jimny-jb74',radius=mini?.3305:.345;
  for(const [tier,dir] of ['models','lod','rain','lod'].entries()){
    const file=dir+'/'+name+(dir==='lod'?'-l'+tier:'')+'.glb';
    const data=readFileSync(new URL('../../dist/assets/'+file,import.meta.url));
    const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
    if(tier===0)checkQuarterShade(scene,mini);
    const group=new T.Group(),parts=[],calipers=[],lights=new Set();
    group.add(scene);
    let tris=0,rest=0;
    const pearl=new Set();
    scene.traverse(o=>{
      if(o.userData.wheel)parts.push(o);
      if(o.userData.suspension)rest++;
      if(o.userData.caliperFor)calipers.push(o);
      if(o.isMesh){
        tris+=o.geometry.index.count/3;
        if(o.material.userData.lightRole)lights.add(o.material.userData.lightRole);
        const m=o.material;
        if(!mini&&['Solar glass','Privacy glass'].includes(m.name)){
          assert.equal(m.metalness,0,'Dielectric windows required on '+file);
          assert(m.roughness>=.02&&m.roughness<=.05&&m.transparent&&m.side===T.FrontSide);
        }
        if(['Tyre','Rear spare','Optical polycarbonate','Ruby cover'].includes(m.name)){
          const {position,uv}=o.geometry.attributes;
          assert.equal(uv?.count,position.count,'Detail UV count for '+m.name+' in '+file);
          assert(uv.array.every(Number.isFinite));
          if(m.name==='Tyre'){
            const box=new T.Box2().setFromPoints(Array.from({length:uv.count},(_,i)=>
              new T.Vector2(uv.getX(i),uv.getY(i))));
            assert(box.min.x<.11&&box.min.y<.11&&box.max.x>.89&&box.max.y>.89,'Missing sidewall at '+file);
          }
        }
        if(mini&&!tier&&['H58A White Pearl','H58A pearl cladding'].includes(o.material.name)){
          const m=o.material;
          assert(m.isMeshPhysicalMaterial && m.metalness>=.08 && m.metalness<=.15,m.name);
          assert.equal(m.clearcoat,1);
          assert(m.clearcoatRoughness>=.04 && m.clearcoatRoughness<=.06,m.name);
          pearl.add(m.name);
        }
        if(['Color_F03','H58A White Pearl','H58A pearl cladding','Grained polymer','Obsidian roof'].includes(o.material.name))
          assert(o.geometry.attributes.uv);
      }
    });
    if(mini&&!tier)assert.equal(pearl.size,2);
    assert.equal(rest,1);assert.equal(calipers.length,4);
    assert.deepEqual(lights,new Set(['headlight','brake']));
    const wheels=rigWheels(group,scene,parts,calipers);
    const bounds=new T.Box3().setFromObject(group,true),size=bounds.getSize(new T.Vector3());
    assert.deepEqual(wheels.map(w=>w.corner),['FL','FR','RL','RR']);
    // H58A is 3.395 m over the plate faces plus 109 mm for the hard case.
    if(mini){
      assert(Math.abs(bounds.max.z-1.6975)<.001);
      assert(Math.abs(bounds.min.z+1.8065)<.001);
    }
    assert(Math.abs(size.z-(mini?3.504:3.625))<.001);
    if(!tier){
      assert(tris<120000&&tris>50000);
      assert(Math.abs(bounds.min.y)<EPS);
      assert(Math.abs(size.z-(mini?3.504:3.625))<EPS);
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
      if(mini&&!tier)assert(Math.abs(outer-inner-.175)<EPS);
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
