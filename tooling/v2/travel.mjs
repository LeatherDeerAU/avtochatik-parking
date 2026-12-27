import {launch,context,pageFor,go,target,root,save,metadata,describe} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='travel',versions='AB']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch();
try{
 for(const v of versions){
  const c=await context(browser),p=await pageFor(c),cdp=await c.newCDPSession(p);
  try{
    await instrument(p);
    await go(p,target(v,'peat'));
    const meta=await metadata(p,browser);
    const record={meta,samples:[],checks:[]};
    const shot=async label=>p.screenshot({path:out+'/'+v+'-'+label+'.jpg',quality:94,scale:'css'});
    const untilQuiet=async()=>p.waitForFunction(()=>{const t=lab.trail.load.stats?.();return !t||!t.previews&&!t.flying&&!t.completed&&!t.pending},null,{timeout:12000});
    const sample=async()=>{
      await cdp.send('HeapProfiler.collectGarbage');
      return p.evaluate(()=>({...lab.info(),tiles:lab.trail.load.stats?.()}));
    };
    await untilQuiet();await p.waitForFunction(()=>document.getElementById('loading').hidden);await p.waitForTimeout(300);await shot('start');
    record.samples.push(await sample());
    for(const n of [9,8,2,4,7,9,8,2,4,7]){
      const data=await p.evaluate(async n=>{
        const before=performance.now();
        lab.resources().forest.jump(n);
        const returned=performance.now(),g=lab.selectedCar().group.position;
        const key=Math.floor(g.x/32)+4096*Math.floor(g.z/32);
        const nearby=new Set();
        for(const child of lab.resources().forest.group.children){
          if(!child.geometry?.attributes.tracks)continue;
          const p=child.geometry.attributes.position;
          if(p.count>100)nearby.add(p.getX(0)/32+4096*p.getZ(0)/32);
        }
        let floor=true;
        for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++)floor&&=nearby.has(key+x+z*4096);
        const times=[];
        await new Promise(resolve=>{let old=before;function next(t){if(t>old){times.push(t-old);old=t}if(t-before<1250)requestAnimationFrame(next);else resolve()}requestAnimationFrame(next)});
        return {syncMs:returned-before,floor,times};
      },n);
      await untilQuiet();
      assert(data.floor);
      const entry={stop:n,...data,distribution:describe(data.times),...await sample()};
      record.samples.push(entry);
      console.log(v,n,entry.syncMs.toFixed(1),Math.round(entry.memory.heap/1048576),entry.memory.geometries,entry.tiles?.loaded);
      save(out+'/'+v+'.json',record);
    }
    const checks=record.checks;
    if(v!=='A'){
      const orig=p.errors.length;
      await p.route('**/assets/models/golf-gt.glb*',r=>r.abort('failed'),{times:1});
      await p.evaluate(()=>lab.selectLocation('benois'));
      const failed=await p.evaluate(()=>lab.info());
      assert.equal(failed.place,'shapki');assert.equal(failed.driver,7);
      checks.push({recoverable:'Golf transfer rejected',errors:p.errors.splice(orig)});
      await p.evaluate(()=>Promise.all([lab.selectLocation('benois'),lab.selectLocation('shapki')]));
      assert.equal(await p.evaluate(()=>lab.info().place),'shapki');
    }
    for(const location of ['benois','ferrum','feodosiyskaya','coast','benois','shapki','benois']){
      await p.evaluate(id=>lab.selectLocation(id),location);
      await p.waitForTimeout(380);
      const item=await p.evaluate(()=>lab.info());checks.push(item);
      assert.equal(item.place,location);
      if(location==='benois')assert.equal(item.driver,0);
      if(location==='shapki')await untilQuiet();
      await shot(location);
    }
    assert.equal(await p.evaluate(()=>lab.cars.filter(c=>c.group.visible).length),8);
    assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.participant img')].filter(el=>el.naturalWidth>80).length),8);
    await p.locator('[data-person="7"]').click();await p.locator('#trail-enter').click();
    await p.waitForFunction(()=>lab.info().place==='shapki');
    assert.equal(await p.evaluate(()=>lab.info().driver),7);
    await p.evaluate(()=>{for(const n of [8,7,9,1,7])lab.resources().forest.jump(n)});
    await untilQuiet();
    record.last=await sample();
    record.errors=p.errors;
    save(out+'/'+v+'.json',record);
    assert.deepEqual(p.errors,[]);
    console.log(v,'travel complete',record.last.tiles);
  }finally{await c.close()}
 }
}finally{await browser.close()}
