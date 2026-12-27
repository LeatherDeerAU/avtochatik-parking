import {launch,context,pageFor,go,save,root,target,metadata,describe,percentile} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync,readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const inputs=JSON.parse(readFileSync(new URL('inputs.json',import.meta.url)));
const [name='reflections',passes='3',seconds='21']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),summary=[];
try{
  const path='ford',route=JSON.parse(readFileSync(root+'runs/reference/A0-ford.json')).rows.map(a=>[a[1],...a.slice(6,13)]);
  const variants=[['normal',640,.047],['half',320,.047],['frequent',640,.0],['slow',640,.098]];
  for(let turn=0;turn<+passes;turn++)for(const [kind,w,interval] of [...variants.slice(turn),...variants.slice(0,turn)]){
    const id=kind+'-'+turn,dest=out+'/'+id+'.json';
    if(existsSync(dest)){summary.push(JSON.parse(readFileSync(dest)).report);continue}
    const c=await context(browser),p=await pageFor(c);
    try{
      await instrument(p);
      await p.route(/\/offroad\/landscape\.js(\?.*)?$/,async r=>{
        const response=await r.fetch(),src=await response.text();
        assert(src.includes('clock.value-lastPass<.047')&&src.includes('WebGLRenderTarget(640,360'));
        await r.fulfill({response,body:src.replace('clock.value-lastPass<.047','clock.value-lastPass<'+interval)
          .replace('WebGLRenderTarget(640,360','WebGLRenderTarget('+w+','+w*9/16)});
      });
      await go(p,target('B',path));
      const meta=await metadata(p,browser);
      await p.waitForTimeout(2500);
      if(turn===0){
        await p.evaluate(()=>{lab.freeze=27.37});
        await p.waitForTimeout(200);
        await p.screenshot({path:out+'/'+kind+'.jpg',quality:98,scale:'css'});
        await p.evaluate(()=>{lab.freeze=undefined});
      }
      const data=await p.evaluate(async args=>{
        lab.begin(args);
        await new Promise(resolve=>{const check=()=>lab.active?requestAnimationFrame(check):resolve();check()});
        return {rows:lab.rows,gpu:lab.gpu,bad:lab.bad};
      },{commands:inputs[path].commands,route,duration:seconds*1000,profile:true});
      const report={id,kind,w,interval,...describe(data.rows.map(r=>r[0])),
        gpu95:percentile(data.gpu,.95),gpu50:percentile(data.gpu,.5),avgGPU:data.gpu.reduce((a,b)=>a+b)/data.gpu.length,
        gpuN:data.gpu.length,mirrorsHz:data.rows.filter(r=>r[15]>0).length/seconds,errors:p.errors};
      save(dest,{meta,report,...data});summary.push(report);save(out+'/manifest.json',summary);
      console.log(id,report.fps.toFixed(2),report.p95.toFixed(1),report.mirrorsHz.toFixed(2),report.avgGPU.toFixed(2),report.gpu95,p.errors.length);
      assert.deepEqual(p.errors,[]);
    }finally{await c.close()}
  }
}finally{await browser.close()}
