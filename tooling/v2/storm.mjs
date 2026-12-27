// Real browser pair on an ephemeral practice server. Only the steering
// helper at the ford replaces driver input. Never touch state or weather.
import {launch,context,pageFor,go,root,save,metadata} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {server} from '../network/lab.mjs';
import {once} from 'node:events';
import {mkdirSync} from 'node:fs';
import {strict as assert} from 'node:assert';

const out=root+'runs/'+(process.argv[2]||'storm');
mkdirSync(out,{recursive:true});
const browser=await launch(),room=await server(),pages=[],log={steps:[]};
const store=()=>save(out+'/log.json',log);
const wait=(p,fn,ms=8500)=>p.waitForFunction(fn,null,{timeout:ms});
const picture=(p,name)=>p.screenshot({path:out+'/'+name+'.jpg',quality:94,scale:'css'});
async function driver(key){
  const c=await context(browser,{deviceScaleFactor:1.35}),p=await pageFor(c);
  pages.push(p);await instrument(p);
  const route=key==='mini'?'stop=peat&car=pajero':'stop=timber&car=jimny';
  await go(p,'http://127.0.0.1:'+room.port+'/?online=1&place=shapki&'+route);
  await wait(p,()=>lab.info().connected&&document.getElementById('loading').hidden);
  await p.evaluate(()=>{
    const {session:n,forest:f}=lab.resources(),prior=n.onTrailFrame;
    lab.weatherSamples=[];
    n.onTrailFrame=frame=>{
      prior(frame);
      const e=frame.environment,w=f.live,s=frame.state,other=frame.others[0];
      lab.weatherSamples.push([e.ticks,e.changeId,e.moisture,e.changeAt,e.target,
        w.moisture,Math.round(s.coat*255),Math.round(other?.coat*255),s.z,s.speed,s.pedal,lab.trail.run.status?.gate??0,
        s.damage,frame.connected,s.epoch,e.soil.revision,!!s.rope]);
    };
  });
  return p;
}
async function inspect(label,capture=0){
  const pair=await Promise.all(pages.map(p=>p.evaluate(()=>{
    const {session:t,forest:f}=lab.resources(),s=t.client.latest.state,w=f.live;
    return {id:t.id,zone:f.id,weather:w.changeId,moisture:w.moisture,shader:lab.trail.materials.wet.value,ticks:w.ticks,
      target:w.target,elapsed:(w.ticks-w.changeAt)/120,changing:w.changing,
      spot:f.track.stop,model:s.model,x:s.x,z:s.z,speed:s.speed,drive:s.pedal,load:s.load,coat:s.coat,
      gate:lab.trail.run.status?.gate??0,session:t.ready,count:t.client.latest.connected,
      text:document.getElementById('trail-forecast').textContent,disabled:document.getElementById('trail-weather').disabled,
      trial:document.getElementById('trail-trial').innerText,terrain:document.getElementById('trail-info').innerText,
      best:Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('shapki.2.')).map(k=>[k,Number(localStorage.getItem(k))])),
      depth:Math.max(...w.ruts.data)};
  })));
  log.steps.push({label,pair});store();
  const [a,b]=pair;
  console.log(label,...[a.z,a.speed,a.coat,a.moisture,b.moisture,a.elapsed].map(x=>x.toFixed(2)),a.gate,a.depth);
  assert(a.count===2&&b.count===2&&pair.every(t=>t.session&&t.zone==='shapki'));
  assert.equal(a.weather,b.weather);
  assert(Math.abs(a.moisture-b.moisture)<.026&&pair.every(t=>Math.abs(t.shader-t.moisture)<.026));
  if(capture&1)await picture(pages[0],label+'-mini');
  if(capture&2)await picture(pages[1],label+'-jimny');
  return pair;
}
async function chart(p){
  await p.keyboard.press('KeyG');await p.locator('#trail-panel[open]').waitFor({timeout:4000});
}
async function steer(p){
  await p.evaluate(async()=>{
    const {fordLine}=await import('/offroad/sections.js');
    const {session:s}=lab.resources(),apply=s.frame.bind(s);
    s.frame=(input,now)=>{
      const state=s.client?.state;
      if(state){
        const ahead=4+.15*state.speed,turn=Math.atan2(fordLine(state.z-ahead)-state.x,-ahead)-state.yaw;
        const right=Math.max(-1,Math.min(1,-1.67*Math.atan2(Math.sin(turn),Math.cos(turn))));
        input={...input,forward:state.z<1456?0:Math.abs(right)>.43&&state.speed>3.1?.17:1,
          right,brake:state.z<1456,fourHigh:true,lowRange:true};
      }
      return apply(input,now);
    };
  });
}
function verify(a,b){
  const match=new Map(b.filter(t=>t[13]===2).map(t=>[t[0],t]));
  const paired=a.filter(t=>t[13]===2&&match.has(t[0]));
  const summary={frames:paired.length,coatMax:Math.max(...paired.map(t=>t[6])),
    gates:Math.max(...paired.map(t=>t[11])),changes:[],maxMoistureError:0};
  assert(paired.length>770);
  for(const t of paired){
    const u=match.get(t[0]);
    assert.deepEqual(t.slice(1,6),u.slice(1,6));
    assert.equal(t[2],t[5]);assert.equal(t[6],u[7]);assert.equal(t[7],u[6]);
    assert(!t[12]&&!u[12]&&!u[16]&&!t[16]);
    if(t[1]){
      const f=Math.min(1,(t[0]-t[3])/1440);
      const error=Math.abs(t[2]-(t[4]?f:1-f));
      summary.maxMoistureError=Math.max(error,summary.maxMoistureError);
      assert(error<.5/65535+1e-8);
      if(f<1)assert.equal(t[11],0);
    }
  }
  for(const seq of [1,2]){
    const all=paired.filter(t=>t[1]===seq);
    const start=all[0][3],end=all.find(t=>t[2]===t[4]),middle=all.filter(t=>Math.abs(t[2]-.5)<.004);
    assert(end&&middle.length);
    assert(all.every((t,i)=>!i||(seq===1?t[2]<=all[i-1][2]:t[2]>=all[i-1][2])));
    const transition=(end[0]-start)/120;
    assert(transition>=12&&transition<12.16);
    summary.changes.push({seq,start,transition,frames:all.length,middle:middle[0][2]});
  }
  assert((summary.changes[1].start-summary.changes[0].start)/120>=18);
  assert(summary.gates===4&&summary.coatMax>125);
  return summary;
}
try{
  const a=await driver('mini'),b=await driver('jimny');
  log.spec=await metadata(a,browser);log.errors=pages.map(q=>q.errors);
  await chart(b);await inspect('wet',1);
  await a.keyboard.down('KeyW');
  await wait(a,()=>{const s=lab.trail.view.self;return s.z<890&&Math.abs(s.speed)<.08},16000);
  await a.waitForTimeout(1940);
  const [stuck]=await inspect('stuck',1);
  assert(stuck.gate>0&&stuck.drive>.75&&stuck.coat>.48);
  await b.locator('#trail-weather').click();
  await wait(a,()=>lab.resources().forest.live.changeId===1);
  await a.keyboard.down('KeyW');await chart(b);
  await wait(b,()=>lab.resources().forest.live.moisture<.54);
  const [free,mid]=await inspect('drying',3);
  assert(mid.disabled&&mid.text.includes('без зачёта'));
  assert(free.gate===0&&free.changing);
  await wait(a,()=>lab.trail.view.self.z<863,9300);
  const [passing]=await inspect('leaving',1);
  assert(passing.speed>1&&passing.gate===0);
  await wait(a,()=>lab.trail.view.self.z<849);
  await a.keyboard.up('KeyW');await a.keyboard.down('Space');
  await wait(a,()=>Math.abs(lab.trail.view.self.speed)<.05&&lab.resources().forest.live.moisture===0);
  await a.keyboard.up('Space');await a.waitForTimeout(200);
  const [dry,waiting]=await inspect('dry',3);
  assert(!dry.gate&&dry.moisture===0&&dry.z<851&&!Object.keys(dry.best).length);
  assert(waiting.disabled&&waiting.text.includes('пауза'));
  await chart(a);await a.locator('[data-stop="9"]').click();
  await wait(a,()=>lab.trail.view.self.z>1508);
  await wait(b,()=>!document.querySelector('#trail-weather').disabled,10000);
  await b.locator('#trail-weather').click();
  await wait(a,()=>lab.resources().forest.live.changeId===2);
  await chart(b);await wait(a,()=>lab.resources().forest.live.moisture>.49);
  const [rain]=await inspect('rain',3);
  assert(rain.changing&&rain.gate===0);
  await wait(a,()=>lab.resources().forest.live.moisture===1);
  await a.waitForTimeout(240);
  const [before]=await inspect('ford-entry',1);
  assert(before.spot===9&&before.coat>.4);
  await steer(a);
  await wait(a,()=>lab.trail.view.self.z<1485,13000);
  await inspect('wash',1);
  await wait(a,()=>lab.trail.view.self.z<1456&&Math.abs(lab.trail.view.self.speed)<.05,16000);
  await a.waitForTimeout(300);
  const [after]=await inspect('ford-exit',1);
  assert(before.coat-after.coat>.4);
  assert(after.best['shapki.2.ford.7.wet']>6&&!Object.keys(after.best).some(t=>t.includes('peat')));
  const frames=await Promise.all(pages.map(p=>p.evaluate(()=>lab.weatherSamples)));
  save(out+'/frames.json',frames);
  log.metrics=verify(...frames);
  assert(pages.every(p=>!p.errors.length));
  log.passed=true;
}catch(err){
  log.error=String(err.stack);console.error(log.error);process.exitCode=1;
  for(const [i,p] of pages.entries())await picture(p,'failure-'+i).catch(()=>{});
}finally{
  store();await browser.close();
  if(room.child.exitCode===null&&!room.child.signalCode){
    const exit=once(room.child,'exit');room.child.kill();await exit;
  }
}

