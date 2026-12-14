import {test} from 'node:test';
import assert from 'node:assert/strict';
import {profiles,stepMotion,resetMotion} from '../../dist/handling.js';
import {command,quantize,readCommand,readSnapshot,snapshot} from '../../dist/net/protocol.js';
import {createMotion,advance} from '../../dist/net/motion.js';
import {createTrial,stepTrial,packTrial,readTrial} from '../../dist/net/trial.js';
import {carDescriptions as fleet} from '../../dist/vehicles.js';

const gas={forward:1,right:0},at={x:0,z:0,yaw:0},track={blocked:()=>false};
function slide(p,dir,catchIt=false,handbrake=true){
  const s={};resetMotion(s);
  for(let i=0;i<2400&&s.speed<60/3.6;i++)stepMotion(s,p,gas);
  assert(s.speed>=60/3.6);
  let peak=0,beta=0;
  for(let i=0;i<240;i++){
    const t=i/120;
    stepMotion(s,p,{forward:1,right:dir*(t<.50?1:catchIt&&t<.77?-1:0),handbrake:handbrake&&t>.09&&t<.38});
    beta=dir*Math.atan2(s.lateral,s.speed)*180/Math.PI;
    peak=Math.max(peak,beta);
  }
  return {peak,beta};
}
test('all cars break rear traction on X at 60 km/h, steer symmetrically and recover',()=>{
  for(const [name,p] of Object.entries(profiles)){
    const hand=slide(p,1),base=slide(p,1,false,false),catchIt=slide(p,1,true);
    assert.deepEqual(hand,slide(p,-1));
    if(p===profiles.bike){assert(hand.peak<10);continue;}
    assert(hand.peak>10&&hand.peak<48&&hand.peak>base.peak+4,name+JSON.stringify({hand,base}));
    assert(Math.abs(catchIt.beta)<6,name+' recovery '+catchIt.beta);
  }
  assert(slide(profiles.cayman,1).peak>slide(profiles.swift,1).peak+4);
});
test('full lock at 90 km/h, throttle on a straight, release and emergency override',()=>{
  for(const p of Object.values(profiles)){
    const s={};resetMotion(s);s.speed=25;
    for(let i=0;i<48;i++)stepMotion(s,p,{forward:0,right:1});
    if(p!==profiles.bike)assert(Math.abs(s.steering)>.14);
    resetMotion(s);s.speed=17;
    for(let i=0;i<36;i++)stepMotion(s,p,{...gas,handbrake:true});
    assert.equal(s.lateral,0);
    if(p!==profiles.bike)assert(s.rearSpin<-.95);
    for(let i=0;i<420;i++)stepMotion(s,p,{...gas,handbrake:true,brake:true});
    assert.equal(s.speed,0);assert.equal(s.handbrake,0);
  }
});
test('slide pressure survives snapshots, free drive packets and timed command batches',()=>{
  for(const model of fleet.keys()){
    const s=createMotion(model,at);s.speed=18;
    const trial=createTrial('ferrum',model);
    Object.assign(trial.state,s,{spins:[...s.spins]});
    let replay=structuredClone(s);
    for(let seq=0;seq<60;seq++){
      const cmd=quantize({forward:1,right:seq<16?1:seq<23?-1:0,handbrake:seq>=3&&seq<13});
      const block=Array(4).fill(cmd);
      const net=readCommand(new DataView(command(seq,block))).steps;
      const batch=readTrial(packTrial(seq*4,block),seq*4);
      for(let i=0;i<4;i++){
        advance(s,block[i],track);advance(replay,net[i],track);stepTrial(trial,batch[i],track);
      }
      const bytes=state=>{const p={state,id:1,queue:[],started:true,ack:seq};return snapshot(p,[p],seq,0,0);};
      assert.deepEqual(bytes(s),bytes(replay));assert.deepEqual(bytes(s),bytes(trial.state));
      replay=readSnapshot(bytes(s),model).state;
    }
  }
});
