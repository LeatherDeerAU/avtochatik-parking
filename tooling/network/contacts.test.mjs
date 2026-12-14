import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveCars,overlap} from '../../server/contacts.ts';
import {Room} from '../../server/room.ts';
import {createMotion} from '../../dist/net/motion.js';
import {carDescriptions as fleet} from '../../dist/vehicles.js';
import {vehicleHits} from '../../dist/footprint-collision.js';
import {quantize,STOP} from '../../dist/net/protocol.js';
import {trialLab} from './trial-lab.mjs';
import {park,until} from './group-lab.mjs';

const road={blocked:()=>false};
const at=(z,yaw=0,x=0)=>({x,z,yaw});
test('all pairs meet at speed without crossing or receiving repeated impacts',()=>{
  for(const i of fleet.keys())for(const j of fleet.keys()){
    const room=new Room(road,[at(0),at(10,Math.PI)]);
    const a=room.join('a',i),b=room.join('b',j);
    a.state.speed=24;b.state.speed=21;
    const hits=[];
    room.onImpact=(a,b,speed)=>hits.push(speed);
    for(let seq=1;seq<=14;seq++){
      for(const p of [a,b])p.enqueue({seq,steps:Array(4).fill(quantize({right:0,forward:0}))});
      room.step(seq*1000/30);
      assert(a.state.z<b.state.z);
      assert(!overlap(a.state,i,b.state),i+' vs '+j);
    }
    assert.equal(hits.length,1);assert(hits[0]>35);
    assert(a.state.speed+b.state.speed<14);
  }
});
test('glancing contact keeps tangential velocity, wall prevents pushing another player through it',()=>{
  const a=createMotion(0,at(0)),b=createMotion(0,at(0,0,1.74));
  a.speed=12;a.lateral=3;
  assert(resolveCars(a,b,road)>2.7);
  assert(a.speed>11&&!overlap(a,0,b));
  const lead=createMotion(0,at(3.88)),rear=createMotion(0,at(.08));
  const wall={blocked:(p,r)=>p.z+r>5.83};
  rear.speed=17;
  assert(resolveCars(rear,lead,wall)>16);
  assert(!vehicleHits(lead,0,fleet[0],wall.blocked));
  assert(!overlap(lead,0,rear));
  assert(rear.speed<1);
});
test('a hard static impact stops once and reports pre-contact speed for feedback',()=>{
  const room=new Room({blocked:(p,r)=>p.z+r>5},[at(0)]);
  const p=room.join('a',0);
  const hits=[];
  room.onImpact=(a,b,speed)=>hits.push([a.id,b,speed]);
  p.state.speed=15;
  for(let seq=1;seq<=18;seq++){
    p.enqueue({seq,steps:Array(4).fill(quantize({right:0,forward:1}))});
    room.step(seq*1000/30);
  }
  assert.equal(hits.length,1);
  assert.equal(hits[0][0],p.id);assert.equal(hits[0][1],undefined);
  assert(hits[0][2]>14&&p.state.speed<.1&&p.state.z<3.1);
});
test('sleeping connections are not invisible roadblocks',()=>{
  const room=new Room(road,[at(0),at(5)]);
  const a=room.join('a',0),b=room.join('b',0);
  b.resetStream(true);a.state.speed=19;
  for(let seq=1;seq<21;seq++){
    a.enqueue({seq,steps:Array(4).fill(quantize({right:0,forward:1}))});
    room.step(seq*1000/30);
  }
  assert(a.state.z>b.state.z+4);
});
test('two actual club sockets both see the same rear-end impact on the Neva grid',{timeout:12000},async t=>{
  const lab=await trialLab();t.after(()=>lab.child.kill());
  const owner=await lab.post('claim',null,{code:lab.host,name:'Тест 01'});
  const guest=await lab.post('claim',null,{name:'Тест 02',code:(await lab.post('create',owner,{},201)).code});
  const a=await park(lab,owner,0,'neva'),b=await park(lab,guest,0,'neva');
  a.input={forward:1,right:0};b.input=STOP;
  await until(()=>a.contact&&b.contact);
  assert.deepEqual(a.contact,b.contact);
  assert.equal(a.contact.a,a.id);assert.equal(a.contact.b,b.id);
  assert(Number.isFinite(a.contact.yaw));
  assert(a.contact.speed>1.6);
  a.input=STOP;
  await until(()=>a.frame.state.speed===0&&b.frame.state.speed===0);
  assert(!overlap(a.frame.state,0,b.frame.state));
  assert(a.frame.state.z<b.frame.state.z);
  a.ws.close(1000);b.ws.close(1000);
});
