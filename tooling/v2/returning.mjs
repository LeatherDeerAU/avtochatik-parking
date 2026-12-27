// A returning driver who finishes a normal sprint but misses the extra target.
// All three records are earned through gameplay, including after a page reload.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {raceInputs} from './guide-inputs.mjs';
import {trip} from '../../dist/route-book.js';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';

const [name='returning',v='B']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={steps:[],errors:[]};
const store=()=>save(out+'/log.json',report);
const clients=[];
async function open(c,block=false){
  const p=await pageFor(c);clients.push(p);report.errors.push(p.errors);
  if(block)await p.addInitScript(all=>{
    for(const api of all?['localStorage','sessionStorage']:['localStorage']){
      Object.defineProperty(globalThis,api,{configurable:true,get(){
        throw new DOMException('Storage disabled for this test','SecurityError');
      }});
    }
  },block==='all');
  else await instrument(p);
  await visit(p);
  return p;
}
async function visit(p){
  await go(p,target(v,'guide=start'));
  await p.waitForSelector('#journey[open]');
}
async function snap(p,label){
  await p.waitForTimeout(360);
  const x=await p.evaluate(()=>{
    let journal,tab;
    try{journal=JSON.parse(localStorage.getItem('parking.journeys.1')||'{}')}catch{}
    try{tab=JSON.parse(sessionStorage.getItem('parking.journeys.1')||'{}')}catch{}
    const val=id=>document.getElementById(id).textContent;
    return {journal,tab,counter:val('trip-done'),title:val('trip-name'),saved:val('trip-store'),
      visible:document.getElementById('journey').open,go:val('trip-go'),section:val('trip-title'),
      goal:val('trip-goal'),extra:document.querySelector('[data-trip-challenge]')?.dataset.tripChallenge,
      documentStart:performance.timeOrigin,place:document.getElementById('place').value,
      selected:document.querySelector('#trip-list [aria-pressed=true]')?.dataset.trip,
      rows:[...document.querySelectorAll('#trip-list [data-trip]')].map(e=>e.dataset.trip),
      filters:[...document.querySelectorAll('[data-filter]')].map(b=>b.textContent),
      recap:document.querySelector('.trip-recap')?.textContent};
  });
  report.steps.push({label,...x});
  await p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
  console.log(label,x.counter,x.selected,x.recap||'');
  store();assert.deepEqual(p.errors,[]);return x;
}
const tap=(p,selector)=>p.locator(selector).first().click({timeout:6500});
async function start(p,which){
  assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),which);
  await tap(p,'#trip-go');
  await p.waitForFunction(()=>!document.getElementById('journey').open);
}
async function park(p){
  await start(p,'parking');await p.waitForSelector('#trip-hud:visible');
  await p.waitForTimeout(650);await p.keyboard.down('KeyW');
  await p.waitForFunction(()=>document.getElementById('trip-tip').textContent.startsWith('Тормози'),null,{timeout:11000});
  await p.waitForTimeout(180);await p.keyboard.up('KeyW');await p.keyboard.down('Space');
  await p.waitForSelector('#trip-hud.finished',{timeout:4400});
  await p.keyboard.up('Space');await tap(p,'#trip-hud');
}
async function sprint(p,id,delay){
  const seq=raceInputs('ferrum',trip[id].model);
  const input=[...Array.from({length:Math.round(120*delay)},()=>[0,0,1]),...seq];
  await start(p,id);
  await p.evaluate(commands=>lab.begin({commands,duration:64000}),input);
  await p.waitForSelector('[data-trip-next=ridge]',{timeout:63000});
  await p.evaluate(()=>lab.active=false);
  return snap(p,id+'-finish');
}
try{
  const c=await context(browser,{deviceScaleFactor:1.55});
  const p=await open(c);
  const initial=await snap(p,'first');
  assert.equal(initial.selected,'parking');assert.deepEqual(initial.journal,{});
  await park(p);
  const atSprint=await snap(p,'next');
  assert.equal(atSprint.counter,'1 / 22');assert.equal(atSprint.selected,'ferrum');
  const late=await sprint(p,'ferrum',9);
  assert(late.journal.ferrum>35&&!late.journal.standup&&late.journal.parking>0);
  assert.equal(late.extra,'standup');
  await tap(p,'[data-trip-challenge=standup]');
  const extra=await snap(p,'extra');
  assert.equal(extra.selected,'standup');
  assert.match(extra.goal,/Улучши личный результат на \d+,\d{2} с/);
  await tap(p,'[data-chapter=start]');await tap(p,'[data-trip=ridge]');
  const next=await snap(p,'after');
  assert.equal(next.counter,'2 / 22');assert.equal(next.selected,'ridge');
  await visit(p);
  const back=await snap(p,'returned');
  assert.equal(back.counter,'2 / 22');assert.equal(back.selected,'ridge');
  await tap(p,'#trip-index');await tap(p,'[data-filter=left]');
  const pending=await snap(p,'pending');
  assert(pending.rows.includes('standup')&&!pending.rows.includes('ferrum')&&pending.rows.length===20);
  await tap(p,'[data-trip=standup]');await snap(p,'challenge');
  // A second tab reads but never writes these data.
  const second=await open(c);
  await tap(second,'#trip-index');await tap(second,'[data-filter=left]');
  assert.equal((await snap(second,'second-before')).rows.length,20);
  await p.bringToFront();
  const won=await sprint(p,'standup',0);
  assert(won.journal.standup<=35&&won.journal.standup>0);
  assert.equal(won.journal.standup,won.journal.ferrum);
  assert.equal(won.journal.parking,late.journal.parking);
  assert.equal(Object.keys(won.journal).length,3);
  assert.match(won.recap,/успел за 35/);assert(!won.extra);
  await second.bringToFront();
  await second.waitForFunction(()=>document.getElementById('trip-done').innerText==='3 / 22');
  const synced=await snap(second,'second-after');
  assert.deepEqual(synced.journal,won.journal);
  assert(!synced.rows.includes('standup')&&synced.rows.length===19);
  await tap(second,'[data-filter=done]');
  const done=await snap(second,'completed');
  assert.deepEqual(done.rows,['parking','ferrum','standup']);
  await c.close();
  const locked=await context(browser,{deviceScaleFactor:1.55});
  const q=await open(locked,true);
  const fresh=await snap(q,'temporary');
  assert.equal(fresh.saved,'ДО ЗАКРЫТИЯ ВКЛАДКИ');
  await park(q);
  const stored=await snap(q,'temporary-done');
  assert.equal(stored.counter,'1 / 22');assert.equal(stored.saved,fresh.saved);
  await visit(q);
  const renew=await snap(q,'temporary-reload');
  assert.equal(renew.counter,'1 / 22');assert.equal(renew.selected,'ferrum');
  assert(renew.tab.parking>0);assert.deepEqual(renew.tab,stored.tab);
  const another=await open(locked,true);
  assert.equal((await snap(another,'separate-tab')).counter,'0 / 22');
  await locked.close();
  const memory=await context(browser,{deviceScaleFactor:1.55});
  const m=await open(memory,'all');
  const temporary=await snap(m,'page-only');
  assert.equal(temporary.saved,'ДО ПЕРЕЗАГРУЗКИ');
  await park(m);
  const current=await snap(m,'page-earned');
  assert.equal(current.counter,'1 / 22');assert.equal(current.selected,'ferrum');
  await tap(m,'[data-chapter=pair]');await tap(m,'[data-trip=rescue]');
  await start(m,'rescue');
  await m.waitForSelector('#winch-assist:visible');await m.waitForSelector('#trip-hud:visible');
  await tap(m,'#trip-hud');
  const pair=await snap(m,'page-rescue');
  assert.equal(pair.documentStart,current.documentStart);
  assert.equal(pair.place,'shapki');assert.equal(pair.counter,'1 / 22');assert.equal(pair.selected,'rescue');
  await tap(m,'#trip-garage');await m.waitForSelector('#daily-open:visible');await m.keyboard.press('KeyJ');
  const home=await snap(m,'page-garage');
  assert.equal(home.documentStart,current.documentStart);
  assert.equal(home.place,'benois');assert.equal(home.counter,'1 / 22');
  await visit(m);
  const lost=await snap(m,'page-reload');
  assert.equal(lost.counter,'0 / 22');assert.equal(lost.selected,'parking');
  await memory.close();
  assert(report.errors.every(err=>!err.length));report.passed=true;
}catch(e){
  report.error=String(e.stack);console.error(report.error);
  for(const [i,p] of clients.entries())if(!p.isClosed())await snap(p,'failure-'+i).catch(()=>{});
  process.exitCode=1;
}finally{store();await browser.close()}

