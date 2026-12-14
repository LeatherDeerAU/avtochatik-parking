import {limitKmh} from './tasks.js';
import {carDescriptions} from '../vehicles.js?v=drive1';
import {createMotion,advance} from './motion.js?v=slide3';
import {courses,crosses} from '../courses.js?v=poly1';
import {STEP} from './protocol.js';

// Increment on incompatible changes to gates, collisions or physics.
export const RULES=3, COUNTDOWN=3000, BATCH=12, LIMIT=300000;
export function createTrial(course,model){
  const route=courses.find(t=>t.id===course);
  if(!route)throw Error('course');
  return {route,state:createMotion(model,route.at(0,-1.3)),ticks:0,nitro:2.5,
    boost:0,collided:false,fastJimny:false,splits:/** @type {number[]} */([]),done:false};
}
export function stepTrial(run,input,track){
  if(run.done)return;
  const s=run.state,before={x:s.x,z:s.z};
  const boost=input.nitro&&input.forward>.3&&!input.brake&&!input.handbrake&&s.speed>6&&run.nitro>0;
  run.boost+=((boost?1:0)-run.boost)*(1-Math.exp(-.012*STEP));
  if(boost){
    run.nitro=Math.max(0,run.nitro-STEP/1000);
    s.speed+=2.8*STEP/1000;
  }
  const hit=advance(s,input,track);
  if(hit)run.collided=true;
  if(carDescriptions[s.model].profile==='jimny'&&s.speed*3.6>=limitKmh)run.fastJimny=true;
  run.ticks++;
  if(crosses(run.route.gates[run.splits.length],before,s)){
    run.splits.push(run.ticks);
    run.nitro=Math.min(2.5,run.nitro+.14);
    run.done=run.splits.length===run.route.gates.length;
  }
  return hit;
}

export function packTrial(first,inputs){
  const d=new DataView(new ArrayBuffer(4+3*inputs.length));
  d.setUint32(0,first,true);
  inputs.forEach((s,i)=>{
    d.setInt8(4+i*3,Math.round(s.forward*127));
    d.setInt8(5+i*3,Math.round(s.right*127));
    d.setUint8(6+i*3,+s.brake|(+s.fourHigh<<1)|(+s.nitro<<2)|(+s.handbrake<<3));
  });
  return d.buffer;
}

export function readTrial(buffer,ticks){
  const d=new DataView(buffer);
  if(d.byteLength<7||d.byteLength>4+BATCH*3||(d.byteLength-4)%3||d.getUint32(0,true)!==ticks)
    throw Error('sequence');
  const inputs=[];
  for(let i=4;i<d.byteLength;i+=3){
    const forward=d.getInt8(i),right=d.getInt8(i+1),flags=d.getUint8(i+2);
    if(forward===-128||right===-128||flags>15)throw Error('control');
    inputs.push({forward:forward/127,right:right/127,brake:!!(flags&1),fourHigh:!!(flags&2),nitro:!!(flags&4),handbrake:!!(flags&8)});
  }
  return inputs;
}

export function timeText(ticks){
  const ms=Math.round(ticks*STEP);
  return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
}
export function gapText(ticks,reference){
  const ms=Math.round(ticks*STEP)-Math.round(reference*STEP);
  return (ms<0?'−':'+')+(Math.abs(ms)/1000).toFixed(3);
}

