// Capture the authored models in real practice scenes, using the lab camera.
import {launch,context,pageFor,go,target} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir=process.argv[2]||'outputs/coachwork/roads';
mkdirSync(dir,{recursive:true});
const browser=await launch();
try{
 const c=await context(browser,{viewport:{width:1728,height:1080},deviceScaleFactor:1});
 for(const scene of ['benois','shapki'])for(const name of ['jimny','pajero']){
  const p=await pageFor(c);await instrument(p);
  await go(p,target('B','place='+scene+'&car='+name+(scene==='shapki'?'&stop=ridge':'')));
  await p.waitForTimeout(1200);
  if(scene==='shapki'){
    await p.keyboard.down('w');
    await p.waitForFunction(()=>lab.selectedCar().group.position.z<623.6);
    await p.keyboard.up('w');
  }
  const info=await p.evaluate(({scene,name})=>{
    const {state,THREE:T}=lab;
    if(scene==='benois'){
      const g=lab.selectedCar().group;
      lab.stage({x:g.position.x,z:g.position.z,yaw:g.rotation.y});
    }
    state.photo=true;
    const car=lab.selectedCar(),g=car.group;
    const local=(x,y,z)=>new T.Vector3(x,y,z).applyAxisAngle(new T.Vector3(0,1,0),g.rotation.y).add(g.position);
    const eye=scene==='benois'?local(3.66,1.58,4.35):local(-4.52,1.48,2.95);
    if(scene==='shapki')eye.y=Math.max(lab.trail.ground.sample(eye.x,eye.z).y+.5,eye.y);
    lab.aim(eye.toArray(),local(0,.84,0).toArray(),30);
    if(scene==='shapki'){
      const offset=eye.clone().sub(g.position);
      lab.orient=()=>{
        lab.camera.position.copy(g.position).add(offset);
        lab.camera.lookAt(local(0,.84,0));
        lab.camera.near=2.58;lab.camera.fov=30;lab.camera.updateProjectionMatrix();lab.camera.updateMatrixWorld();
      };
    }
    return lab.info();
  },{scene,name});
  await p.waitForTimeout(scene==='shapki'?380:1450);
  const stat=await p.evaluate(()=>{
    let coat;
    const car=lab.selectedCar();
    car.modelParts[0].traverse(o=>{if(o.isMesh&&['Color_F03','H58A White Pearl'].includes(o.material.name))coat=o.material});
    return {mapped:!!coat?.aoMap&&!!coat.normalMap&&!!coat.metalnessMap&&!!coat.roughnessMap,
      ktx:!!coat?.aoMap?.isCompressedTexture,lights:[car.headlights.length,car.brakeLights.length],camera:lab.info().camera};
  });
  await p.addStyleTag({content:'body *:not(:has(#world canvas)):not(#world):not(#world canvas){visibility:hidden!important}'});
  await p.screenshot({path:dir+'/'+name+'-'+scene+'.png'});
  console.log(scene,info.model,stat,p.errors);
  writeFileSync(dir+'/'+name+'-'+scene+'.json',JSON.stringify({info,stat,errors:p.errors},null,2));
  assert(info.model.startsWith(name));assert(stat.mapped);assert.deepEqual(p.errors,[]);
  await p.close();
 }
}finally{await browser.close()}
