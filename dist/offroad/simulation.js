import {stepTrail} from './drive.js';
import {sections,gateX} from './sections.js';
import {nearest,regionFor,clamp} from './ground.js';
import {recoverStep} from './recovery.js';
import {stepTime} from '../handling.js';

export const trailCar=i=>i===1||i===7;
export const trailName=i=>i===7?'Pajero Mini':'Jimny';
export const stopKeys=regionFor().stopKeys;
export function selectStop(i,route=1,zone=1){
  const {stops,sections,paths}=regionFor(zone);
  const [,x,z,r]=stops[i];
  const selected=zone===1&&i===3&&route===2?2:r??route;
  const path=sections[i-7]?.path??paths[selected];
  return {point:nearest(path,x,z),path,route:selected};
}
export function closestRoad({x,z},zone=1){
  const {paths}=regionFor(zone);
  // Recovery takes the player back to a normal track, not into a test pit.
  return paths.map(path=>({path,point:nearest(path,x,z)})).sort((a,b)=>a.point.distance-b.point.distance)[0];
}
function samplePath(path,d){
  if(d<0)return;
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1],dx=path[i][0]-x,dz=path[i][1]-z,len=Math.hypot(dx,dz);
    if(len>=d&&len>0)return {x:x+dx*d/len,z:z+dz*d/len,yaw:Math.atan2(dx,dz)};
    d-=len;
  }
}
export function trailGrid(ground,{point,path}){
  const result=[];
  const {sections}=regionFor(ground.zone);
  const trial=sections.find(s=>s.path===path);
  function offer(p){
    if(!p||ground.blocked(p.x,p.z,p.yaw))return;
    if(sections.some(s=>Math.abs(p.x-s.x)<4&&p.z<s.start-.2&&p.z>s.end-3))return;
    if(result.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<5.2))return;
    result.push(p);
  }
  // Prefer joining behind the first driver. Keep trail gates, deep peat
  // and diagonal ledges out of a spawn grid, even in a crowded session.
  if(trial){
    offer(point);
    // Both vehicles in a pair face the gates. Following the tangent of
    // the bend behind these starts aimed the rear driver at the anchor.
    offer({x:trial.x,z:trial.start+6.2,yaw:Math.PI});
    for(let d=point.along-12.4;d>=0;d-=6.2)offer(samplePath(path,d));
    // Queue along the approach road instead of spawning past the finish.
    const [x,z]=path[0];
    const parent=closestRoad({x,z});
    for(let i=0;i<42&&result.length<26;i++){
      const along=parent.point.along+(i%2?-1:1)*Math.ceil(i/2)*6.2;
      const p=samplePath(parent.path,along);
      if(!p||Math.hypot(p.x-trial.x,p.z-trial.start)>135)continue;
      if(along>parent.point.along)p.yaw+=Math.PI;
      offer(p);
    }
    return result;
  }
  for(let i=0;i<64&&result.length<26;i++){
    const p=i?samplePath(path,point.along+(i%2?-1:1)*Math.ceil(i/2)*6.2):point;
    offer(p);
  }
  return result;
}

/** @param {ReturnType<import('./environment.js').createEnvironment>|null} [world] */
export function trailTrack(ground,wet=true,world=null){
  return {
    ground,wet,world,
    step(s,input,wheels){
      if(Math.abs(s.speed)<.05&&input.fourHigh!==undefined){
        s.fourHigh=!!input.fourHigh;
        s.lowRange=s.fourHigh&&!!input.lowRange;
      }
      const x=s.x,z=s.z;
      const moisture=world?world.moisture:this.wet;
      const hit=stepTrail(s,s,input,ground,moisture,stepTime,!!world?.authority);
      recoverStep(s,input,ground,moisture>=.5);
      const along=((s.x-x)*Math.sin(s.yaw)+(s.z-z)*Math.cos(s.yaw))/stepTime;
      for(let i=0;i<wheels.length;i++){
        const w=wheels[i],slip=(w.front?s.frontSpin:s.rearSpin)*(s.reversing?-1:1);
        s.spins[i]+=(along+slip-s.yawRate*w.x)*stepTime/w.radius;
      }
      return hit;
    }
  };
}

// A clean attempt has to cross every pair of poles in order, going north.
// The record is deliberately local: reconnecting/teleporting clears the run.
export function attempt(){
  let last,active,gate=0,elapsed=0,winched=false;
  function reset(){active=null;last=null;gate=elapsed=0;winched=false;}
  function update(p,dt){
    if(last&&Math.hypot(last.x-p.x,last.z-p.z)>3)reset();
    if(active){
      elapsed+=dt;
      if(p.rope?.tension>.05)winched=true;
      if(Math.abs(p.x-active.x)>7||p.z<active.markers[gate]-3||p.z>active.start+3)reset();
    }
    const before=last;last={x:p.x,z:p.z};
    if(!before||p.z>=before.z)return;
    for(const s of sections){
      if(active&&active!==s)continue;
      const line=s.markers[gate];
      if(before.z<=line||p.z>line)continue;
      const x=before.x+(p.x-before.x)*clamp((before.z-line)/(before.z-p.z));
      if(Math.abs(x-gateX(s,line))>1.85)continue;
      active=s;
      if(++gate===s.markers.length){
        const result={id:s.id,elapsed,winched};
        reset();return result;
      }
    }
  }
  return {reset,update,get status(){return active&&{section:active,gate,elapsed,winched};}};
}
