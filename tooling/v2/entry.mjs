import {launch,context,pageFor,go,save,root,target,metadata,describe} from './browser.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='initial',versions='AA',...paths]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch();
try{
  const log=[];
  for(const [index,v] of [...versions].entries())for(const k of paths.length?paths:['peat','benois']){
    const c=await context(browser),p=await pageFor(c);
    try{
      // Do not install response interceptors. Chromium disables its cache
      // while routing, which would invalidate a repeat navigation.
      await p.addInitScript(()=>{
        const departure={};
        window.departure=departure;
        addEventListener('keydown',e=>{
          if(e.code==='KeyW'&&e.isTrusted)departure.key=performance.now();
          if(e.code==='KeyE'&&e.isTrusted)departure.seat=performance.now();
        },true);
        addEventListener('DOMContentLoaded',()=>{
          const speed=document.getElementById('speed-value');
          const observe=new MutationObserver(()=>{
            if(!departure.key||Number(speed.textContent)<1)return;
            departure.response=performance.now();
            departure.kmh=Number(speed.textContent);
            departure.latency=departure.response-departure.key;
            observe.disconnect();
          });
          observe.observe(speed,{childList:true,subtree:true,characterData:true});
        });
      });
      for(const warm of [false,true]){
        await go(p,target(v,k));
        if(!await p.evaluate(()=>document.body.classList.contains('driving')))await p.keyboard.press('KeyE');
        await p.keyboard.down('KeyW');
        const data=await p.evaluate(async()=>{
          const nav=performance.getEntriesByType('navigation')[0];
          const at=performance.now();
          const dt=await new Promise(resolve=>{let last=0,a=[];function f(t){if(last)a.push(t-last);last=t;if(a.length<60)requestAnimationFrame(f);else resolve(a)}requestAnimationFrame(f)});
          const res=performance.getEntriesByType('resource').filter(e=>e.name.startsWith(location.origin)).map(e=>[new URL(e.name).pathname,e.transferSize,e.encodedBodySize,e.startTime,e.responseEnd]);
          const early=res.filter(e=>e[3]<=lab.ready);
          const finished=early.filter(e=>e[4]<=lab.ready);
          return {departure,finished:finished.length,finishedBytes:finished.reduce((n,e)=>n+e[1],nav.transferSize),html:nav.transferSize,firstResponse:nav.responseStart,ready:lab.ready,first:lab.first,after:lab.after,sampleAt:at,dt,resources:res,early:early.length,earlyBytes:early.reduce((n,e)=>n+e[1],nav.transferSize),bytes:res.reduce((n,e)=>n+e[1],nav.transferSize),models:early.filter(e=>e[0].endsWith('.glb')).map(e=>e[0]),long:lab.long};
        });
        await p.keyboard.up('KeyW');
        assert(data.departure.response>data.departure.key,'No indication of motion after W in '+v+' / '+k);
        await p.keyboard.down('Space');
        const meta=await metadata(p,browser);
        if(!log.length)console.log(meta);
        if(!warm)await p.screenshot({path:out+'/'+v+index+'-'+k+'-entry.jpg',quality:96,scale:'css'});
        await p.keyboard.up('Space');
        const row={index,v,k,warm,meta,...data,frames:describe(data.dt),errors:p.errors.slice()};
        log.push(row);save(out+'/entry.json',log);
        console.log(v,index,k,warm?'warm':'cold',Math.round(data.ready),Math.round(data.first),data.early,data.earlyBytes,data.models.length,row.frames.fps.toFixed(1),data.departure.response.toFixed(1),p.errors.length);
        assert.deepEqual(p.errors,[]);
      }
    }finally{await c.close()}
  }
}finally{await browser.close()}
