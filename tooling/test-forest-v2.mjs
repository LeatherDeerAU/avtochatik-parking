import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bed,Ruts} from '../dist/offroad/ruts.js';
import {createEnvironment,readEnvironment,encodeEnvironment,maxEnvironment} from '../dist/offroad/environment.js';
import {createGround} from '../dist/offroad/ground.js';
import {createMotion,advance} from '../dist/net/motion.js';
import {trailTrack,selectStop} from '../dist/offroad/simulation.js';
import {createDebris,advanceDebris,contactDebris,support} from '../dist/offroad/debris.js';
import {repair,impact,FLAT,ROLLED} from '../dist/offroad/damage.js';
import {tyre} from '../dist/offroad/drive.js';
import {trailSnapshot,maxWorldPacket,readTrailSnapshot} from '../dist/offroad/wire.js';
import {Client} from '../dist/net/client.js';
import {Expedition} from '../server/expedition.ts';
import {screenLevel} from '../dist/net/detail.js';
import {command,readCommand,BLOCK} from '../dist/net/protocol.js';

const full={forward:1,right:0,fourHigh:true,lowRange:true};
const near={x:512,z:902,epoch:0},away={x:476,z:1509,epoch:1};
const sim=()=>{const live=createEnvironment(),ground=Object.assign(createGround(),{live});return {ground,live,track:trailTrack(ground,true,live)}};
const press=(ruts,x=512,z=887)=>{for(let i=0;i<100;i++)ruts.impress({x,z,bog:1},.4,1.5,2,1,1/120)};
const decode=(e,cursor,s=near)=>readEnvironment(encodeEnvironment(e,cursor,s).buffer,0);

