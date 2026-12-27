import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const [name='fleet-coats',modes='old live',...ids]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
 for(const mode of modes.split(' ')){
   const c=await context(browser,{viewport:{width:792,height:445},deviceScaleFactor:1.55}),p=await pageFor(c);
   await instrument(p);
   if(mode==='old')await p.route(/\/assets\/(rain|lod)\/(?!acer)[a-z0-9-]+\.glb(\?.*)?$/,r=>{
     const file=new URL(r.request().url()).pathname.split('/assets/')[1];
     return r.fulfill({path:resolve('tooling/fixtures/fleet-lod-v1',file),contentType:'model/gltf-binary'});
   });
   await go(p,target('B','benois'));
   await p.waitForFunction(()=>document.getElementById('loading').hidden);
   for(const model of ids.length?ids.map(Number):[7,1,2,4,5,6]){
     await p.evaluate(model=>{
       lab.state.photo=true;lab.selectParticipant(model);
       lab.stage({x:606,z:299.6,yaw:1.35});
       lab.setEvening(false);
       lab.cars.forEach(c=>c.label.visible=false);
       document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
     },model);
     await p.waitForTimeout(475);
     for(const level of (mode==='old'?[1,2]:[0,1,2,3])){
       const meta=await p.evaluate(async ({model,level})=>{
         const v=lab.selectedCar(),g=v.group;
         const eye=new lab.THREE.Vector3(-4.9,1.33,-5.27).applyQuaternion(g.quaternion).add(g.position).toArray();
         const look=g.position.clone();look.y+=[7,1].includes(model)?.88:.73;
         const fov=[7,1].includes(model)?22:26;
         lab.aim(eye,look.toArray(),fov);
         await v.requestLevel(level);
         v.size=[750,260,90,31][level]*2*7.3*Math.tan(fov*Math.PI/360)/innerHeight;
         return {model,eye,look:look.toArray(),fov,level};
       },{model,level});
       await p.waitForFunction(i=>lab.selectedCar().detail===i&&!lab.selectedCar().transition,level,{timeout:3700});
       await p.waitForTimeout(210);
       const file=mode+'-'+model+'-'+level+'.jpg';
       await p.screenshot({path:out+'/'+file,quality:96,scale:'css'});
       report.push({mode,model,level,file,meta,errors:p.errors});
       save(out+'/images.json',report);
       assert.deepEqual(p.errors,[]);
     }
     console.log(mode,model,report.length);
   }
   await c.close();
 }
}finally{await browser.close()}
