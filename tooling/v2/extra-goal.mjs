// Earn both optional goals through the race result on a coarse pointer.
// Only the steering, brake and throttle come from a recorded sequence of inputs.
// No changes to the lap, finish time, pose, storage or unlock flags.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {raceInputs} from './guide-inputs.mjs';
import {trip} from '../../dist/route-book.js';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';

const [name='more-goals',v='C',...which]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={v,tests:[],errors:[]};
const store=()=>save(out+'/log.json',report);
const sizes=[[390,844],[844,390],[360,720],[320,568],[740,360]];
let p;
const tap=selector=>p.locator(selector).first().tap({timeout:7000});
async function viewport(i){
  const [width,height]=sizes[i];
  await p.setViewportSize({width,height});
  await p.waitForTimeout(380);
}
async function snap(key){
  await p.waitForTimeout(220);
  const a=await p.evaluate(()=>{
    const dialog=document.querySelector('#journey[open],#race-dialog[open]');
    const metric=b=>{
      if(!b)return null;
      const {x,y,width,height}=b.getBoundingClientRect();
      const xx=x+width/2,yy=y+height/2;
      return {text:b.textContent,x,y,width,height,hit:b.contains(document.elementFromPoint(xx,yy))};
    };
    return {width:innerWidth,height:innerHeight,touch:matchMedia('(pointer:coarse)').matches,
      journal:JSON.parse(localStorage.getItem('parking.journeys.1')||'{}'),
      dialog:dialog?.id,overX:dialog?dialog.scrollWidth-dialog.clientWidth:null,
      overY:dialog?dialog.scrollHeight-dialog.clientHeight:null,
      recap:dialog?.querySelector('.trip-recap')?.textContent,
      extra:metric(dialog?.querySelector('[data-trip-challenge]')),next:metric(dialog?.querySelector('[data-trip-next]')),
      selected:dialog?.querySelector('#trip-list [aria-pressed=true]')?.dataset.trip,
      start:metric(dialog?.querySelector('#trip-go')),goal:dialog?.querySelector('#trip-goal')?.textContent,
      counter:dialog?.querySelector('#trip-done')?.textContent};
  });
  const image=key+'-'+a.width+'.jpg';
  await p.screenshot({path:out+'/'+image,quality:94,scale:'css'});
  report.tests.push({key,image,...a});store();
  console.log(key,a.width,a.dialog,a.overX,a.overY,a.extra?.hit,a.next?.hit,a.start?.hit,a.counter);
  assert.deepEqual(p.errors,[]);assert(a.touch);assert(a.dialog&&a.overX<=1);
  return a;
}
async function run(id,route,miss=false){
  const recovered=miss&&route==='benois';
  const turn=raceInputs(route,trip[id].model,recovered?0:-1.3);
  const commands=miss&&route==='ferrum'?[...Array.from({length:1080},()=>[0,0,1]),...turn]:turn;
  assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),id);
  await tap('#trip-go');
  await p.waitForFunction(()=>!document.getElementById('journey').open);
  if(recovered){
    await p.waitForFunction(()=>document.getElementById('race-count').textContent==='ГАЗ!');
    await tap('#race-back');
  }
  await p.evaluate(commands=>lab.begin({commands,duration:116000}),commands);
  await p.waitForSelector('#race-dialog[open] [data-trip-next]',{timeout:115000});
  await p.evaluate(()=>lab.active=false);
}
async function check(id,bonus){
  const c=await context(browser,{hasTouch:true,isMobile:true,viewport:{width:390,height:844},deviceScaleFactor:1.55});
  p=await pageFor(c);report.errors.push(p.errors);await instrument(p);
  await go(p,target(v,'guide='+id));await p.waitForSelector('#journey[open]');
  await run(id,id,true);
  for(const i of [0,1,2,3,4]){
    await viewport(i);
    const a=await snap(id+'-miss');
    assert(a.journal[id]>0&&!a.journal[bonus]);assert.equal(Object.keys(a.journal).length,1);
    assert(a.extra&&a.extra.height>=43&&a.extra.text.includes('Ещё цель'));
    assert(a.next?.text.includes('Дальше'));
    if(!a.extra.hit){
      await p.locator('[data-trip-challenge]').scrollIntoViewIfNeeded();
      assert((await snap(id+'-scrolled')).extra.hit);
    }
  }
  await viewport(id==='benois'?1:0);
  await tap('[data-trip-challenge='+bonus+']');
  await p.waitForSelector('#journey[open]');
  for(const i of [0,1,2,3,4]){
    await viewport(i);
    const a=await snap(bonus+'-card');
    assert(a.start&&a.selected===bonus&&a.counter==='1 / 22');
    if(bonus==='deploy')assert.match(a.goal,/без столкновений и возврата/);
    else assert.match(a.goal,/Улучши личный результат/);
  }
  await viewport(id==='benois'?0:1);
  await run(bonus,id);
  for(const i of [0,1]){
    await viewport(i);
    const a=await snap(bonus+'-won');
    assert(a.journal[id]>0&&a.journal[bonus]>0&&Object.keys(a.journal).length===2);
    assert(!a.extra&&a.next);
    assert.match(a.recap,bonus==='deploy'?/Оба круга без контактов/:/успел за 35/);
  }
  await tap('[data-trip-next]');
  await p.waitForSelector('#journey[open]');
  const back=await snap(bonus+'-next');
  assert.equal(back.counter,'2 / 22');
  assert(back.selected&&back.selected!==id&&back.selected!==bonus);
  await c.close();
}
try{
  for(const id of which.length?which:['benois','ferrum']){
    assert(['benois','ferrum'].includes(id));
    await check(id,id==='benois'?'deploy':'standup');
  }
  report.passed=report.errors.every(e=>!e.length);
  assert(report.passed);
}catch(e){
  report.error=String(e.stack);console.error(report.error);
  if(p&&!p.isClosed())await snap('failure').catch(()=>{});
  process.exitCode=1;
}finally{store();await browser.close()}

