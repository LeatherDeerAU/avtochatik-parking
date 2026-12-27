import {launch,context,pageFor,go,target,root,save,describe,percentile,ports} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='latency',v='B',kind='city']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={server:v,kind,events:[],tests:[],rtt:80,jitter:10,retransmit:1};
const forest=kind==='forest';
const c=await context(browser),p=await pageFor(c);await instrument(p);
let proxy,park,phase='start';
const start=async(file,args)=>{
  const child=fork(new URL('../network/'+file+'.mjs',import.meta.url),args.map(String),{env:{...process.env,TEST_PORT:String(ports[v]),PROXY_PORT:'4362'},execArgv:[]});
  const [msg]=await Promise.race([once(child,'message'),once(child,'exit').then(()=>{throw Error('Lab child exited before ready')})]);
  report.events.push([file,Date.now(),msg]);return child;
};
const stop=async child=>{
  if(!child||child.exitCode!==null||child.signalCode)return;
  const exited=once(child,'exit');child.kill('SIGINT');await exited;
};
const mark=async name=>{phase=name;await p.evaluate(n=>lab.phase=n,name)};
const wait=async(f,timeout=9000)=>p.waitForFunction(f,null,{timeout});
const shot=async label=>p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
const state=async(label,capture=false)=>{
  const e=await p.evaluate(()=>{
    const {session:s,forest,benois,peers}=lab.resources(),c=s?.client,t=c?.timeline;
    const info=lab.info();
    return {t:performance.now(),camera:info.camera,pos:info.position,yaw:info.yaw,speed:info.speed,
      id:s?.id,status:s?.status,driver:s?.model,connected:s?.ready,peerIds:peers.map(p=>p.id),count:c?.latest?.connected,
      traffic:benois.traffic?.stats(),rtt:t?.rtt,jitter:t?.jitter,latency:t?.delay,
      correction:c?.corrections,visible:c?.noticeable,largest:c?.largest,error:c?.error,
      panel:s?.panel.textContent,playing:lab.state.driving,mode:info.place,
      rescues:lab.trail?.rescues(),soil:forest?.live.ruts.revision,objects:forest?.live.objects.map(b=>b.id),toasts:document.getElementById('toast').textContent};
  });
  const a={label,...e};report.events.push(a);save(out+'/manifest.json',report);
  console.log(label,JSON.stringify([e.id,e.peerIds,e.count,e.pos.map(n=>+n.toFixed(2)),e.rtt,e.correction,e.largest,e.toasts]));
  if(capture)await shot(label);
  return a;
};
const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
const check=(condition,label)=>{report.tests.push([label,!!condition]);if(!condition)console.error('Failed',label)};
async function hold(code,ms){
  await p.keyboard.down(code);await p.waitForTimeout(ms);await p.keyboard.up(code);
}
async function outage(label,delay){
  await mark(label);
  const a=await state(label+'-before');
  const startTime=Date.now();
  await stop(proxy);proxy=null;
  await wait(()=>!lab.info().connected);
  await p.waitForTimeout(1150);await state(label+'-offline',true);
  if(delay>15000)await wait(()=>!lab.resources().session,20200);
  else await p.waitForTimeout(delay-1150);
  const b=await state(label+'-down');
  if(delay>15000){
    if(forest)check(b.soil===a.soil&&b.soil>0,'soil retained when solo takes over');
    check(!b.id&&b.playing&&b.toasts.includes('одиночный режим'),'long outage becomes solo');
    check(distance(a.pos,b.pos)<.5,'same position after fallback');
    check(distance(a.camera,b.camera)<1,'no camera jump after fallback');
    await shot('solo');return;
  }
  if(forest)check(b.soil===a.soil&&b.soil>0,'same soil while offline');
  proxy=await start('delay',[80,10,1]);
  await wait(()=>lab.info().connected);
  report.recoveryMs=Date.now()-startTime;
  await p.waitForTimeout(1280);const d=await state(label+'-back',true);
  check(a.id===d.id&&d.connected&&d.count===a.count,'same identity after reconnect');
  check(new Set(d.peerIds).size===d.peerIds.length&&d.peerIds.length===a.peerIds.length,'unique peer roster');
  check(distance(a.pos,d.pos)<.35&&distance(a.camera,d.camera)<.85,'stationary reconnect keeps view');
  if(forest){
    check(a.soil===d.soil&&d.soil>0,'soil revision preserved');
    check(a.rescues===d.rescues&&new Set(d.objects).size===4,'no duplicate award or object');
  }
}
try{
  proxy=await start('delay',[80,10,1]);
  await go(p,target('delay',forest?'peat':'benois',1)+'&debug=1');
  await wait(()=>document.getElementById('loading').hidden);
  if(!forest)await p.keyboard.press('KeyE');
  await wait(()=>lab.info().connected);
  if(!forest){park=await start('park',[6,90]);await wait(()=>lab.resources().peers.length===6)}
  await p.waitForTimeout(1550);
  const initial=await state('joined',true);
  check(initial.count===(forest?1:7),'population on test server');
  await p.evaluate(()=>{
    lab.frames=[];lab.phase='start';
    function frame(t){
      const o=lab.selectedCar().group,s=lab.resources().session,c=s?.client,v=c?.timeline;
      lab.frames.push([t,lab.phase,...o.position.toArray(),...lab.camera.position.toArray(),lab.state.speed,c?.error,v?.rtt,v?.jitter,c?.pending.length,c?.noticeable,c?.corrections,s?.ready]);
      if(lab.frames.length<10000)requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  await mark('drive');
  if(forest){
    await p.keyboard.down('KeyW');
    await wait(()=>lab.trail.view.self.z<887.65,16500);
    await p.keyboard.up('KeyW');
    await wait(()=>Math.abs(lab.state.speed)<.04);
  }else{
    await hold('KeyW',1280);await hold('Space',730);await p.waitForTimeout(530);
    await hold('KeyS',880);await hold('Space',720);
    await p.keyboard.down('KeyW');await hold('KeyD',260);await p.waitForTimeout(480);await hold('KeyA',210);
    await p.keyboard.up('KeyW');await hold('KeyX',470);await hold('Space',820);
    await p.keyboard.press('F3');await shot('without-debug');await p.keyboard.press('F3');
  }
  await p.waitForTimeout(1460);
  const moved=await state('moved',true);
  check(distance(initial.pos,moved.pos)>1&&Math.abs(moved.speed)<.1,'drive and stop');
  await outage('short',3260);
  await mark('driving-after');
  if(forest){
    await hold('KeyW',940);await p.waitForTimeout(600);
  }else{
    await p.keyboard.press('KeyJ');await wait(()=>document.getElementById('journey').open);
    await p.waitForTimeout(490);await shot('guide');await p.keyboard.press('KeyJ');
    await hold('KeyW',860);await hold('Space',1400);
  }
  await p.waitForTimeout(970);await state('ready-again',true);
  await outage('long',16500);
  await mark('solo');
  await p.waitForTimeout(500);
  if(forest){
    await wait(()=>!!lab.trail.winch.aim);
    for(let i=0;i<35&&await p.evaluate(()=>lab.trail.winch.aim?.id!=='p:1');i++)await p.keyboard.press('KeyQ');
    await p.keyboard.press('KeyF');await wait(()=>!!lab.trail.view.self.rope);
    await p.keyboard.down('KeyW');await hold('KeyL',2300);await p.keyboard.up('KeyW');
  }else await hold('KeyS',910);
  await hold('Space',560);
  const local=await state('solo-drive',true);
  check(distance(local.pos,report.events.find(e=>e.label==='long-down').pos)>.9,'solo controls work after disconnect');
  const rows=await p.evaluate(()=>lab.frames);
  save(out+'/frames.json',rows);
  for(const name of new Set(rows.map(a=>a[1]))){
    const r=rows.filter(a=>a[1]===name),res={};
    for(const [key,i] of [['speed',8],['error',9],['rtt',10],['jitter',11],['pending',12],['noticeable',13],['corrections',14]]){
      const a=r.map(row=>row[i]).filter(Number.isFinite);
      if(a.length)res[key]=[percentile(a,.5),percentile(a,.95),Math.max(...a)];
    }
    for(const [key,i] of [['carStep',2],['cameraStep',5]]){
      const a=r.slice(1).map((row,j)=>distance(row.slice(i,i+3),r[j].slice(i,i+3)));
      res[key]=[percentile(a,.95),Math.max(...a)];
    }
    res.frames=describe(r.slice(1).map((row,i)=>row[0]-r[i][0]));
    res.offline=r.filter(row=>!row[15]).length;
    (report.metrics??={})[name]=res;
  }
  report.errors=p.errors;
  check(!p.errors.some(msg=>!String(msg).includes('ERR_CONNECTION_REFUSED')&&!String(msg).includes('WebSocket connection')&&!String(msg).includes('ERR_CONNECTION_RESET')),'no unexpected console errors');
  assert(report.tests.every(t=>t[1]));
  report.passed=true;
}catch(e){
  report.error=String(e.stack);console.error(String(e.stack).slice(0,800));
  await state('failure-'+phase,true).catch(()=>{});process.exitCode=1;
}finally{
  save(out+'/manifest.json',report);
  await p.evaluate(()=>lab.resources().session?.close()).catch(()=>{});
  await c.close();await browser.close();
  await stop(proxy);await stop(park);
}
