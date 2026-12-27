// Two independent visible Chromium windows. No screenshot or profiler in
// this pass. Drive and assist with keyboard events. Sample frame intervals
// on both clients without changing either game clock or positions.
import {launch,context,pageFor,go,target,root,save,metadata,describe} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync,readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='pair-bench',versions='ABABAB']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const browser=await launch({headless:false}),summary=[];
const ready=(p,f,timeout=14000)=>p.waitForFunction(f,null,{timeout});
async function open(v,index,contexts){
  const c=await context(browser,{viewport:{width:650,height:576},deviceScaleFactor:1.6});
  contexts.push(c);
  const p=await pageFor(c),cdp=await c.newCDPSession(p);
  await instrument(p);
  const {windowId}=await cdp.send('Browser.getWindowForTarget');
  await cdp.send('Browser.setWindowBounds',{windowId,bounds:{left:650*index,top:25,width:650,height:675}});
  const {bounds}=await cdp.send('Browser.getWindowBounds',{windowId});
  await cdp.detach();
  const game=v==='B'&&process.env.PAIR_ARCHIVE==='1'?'C':v;
  await go(p,target(game,index?'jimny':'peat',1));
  await ready(p,()=>document.getElementById('loading').hidden&&lab.info().connected);
  return {p,meta:await metadata(p,browser),bounds,windowId,origin:new URL(p.url()).origin};
}
function begin(){
  const q=lab.trail,s=q.view.self;
  lab.bench={t0:performance.now(),rows:[],stages:[],on:true};
  const b=lab.bench;
  function step(now){
    // Prediction can replace the object after a server correction.
    const live=q.view.self;
    b.rows.push([now,live.x,live.z,live.speed,live.rope?.tension||0,q.rescues(),+!!lab.resources().session?.ready,+(document.visibilityState==='visible'),q.view.peers.length]);
    if(now-b.rows[0][0]<24000)requestAnimationFrame(step);
    else b.on=false;
  }
  requestAnimationFrame(step);
  return {start:[s.x,s.z],gear:[s.fourHigh,s.lowRange],id:lab.info().session,model:s.model};
}
async function run(v,index){
  const contexts=[],id=v+index,dest=out+'/'+id+'.json';
  if(existsSync(dest))return JSON.parse(readFileSync(dest)).report;
  const report={v,id,clients:[]};
  try{
    const pair=[await open(v,0,contexts),await open(v,1,contexts)];
    const [a,b]=pair.map(r=>r.p);
    assert.notEqual(pair[0].windowId,pair[1].windowId);
    for(const {p} of pair)await ready(p,()=>lab.trail.view.peers.length===1&&document.visibilityState==='visible');
    await pause(2900);
    const start=await Promise.all(pair.map(r=>r.p.evaluate(begin)));
    console.log(id,start.map(t=>[...t.start,...t.gear]));
    assert.deepEqual(start.map(t=>t.model),[7,1]);
    assert(start.every(t=>t.gear.every(Boolean)));
    const mark=(name)=>Promise.all(pair.map(r=>r.p.evaluate(stage=>{
      const s=lab.trail.view.self;
      lab.bench.stages.push([stage,performance.now()-lab.bench.t0,s.x,s.z,s.speed,lab.trail.ground.sample(s.x,s.z).peat,lab.trail.rescues()]);
    },name)));
    await a.keyboard.down('KeyW');
    await ready(a,()=>lab.trail.view.self.z<887.8);
    await a.keyboard.up('KeyW');
    await ready(a,()=>Math.abs(lab.trail.view.self.speed)<.08);
    await pause(500);await mark('stuck');
    await a.keyboard.press('KeyT');await ready(b,()=>lab.trail.view.peers[0].assist);
    for(let i=0;i<36;i++){
      await b.keyboard.press('KeyQ');await pause(95);
      if(await b.evaluate(()=>!!lab.trail.winch.aim?.peer))break;
    }
    assert(await b.evaluate(()=>!!lab.trail.winch.aim?.peer));
    await b.keyboard.press('KeyF');await ready(b,()=>!!lab.trail.view.self.rope?.peer);
    await mark('attached');await pause(330);
    await b.keyboard.down('Space');await b.keyboard.down('KeyL');
    await ready(a,()=>lab.trail.rescues()===1);
    await b.keyboard.up('KeyL');await b.keyboard.up('Space');
    await pause(310);await b.keyboard.press('KeyF');
    await pause(400);await mark('safe');
    for(const {p} of pair)await ready(p,()=>!lab.bench.on,26500);
    const samples=[];
    for(const [i,{p,meta,bounds,windowId,origin}] of pair.entries()){
      const {rows,stages,long}=await p.evaluate(()=>({...lab.bench,long:lab.long.filter(t=>t[0]>=lab.bench.t0)}));
      const dt=rows.slice(1).map((r,j)=>r[0]-rows[j][0]);
      const pull=dt.filter((n,j)=>rows[j][4]>.05);
      const car={...start[i],meta,bounds,windowId,origin,stages,frames:describe(dt),pull:describe(pull),long:long.filter(t=>t[0]<rows.at(-1)[0]),errors:p.errors};
      report.clients.push(car);samples.push(rows);
      assert.equal(p.errors.length,0);
      assert(rows.every(t=>t[6]&&t[7]&&t[8]===1));
      assert(pull.length>=50&&rows.at(-1)[5]===1);
      assert.equal(stages.at(-1)[6],1);
      if(!i)assert(stages[0][5]>.84&&stages.at(-1)[5]<.2);
    }
    save(dest,{report,samples,columns:'time x z speed tension rescues connected visible peers'.split(' ')});
    console.log(id,...report.clients.map(c=>[c.frames.fps.toFixed(2),c.frames.p95.toFixed(2),c.frames.max.toFixed(2),c.stages[2][1].toFixed(0)]));
    return report;
  }finally{for(const context of contexts)await context.close();await pause(1400)}
}
try{
  for(const [index,v] of [...versions].entries()){
    summary.push(await run(v,index));
    save(out+'/manifest.json',{type:'Two visible clients, 24 s from first W, no frame capture',summary});
  }
}finally{await browser.close()}