test('projected vehicle hysteresis tolerates oscillation around all three thresholds',()=>{
  for(const [i,pixels] of [475,149,43].entries()){
    assert.equal(screenLevel(pixels*.98,i),i);
    assert.equal(screenLevel(pixels*1.04,i+1),i+1);
    assert.equal(screenLevel(pixels*.85,i),i+1);
    assert.equal(screenLevel(pixels*1.13,i+1),i);
  }
});
test('a rut is bounded, measurable and changes grip in opposite directions on peat and hardpan',()=>{
  const {live,ground}=sim();
  for(const z of [887,900]){
    const before=ground.sample(512,z);
    for(let i=0;i<20;i++)press(live.ruts,512,z);
    const after=ground.sample(512,z);
    assert(Math.abs(before.y-after.y-(z>895?.039:.14))<1e-6);
    const delta=tyre(after,true).friction-tyre(before,true).friction;
    assert(z>895?delta>0:delta<0);
  }
  const r=new Ruts();
  for(let i=0;i<20;i++)r.impress({x:512,z:902,bog:1},0,6,6,1,1/120);
  assert.equal(r.live.size,0);
  for(let i=0;i<10000;i++){
    r.impress({x:508.6+(i*37%55)/8,z:866.6+(i*23%335)/8,bog:1},.5,4,3,1,1/120);
    if(!(i%30))r.flush();
  }
  assert(r.live.size<=bed.limit&&r.history.length<=32);
  assert.equal(r.data.reduce((s,n)=>s+(n>0),0),r.live.size);
});
test('two observers, delayed update, area re-entry, missing delta, duplicate and stale revisions',()=>{
  const server=createEnvironment(),a=createEnvironment(),b=createEnvironment(),cursor={},other={};
  a.authority=b.authority=false;
  press(server.ruts);const first=decode(server,cursor);
  assert.equal(first.soil.mode,2);assert(a.apply(first));
  server.begin(false);press(server.ruts,513);
  const next=decode(server,cursor);
  assert.equal(next.soil.mode,1);assert(a.apply(next));assert(!a.apply(next));assert(!a.apply(first));
  assert(b.apply(decode(server,other)));assert.deepEqual(a.ruts.data,b.ruts.data);
  const far=decode(server,cursor,away);assert.equal(far.soil.keys.length,0);assert.equal(far.items.length,0);
  const returned=decode(server,cursor,{...near,epoch:2});assert.equal(returned.soil.mode,2);
  assert(a.apply(returned));
  for(let i=0;i<37;i++){press(server.ruts,510.5,881+i*.5);server.ruts.flush();server.begin(false)}
  const catchUp=decode(server,other);assert.equal(catchUp.soil.mode,2);b.apply(catchUp);
  assert.deepEqual(b.ruts.data,server.ruts.data);
  server.begin(false);press(server.ruts,514);decode(server,other);
  server.begin(false);press(server.ruts,514,889);
  assert.throws(()=>b.apply(decode(server,other)),/revision/);
  const bytes=encodeEnvironment(server,{},near);assert(bytes.byteLength<=maxEnvironment);
  assert.throws(()=>readEnvironment(bytes.buffer.slice(0,-1),0));
  bytes[0]=255;assert.throws(()=>readEnvironment(bytes.buffer,0));
  const cross=createEnvironment(2);cross.authority=false;assert(!cross.apply(next));
});
test('client prediction and command replay cannot excavate the track or move objects',()=>{
  const room=new Expedition(),driver=room.arrive('one',7,7),e=room.world;
  driver.state.z=891;driver.state.speed=2;
  const local=sim();local.live.authority=false;
  const client=new Client(local.track,()=>{}),cursor={};
  for(let i=1;i<=16;i++){
    e.begin(true);press(e.ruts,512,887);
    const frame=trailSnapshot(driver,[driver],i,i*50,0,undefined,encodeEnvironment(e,cursor,driver.state));
    assert(frame.byteLength<=maxWorldPacket);
    const data=readTrailSnapshot(frame,7);
    local.live.apply(data.environment);
    client.receive(data,i*50);client.step(40,full);
    assert.deepEqual(local.live.ruts.data,e.ruts.data);
    assert.equal(local.live.ruts.dirty.size,0);
    assert.deepEqual(local.live.objects.map(b=>b.z),e.objects.map(b=>b.z));
  }
  const active=e.ruts.live.size;
  room.leave('one',100);
  assert(active>0&&e.ruts.live.size===active);
  const again=room.arrive('one',7,7);
  assert.equal(again.id,driver.id);assert.equal(e.ruts.live.size,active);
  room.leave('one',100,true);
  assert.equal(e.ruts.live.size,0);assert.equal(e.ticks,0);
});
test('a log supports the axle, two pushes are bounded, distant bodies and sleeping bodies remain still',()=>{
  const list=createDebris(),b=list[0],x=b.x,z=b.z;
  assert(Math.abs(support(b,x,z)-2*b.r)<1e-10);
  const s={x,z:z+1.55,yaw:Math.PI,speed:5,model:7};
  for(let i=0;i<120;i++){
    for(const delta of [-.61,.61])contactDebris(list,{...s,x:x+delta},[],1/120,true);
    advanceDebris(list,1/120,true);
    for(const item of list)assert(Math.hypot(item.vx,item.vz)<=3.401);
  }
  assert(b.z<z-.1);
  for(let i=0;i<600;i++)advanceDebris(list,1/120,true);
  const pose=structuredClone(list);
  for(let i=0;i<120;i++)advanceDebris(list,1/120,true);
  assert.deepEqual(list,pose);
  b.vz=4;advanceDebris(list,1/120,false);
  assert.deepEqual(list,pose);
});
test('braked winch, late joiner and teleport preserve one server log and its identity',()=>{
  const room=new Expedition(),a=room.arrive('a',1,10);
  assert.equal(room.action(a,{trail:'hook',id:'b:1'}),undefined);
  assert.equal(a.state.rope?.body,1);
  for(let i=1;i<63;i++){
    a.enqueue(readCommand(new DataView(command(i,Array(BLOCK).fill({...full,forward:0,reel:true,brake:true}))),true));
    room.step(i*33);
  }
  assert(room.world.objects[0].z>963);const b=room.arrive('b',7,10);
  const bytes=trailSnapshot(b,[a,b],63,2100,1,undefined,encodeEnvironment(room.world,{},b.state));
  const frame=readTrailSnapshot(bytes,7);
  assert.equal(frame.others[0].rope.body,1);
  assert.equal(frame.environment.items.length,4);assert(frame.environment.items[0].z>963);
  room.action(a,{trail:'jump',stop:7,route:1});
  assert.equal(room.world.objects.length,4);assert(!a.state.rope);
});
test('shared moisture transition, cooling period and thresholded damage with recover',()=>{
  const room=new Expedition(),a=room.arrive('a',7,7);
  assert(!room.action(a,{trail:'weather',allow:false}));
  assert(room.action(a,{trail:'weather',allow:true}));
  for(let i=0;i<180;i++)room.step(i*33);
  assert.equal(room.world.moisture,.5);
  for(let i=0;i<180;i++)room.step((i+180)*33);
  assert.equal(room.world.moisture,0);
  const s=a.state;
  assert(!impact(s,3,'Дерево'));assert(impact(s,6,'Дерево'));
  assert(!impact(s,17,'Дерево'));
  for(let n=0;n<100;n++)advance(s,{...full,forward:0},room.track);
  impact(s,18,'Дерево');assert(s.damage&ROLLED);assert(s.damage&FLAT);
  const old=s.z;advance(s,full,room.track);assert.equal(old,s.z);
  assert(!room.action(a,{trail:'recover'}));assert.equal(s.damage,0);
  const m=createMotion(7,selectStop(7).point),normal=structuredClone(m);
  impact(m,12,'Валун');
  for(let i=0;i<159;i++){advance(m,full,room.track);advance(normal,full,room.track)}
  assert(m.speed<normal.speed);assert(m.yaw>normal.yaw);
  repair(m);assert(!m.damage);
});

test('4L keeps steady and pulsed throttle usable on the muddy approach to all five ridge gates',async()=>{
  const {attempt}=await import('../dist/offroad/simulation.js');
  const {readFileSync}=await import('node:fs');
  const inputs=JSON.parse(readFileSync(new URL('v2/inputs.json',import.meta.url))).ridge.commands;
  function drive(controller){
    const {live,track}=sim(),s=createMotion(1,selectStop(8).point),gates=attempt();
    let result,foot=0,drive=0;
    for(let i=0;i<2520&&!result;i++){
      const [forward,right=0,brake=0]=controller(i);
      live.begin(false);
      assert(!advance(s,{...full,forward,right,brake:!!brake},track));
      if(i>=180&&i<480){foot+=forward;drive+=s.pedal}
      result=gates.update(s,1/120);
    }
    assert.equal(result?.id,'ridge');
    return {duration:result.elapsed,mean:drive/foot};
  }
  const steady=drive(()=>[7/12]),taps=drive(i=>[Number(i%12<7)]),recorded=drive(i=>inputs[i]);
  assert(Math.abs(steady.duration-taps.duration)<.45);
  for(const sample of [steady,taps,recorded])assert(Math.abs(1-sample.mean)<.06);
});

