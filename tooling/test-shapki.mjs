import assert from 'node:assert/strict';
import {createGround,paths,nearest,clamp} from '../dist/offroad/ground.js';
import {stepTrail,undercarriage} from '../dist/offroad/drive.js';
import {stepTime,resetMotion} from '../dist/handling.js';

const ground=createGround(),full={forward:1,right:0};
function run(x,z,mode,wet,seconds){
  const pose=nearest(paths[1],x,z);
  const prior={...pose},s={fourHigh:mode!=='2H',lowRange:mode==='4L'};
  resetMotion(s);
  for(let n=0;n<seconds/stepTime;n++)stepTrail(s,pose,full,ground,wet);
  return {speed:s.speed,spin:s.rearSpin,distance:Math.hypot(pose.x-prior.x,pose.z-prior.z)};
}
const bog=['2H','4H','4L'].map(mode=>run(676,751,mode,true,5));
console.table(bog);
assert.ok(bog[0].spin>2&&bog[1].distance<.1&&bog[2].distance>6);
assert.ok(run(676,751,'2H',false,5).distance>3);
assert.ok(run(424,1358,'4H',false,6).speed>run(424,1358,'4L',false,6).speed);
assert.ok(run(541,898,'4H',true,2).distance>run(541,898,'2H',true,2).distance);
assert.equal(ground.blocked(171,1400,0),'Глубокая вода');
assert.equal(ground.blocked(1440,350,0),'Край карты');
const trunk=ground.obstacles(17,29).find(o=>!o.rock);
assert.equal(ground.blocked(trunk.x,trunk.z,0),'Дерево');
const s={fourHigh:true},p=nearest(paths[1],547,928);
resetMotion(s);
for(let n=0;n<180;n++)stepTrail(s,p,full,ground,true);
assert.ok(s.speed>1);
for(let n=0;n<300;n++)stepTrail(s,p,{...full,brake:true},ground,true);
assert.equal(s.speed,0);
for(let n=0;n<140;n++)stepTrail(s,p,{forward:-1,right:.5},ground,true);
assert.ok(s.speed<0&&s.yawRate>0);
for(const [id,path] of paths.entries()){
  let length=0,probes=0,maxGrade=0;
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1],dx=path[i][0]-x,dz=path[i][1]-z;
    const d=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
    for(let k=0;k<d;k+=.64){
      const u=x+dx*k/d,v=z+dz*k/d;
      assert.equal(ground.blocked(u,v,yaw),'','blocked '+u+' '+v);
      const c=undercarriage(ground,u,v,yaw);
      assert.ok(c.wheels.every(w=>w.y>.15));
      maxGrade=Math.max(maxGrade,Math.abs(c.grade));probes++;
    }
    length+=d;
  }
  console.log('path',id,Math.round(length),'m',probes,'samples, max grade',maxGrade.toFixed(2));
  assert.ok(maxGrade<.55);
}

// Drive, steer and brake by feedback, traversing each path in one run.
// No pose correction or teleport. The route nodes are a look-ahead guide.
for(const [id,path] of paths.entries()){
  const s={fourHigh:true,lowRange:true};
  resetMotion(s);
  const p=nearest(path,...path[0]);
  let q=1,steps=0,stopped=0,travel=0;
  const length=i=>Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
  while(q<path.length&&steps<150000){
    const [a,b]=path[q-1],[u,v]=path[q],d=length(q);
    const along=((p.x-a)*(u-a)+(p.z-b)*(v-b))/d;
    if(along>=d-.3||Math.hypot(u-p.x,v-p.z)<1.2){q++;continue;}
    let i=q,r=along+3.1+Math.abs(s.speed)*.13;
    while(r>length(i)&&i<path.length-1){r-=length(i);i++;}
    const t=clamp(r/length(i)),[x,z]=path[i].map((k,j)=>k*t+path[i-1][j]*(1-t));
    const delta=Math.atan2(x-p.x,z-p.z)-p.yaw;
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    const input={right:-clamp(turn*1.88,-1,1),forward:+(s.speed<3.7-1.6*clamp(Math.abs(turn)*1.6))};
    const hit=stepTrail(s,p,input,ground,true);
    assert.equal(hit,'','path '+id+' hit '+hit+' at '+p.x+', '+p.z);
    travel+=s.speed*stepTime;steps++;
    stopped=s.speed<.14?stopped+1:0;
    assert.ok(stopped<420,'stuck at '+p.x+', '+p.z);
  }
  assert.equal(q,path.length);
  assert.ok(Math.hypot(p.x-path.at(-1)[0],p.z-path.at(-1)[1])<3);
  console.log('Finished',id,'in 4L, wet,',Math.round(travel),'m,',steps,'steps');
}
