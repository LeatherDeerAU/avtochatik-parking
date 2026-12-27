// Inspect the game's own 120-interval meter. It is intentionally distinct
// from the 21 s runs, real GPU timers, and sample-based CPU profiler.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync,readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='quick',versions='AB',...routes]=process.argv.slice(2);
const starts=JSON.parse(readFileSync(new URL('inputs.json',import.meta.url)));
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const result=out+'/manifest.json';
const browser=await launch(),report=existsSync(result)?JSON.parse(readFileSync(result)):[];
async function meter(p,v,k,mode){
  await p.waitForFunction(mode=>document.querySelector('output[data-done="'+mode+'"]'),mode,{timeout:9200});
  const data=await p.evaluate(mode=>{
    const lines=document.querySelector('output[data-done="'+mode+'"]').textContent.split('\n');
    return {lines,info:lab.info()};
  },mode);
  const values=line=>line.match(/[\d.]+/g).map(Number);
  assert(data.lines[1].includes('n=120'));
  const [fps,p95]=values(data.lines[2].replace('p95',''));
  assert(fps>0&&p95>0);
  const [calls,tris,reflected]=values(data.lines[3]);
  const motion=mode==='motion'?data.lines[4].match(/шаг p95 ([\d.]+) см · камера p95 ([\d.]+) см/):null;
  if(mode==='motion')assert(motion);
  const item={v,k,mode,fps,p95,calls,tris,reflected,stepCM:motion?+motion[1]:null,cameraCM:motion?+motion[2]:null,...data,errors:p.errors};
  report.push(item);save(out+'/manifest.json',report);
  console.log(v,k,mode,fps,p95,item.stepCM,item.cameraCM);
  assert.deepEqual(p.errors,[]);
}
try{
 for(const k of routes.length?routes:['benois','feodo','ford','peat','ridge'])for(const v of versions){
  if(report.some(t=>t.mode==='motion'&&t.k===k&&t.v===v&&!t.errors.length))continue;
  const c=await context(browser),p=await pageFor(c);
  try{
    await instrument(p);
    await go(p,target(v,k)+'&bench=1');
    await p.waitForFunction(()=>document.querySelector('#loading').hidden);
    if(k==='benois'){
      await meter(p,v,k,'detail');
      await p.click('#lineup');await meter(p,v,k,'lineup');
      await p.click('#aerial');await meter(p,v,k,'aerial');
    }
    await p.evaluate(start=>lab.stage(start),starts[k].start);
    await p.waitForTimeout(600);
    await p.keyboard.down('KeyW');
    // The straight line at the ford reaches deep water just before the
    // end of the meter's 120 frames. Steer right over the sand bank.
    if(k==='ford'){
      await p.waitForTimeout(1060);
      await p.keyboard.press('KeyD',{delay:155});
    }
    await meter(p,v,k,'motion');
    await p.keyboard.up('KeyW');
  }finally{await c.close()}
 }
}finally{await browser.close()}
