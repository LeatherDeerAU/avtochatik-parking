import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {server} from './lab.mjs';
import {track} from '../../server/campus.mjs';

test('road guide membership is opt-in, reconnectable and can be dropped without moving the driver',{timeout:14000},async()=>{
  const lab=await server(),clients=[];
  globalThis.location=new URL(lab.url.replace('ws:','http:')+'?online=1');
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{hidden:false,
    createElement:()=>({style:{},remove(){}}),body:{append(){}}});
  const {Session}=await import('../../dist/net/session.js');
  const until=async fn=>{
    const limit=performance.now()+3600;
    while(!fn()){assert(performance.now()<limit,'timeout');await wait(15)}
  };
  const make=async launch=>{
    const session=new Session(0,track,()=>{session.failed=true},undefined,launch);
    clients.push(session);await until(()=>session.ready);return session;
  };
  try{
    const a=await make('garage'),free=await make(),b=await make('garage');
    await until(()=>a.convoy.size===2&&b.convoy.size===2);
    assert.deepEqual([...a.convoy],[a.id,b.id]);assert.equal(free.convoy.size,0);
    const id=b.id;
    b.detach();await until(()=>a.convoy.size===1);
    b.connect();await until(()=>b.ready&&a.convoy.size===2&&b.convoy.size===2);
    assert.equal(b.id,id);
    b.leaveConvoy();await until(()=>a.convoy.size===1&&b.convoy.size===0);
    assert(b.ready);assert.equal(b.id,id);assert(!b.launch);
    assert.equal(a.client.latest.count,3);assert.equal(free.convoy.size,0);
    assert(!clients.some(c=>c.failed));
  }finally{for(const session of clients)session.close();lab.child.kill()}
});

