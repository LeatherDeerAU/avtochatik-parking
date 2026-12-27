import {launch,context,pageFor,go,target,root,save,ports} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {connect,steer} from '../network/lab.mjs';
import {expedition} from '../network/trail-lab.mjs';
import {createEnvironment} from '../../dist/offroad/environment.js';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='coop',v='B',mode='windows',lesson='guided']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch({headless:mode!=='windows'}),report={windows:[],steps:[],mode};
const pages=[],url='ws://127.0.0.1:'+ports[v]+'/net';
let city,counter,late;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const store=()=>save(out+'/log.json',report);
const open=async(route,x)=>{
  const c=await context(browser,{viewport:{width:980,height:708},deviceScaleFactor:1.6});
  const p=await pageFor(c);pages.push(p);
  await instrument(p);
  if(x===1&&v!=='A')await p.route(u=>u.pathname==='/net/fleet.js',async route=>{
    const response=await route.fetch(),body=await response.text();
    const anchor='const carsById=new Map();';
    assert(body.includes(anchor));
    await route.fulfill({response,body:body.replace(anchor,'const carsById=lab.carsById=new Map();')});
  });
  if(mode==='windows'){
    const cdp=await c.newCDPSession(p);
    const {windowId}=await cdp.send('Browser.getWindowForTarget');
    const size=await p.evaluate(()=>[screen.availWidth,screen.availHeight]);
    const w=Math.min(size[0]>>1,1030),h=Math.min(855,size[1]-35);
    await cdp.send('Browser.setWindowBounds',{windowId,bounds:{left:x*w,top:25,width:w,height:h}});
    await p.setViewportSize({width:Math.max(w-12,650),height:h-97});
    const {bounds}=await cdp.send('Browser.getWindowBounds',{windowId});
    report.windows.push({windowId,bounds});console.log('window',windowId,bounds);
    await cdp.detach();
  }
  await go(p,target(v,route,1)+(lesson==='guided'?'&guide=rescue':''));
  await p.waitForFunction(()=>document.getElementById('loading').hidden&&lab.info().connected);
  return p;
};
const wait=(p,fn,arg,timeout=6500)=>p.waitForFunction(fn,arg,{timeout});
const shot=(p,label)=>p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
const state=p=>p.evaluate(()=>{
  const {forest:f,session:t}=lab.resources(),s=lab.trail.view.self,r=f.live.ruts;
  return {visible:document.visibilityState,session:t.id,zone:f.id,model:s.model,epoch:s.epoch,
    x:s.x,z:s.z,speed:s.speed,peat:f.ground.sample(s.x,s.z).peat,drive:[s.fourHigh,s.lowRange],
    selected:f.track.stop,assist:s.assist,rope:s.rope,
    tip:document.querySelector('#trip-tip').textContent,activity:document.querySelector('#trip-status').textContent,
    guided:!document.querySelector('#trip-hud').hidden,done:JSON.parse(localStorage.getItem('parking.journeys.1')||'{}').rescue,
    peers:lab.trail.view.peers.map(o=>[o.id,o.model,o.x,o.z,o.assist,o.rope?.kind]),
    count:t.client?.latest?.connected,rtt:t.client?.timeline.rtt,rev:r.revision,cells:r.live.size,
    depth:r.depth(511.3,887),deepest:Math.max(...r.data),sum:r.data.reduce((x,y)=>x+y,0),
    objects:f.live.objects.map(b=>[b.id,b.x,b.z,b.yaw,b.awake]),ready:t.ready,net:t.status,
    label:document.getElementById('winch-target').textContent,task:document.getElementById('trail-trial').innerText,
    rescues:lab.trail.rescues(),events:lab.results||[],weather:f.live.moisture};
});
async function sample(name,shots=false){
  const pair=await Promise.all(pages.map(state));
  report.steps.push({name,pair,errors:pages.map(p=>p.errors),city:city?.frame.connected});store();
  console.log(name,...pair.map(s=>[s.model,s.session,+s.z.toFixed(2),s.rope?.kind??'-',s.cells,s.rescues,s.peers.length].join('/')));
  if(shots)await Promise.all(pages.map((p,i)=>shot(p,name+'-'+(i?'jimny':'mini'))));
  assert(pair.every(s=>s.visible==='visible'&&s.ready));
  assert(pages.every(p=>!p.errors.length));
  return pair;
}
const key=async(p,k,ms=245)=>{await p.keyboard.press(k);await pause(ms)};
async function jump(p,i){
  const epoch=await p.evaluate(()=>lab.trail.view.self.epoch);
  await key(p,'KeyG',130);await p.locator('[data-stop="'+i+'"]').click({timeout:3500});
  await wait(p,epoch=>lab.trail.view.self.epoch!==epoch,epoch);await pause(290);
}
async function hook(p){
  // Exercise cycling even when the willing partner is the default target.
  for(let n=0;n<36;n++){
    await key(p,'KeyQ',95);
    if(await p.evaluate(()=>!!lab.trail.winch.aim?.peer))break;
  }
  assert(await p.evaluate(()=>!!lab.trail.winch.aim?.peer),'Q did not find the willing partner');
  await key(p,'KeyF');await wait(p,()=>!!lab.trail.view.self.rope?.peer);
}
// Track real L2 draw calls from Jimny's stationary camera. The game itself
// decides if the reflection and shadow passes need to run.
async function watchPartner(p){
  await p.evaluate(()=>{
    const prior=lab.graphics,finish=lab.finishFrame,tracker=lab.stationary={frames:[]};
    const part=lab.trail.view.peers[0],car=lab.carsById.get(part.id),swap=[];
    if(!car?.lowDetail)throw Error('Missing partner L2 for stationary probe');
    const bind=(o,key,watch)=>{
      const fn=o[key];
      o[key]=function(...args){watch(...args);return fn.apply(this,args)};
      swap.push(()=>o[key]=fn);
    };
    let frame;
    car.group.traverse(o=>{
      if(!o.isMesh)return;
      if(o.castShadow)bind(o,'onBeforeShadow',()=>{if(frame)frame.depth++});
    });
    car.lowDetail.traverse(o=>{
      if(!o.isMesh)return;
      bind(o,'onBeforeRender',(_r,_sc,camera)=>{
        if(frame&&(camera.layers.mask&(1<<5))!==0&&camera!==lab.camera)frame.mirror++;
      });
    });
    lab.graphics=()=>{
      const me=lab.trail.view.self,him=lab.trail.view.peers[0],g=car.group;
      if(him)frame={t:performance.now(),x:me.x,z:me.z,v:me.speed,c:lab.camera.position.toArray(),
        X:him.x,Z:him.z,V:him.speed,visible:g.visible,range:g.position.distanceTo(lab.camera.position),
        y:g.position.y,active:car.detail,shadow:lab.renderer.shadowMap.needsUpdate,mirror:0,depth:0};
      prior();
    };
    lab.finishFrame=(t,r)=>{
      if(frame)tracker.frames.push({...frame,reflected:r});frame=null;finish(t,r);
    };
    tracker.restore=()=>{
      lab.graphics=prior;lab.finishFrame=finish;
      for(const undo of swap)undo();
      return tracker.frames;
    };
  });
}
async function inspectPartner(p){
  const frames=await p.evaluate(()=>lab.stationary.restore());
  save(out+'/stationary.json',frames);
  const a=frames[0],end=frames.at(-1),moving=frames.filter(f=>Math.abs(f.V)>.4&&f.range<23.5&&f.visible);
  const mirror=moving.filter(f=>f.mirror),shadow=moving.filter(f=>f.depth),idle=frames.filter(f=>f.t-a.t>80&&f.t-a.t<900);
  const count=fn=>moving.filter(fn).length;
  const summary=report.stationary={samples:frames.length,idle:idle.length,idleMirrors:idle.filter(t=>t.reflected).length,
    moving:moving.length,shadowRequests:count(f=>f.shadow),shadowDraws:shadow.length,passes:count(f=>f.reflected),
    withRemote:mirror.length,mirrorPrimitives:mirror.reduce((s,f)=>s+f.mirror,0),
    travel:Math.hypot(end.X-a.X,end.Z-a.Z),drift:Math.max(...frames.map(t=>Math.hypot(t.x-a.x,t.z-a.z))),
    pan:Math.max(...frames.map(t=>Math.hypot(...t.c.map((q,i)=>q-a.c[i])))),
    distance:mirror.length?Math.hypot(mirror[0].X-mirror.at(-1).X,mirror[0].Z-mirror.at(-1).Z):0};
  console.log('Stationary observer',summary);store();
  assert(moving.length>30&&summary.travel>10&&summary.drift<.04);
  assert(mirror.length>5&&summary.distance>3);
  assert(shadow.length>5&&summary.shadowRequests>5);
}
async function intoMud(p){
  await p.keyboard.down('KeyW');
  await wait(p,()=>lab.trail.view.self.z<887.8,undefined,13000);
  await p.keyboard.up('KeyW');
  await wait(p,()=>Math.abs(lab.trail.view.self.speed)<.08);
  await pause(510);const s=await state(p);assert(s.peat>.84);
}
async function rescue(driver,helper,prefix){
  const before=await state(driver);
  await key(driver,'KeyT');await wait(helper,()=>lab.trail.view.peers.some(p=>p.assist));
  await hook(helper);await pause(190);
  await helper.keyboard.down('Space');await helper.keyboard.down('KeyL');
  await pause(1110);
  const a=await sample(prefix+'-pull',true);
  assert(a.every(s=>s.rope?.peer&&s.rope.tension>.05));
  await wait(driver,old=>lab.trail.rescues()>old,before.rescues,14000);
  await helper.keyboard.up('KeyL');await helper.keyboard.up('Space');
  await pause(330);await key(helper,'KeyF');await pause(310);
  const done=await sample(prefix+'-safe',true);
  assert(done.every(s=>!s.rope&&s.rescues===before.rescues+1&&s.events.at(-1)?.earned===false));
  assert((await state(driver)).peat<.2);
}
try{
  const a=await open('peat',0),b=await open('jimny',1);
  if(mode==='windows')assert.notEqual(report.windows[0].windowId,report.windows[1].windowId);
  for(const p of pages){
    await wait(p,()=>lab.trail.view.peers.length===1);
    await p.evaluate(()=>{
      const s=lab.resources().session,notify=s.onTrail;
      lab.results=[];s.onTrail=m=>{if(m?.rescued)lab.results.push(m);notify(m)};
    });
  }
  city=await connect(url,0);counter=setInterval(()=>steer(city,0),1000/30);
  const start=await sample('start',true);
  assert.deepEqual(start.map(s=>s.model),[7,1]);assert.equal(city.frame.connected,1);
  await key(a,'KeyG');await a.locator('.trail-locate').first().click();
  await wait(a,()=>!document.querySelector('#trail-pin').hidden);
  await key(a,'KeyB');
  assert(await a.evaluate(()=>lab.resources().forest.scouting));
  await sample('compass',true);
  await key(a,'KeyB');
  for(const gear of [[false,false],[true,false],[true,true]]){
    await key(a,'KeyH',370);assert.deepEqual((await state(a)).drive,gear);
  }
  if(v!=='A'){await watchPartner(b);await pause(1100)}
  await intoMud(a);
  if(v!=='A')await inspectPartner(b);
  await sample('sunk',true);
  await key(a,'KeyT');await wait(b,()=>lab.trail.view.peers[0].assist);
  await key(a,'KeyT');await wait(b,()=>!lab.trail.view.peers[0].assist);
  assert(!await b.evaluate(()=>lab.trail.winch.aim?.peer));await sample('revoked');
  await rescue(a,b,'mini');
  if(lesson==='guided'){
    const result=await sample('guided-complete');
    assert(result.every(s=>s.guided&&s.done>0&&s.activity.includes('готово')));
  }
  await jump(a,9);await jump(b,7);await jump(a,7);
  await intoMud(b);const trace=await sample('jimny-rut',true);
  assert.equal(trace[0].sum,trace[1].sum);
  late=await expedition({url},1,7);
  const observer=createEnvironment();observer.authority=false;
  const first=late.firstFrame.environment;
  observer.apply(first);
  const started=performance.now();
  while(late.frame===late.firstFrame&&performance.now()-started<1200)await pause(10);
  assert.notEqual(late.frame,late.firstFrame);
  const next=late.frame.environment;
  observer.apply(next);
  report.late={mode:first.soil.mode,nextMode:next.soil.mode,revisionIn:first.soil.revision,revisionAfter:next.soil.revision,rev:observer.ruts.revision,cells:observer.ruts.live.size,
    sum:observer.ruts.data.reduce((x,y)=>x+y,0),depth:observer.ruts.depth(511.3,887)};
  const check=await a.evaluate(()=>Array.from(lab.resources().forest.live.ruts.data));
  report.late.equal=observer.ruts.data.every((v,i)=>v===check[i]);store();
  assert(report.late.equal&&report.late.mode===2&&report.late.cells>0);
  assert.equal(report.late.nextMode,0);
  assert.equal(report.late.revisionIn,report.late.revisionAfter);
  assert.equal(city.frame.connected,1);late.ws.close(1000);
  await wait(a,()=>lab.trail.view.peers.length===1);
  await rescue(b,a,'jimny');
  await key(b,'KeyT');await hook(a);
  const prev=await sample('before-reconnect');
  await a.evaluate(()=>lab.resources().session.ws.close(4000));
  await wait(a,()=>!lab.resources().session?.ready);
  await wait(a,()=>lab.info().connected&&!lab.trail.view.self.rope);
  await pause(710);
  const restored=await sample('reconnect',true);
  assert(restored.every((s,i)=>s.session===prev[i].session&&!s.rope&&s.peers.length===1&&s.rescues===2));
  assert.equal(restored[0].sum,restored[1].sum);
  await key(b,'KeyT');await hook(a);
  await jump(a,10);await wait(b,()=>!lab.trail.view.self.rope);
  await jump(b,10);
  const base=(await state(a)).objects[0];
  await key(a,'KeyF');await wait(a,()=>lab.trail.view.self.rope?.body===1);
  await a.keyboard.down('Space');await a.keyboard.down('KeyL');await pause(1600);
  await sample('timber-tow',true);
  await a.keyboard.up('KeyL');await a.keyboard.up('Space');await key(a,'KeyF',1100);
  const logs=await sample('timber-settled');
  assert.deepEqual(logs[0].objects,logs[1].objects);
  assert(logs[0].objects[0][2]>base[2]+1);
  await a.keyboard.down('KeyW');await pause(2800);await a.keyboard.up('KeyW');await pause(2400);
  const moved=await sample('timber-moved',true);
  assert(moved[0].objects[0][2]<logs[0].objects[0][2]-.5);
  await jump(b,9);await jump(b,10);
  const end=await sample('timber-return');
  assert(end.every(s=>s.objects.length===4&&s.rescues===2&&s.events.length===2));
  assert.deepEqual(end[0].objects,end[1].objects);assert.equal(city.frame.connected,1);
  if(lesson==='guided')assert(end.every(s=>!s.guided&&s.done));
  for(const p of pages){
    await p.locator('#place').selectOption('benois');
    await wait(p,()=>lab.info().place==='benois'&&!lab.state.driving,undefined,23000);
    await p.waitForTimeout(510);
    await shot(p,p===a?'return-mini':'return-jimny');assert.deepEqual(p.errors,[]);
  }
  report.garage=true;
  report.passed=true;
}catch(e){
  report.error=String(e);console.error(e);
  for(const [i,p] of pages.entries()){
    await shot(p,'failure-'+i).catch(()=>{});
    console.log(await state(p).catch(()=>null));
  }
  process.exitCode=1;
}finally{
  store();clearInterval(counter);city?.ws.close(1000);late?.ws.close(1000);
  for(const p of pages)await p.evaluate(()=>lab.resources().session?.close()).catch(()=>{});
  await browser.close();
}
