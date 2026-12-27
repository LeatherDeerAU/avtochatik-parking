import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {shootPairs} from './pair-covers.mjs';
import {trips} from '../../dist/route-book.js';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';

const dest='dist/assets/routes',args=process.argv.slice(2);
mkdirSync(dest,{recursive:true});
mkdirSync(root+'runs/guide/',{recursive:true});
const browser=await launch(),report=[];
const city={
  parking:[null,[-5.7,3.8,5.4],32],
  ferrum:[{x:131.33,z:-118.81,yaw:-3.06},[-3.4,1.04,5.9],28],
  benois:[{x:29,z:24,yaw:-Math.PI/2},[5.6,1.34,4],29,true],
  brick:[{x:229,z:-377,yaw:.059},[3.95,.99,-5.7],28],
  neva:[{x:-275.56,z:-490.29,yaw:-2.84},[-4.8,1.07,5.9],28,true],
  garden:[{x:254,z:432,yaw:.48},[-5.68,1.38,4.2],29],
  garage:[{x:55.25,z:-64.05,yaw:1.55},[4.95,1.54,5.25],28,true],
  metal:[{x:606,z:299.6,yaw:1.35},[-4.9,1.33,-5.27],26],
  standup:[{x:128.22,z:-158.75,yaw:-3.06},[5.7,.91,4],25,true],
  deploy:[{x:28,z:24,yaw:-Math.PI/2},[5.5,1.1,-4],26,true]
};
const woods={
 ridge:[{x:677,z:610,yaw:Math.PI},[-4.36,1.55,5.52],30],
 ford:[{x:477.63,z:1494,yaw:Math.PI},[3.93,1.24,5.28],30],
 peat:[{x:512,z:886.92,yaw:Math.PI},[2.05,2.24,5.39],30],
 timber:[{x:531,z:966.13,yaw:Math.PI},[4.34,1.51,5.12],31],
 trophy:[null,[-3.9,2.52,-6.27],29,true],
 small:[null,[3,2.9,-6.1],32],
 large:[null,[4.38,1.34,5.69],29],
 shore:[null,[-4.25,1.92,-5.4],34],
 coastline:[null,[4,2.62,-6.22],31],
 grove:[null,[5.2,1.53,4.86],30],
 northern:[null,[-4.72,1.66,4.83],28,true]
};
try{
 const c=await context(browser,{viewport:{width:864,height:324},deviceScaleFactor:1.5}),p=await pageFor(c);
 await instrument(p);
 await go(p,target('B','benois'));
 await p.waitForFunction(()=>document.getElementById('loading').hidden);
 for(const t of trips){
   if(t.pair||args.length&&!args.includes(t.key))continue;
   const [point,offset,fov,dusk=false]=(t.place?woods:city)[t.key];
   let spot=t.stop;
   if(t.key==='grove')spot='mud';
   if(t.key==='northern')spot='north';
   if(t.key==='coastline')spot='spit';
   await p.evaluate(async({place,spot,model,point,dusk})=>{
     if(lab.info().place!=='benois'||lab.state.driving)await lab.selectLocation('benois');
     lab.selectParticipant(model);
     if(place){
       await lab.selectLocation(place,true,spot);
       if(point)lab.trail.put(point);
       lab.freeze=15.3;
     }else{
       lab.stage(point);
     }
     lab.setEvening(dusk);
     lab.state.photo=true;
     lab.cars.forEach(c=>c.label.visible=false);
     document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
   },{place:t.place,spot,model:t.model,point,dusk});
   if(t.place)await p.waitForFunction(()=>{const t=lab.trail.load.stats();return !t.pending&&!t.flying&&!t.previews&&!t.completed});
   await p.waitForTimeout(510);
   const meta=await p.evaluate(({offset,fov,model})=>{
     const v=lab.selectedCar().group,p=v.position;
     const eye=new lab.THREE.Vector3(...offset).applyQuaternion(v.quaternion).add(p);
     const target=p.clone();target.y+=[1,7].includes(model)?.88:.73;
     const right=new lab.THREE.Vector3().subVectors(target,eye).cross(new lab.THREE.Vector3(0,1,0)).normalize();
     target.addScaledVector(right,-1.23);
     lab.aim(eye.toArray(),target.toArray(),fov);
     return {eye:eye.toArray(),target:target.toArray(),fov};
   },{offset,fov,model:t.model});
   await p.waitForTimeout(440);
   const bytes=(await p.screenshot({path:dest+'/'+t.key+'.jpg',quality:90,scale:'css'})).length;
   console.log(t.key,bytes);
   report.push({id:t.key,meta,bytes,info:await p.evaluate(()=>lab.info())});
   save(root+'runs/guide/covers.json',report);
   assert.deepEqual(p.errors,[]);
 }
 await c.close();
 const ids=['rescue','convoy'].filter(k=>!args.length||args.includes(k));
 if(ids.length)report.push(...await shootPairs(browser,{dest,ids}));
 save(root+'runs/guide/covers.json',report);
}finally{await browser.close()}
