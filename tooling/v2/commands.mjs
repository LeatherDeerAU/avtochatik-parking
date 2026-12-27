// Reference inputs are generated once with A, independent of display FPS.
import {createMotion,advance} from '../../dist/net/motion.js';
import {targets,attach} from '../../dist/offroad/recovery.js';
import {quantize} from '../../dist/net/protocol.js';
import {createGround,nearest,clamp} from '../../dist/offroad/ground.js';
import {selectStop,trailTrack} from '../../dist/offroad/simulation.js';
import {courses,previewInput,wrap} from '../../dist/courses.js';
import {districtLoop} from '../../dist/feodosiyskaya.js';
import {writeFileSync} from 'node:fs';
const ground=createGround(),output={};
function aim(s,path,offset){
  const {along}=nearest(path,s.x,s.z);let d=along+offset;
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1],[u,v]=path[i],l=Math.hypot(u-x,v-z);
    if(l>.001&&(l>=d||i===path.length-1))return wrap(Math.atan2(x+(u-x)*d/l-s.x,z+(v-z)*d/l-s.z)-s.yaw);
    d-=l;
  }
  return 0;
}
for(const k of ['benois','feodo','peat','ridge','ford']){
  const n={peat:7,ridge:8,ford:9}[k],m=k==='ridge'?1:n?7:0;
  const t=courses[0],leg=n?selectStop(n):null;
  const p=n?leg.point:k==='benois'?t.at(0):nearest(districtLoop,...districtLoop[1]);
  const s=createMotion(m,p),track=n?trailTrack(ground,true):{blocked:()=>false};
  const commands=[],points=[];let d=0;
  for(let i=0;i<120*27;i++){
    let input;
    if(k==='benois'){
      let best=Infinity;
      for(let j=Math.max(0,d-2);j<Math.min(t.samples.length,d+12);j++){
        const q=t.samples[j],dist=Math.hypot(q.x-s.x,q.z-s.z);
        if(dist<best){best=dist;d=j}
      }
      input=previewInput(t,d,s,s.yaw,s.speed);
    }else{
      const err=aim(s,n?leg.path:districtLoop,n?3.5:10);
      const v=n?(k==='peat'?3.5:2.6):13;
      input={forward:s.speed<v?1:0,brake:s.speed>v+.7,right:clamp(-err*(n?1.67:2.65),-1,1)};
    }
    if(i===820&&k==='peat')s.rope=attach(targets(ground,s).find(t=>t.id==='p:1'));
    const a=quantize({reel:!!s.rope,...input,fourHigh:!!n,lowRange:!!n});
    commands.push([a.forward,a.right,+a.brake,+!!a.reel]);
    advance(s,a,track);
    if(!(i%120))points.push([s.x,s.z,s.speed]);
  }
  console.log(k,p,points.filter((_,i)=>!(i%5)).map(p=>p.map(Math.round)));
  output[k]={commands,start:n?null:p,points};
}
writeFileSync(new URL('inputs.json',import.meta.url),JSON.stringify(output));
