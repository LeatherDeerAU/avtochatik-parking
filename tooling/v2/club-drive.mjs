// Ephemeral in-memory club. The only modified game response is the source of
// the pedals and wheel during timed laps. The server verifies every 120 Hz step.
import {launch,context,root,save} from './browser.mjs';
import {server} from '../network/lab.mjs';
import {raceInputs} from './guide-inputs.mjs';
import {mkdirSync} from 'node:fs';
import {timeText} from '../../dist/net/trial.js';
import assert from 'node:assert/strict';
const [name='club-drive',mode='all']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),room=await server(true);
const origin='http://127.0.0.1:'+room.port,base=origin+'/?online=1';
const pages=[],report={mode,steps:[],errors:[],evidence:[]};
const store=()=>save(out+'/log.json',report);
const pause=t=>new Promise(r=>setTimeout(r,t));
const safe=s=>String(s).replace(/(invite|room|token|key)=[^ &\n]+/gi,'[code]').replace(/[\w-]{32,}/g,'[omitted]');
const wait=(p,fn,arg,timeout=9000)=>p.waitForFunction(fn,arg,{timeout});
const click=(p,s)=>p.locator(s).first().click({timeout:5800});
const action=(p,label)=>p.locator('#race-actions').getByRole('button',{name:label,exact:true}).click({timeout:6100});
const stamp=s=>{report.steps.push(s);console.log(s);store()};
async function capture(p,label){
  if(await p.evaluate(()=>document.querySelector('#club-panel').open||!!location.hash))return;
  await p.waitForTimeout(140);
  await p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
}
async function account(nick,url,touch=false){
  const c=await context(browser,{viewport:{width:1280,height:720},deviceScaleFactor:1.55,hasTouch:touch,isMobile:touch});
  const p=await c.newPage();pages.push(p);
  p.setDefaultTimeout(7500);
  p.on('pageerror',e=>report.errors.push(safe(e)));
  p.on('response',r=>{if(r.status()>=400)report.errors.push([r.status(),new URL(r.url()).pathname])});
  p.on('console',e=>{if(e.type()==='error')report.errors.push(safe(e.text()))});
  await p.route(/\/net\/time-attack\.js(\?.*)?$/,async route=>{
    const response=await route.fetch();
    let body=await response.text();
    body=body.replace('  const run=createTrial(course,model),inputs=[];',`
  const run=createTrial(course,model),inputs=[];
  const log=window.lab.testLap={model,course,group:!!group,ghost:!!target,go:0,rivals:0,seenMoving:false,
    ticks:0,gates:[],countdown:[],elapsed:0,contact:false,ready:false};
  const words=window.lab.testCommands;
  const inspect=()=>{log.ticks=run.ticks;log.gates=[...run.splits];log.contact=run.collided};
    `).replace('    const message=JSON.parse(e.data);',`
    const message=JSON.parse(e.data);
    if(message.ready){log.ready=true;log.start=message.start;log.splits=message.splits}
    if(message.rival){log.rivals++;if(message.rival.speed>3)log.seenMoving=true}
    if(message.heat?.done)log.final=message.heat.rows.map(({name,finish,out})=>({name,finish,out}));
    if(message.result){inspect();log.result=message.result}
    `).replace('    const command={...quantize(input),nitro:!!input.nitro};',`
    const ct=Math.max(0,Math.ceil(-elapsed/1000));
    if(ct!==log.countdown.at(-1))log.countdown.push(ct);
    let command={...quantize(input),nitro:!!input.nitro};`).replace('    while(run.ticks<due&&!run.done){',`
    while(run.ticks<due&&!run.done){
      const a=words?.[run.ticks];
      if(a)command={forward:a[0],right:a[1],brake:!!a[2],nitro:false,fourHigh:false,handbrake:false};`)
      .replace('      display.commit(run.state);','      display.commit(run.state);if(run.ticks%12===0)inspect();');
    if(!body.includes('let command=')||!body.includes('log.seenMoving=true'))throw Error('Trial probe anchors changed');
    await route.fulfill({response,body});
  });
  assert.equal(new URL(url).origin,origin);
  await p.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
  await wait(p,()=>document.getElementById('loading').hidden&&document.getElementById('club-panel').open,null,35000);
  assert(!new URL(p.url()).hash);
  await p.locator('#club-name').fill(nick);await click(p,'#club-join');
  await wait(p,()=>!document.getElementById('club-panel').open&&!document.getElementById('club-button').hidden);
  assert((await p.locator('#club-button').innerText()).includes(nick));
  return p;
}
async function commands(p,course,model,pace=1){
  const words=raceInputs(course,model,-1.3,pace);
  await p.evaluate(w=>{lab.testCommands=w;lab.testLap=null},words);
  return words.length-45;
}
async function ready(p){
  await wait(p,()=>lab.testLap?.ready&&document.body.classList.contains('racing'));
}
async function result(p,ticks,n=16,group=false){
  await wait(p,g=>document.querySelector('#race-dialog').open&&(!g||lab.testLap.final),group,n>20?135000:51000);
  const a=await p.evaluate(()=>lab.testLap);
  report.evidence.push(a);store();
  assert.equal(a.gates.length,n);assert.equal(a.result.ticks,ticks);assert.equal(a.ticks,ticks);
  assert(a.gates.every((x,i)=>x>(a.gates[i-1]??0)));assert.equal(a.contact,false);assert(a.result.clean);
  assert(a.countdown.includes(1)&&a.countdown.includes(2)&&a.countdown.includes(0));
  assert((await p.locator('.race-results').innerText()).includes(timeText(ticks)));
  return a;
}
async function daily(p){
  await p.keyboard.press('KeyJ');await click(p,'[data-chapter=club]');
  await wait(p,()=>document.querySelectorAll('.daily-list .daily-task').length===6);
  return p.locator('.daily-summary').innerText();
}
async function leaderboard(p,count){
  await wait(p,n=>document.querySelectorAll('.score-list tbody tr').length===n,count);
  return p.locator('.score-list tbody tr').allInnerTexts();
}
try{
  const a=await account('Глеб',base+'#invite='+room.host);
  await click(a,'#club-button');await click(a,'#room-create');
  await wait(a,()=>!!document.getElementById('club-url').value);
  const link=await a.locator('#club-url').inputValue();
  await click(a,'#club-close');
  const b=await account('Тест 02',link,true);
  stamp('two isolated profiles joined');
  const initial=await daily(b);assert.match(initial,/0 \/ 20 SP/);
  await capture(b,'club-tasks');await action(b,'В гараж');
  await click(a,'[data-person="2"]');
  await Promise.all(pages.map(p=>p.keyboard.press('KeyE')));
  for(const p of pages)await wait(p,()=>document.querySelector('#meet-count').textContent==='2');
  await a.keyboard.press('KeyG');await wait(a,()=>document.querySelectorAll('#meet-list button').length===1);
  await capture(a,'meeting');
  await click(a,'#meet-list button');await wait(a,()=>!document.querySelector('#meet-pin').hidden);
  await capture(a,'pin');await click(a,'#meet-pin');
  for(const [w,h] of [[390,844],[844,390]]){
    await b.setViewportSize({width:w,height:h});
    await b.locator('#meet-open').tap();await wait(b,()=>document.querySelectorAll('#meet-list button').length===1);
    await capture(b,w+'-meet');await b.locator('#meet-list button').tap();
    await wait(b,()=>!document.querySelector('#meet-pin').hidden);
    await capture(b,w+'-pin');await b.locator('#meet-pin').tap();
  }
  await b.setViewportSize({width:1060,height:706});
  const invite=async id=>{
    await a.keyboard.press('KeyG');await a.locator('#meet-track').selectOption(id);
    await click(a,'#meet-create-btn');await wait(b,()=>!document.querySelector('#meet-invite').hidden);
    await click(b,'#meet-invite');await click(b,'#meet-join');await click(a,'#meet-invite');
    await wait(a,()=>!document.querySelector('#meet-start').disabled);
  };
  await invite('garden');await capture(a,'garden-invitation');await click(a,'#meet-leave');
  for(const p of pages)await wait(p,()=>document.querySelector('#meet-invite').hidden);
  stamp('map, markers and cancelled garden invitation');
  const ta=await commands(a,'ferrum',2,.95),tb=await commands(b,'ferrum',0);
  await invite('ferrum');await capture(a,'invite');await click(a,'#meet-start');
  await Promise.all(pages.map(ready));
  await capture(b,'countdown');
  await wait(b,()=>lab.testLap.ticks>640,null,14000);
  await Promise.all([capture(a,'group-passat'),capture(b,'group-swift')]);
  const [ga,gb]=await Promise.all([result(a,ta,16,true),result(b,tb,16,true)]);
  assert(ga.start===gb.start&&ga.start>0);assert(ga.seenMoving&&gb.seenMoving);
  assert.deepEqual(ga.final,gb.final);assert.deepEqual(ga.final.map(r=>r.finish),[tb,ta]);
  assert.deepEqual(ga.result.earned,['standup']);assert.deepEqual(gb.result.earned,['standup']);
  await Promise.all([capture(a,'group-result-a'),capture(b,'group-result-b')]);
  stamp('two confirmed finishes and one shared clock, '+timeText(tb)+' / '+timeText(ta));
  await action(b,'Таблица лидеров');
  const rows=await leaderboard(b,2);assert(rows[0].includes('Тест 02')&&rows[1].includes('Глеб'));
  await capture(b,'leaders');
  await b.locator('.score-filters select').selectOption('2');
  assert((await leaderboard(b,1))[0].includes('Passat'));
  await b.locator('.score-filters button').nth(3).click();
  await wait(b,()=>document.querySelector('.score-list').textContent.includes('Пока нет финишей'));
  await b.locator('.score-filters button').first().click();await leaderboard(b,1);
  await capture(b,'leaders-model');
  await action(a,'В гараж');
  const tg=await commands(b,'ferrum',2);
  await click(b,'.score-list tbody button');
  await ready(b);await wait(b,()=>!document.querySelector('#ghost-target').hidden&&lab.testLap.ticks>1100,null,18000);
  await capture(b,'ghost');
  const ghost=await result(b,tg);
  assert.equal(ghost.ghost,true);assert(tg<ta);assert.deepEqual(ghost.result.earned,['owner']);
  await capture(b,'ghost-result');await action(b,'Задания');
  await wait(b,()=>document.querySelector('.daily-summary')?.innerText.includes('8 / 20 SP'));
  await capture(b,'after-ghost');await action(b,'В гараж');
  stamp('model filter and owner ghost verified');
  await click(b,'#race-open');await action(b,'На время');await ready(b);
  await pause(500);await b.keyboard.press('Escape');
  await wait(b,()=>document.getElementById('race-content').innerText.includes('Попытка прервана'));
  await capture(b,'cancel');await action(b,'В гараж');
  await b.reload({waitUntil:'domcontentloaded'});await wait(b,()=>document.getElementById('loading').hidden,null,35000);
  assert((await b.locator('#club-button').innerText()).includes('Тест 02'));
  await click(b,'#scores-open');await leaderboard(b,3);await capture(b,'rejoin');await click(b,'#race-close');
  stamp('cancel and fresh navigation preserve exactly three results');
  if(mode==='all'){
    await a.bringToFront();await click(a,'[data-person="6"]');await click(a,'#race-open');
    await a.locator('.race-card').nth(3).click();
    const t=await commands(a,'garden',6);await action(a,'На время');await ready(a);
    await wait(a,()=>lab.testLap.ticks>2320,null,32000);await capture(a,'garden-trial');
    const g=await result(a,t,61);assert(g.result.rank===1&&g.result.modelRank===1);
    await capture(a,'garden-result');await action(a,'Таблица лидеров');
    assert((await leaderboard(a,1))[0].includes('UNI-V'));await capture(a,'garden-table');
    stamp('garden solo trial 61/61, '+timeText(t));
  }
  assert.deepEqual(report.errors,[]);report.passed=true;
}catch(e){
  report.error=safe(e.stack);console.error(report.error);
  for(const [i,p] of pages.entries()){
    await capture(p,'issue-'+i).catch(()=>{});
    report.steps.push(await p.evaluate(()=>({title:document.querySelector('#race-heading')?.innerText,lap:lab.testLap,visible:document.visibilityState})).catch(()=>null));
  }
  process.exitCode=1;
}finally{store();await browser.close();room.child.kill()}
