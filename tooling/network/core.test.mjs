import test from 'node:test';
import assert from 'node:assert/strict';
import {Room,GRACE} from '../../server/room.ts';
import {Client,Timeline} from '../../dist/net/client.js';
import {snapshot,readSnapshot,MAX_SNAPSHOT,readCommand,STEP} from '../../dist/net/protocol.js';
const track={blocked:()=>false};
const spots=Array.from({length:24},(_,i)=>({x:i*3,z:0,yaw:-2.8}));
test('20 distinct drivers, compact packets, full room and expiry',()=>{
  const r=new Room(track,spots);
  const all=spots.slice(0,20).map((_,i)=>r.join(String(i),i%7));
  assert(!r.join('full',1));
  for(const p of all){
    const frame=snapshot(p,all,0,0,0);
    assert.equal(frame.byteLength,MAX_SNAPSHOT);
    const others=readSnapshot(frame,p.state.model).others;
    assert.deepEqual(others.map(o=>o.id),all.filter(x=>x!==p).map(x=>x.id));
  }
  r.leave('0',0);
  r.step(GRACE-1);assert.equal(r.players.size,20);
  r.step(GRACE);assert.equal(r.players.size,19);
  assert(r.join('new',0).id>20);
});

test('interpolate continuous yaw, phase, steering, never rewind the clock on a delayed echo',()=>{
  const timeline=new Timeline();
  timeline.clock(0,80010,20);
  for(let i=0;i<6;i++)timeline.push({time:80000+i*50,others:[{id:2,x:i*2,z:0,yaw:3+i*.2,
    speed:40,lateral:0,yawRate:4,steering:i*.1,ax:0,ay:0,spins:[i*5]}]},i*50+10);
  timeline.delay=100;
  const [pose]=timeline.sample(225);
  assert.equal(pose.x,5);assert.equal(pose.spins[0],12.5);
  assert(Math.abs(pose.yaw-3.5)<1e-7);
  timeline.clock(225,80120,625);
  assert(timeline.sample(240)[0].x>=pose.x);
  assert.equal(timeline.sample(3000)[0].x,10);
});

test('ack replay includes sub-tick steering and preserves identical prediction',()=>{
  const r=new Room(track,spots),p=r.join('one',1);
  const c=new Client(track,buf=>p.enqueue(readCommand(new DataView(buf))));
  const receive=()=>c.receive(readSnapshot(snapshot(p,[p],r.tick,r.tick*STEP*4,0),1),r.tick*STEP*4);
  receive();
  for(let i=0;i<250;i++){
    c.step(STEP*4,{forward:1,right:Math.sin(i/50),fourHigh:true});
    r.step(i);
    receive();
  }
  assert(c.largest<1e-8);
  assert(c.state.fourHigh && c.state.speed>0);
});
