import {VERSION} from '../../dist/net/protocol.js';
import {test,before,after} from 'node:test';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {connect,server,steer} from './lab.mjs';
import {WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {SLEEP,command,clockPacket,STOP} from '../../dist/net/protocol.js';

let lab;
before(async()=>{lab=await server();});
after(()=>lab?.child.kill());

async function until(fn,ms=2000){
  const end=performance.now()+ms;
  while(!fn()){
    assert(performance.now()<end,'timed out');
    await wait(10);
  }
}
async function leave(b){
  if(b.ws.readyState===WebSocket.CLOSED)return;
  b.ws.close(1000);
  await once(b.ws,'close');
}

test('two Swifts, loss, same-token resume and takeover, tab sleep and exit',async()=>{
  const a=await connect(lab.url), b=await connect(lab.url);
  assert.notEqual(a.id,b.id);
  assert.notEqual(a.frame.state.x,b.frame.state.x);
  await until(()=>a.frame.count===2);
  for(let i=0;i<16;i++){
    steer(a,1,.3);
    await wait(33);
  }
  await until(()=>b.frame.others[0]?.speed>1);
  const remote=b.frame.others[0];
  assert.equal(remote.id,a.id);
  assert(remote.steering<0 && remote.spins.every(x=>x>0));
  assert.equal(b.frame.state.speed,0);
  a.ws.send(Uint8Array.of(SLEEP));
  await until(()=>b.frame.others[0].speed===0);
  const stopped=b.frame.others[0];
  a.ws.terminate();
  await wait(280);
  assert.equal(b.frame.connected,1);
  assert.equal(b.frame.count,2);
  const c=await connect(lab.url,0,a.token);
  assert.equal(c.id,a.id);
  assert.equal(c.frame.count,2);
  assert(Math.abs(c.frame.state.z-stopped.z)<1e-5);
  const d=await connect(lab.url,0,a.token);
  assert.equal(d.id,c.id);
  await until(()=>c.ws.readyState===WebSocket.CLOSED);
  steer(d,-1);steer(d,-1);
  await until(()=>b.frame.others[0].speed<0);
  await leave(d);
  await until(()=>b.frame.count===1);
  await leave(b);
});

test('burst cannot buy physics time, abandoned input brakes, overload has bounded catchup',async()=>{
  const b=await connect(lab.url,5);
  const start=b.frame.tick;
  for(let i=0;i<9;i++)steer(b,1);
  await until(()=>b.frame.ack>=1);
  assert(b.frame.ack<=b.frame.tick-start);
  await until(()=>b.frame.state.speed>0);
  await until(()=>b.frame.state.speed===0);
  const before=b.frame.tick;
  lab.child.send('stall');
  await until(()=>b.frame.tick>before);
  const stats=await lab.stats();
  assert(stats.skipped>=3);
  assert(b.frame.tick-before<=5);
  await leave(b);
});

test('reject invalid model, token, oversize, reserved flags, sequence jump and excess rate',async()=>{
  for(const payload of [{v:VERSION-1,model:0,token:'a'.repeat(32)},{v:VERSION,model:9,token:'a'.repeat(32)},{v:VERSION,model:1,token:'x'},'0'.repeat(155)]){
    const ws=new WebSocket(lab.url);
    await once(ws,'open');
    ws.send(JSON.stringify(payload));
    const [code]=await once(ws,'close');
    assert([4002,1009].includes(code));
  }
  for(const invalid of ['flags','jump','flood','axis','json']){
    const b=await connect(lab.url);
    const packet=new Uint8Array(command(invalid==='jump'?77:1,Array(4).fill(STOP)));
    if(invalid==='flags')packet[7]=4;
    if(invalid==='axis')packet[5]=128;
    if(invalid==='flood')for(let i=0;i<65;i++)b.ws.send(clockPacket(i));
    else b.ws.send(invalid==='json'?'{"x":0}':packet);
    const [code]=await once(b.ws,'close');
    assert.equal(code,4002);
  }
});

test('no commands or pings eventually terminate the socket',{timeout:12000},async()=>{
  const b=await connect(lab.url);
  assert.equal((await once(b.ws,'close'))[0],1006);
});

for(const pause of [700,900])test(pause+' ms TCP backlog keeps the same id and position',async()=>{
  const b=await connect(lab.url);
  for(let i=0;i<10;i++){steer(b,1);await wait(33);}
  await wait(pause);
  const old=b.frame.state;
  const closed=once(b.ws,'close');
  for(let i=0;i<Math.round(pause*.03);i++)steer(b,1);
  if(pause===700){
    await until(()=>b.frame.state.speed>0);
    assert.equal(b.ws.readyState,WebSocket.OPEN);
    await leave(b);
    return;
  }
  assert.equal((await closed)[0],4008);
  const resumed=await connect(lab.url,0,b.token);
  assert.equal(resumed.id,b.id);
  assert(Math.hypot(resumed.frame.state.x-old.x,resumed.frame.state.z-old.z)<.1);
  await leave(resumed);
});
