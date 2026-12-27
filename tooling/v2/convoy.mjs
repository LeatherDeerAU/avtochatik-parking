// Two independent drivers from their real parking slots. Steering is changed
// before Session.frame. Checkpoints, timing and peer frames come from the game.
import {launch,context,pageFor,go,root,save,percentile} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {trialLab} from '../network/trial-lab.mjs';
import {setupDriver} from './street-driver.mjs';
import {spec} from './lane-paths.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';

const [name='convoy',mode='drive']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),room=await trialLab(),team=[];
const report={mode,steps:[],errors:[]};
const store=()=>save(out+'/manifest.json',report);
const snap=async(p,label)=>p.screenshot({path:out+'/'+p.model+'-'+label+'.jpg',quality:94,scale:'css'});
const wait=(p,fn,arg,timeout=14000)=>p.waitForFunction(fn,arg,{timeout});
async function open(user,model,url){
  const touch=mode==='touch';
  const c=await context(browser,{deviceScaleFactor:1.55,...touch&&{
    viewport:model===0?{width:390,height:844}:{width:844,height:390},isMobile:true,hasTouch:true
  }});
  const [name,value]=user.cookie.split('=');
  await c.addCookies([{name,value,url:room.origin+'/',httpOnly:true,sameSite:'Strict'}]);
  await c.addInitScript(id=>sessionStorage.setItem('parking.club.driver',String(id)),user.id);
  const p=await pageFor(c);team.push(p);p.model=model;p.setDefaultTimeout(7500);
  await instrument(p);
  await go(p,url||room.origin+'/?online=1');
  await wait(p,()=>document.getElementById('loading').hidden);
  if(url){
    assert.equal(await p.locator('#trip-tabs [aria-pressed=true]').getAttribute('data-chapter'),'pair');
    assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),'garage');
    await p.locator('#trip-close').click();
    await p.locator('[data-person="'+model+'"]').click();
  }
  if(touch)await p.locator('#daily-open').tap();else await p.keyboard.press('KeyJ');
  const activate=sel=>touch?p.locator(sel).tap():p.locator(sel).click();
  await activate('[data-chapter=pair]');await activate('[data-trip=garage]');
  await p.waitForTimeout(500);await snap(p,'card');
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async u=>lab.link=u}}));
  await activate('#trip-copy');
  const link=await p.evaluate(()=>lab.link);
  assert.equal(link,room.origin+'/?online=1&guide=garage&convoy=1');
  await activate('#trip-go');
  await wait(p,()=>lab.resources().session?.ready&&lab.resources().session?.placed&&!document.getElementById('trip-hud').hidden);
  assert.equal(await p.evaluate(()=>lab.info().driver),model);
  await p.evaluate(setupDriver,spec('garage',1,{cruise:model===0?11.8:12.9}));
  await p.evaluate(async({model,samples})=>{
    const {session:s,benois:b}=lab.resources(),driver=lab.driver,flow=b.traffic;
    const frame=s.frame.bind(s),onTraffic=s.onTraffic,onHit=s.onContact,onSnap=s.onRoadFrame;
    const {checkpoints}=await import('/directions.js');
    const {garageRoute}=await import('/city/flow.js');
    const mark=checkpoints(garageRoute().points.map(q=>[q.x,q.z]),true);
    lab.hits=[];lab.flow=[];lab.rows=[];lab.maxDev=lab.maxError=lab.travel=0;lab.minGap=10000;
    let previous,other;
    lab.beginAt=performance.now();
    s.onContact=h=>{lab.hits.push(h);onHit(h)};
    s.onTraffic=x=>{if(lab.go)lab.flow.push(x);onTraffic(x)};
    s.onRoadFrame=data=>{
      onSnap(data);
      if(!lab.go)return;
      const a=data.state,q=data.others[0],d=driver.d;
      const gap=q?Math.hypot(q.x-a.x,q.z-a.z):null;
      const p=samples[Math.min(samples.length-1,d)];
      if(previous)lab.travel+=Math.hypot(previous.x-a.x,previous.z-a.z);
      previous={x:a.x,z:a.z};
      lab.maxDev=Math.max(lab.maxDev,Math.hypot(p.x-a.x,p.z-a.z));
      lab.maxError=Math.max(lab.maxError,s.client.error||0);
      if(d>33&&d<2415&&q)lab.minGap=Math.min(lab.minGap,gap);
      mark.update(a);lab.gates=mark.index;
      lab.rows.push([data.tick,data.time,d,a.x,a.z,a.speed,a.yaw,q?.x,q?.z,gap,s.client.error,mark.index,b.stream.stats.live,flow.time]);
    };
    s.frame=(input,now)=>{
      const me=s.client?.state;
      const finish=document.getElementById('trip-hud').classList.contains('finished');
      if(!me||!lab.go||driver.done||model!==0&&finish)input={...input,forward:0,right:0,brake:true};
      else{
        const convoy=model!==0&&other&&driver.d>5;
        // At the last bend park beside the leader. A lane-following
        // obstacle envelope spanning both spaces would block the approach.
        const parking=convoy&&driver.d>samples.length-35;
        const cars=convoy&&!parking?[...flow.cars,{...other,id:90}]:flow.cars;
        const cmd=driver(me,cars,flow.time);
        if(convoy){
          // Keep about two car lengths between bumpers through the bends.
          let gap=Infinity,min=16;
          for(let d=driver.d+1;d<Math.min(samples.length,driver.d+43);d++){
            const r=samples[d],delta=(other.x-r.x)**2+(other.z-r.z)**2;
            if(delta<min){min=delta;gap=d-driver.d}
          }
          if(parking)gap=Math.hypot(other.x-me.x,other.z-me.z);
          if(isFinite(gap)){
            const maxSpeed=Math.max(0,Math.max(0,other.speed)+(gap-(parking?6.6:13))*(parking?.68:.38));
            if(me.speed>maxSpeed-.1)cmd.forward=0;
            if(me.speed>maxSpeed+.6||gap<(parking?5.8:6))cmd.brake=true;
          }
        }
        input={...input,...cmd};
      }
      const result=frame(input,now);
      other=result?.others[0]??null;
      return result;
    };
  },{model,samples:spec('garage').samples});
  p.link=link;
  return p;
}
async function inspect(p){
  return p.evaluate(()=>{
    const {session:s,benois:b}=lab.resources(),a=s?.client?.state,other=lab.info().peers[0];
    const hit=id=>{const el=document.getElementById(id);if(!el||!el.offsetWidth)return;
      const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
    const status=id=>document.getElementById(id).innerText;
    const stored=JSON.parse(localStorage.getItem('parking.journeys.1')||'{}');
    return {id:s?.id,crew:s&&[...s.convoy],state:a&&[a.x,a.z,a.speed],peer:other?.id,model:a?.model,
      d:lab.driver?.d,steps:lab.driver?.steps,done:lab.driver?.done,failed:lab.driver?.failed,
      travel:lab.travel,minGap:lab.minGap,maxDev:lab.maxDev,maxError:lab.maxError,
      active:b.stream?.stats,root:b.stream?.road.visible,flow:b.traffic.stats(),time:stored.garage,
      gates:lab.gates,hits:lab.hits,hud:status('trip-status'),tip:status('trip-tip'),
      controls:['club-button','trip-hud','enter-car','meet-open','district-map','joystick','touch-brake','touch-slide'].map(hit)};
  });
}
async function sample(label,picture=true){
  const pair=await Promise.all(team.map(inspect));
  report.steps.push({label,pair});store();
  console.log(label,...pair.map(q=>[q.d,q.gates,q.state?.[2].toFixed(2),q.hud,q.hits?.length,q.controls].join(' ')));
  if(picture)await Promise.all(team.map(p=>snap(p,label)));
  for(const p of team)assert.deepEqual(p.errors,[]);
  return pair;
}
async function retrieve(p){
  const data=await p.evaluate(()=>({rows:lab.rows,flow:lab.flow,path:lab.driver?.rows}));
  writeFileSync(out+'/'+p.model+'-drive.json',JSON.stringify(data));
  return data;
}
function compare(a,b){
  const frames=new Map(a.rows.map(v=>[v[0],v]));
  const flows=new Map(a.flow.map(v=>[v[0],new Map(v[2].map(r=>[r[0],r]))]));
  const gaps=[],errors=[];let mismatch=0,equal=0;
  for(const other of b.rows){
    const row=frames.get(other[0]);if(!row||row[7]==null||other[7]==null)continue;
    errors.push(Math.max(Math.hypot(row[3]-other[7],row[4]-other[8]),Math.hypot(row[7]-other[3],row[8]-other[4])));
    gaps.push(row[9]);
  }
  for(const [stamp,ms,cars] of b.flow){
    const f=flows.get(stamp);if(!f)continue;
    for(const c of cars)if(f.has(c[0])){
      if(f.get(c[0]).join()!==c.join())mismatch++;else equal++;
    }
  }
  report.checks={snapshots:errors.length,maxPeerError:Math.max(...errors),gapP50:percentile(gaps,.5),gap95:percentile(gaps,.95),traffic:{equal,mismatch}};
  store();console.log(report.checks);
  assert(errors.length>3000&&report.checks.maxPeerError<.0002);
  assert.equal(mismatch,0);assert(equal>100);
}
try{
  const owner=await room.post('claim',null,{code:room.host,name:'Лидер'});
  const {code}=await room.post('room',owner,{},201);
  const guest=await room.post('claim',null,{code,room:true,name:'Второй'});
  const a=await open(owner,0),b=await open(guest,1,a.link);
  for(const p of team)await wait(p,()=>lab.resources().session.convoy.size===2&&lab.info().peers.length===1);
  await delay(1100);
  const start=await sample('grid');
  for(const e of start){
    assert((mode==='touch'?e.controls.slice(1):e.controls.slice(0,5)).every(Boolean));
    if(mode==='touch')assert.notEqual(e.controls[0],false);
    assert(e.hud.includes('до своих'));
  }
  if(mode==='touch'){
    for(const p of team){
      await p.locator('#district-map').tap();await delay(400);await snap(p,'overview');
      assert((await inspect(p)).controls.slice(1).every(Boolean));
      await p.locator('#district-map').tap();
      await p.locator('#meet-open').tap();await delay(310);await snap(p,'meet');
      await p.keyboard.press('Escape');
    }
  }
  await a.evaluate(()=>lab.go=true);
  await wait(a,()=>lab.driver.d>19);
  await b.evaluate(()=>lab.go=true);
  let stop=0,stale=0,previous=0;
  const shots=[46,145,288,525,930,1330,1680,2070,2340];
  const began=Date.now();
  while(Date.now()-began<420000){
    const pair=await Promise.all(team.map(inspect));
    assert(pair.every(q=>q.root&&q.crew.length===2&&!q.active.failed&&!q.failed));
    if(pair.some(q=>q.hits.length)){await sample('contact');throw Error('unexpected contact')}
    const dist=Math.min(...pair.map(q=>q.d));
    if(dist===previous){if(!stale)stale=Date.now();assert(Date.now()-stale<38000,'stuck')}else stale=0;
    previous=dist;
    if(dist>=shots[stop])await sample('road-'+shots[stop++]);
    if(pair.every(q=>q.time&&Math.abs(q.state[2])<.1))break;
    if(mode!=='drive'&&dist>160)break;
    await delay(320);
  }
  const done=await sample('arrived');
  const [one,two]=await Promise.all(team.map(retrieve));
  if(mode==='drive'){
    compare(one,two);
    for(const e of done){
      assert(e.time&&e.gates===88&&e.travel>2400);assert(e.hits.length===0);assert(e.maxDev<6);
    }
  }
  await a.locator('#trip-hud').click();await a.locator('#trip-free').click();
  await wait(b,()=>lab.resources().session.convoy.size===1);
  assert.equal((await inspect(a)).id,start[0].id);
  await sample('separate');
}catch(e){
  report.error=String(e.stack);console.error(report.error);
  await sample('issue').catch(()=>{});
  for(const p of team)await retrieve(p).catch(()=>{});
  process.exitCode=1;
}finally{store();await browser.close();room.child.kill()}
