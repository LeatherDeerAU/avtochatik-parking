import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const [name='passat',source='B',...variants]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={source,views:[]};
try{
 const c=await context(browser),p=await pageFor(c);
 await instrument(p);
 if(source.endsWith('.glb'))await p.route('**/assets/models/passat-gt.glb*',r=>r.fulfill({path:resolve(source),contentType:'model/gltf-binary'}));
 await go(p,target(source==='A'?'A':'B','benois'));
 await p.waitForFunction(()=>document.getElementById('loading').hidden);
 await p.evaluate(()=>{
   lab.selectParticipant(2);lab.stage({x:606,z:299.6,yaw:1.35});
   lab.setEvening(false);lab.state.photo=true;
   lab.cars.forEach(c=>c.label.visible=false);
   document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
 });
 await p.waitForTimeout(1400);
 if(/^L[0123]$/.test(source)){
   const level=+source.at(-1);
   await p.evaluate(async level=>{
     const car=lab.selectedCar();
     await car.requestLevel(level);
     car.size=[22,1.71,.48,.097][level];
   },level);
   await p.waitForFunction(i=>lab.selectedCar().detail===i&&!lab.selectedCar().transition,level,{timeout:10000});
 }
 report.body=await p.evaluate(()=>{
   const {group}=lab.selectedCar(),meshes={};
   lab.body=[];
   group.traverse(o=>{
     if(!o.isMesh||!o.material.name)return;
     const m=o.material;
     lab.body.push([o,m,o.receiveShadow,o.visible]);
     meshes[m.name]=(meshes[m.name]||0)+(o.geometry.index?.count||o.geometry.attributes.position.count)/3;
   });
   return {meshes,info:lab.info()};
 });
 console.log(report.body.info.model,Object.entries(report.body.meshes).filter(d=>d[1]>2000));
 for(const mode of variants.length?variants:['normal','unshadowed','flat','normals']){
   await p.evaluate(mode=>{
     for(const [o,m,shadow,show] of lab.body){
       const T=lab.THREE;
       o.receiveShadow=mode==='unshadowed'?false:shadow;
       o.visible=show&&(mode!=='shell'||m.name==='midsize_body');
       if((mode==='flat'||mode==='shell')&&!m.transparent){
         const color=m.name==='midsize_body'?0xffffff:m.name==='paccat_blk'?0x22ff55:0xea4268;
         o.material=new T.MeshBasicMaterial({side:m.side,color});
       }else if(mode==='normals'&&!m.transparent)o.material=new T.MeshNormalMaterial({side:m.side});
       else o.material=m;
     }
     lab.dirty();
   },mode);
   for(const [key,x,y,z,fov] of [['side',-5.8,1.05,0,29],['rear',-4.9,1.33,-5.27,26],['front',4.4,1.12,4.52,30],['other',5.65,1.28,-.43,29]]){
     if(mode!=='normal'&&!['side','rear'].includes(key))continue;
     const info=await p.evaluate(({x,y,z,fov})=>{
       const {group:g}=lab.selectedCar(),l=g.position;
       const eye=new lab.THREE.Vector3(x,y,z).applyQuaternion(g.quaternion).add(l).toArray();
       const look=[l.x,l.y+.73,l.z];lab.aim(eye,look,fov);
       return {eye,look,fov};
     },{x,y,z,fov});
     await p.waitForTimeout(345);
     const file=key+'-'+mode+'.jpg';
     const length=(await p.screenshot({path:out+'/'+file,quality:96,scale:'css'})).length;
     const detail=await p.evaluate(()=>lab.selectedCar().detail);
     if(/^L[0123]$/.test(source))assert.equal(detail,+source.at(-1));
     report.views.push({file,info,length,detail});assert(length>20000);
   }
   report.errors=p.errors;save(out+'/log.json',report);
   assert.deepEqual(p.errors,[]);
 }
}finally{await browser.close()}
