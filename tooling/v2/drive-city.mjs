import {course,crosses,progress,previewInput} from '../../dist/courses.js';
import {quantize} from '../../dist/net/protocol.js';
import {garageLoop,circuit} from '../../dist/city/itinerary.js';
import {createMotion,advance} from '../../dist/net/motion.js';
import {track,spawns} from '../../server/campus.mjs';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pointInRing} from '../../dist/parking-layout.js';
import assert from 'node:assert/strict';
const folder=new URL('../../outputs/v2/runs/city/',import.meta.url);
mkdirSync(folder,{recursive:true});
const {asphalt}=JSON.parse(readFileSync(new URL('../../outputs/city/surfaces.json',import.meta.url)));
const polys=asphalt.map(p=>p.map(r=>{
  const xs=r.map(p=>p[0]),zs=r.map(p=>p[1]);
  return {r,x:Math.min(...xs),z:Math.min(...zs),X:Math.max(...xs),Z:Math.max(...zs)};
}));
const inside=([x,z],p)=>x>=p.x&&x<=p.X&&z>=p.z&&z<=p.Z&&pointInRing([x,z],p.r);
const paved=p=>polys.some(([a,...holes])=>inside(p,a)&&!holes.some(h=>inside(p,h)));
const summary=[];
for(const [name,route,count] of [['garden',circuit('garden'),8],['metal',circuit('metal'),8],['garage',garageLoop,2]]){
  const t=course(name,name,'',1,'orange',route,true),samples=[];
  for(let m=0;m<count;m++){
    const s=createMotion(m,name==='garage'?spawns[m]:t.at(0,-1.3));
    let index=0,d=0,maxDev=0,steps=0,driven=0,hits=0;const dirt=[],words=[];
    const row={name,model:m,total:+t.total.toFixed(2),gates:t.gates.length};
    while(steps++<120*240&&index<t.gates.length){
      const input=quantize(previewInput(t,d,s,s.yaw,s.speed));
      const prev={x:s.x,z:s.z};
      const collision=advance(s,input,track);
      if(collision){
        hits++;
        if(hits>=2){row.hit=[s.x,s.z,s.yaw,d].map(u=>+u.toFixed(2));break}
      }
      driven+=Math.hypot(s.x-prev.x,s.z-prev.z);
      if(!m)words.push([input.forward,input.right,input.brake?1:0]);
      if(crosses(t.gates[index],prev,s))index++;
      d=progress(t,index,s);
      const q=t.at(d);
      maxDev=Math.max(maxDev,Math.hypot(q.x-s.x,q.z-s.z));
      if(maxDev>7){row.out=[s.x,s.z,d].map(u=>+u.toFixed(2));break}
      if(!m&&steps%5===0){
        samples.push([steps,s.x,s.z,s.yaw,s.speed,d,index]);
        if(!paved([s.x,s.z]))dirt.push([+s.x.toFixed(1),+s.z.toFixed(1),+d.toFixed(1)]);
      }
    }
    Object.assign(row,{index,driven:+driven.toFixed(2),seconds:+(steps/120).toFixed(2),maxDev:+maxDev.toFixed(2),hits,unpaved:dirt.length,ok:index===t.gates.length&&hits===0});
    if(!m)writeFileSync(new URL(name+'.json',folder),JSON.stringify({route,samples,words,dirt}));
    summary.push(row);
    console.log(name,m,row.ok?'ok':'fail',index+'/'+t.gates.length,row.seconds,row.driven,row.maxDev,row.out||row.hit||'',dirt.length?['outside',dirt.length,dirt[0],dirt.at(-1)]:'');
  }
}
writeFileSync(new URL('trials.json',folder),JSON.stringify(summary,null,2));
assert(summary.every(r=>r.ok));
