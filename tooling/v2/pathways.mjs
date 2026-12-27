// Test direct local links and keyboard navigation on the packaged game.
// No response interception, object injection, profile changes or admin APIs.
import {launch,context,pageFor,go,target,root,save,metadata} from './browser.mjs';
import {trips,chapters} from '../../dist/route-book.js';
import {carDescriptions} from '../../dist/vehicles.js';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='pathways',v='C']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),c=await context(browser),p=await pageFor(c);
const log={v,errors:p.errors,keys:[],launches:[],mud:[],rescue:[]};
const store=()=>save(out+'/log.json',log);
const shot=async label=>p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
const press=k=>p.keyboard.press(k);
const wait=async s=>p.locator(s).waitFor({state:'visible',timeout:8500});
async function open(query,online=0){
  const href=target(v,query,online);
  await go(p,href);
  await p.waitForFunction(()=>document.getElementById('loading').hidden);
  assert.equal(p.url(),href);assert.deepEqual(p.errors,[]);return href;
}
async function chosen(key){
  await wait('#journey[open]');
  await p.locator('#trip-picture').evaluate(o=>o.decode());
  const info=await p.evaluate(()=>{
    const $=s=>document.querySelector(s),text=s=>$(s).textContent.trim();
    const selected=$('#trip-list [aria-pressed=true]');
    const r=selected.getBoundingClientRect(),clip=$('.trip-catalog').getBoundingClientRect();
    const center=document.elementFromPoint(r.left+r.width*.5,r.top+r.height*.5);
    return {selected:selected.dataset.trip,go:text('#trip-go'),title:text('#trip-name'),model:text('#trip-model'),
      focus:document.activeElement?.id,all:text('#trip-done'),tips:$('#trip-steps').children.length,
      top:r.top-clip.top,bottom:clip.bottom-$('#trip-catalog-nav').offsetHeight-r.bottom,
      visible:selected.contains(center),chapter:$('#trip-tabs [aria-pressed=true]')?.dataset.chapter,
      loaded:$('#trip-picture').naturalWidth};
  });
  assert.equal(info.selected,key);
  const t=trips.find(t=>t.key===key);
  assert.equal(info.title,t.title);
  assert.equal(info.focus,'trip-go');
  assert.equal(info.all,'0 / 22');
  assert(info.visible&&info.top>=-1&&info.bottom>=-1&&info.tips===2&&info.loaded>250,JSON.stringify(info));
  return info;
}
async function start(t,combo=false){
  const query=combo?'guide=garage&convoy=1':'guide='+t.key;
  const href=await open(query,+combo);
  const info=await chosen(t.key);
  assert.equal(info.go,combo?'В онлайн':'На старт');
  assert.equal(info.model,carDescriptions[t.model].name);
  if(combo)assert.equal(info.chapter,'pair');
  const started=performance.now();
  await press('Enter');
  await p.locator('#journey').waitFor({state:'hidden',timeout:9000});
  await wait(t.race?'#race-hud':'#trip-hud');
  const current=await p.evaluate(()=>({
    place:document.getElementById('place').value,
    camera:document.body.classList.contains('driving'),driver:document.getElementById('mode-label').textContent,
    key:document.body.dataset.lesson,hint:document.getElementById('trip-status').textContent,
    race:!document.getElementById('race-hud').hidden
  }));
  assert.equal(current.place,t.place??'benois');
  assert.equal(current.race,!!t.race);
  if(!t.race)assert.equal(current.key,t.key);
  log.launches.push({href,info,current,ms:performance.now()-started,combo});store();
  console.log(t.key,combo?'convoy':'solo',current.driver,current.place,info.chapter);
  if(combo||['trophy','small','northern','metal'].includes(t.key))await shot(combo?'convoy':t.key);
}
try{
  await open('place=benois');
  log.spec=await metadata(p,browser);
  await press('KeyJ');
  for(const key of chapters[0][2]){
    if(log.keys.length)await press('ArrowDown');
    log.keys.push(await chosen(key));
  }
  await press('ArrowUp');log.keys.push(await chosen('ford'));await shot('keyboard');
  await press('KeyJ');await p.locator('#journey').waitFor({state:'hidden'});
  await press('KeyJ');log.keys.push(await chosen('parking'));
  await press('Enter');await wait('#trip-hud');
  assert.equal(await p.locator('body').getAttribute('data-lesson'),'parking');
  await press('KeyJ');const returnTo=await chosen('parking');
  assert.equal(returnTo.go,'Сначала');log.keys.push(returnTo);
  await press('Escape');await p.locator('#journey').waitFor({state:'hidden'});await wait('#trip-hud');
  await open('guide=start');
  log.keys.push(await chosen('parking'));store();
  for(const t of trips.filter(t=>!t.pair))await start(t);
  await start(trips.find(t=>t.key==='garage'),true);
  for(const model of ['pajero','jimny']){
    const href=await open('place=shapki&stop=mud&car='+model);
    await wait('#trail-open');
    const read=()=>p.locator('#layout').innerText();
    const gears=[await read()];
    for(const input of ['button','KeyH','KeyH']){
      if(input==='button')await p.locator('#layout').click();else await press(input);
      await p.waitForFunction(last=>document.getElementById('layout').innerText!==last,gears.at(-1),{timeout:2400});
      gears.push(await read());
      if(gears.at(-1).includes('4L'))await shot('mud-'+model);
    }
    const driver=await p.locator('#mode-label').innerText();
    assert(driver.includes(model==='pajero'?'Mini':'Jimny'),driver);
    assert.deepEqual(gears.map(x=>x.match(/(4L|4H|2H)/)?.[0]),['4H','4L','2H','4H']);
    log.mud.push({href,driver,gears});store();
  }
  for(const model of ['pajero','jimny']){
    const href=await open('place=shapki&stop=peat&car='+model+'&guide=rescue',1);
    await wait('#trip-hud');
    await p.waitForFunction(()=>document.getElementById('trail-online').textContent.includes('Онлайн'),null,{timeout:8500});
    assert.equal(await p.locator('body').getAttribute('data-lesson'),'rescue');
    const driver=await p.locator('#mode-label').innerText();
    assert(driver.includes(model==='pajero'?'Mini':'Jimny'));
    log.rescue.push({href,driver,goal:await p.locator('#trip-status').innerText()});store();
    await shot('rescue-'+model);
  }
  assert.deepEqual(p.errors,[]);
  log.passed=true;
}catch(e){
  log.error=String(e.stack);console.error(log.error);
  await shot('error').catch(()=>{});process.exitCode=1;
}finally{store();await browser.close()}

