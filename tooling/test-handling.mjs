import assert from 'node:assert/strict';
import {profiles,stepTime,stepMotion,resetMotion,driveLayout,wheelAngle} from '../dist/handling.js';
import {carDescriptions} from '../dist/vehicles.js';

function start(speed=0) {
  const s={};
  resetMotion(s);
  s.speed=speed;
  return s;
}
function advance(s,p,seconds,forward=0,right=0,brake=false) {
  for(let i=0;i<Math.round(seconds/stepTime);i++) stepMotion(s,p,{forward,right,brake});
}

const summary=[];
for (const car of carDescriptions) {
  const p=profiles[car.profile];
  assert.ok(p);
  const run=start();
  let time=0;
  while(run.speed<100/3.6 && time<25){
    stepMotion(run,p,{forward:1,right:0});
    time+=stepTime;
  }
  assert.ok(time<25);
  assert.ok(run.gear>1);
  assert.equal(run.lateral,0);
  assert.equal(run.yawRate,0);
  assert.ok(run.rpm<=p.limit);
  const braking=start(50/3.6);
  let length=0;
  for(let i=0;i<480 && braking.speed>0;i++){
    length+=braking.speed*stepTime;
    stepMotion(braking,p,{forward:0,right:0,brake:true});
  }
  assert.equal(braking.speed,0);
  assert.ok(length>9 && length<16);
  const coast=start(50/3.6);
  advance(coast,p,1);
  assert.ok(coast.speed*3.6>44 && coast.speed*3.6<50);
  const reverse=start(3);
  while (reverse.speed>0)stepMotion(reverse,p,{forward:-1,right:0});
  assert.equal(reverse.speed,0);
  advance(reverse,p,.15,-1);
  assert.ok(!reverse.reversing);
  advance(reverse,p,3,-1,1);
  assert.ok(reverse.speed<0 && reverse.speed>=-4.7);
  assert.ok(reverse.yawRate>0);
  if(car.motorcycle)assert.ok(reverse.speed>=-1.45);
  advance(reverse,p,1,0,0,true);
  assert.ok(Math.abs(reverse.speed)<.001);
  const left=start(40/3.6), right=start(40/3.6);
  advance(left,p,1,1,-1);
  advance(right,p,1,1,1);
  assert.ok(left.yawRate>0 && Math.abs(left.yawRate+right.yawRate)<1e-8);
  assert.ok(Math.abs(left.lateral+right.lateral)<1e-8);
  for (let i=0;i<1200;i++)stepMotion(left,p,{forward:1,right:Math.sign(Math.sin(i/90))});
  assert.ok(Object.values(left).every(v=>typeof v!=='number'||Number.isFinite(v)));
  resetMotion(left);
  for(const key of ['speed','lateral','yawRate','steering','shift','brake','elapsed'])assert.equal(left[key],0);
  summary.push({model:car.name,drive:p.layout,secondsTo100:+time.toFixed(2),stop50m:+length.toFixed(1),coastKmh:+(coast.speed*3.6).toFixed(1)});
}
console.table(summary);
function turn(p) {
  const s=start(40/3.6);
  let peak=0;
  for(let i=0;i<120;i++){
    stepMotion(s,p,{forward:1,right:1});
    peak=Math.max(peak,Math.abs(Math.atan2(s.lateral,s.speed)));
  }
  return peak*180/Math.PI;
}
const swift=turn(profiles.swift);
const cayman=turn(profiles.cayman);
assert.ok(cayman>swift+4 && cayman<18);
console.log('Peak body slip at 40 km/h entry (°)',{swift,cayman});
const same={...profiles.cayman,layout:'FWD'};
assert.ok(turn(same)<cayman-3,'Drive split must affect handling even with identical power and dimensions');
const two=start(7),four=start(7);
four.fourHigh=true;
assert.equal(driveLayout(profiles.jimny,two),'2H');
assert.equal(driveLayout(profiles.jimny,four),'4H');
for(const s of [two,four])advance(s,profiles.jimny,.8,1,1);
assert.ok(Math.abs(two.yawRate-four.yawRate)>.02);
assert.ok(wheelAngle(.4,2.45,.75)>wheelAngle(.4,2.45,-.75));
console.log('Passed handling checks for all vehicles');
