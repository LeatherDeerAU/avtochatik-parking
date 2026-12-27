// Continuation of guide-play.mjs after five introductory trips. Real
// transitions and steering at 120 Hz. No profile writes, debugging interface
// in the game, position changes, time scaling or substitutions for completion.
import {context,pageFor,go,target,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {trip,trips,nextTrip} from '../../dist/route-book.js';
import {spec} from './lane-paths.mjs';
import {setupDriver} from './street-driver.mjs';
import {raceInputs} from './guide-inputs.mjs';
import assert from 'node:assert/strict';

async function woodlandDriver(id){
  const {quantize}=await import('/net/protocol.js');
  const {trophyLine}=await import('/offroad/trophy.js');
  const {nearest,clamp}=await import('/offroad/ground.js');
  const {line}=await import('/directions.js');
  const t=lab.trail,g=lab.resources().forest;
  const tour={sand:0,small:0,large:1,shore:2,coastline:0,grove:1,northern:2}[id];
  const rally=id==='trophy',path=rally?trophyLine:g.guidedPath(tour).slice(0,id==='sand'?7:undefined);
  const road=line(path);
  const length=i=>Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
  let q=1,travel=0,steps=0,prior;
  function drive(){
    const s=t.view.self;
    steps++;
    if(prior)travel+=Math.hypot(prior.x-s.x,prior.z-s.z);
    prior={x:s.x,z:s.z};
    drive.steps=steps;drive.travel=travel;
    let input;
    if(rally){
      const n=nearest(path,s.x,s.z),p=road.at(n.along+4+.15*s.speed);
      const diff=Math.atan2(p.x-s.x,p.z-s.z)-s.yaw;
      const turn=-clamp(Math.atan2(Math.sin(diff),Math.cos(diff))*1.67,-1,1);
      const tight=Math.abs(turn)>.43&&s.speed>3.1;
      input=quantize({right:turn,forward:tight?.17:1,fourHigh:true,lowRange:true,reel:!!s.rope});
      drive.d=n.along;
    }else{
      while(q<path.length){
        const [a,b]=path[q-1],[u,v]=path[q],d=length(q);
        const along=((s.x-a)*(u-a)+(s.z-b)*(v-b))/d;
        if(along>=d-.3||Math.hypot(u-s.x,v-s.z)<1.2){q++;continue}
        let i=q,r=along+3.1+Math.abs(s.speed)*.13;
        while(r>length(i)&&i<path.length-1){r-=length(i);i++}
        const k=clamp(r/length(i)),[x,z]=path[i].map((n,j)=>n*k+path[i-1][j]*(1-k));
        const delta=Math.atan2(x-s.x,z-s.z)-s.yaw;
        const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
        const slow=clamp(Math.abs(turn)*2.1);
        input=quantize({right:-clamp(turn*1.88,-1,1),forward:+(s.speed<6.25-3.85*slow),fourHigh:true,lowRange:false});
        drive.d=travel;
        break;
      }
    }
    if(!input||document.getElementById('trip-hud').classList.contains('finished'))drive.done=true;
    return drive.done?{right:0,forward:0,brake:true}:input;
  }
  lab.driver=drive;
}
export async function finishGuide({p,browser,start,tap,shot,finished,v,out}){
  const log=[],origin=new URL(p.url()).origin;
  const saveLog=()=>save(out+'/collection.json',log);
  const pause=n=>p.waitForTimeout(n);
  const key=k=>p.keyboard.press(k);
  const until=(fn,arg,timeout=14000,page=p)=>page.waitForFunction(fn,arg,{timeout});
  const get=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('parking.journeys.1')||'{}'));
  const checkSelected=async id=>{
    await p.waitForSelector('#journey[open]');
    assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),id);
    assert.equal(await p.locator('#trip-name').innerText(),trip[id].title);
  };
  const observe=async(id,label)=>{
    const row=await p.evaluate(()=>{
      const val=id=>document.getElementById(id)?.innerText;
      const s=lab.trail?.view.self,t=lab.trail?.load.stats?.();
      return {at:performance.now(),title:val('trip-status'),tip:val('trip-tip'),counter:val('trip-done'),
        driver:lab.driver&&{d:lab.driver.d,travel:lab.driver.travel,steps:lab.driver.steps,failed:lab.driver.failed},
        rig:s&&{z:s.z,x:s.x,gear:[s.fourHigh,s.lowRange],damage:s.damage,rope:s.rope&&[s.rope.kind,s.rope.side],aim:lab.trail.winch.aim?.id},
        performance:t,pose:lab.info()};
    });
    log.push({id,label,...row});saveLog();
    console.log(id,label,row.title,row.tip,row.driver?.d?.toFixed(0),row.pose.memory.geometries);
    return row;
  };
  const driveToEnd=async(id,limit=730000)=>{
    const from=Date.now();let next=0,last;
    while(Date.now()-from<limit){
      const s=await p.evaluate(()=>({d:lab.driver.d,done:lab.driver.done,failed:lab.driver.failed,steps:lab.driver.steps,
        finished:document.getElementById('trip-hud').classList.contains('finished')}));
      if(s.finished)break;
      assert(!s.failed,'driver lost '+id);
      if(s.done)throw Error('End of '+id+' without finishing');
      if(Date.now()>next){
        next=Date.now()+24000;
        const r=await observe(id,'travel');
        if(last&&Math.abs(last.driver.d-r.driver.d)<.18)throw Error(id+' stalled');
        if(r.driver.d>trip[id].metres*.43&&!log.some(x=>x.id===id&&x.label==='half')){
          await shot(id+'-half');await observe(id,'half');
        }
        last=r;
      }
      await pause(430);
    }
    await finished(id,2000);
    const r=await observe(id,'arrived');
    assert(!r.driver.failed);assert(!r.rig?.damage);
    await p.evaluate(()=>lab.driver=null);
  };
  const winch=async()=>{
    for(let i=0;i<36;i++){
      if(await p.evaluate(()=>lab.trail.winch.aim?.id==='p:1'))break;
      await key('KeyQ');await pause(95);
    }
    assert.equal(await p.evaluate(()=>lab.trail.winch.aim?.id),'p:1');
    await key('KeyF');
    await until(()=>lab.trail.view.self.rope?.side===1);
  };
  async function rescue(){
    // Capture only the link generated by this button, never the system clipboard.
    await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>lab.share=url}}));
    await tap('#trip-copy');
    const url=new URL(await p.evaluate(()=>lab.share));
    assert.equal(url.origin,origin);assert.equal(url.searchParams.get('guide'),'rescue');assert.equal(url.searchParams.get('car'),'jimny');
    assert.equal(new URL(p.url()).searchParams.get('online'),'0');
    const before=await p.evaluate(()=>performance.timeOrigin);
    await start('rescue');
    await until(()=>lab.info().connected&&lab.trail.view.self?.model===7);
    assert.equal(await p.evaluate(()=>performance.timeOrigin),before);
    assert.equal(Object.keys(await get()).length,trips.length-1);
    const c=await context(browser),mate=await pageFor(c);
    try{
      await instrument(mate);await go(mate,url.href);
      for(const win of [mate,p])await until(()=>lab.info().connected&&lab.trail.view.peers.length===1,null,11000,win);
      await p.keyboard.down('KeyW');
      await until(()=>lab.trail.view.self.z<887.8);await p.keyboard.up('KeyW');
      await until(()=>Math.abs(lab.state.speed)<.08);
      await pause(510);await key('KeyT');
      await until(()=>lab.trail.view.peers.some(q=>q.assist),null,6000,mate);
      for(let n=0;n<36;n++){
        if(await mate.evaluate(()=>!!lab.trail.winch.aim?.peer))break;
        await mate.keyboard.press('KeyQ');await pause(95);
      }
      await mate.keyboard.press('KeyF');
      await until(()=>lab.trail.view.self.rope?.peer);
      await mate.keyboard.down('Space');await mate.keyboard.down('KeyL');
      await pause(1230);await shot('rescue-tow');
      await finished('rescue',16000);
      await mate.keyboard.up('KeyL');await mate.keyboard.up('Space');await mate.keyboard.press('KeyF');
      assert.deepEqual(mate.errors,[]);
      assert.equal((await get()).rescue,true);
    }finally{await c.close()}
  }
  let reload=false;
  for(let n=0;n<trips.length;n++){
    const before=await get(),t=nextTrip(before);
    if(!t)break;
    const id=t.key;
    const choose=async()=>{
      if(!await p.locator('[data-trip='+id+']').count())await tap('#trip-index');
      await tap('[data-trip='+id+'] .pick');
      await checkSelected(id);
    };
    await choose();
    if(!reload&&id==='small'){
      await go(p,target(v,'benois',0));await p.waitForFunction(()=>document.querySelector('#loading').hidden);
      await key('KeyJ');await choose();await shot('resumed');reload=true;
      assert.deepEqual(await get(),before);
    }
    console.log('next',id,Object.keys(before).length);
    if(id==='rescue'){
      await rescue();
    }else if(t.race){
      const commands=raceInputs(t.race,t.model);
      await tap('#trip-go');await until(()=>!document.getElementById('journey').open);
      await p.evaluate(commands=>lab.begin({commands,duration:190000}),commands);
      await pause(7700);await shot(id+'-start');
      await p.waitForSelector('[data-trip-next]',{timeout:192000});
      await p.evaluate(()=>lab.active=false);
      await shot(id+'-finish');
      await tap('#race-dialog button:text("Карта миссий")');
    }else{
      await start(id);await pause(840);
      assert.equal(await p.evaluate(()=>lab.state.participant),t.model);
      if(t.street){
        await p.evaluate(setupDriver,spec(id));await driveToEnd(id,385000);
      }else if(t.tour!=null||id==='trophy'){
        await p.evaluate(woodlandDriver,id);
        if(id==='trophy'){
          await until(()=>{const s=lab.trail.view.self;return s.z<889&&s.z>878&&s.x>508&&s.x<516&&Math.abs(s.speed)<.25},null,201000);
          await pause(410);await shot('trophy-stuck');await winch();
          await p.keyboard.down('KeyL');await pause(1300);await shot('trophy-winch');
          await until(()=>lab.trail.view.self.z<875,null,18000);
          await p.keyboard.up('KeyL');
          if(await p.evaluate(()=>!!lab.trail.view.self.rope))await key('KeyF');
        }
        await driveToEnd(id);
      }else{
        assert(['timber','brick'].includes(id));
        await p.keyboard.down('KeyW');await pause(2650);await shot(id+'-start');
        await finished(id,22500);await p.keyboard.up('KeyW');
      }
    }
    const after=await get();
    assert(after[id],id+' not saved');
    if(!t.race)await tap('#arrival-map');
    await observe(id,'in-list');
    const newSize=Object.keys(after).length;
    assert.equal(await p.locator('#trip-done').innerText(),newSize+' / '+trips.length);
    assert(newSize>Object.keys(before).length);
    assert.deepEqual(p.errors,[]);
  }
  assert(reload);
  const result=await get();
  assert.equal(Object.keys(result).length,trips.length);
  for(const t of trips)assert(result[t.key]);
  await shot('complete');
  await go(p,target(v,'guide=start'));
  await p.waitForFunction(()=>document.querySelector('#loading').hidden);
  assert.deepEqual(await get(),result);
  assert.equal(await p.locator('#trip-done').innerText(),trips.length+' / '+trips.length);
  await shot('complete-reload');save(out+'/journal.json',result);
  await tap('#trip-index');
  assert(await p.locator('[data-filter=left]').isDisabled());
  await tap('[data-filter=done]');
  assert.equal(await p.locator('#trip-list .check').count(),trips.length);
  await shot('all-done');
  console.log('All trips completed and reloaded',trips.length);
}
