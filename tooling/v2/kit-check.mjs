// Smoke test of a fresh extraction. Use only visible website controls and
// trusted browser inputs. No route overrides, init scripts, JS patches,
// direct state writes, simulated clocks or access to the private server.
import {launch,pageFor,target,routes,root,save} from './browser.mjs';
import {readFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const name=process.argv[2]||'packaged';
const v='C',base=new URL(target(v,'benois')).origin,out=root+'runs/'+name;
assert.equal(base,'http://127.0.0.1:4363');
mkdirSync(out,{recursive:true});
const dist='avtochatik-v2/dist/';
const checksums=JSON.parse(readFileSync(root+'package.json.checksums'));
const files=new Map(Object.entries(checksums.files).filter(([k])=>k.startsWith(dist)).map(([k,h])=>['/'+k.slice(dist.length),h]));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const report={archive:checksums.sha256,origin:base,http:{},assets:{},shots:[],net:[],errors:[]};
const store=()=>save(out+'/manifest.json',report);
const binary=/^\/assets\/[^/]+\/.+\.(?:glb|hdr|jpg|webp|ktx2|wasm|bin|json|png)$/;
const version=(path,sha)=>binary.test(path)?'?v='+sha.slice(0,20):'';
for(const [path,sha] of files){
  const suffix=version(path,sha);
  const r=await fetch(base+path+suffix);
  assert.equal(r.status,200,path);
  const bytes=new Uint8Array(await r.arrayBuffer());
  assert.equal(hash(bytes),sha,path);
  const etag=r.headers.get('etag'),policy=r.headers.get('cache-control');
  if(suffix)assert.match(policy,/immutable/,path);
  else assert.equal(policy,'no-cache',path);
  assert(etag);
  report.http[path]={bytes:bytes.length,sha,etag,policy};
}
for(const path of ['/world.js','/assets/models/jimny-jb74.glb']){
  const r=await fetch(base+path,{headers:{'If-None-Match':report.http[path].etag}});
  assert.equal(r.status,304,path);
  assert.equal(r.headers.get('cache-control'),'no-cache');
}
const immutable=Object.values(report.http).filter(r=>r.policy.includes('immutable')).length;
console.log('HTTP',files.size,'content-verified',immutable,'immutable');
store();

const browser=await launch(),pending=[],pages=[];
const wait=(p,f,arg,timeout=18500)=>p.waitForFunction(f,arg,{timeout});
async function open(route,online=0){
  const c=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1.75,locale:'ru-RU'});
  const p=await pageFor(c);pages.push(p);
  p.setDefaultTimeout(15500);
  p.on('websocket',socket=>{
    report.net.push(socket.url());
    if(socket.url()!==base.replace(/^http/,'ws')+'/net')report.errors.push(socket.url());
  });
  p.on('response',r=>{
    const url=new URL(r.url());
    if(url.protocol==='data:'||url.protocol==='blob:')return;
    if(url.origin!==base){report.errors.push(url.href);return}
    const path=url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname);
    if(path==='/club/me')return;
    const sha=files.get(path);
    pending.push((async()=>{
      assert(sha,'Unlisted file '+path);
      assert(r.ok(),r.status()+' '+path);
      if(version(path,sha))assert.equal(url.search,version(path,sha),path);
      const body=await r.body();
      assert.equal(hash(body),sha,path);
      const stat=report.assets[path]??={sha,bytes:body.length,hits:0};
      stat.hits++;
    })().catch(e=>report.errors.push([path,String(e)])));
  });
  const result=await p.goto(target(v,route,online),{waitUntil:'domcontentloaded'});
  assert(result.ok());
  await wait(p,()=>document.getElementById('loading').hidden,null,45000);
  assert(!await p.locator('#error').isVisible());
  return p;
}
async function shot(p,label){
  await p.waitForTimeout(225);
  const detail=await p.evaluate(()=>{
    const text=k=>document.getElementById(k)?.innerText;
    return {place:document.getElementById('place').value,driver:text('mode-label'),speed:text('speed-value'),
      task:text('trip-status'),tip:text('trip-tip'),crew:text('winch-target'),drive:document.body.classList.contains('driving'),
      count:text('trip-done'),finished:document.getElementById('trip-hud')?.classList.contains('finished'),
      testInterface:typeof window.lab!=='undefined'||typeof window.__review!=='undefined'};
  });
  await p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
  assert(!detail.testInterface);
  report.shots.push({label,...detail});
  console.log(label,detail.place,detail.task,detail.tip);
  store();return detail;
}
const visible=(p,q)=>p.locator(q).waitFor({state:'visible'});
const click=(p,q)=>p.locator(q).click();
const press=(p,key)=>p.keyboard.press(key);
const select=async(p,id)=>{
  await p.selectOption('#place',id);
  await wait(p,id=>document.querySelector('#place').value===id&&
    document.body.classList.contains('forest')===['north','shapki'].includes(id),id);
};
try{
  const p=await open('benois');
  assert.equal((await shot(p,'garage')).place,'benois');
  await press(p,'KeyJ');await visible(p,'#journey');
  assert.equal(await p.locator('#trip-name').innerText(),'Первая парковка');
  await click(p,'#trip-go');await visible(p,'#trip-hud');
  await p.waitForTimeout(450);await p.keyboard.down('KeyW');
  await wait(p,()=>document.querySelector('#trip-tip').textContent.startsWith('Тормози'));
  await p.waitForTimeout(165);await p.keyboard.up('KeyW');await p.keyboard.down('Space');
  await visible(p,'#trip-hud.finished');await p.keyboard.up('Space');
  assert((await shot(p,'parking')).finished);
  await click(p,'#arrival-map');await click(p,'#trip-index');
  assert.equal(await p.locator('#trip-list [data-trip]').count(),23);
  await click(p,'[data-filter=left]');
  assert.equal(await p.locator('#trip-list [data-trip]').count(),22);
  await shot(p,'journal');
  await click(p,'[data-trip=large]');await click(p,'#trip-go');
  await wait(p,()=>document.querySelector('#place').value==='north'&&!document.querySelector('#journey').open);
  await p.waitForTimeout(1700);await p.keyboard.down('KeyW');
  await wait(p,()=>Number(document.querySelector('#speed-value').innerText)>3);
  assert((await shot(p,'north')).drive);await p.keyboard.up('KeyW');
  await click(p,'#trip-hud');await click(p,'#trip-garage');
  await wait(p,()=>!document.body.classList.contains('forest')&&!document.querySelector('#journey').open);
  await select(p,'garden');await p.waitForTimeout(1300);
  await press(p,'KeyE');await visible(p,'#speed-value');
  await p.keyboard.down('KeyW');
  await wait(p,()=>Number(document.querySelector('#speed-value').innerText)>6);
  await shot(p,'garden');await p.keyboard.up('KeyW');await p.keyboard.down('Space');
  await p.waitForTimeout(1100);await p.keyboard.up('Space');
  assert(Object.keys(report.assets).some(k=>k.startsWith('/assets/district/r')));
  await Promise.all(pending);await p.context().close();

  const mini=await open(routes.peat+'&guide=rescue',1),jimny=await open(routes.jimny+'&guide=rescue',1);
  for(const win of [mini,jimny]){
    await visible(win,'#winch-assist');
    await wait(win,()=>!/скопир|Подключаемся/.test(document.querySelector('#trip-tip').innerText));
  }
  await shot(jimny,'mate');
  await mini.keyboard.down('KeyW');
  await wait(mini,()=>document.querySelector('#winch-assist span').innerText==='Позвать'&&Number(document.querySelector('#speed-value').innerText)<1);
  await mini.keyboard.up('KeyW');await mini.waitForTimeout(430);
  await shot(mini,'peat');
  await press(mini,'KeyT');
  await wait(mini,()=>document.querySelector('#winch-assist').getAttribute('aria-pressed')==='true');
  await wait(jimny,()=>/напарника|Зацепи машину/.test(document.getElementById('trip-tip').innerText));
  for(let n=0;n<36;n++){
    if((await jimny.locator('#trip-tip').innerText()).includes('Зацепи машину'))break;
    await press(jimny,'KeyQ');await jimny.waitForTimeout(135);
  }
  assert.match(await jimny.locator('#trip-tip').innerText(),/Зацепи машину/);
  await press(jimny,'KeyF');
  for(const win of [mini,jimny])await visible(win,'#winch-reel');
  await jimny.keyboard.down('Space');await jimny.keyboard.down('KeyL');
  await jimny.waitForTimeout(950);await shot(jimny,'pull');await shot(mini,'rope');
  for(const win of [mini,jimny])await visible(win,'#trip-hud.finished');
  await jimny.keyboard.up('KeyL');await jimny.keyboard.up('Space');
  for(const win of [mini,jimny])await press(win,'Escape');
  if(await jimny.locator('#winch-reel').isVisible())await press(jimny,'KeyF');
  for(const [i,win] of [mini,jimny].entries()){
    assert((await shot(win,'finish-'+i)).finished);
    await select(win,'benois');
    await visible(win,'#daily-open');await win.waitForTimeout(1150);
    const back=await shot(win,'back-'+i);
    assert.equal(back.place,'benois');assert.equal(back.drive,false);
    await press(win,'KeyJ');await click(win,'#trip-index');await click(win,'[data-filter=done]');
    assert.equal(await win.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),'rescue');
  }
  assert.equal(report.net.length,2);
  await Promise.all(pending);
  assert.deepEqual(report.errors,[]);
  for(const win of pages)assert.deepEqual(win.errors,[]);
  const assets=Object.keys(report.assets);
  for(const part of ['.ktx2','.wasm','.glb','/offroad/workers/','/assets/district/r','/routes/','/lod/']){
    assert(assets.some(k=>k.includes(part)),part);
  }
  console.log('Verified',assets.length,'unique paths through live play');
  report.passed=true;
}catch(e){
  report.error=String(e.stack);
  for(const [i,win] of pages.entries())if(!win.isClosed())await shot(win,'issue-'+i).catch(()=>{});
  throw e;
}finally{
  report.pageErrors=pages.map(p=>p.errors);
  await browser.close();await Promise.allSettled(pending);store();
}
