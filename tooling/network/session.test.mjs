import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {server,connect} from './lab.mjs';
import {track} from '../../server/campus.mjs';

// Exercise the actual browser session + real WS against the live Node server.
// Only visibility, key listener target and the optional overlay need a DOM shim.
test('visibilitychange brakes, reopens one stream, then falls back on outage',{timeout:15000},async()=>{
  const lab=await server();
  globalThis.location=new URL(lab.url.replace('ws:','http:')+'?online=1');
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{hidden:false,
    createElement:()=>({style:{},remove(){}}),body:{append(){}}});
  const {Session}=await import('../../dist/net/session.js');
  const observer=await connect(lab.url,0);
  let fallback=false;
  const session=new Session(0,track,()=>{fallback=true;});
  async function until(fn){
    const end=performance.now()+3000;
    while(!fn()){
      assert(performance.now()<end,'timed out');
      await wait(15);
    }
  }
  try{
    await until(()=>session.client?.state);
    const id=session.id;
    await until(()=>{
      session.frame({forward:1,right:0});
      return observer.frame.others[0]?.speed>1.3;
    });
    document.hidden=true;
    document.dispatchEvent(new Event('visibilitychange'));
    await until(()=>observer.frame.others[0].speed===0);
    const bytes=session.bytesOut;
    session.heartbeat();
    assert.equal(session.bytesOut,bytes);
    document.hidden=false;
    document.dispatchEvent(new Event('visibilitychange'));
    await until(()=>session.client?.state);
    assert.equal(id,session.id);
    assert.equal(session.client.latest.count,2);
    assert.equal(session.client.seq,0);
    assert.equal(session.client.state.speed,0);
    lab.child.kill();
    await until(()=>session.outage);
    session.outage-=15001;
    session.heartbeat();
    assert(fallback);
  }finally{
    session.close();
    observer.ws.terminate();
    lab.child.kill();
  }
});
