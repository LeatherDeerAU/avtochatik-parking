// Independent Chromium transport accounting. Resource Timing sometimes
// charges encoded body size on revalidation. Inspect actual HTTP responses
// and transfer sizes with CDP, without disabling the HTTP cache or routing.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='wire',versions='ABABAB']=process.argv.slice(2),out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),record=[];
const sum=(a,f)=>a.reduce((n,t)=>n+f(t),0);
try{
  for(const [index,v] of [...versions].entries())for(const k of ['peat','benois']){
    const c=await context(browser),p=await pageFor(c),client=await c.newCDPSession(p);
    try{
      await client.send('Network.enable');
      const map=new Map();
      const item=id=>{if(!map.has(id))map.set(id,{id});return map.get(id)};
      client.on('Network.requestWillBeSent',r=>{
        if(!r.request.url.startsWith('http://127.0.0.1:'))return;
        const u=new URL(r.request.url);
        Object.assign(item(r.requestId),{path:u.pathname,versioned:u.searchParams.has('v'),url:u.pathname+u.search,wallMs:r.wallTime*1000});
      });
      client.on('Network.requestServedFromCache',e=>item(e.requestId).cached=true);
      client.on('Network.responseReceivedExtraInfo',e=>item(e.requestId).code=e.statusCode);
      client.on('Network.responseReceived',e=>{
        const r=e.response;
        Object.assign(item(e.requestId),{disk:r.fromDiskCache,service:r.fromServiceWorker,status:r.status,
          immutable:/immutable/.test(r.headers['Cache-Control']||r.headers['cache-control']||'')});
      });
      client.on('Network.loadingFinished',e=>item(e.requestId).wire=e.encodedDataLength);
      for(const warm of [false,true]){
        map.clear();await go(p,target(v,k));
        if(!await p.evaluate(()=>document.body.classList.contains('driving')))await p.keyboard.press('KeyE');
        await p.keyboard.down('KeyW');await p.waitForTimeout(1200);await p.keyboard.up('KeyW');
        const ready=await p.evaluate(()=>({zero:performance.timeOrigin,ready:lab.ready,
          list:[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].filter(e=>e.name.startsWith(location.origin))
            .map(e=>{const u=new URL(e.name);return {url:u.pathname+u.search,reported:e.transferSize,body:e.encodedBodySize,start:e.startTime}})}));
        const remaining=ready.list.slice();
        const rows=[...map.values()].filter(r=>!!r.path).map(o=>{
          const i=remaining.findIndex(e=>e.url===o.url);
          const match=i<0?undefined:remaining.splice(i,1)[0];
          return {...o,clock:o.wallMs-ready.zero,...match};
        });
        const cut=rows.filter(t=>(t.start??t.clock)<=ready.ready);
        const summary=a=>({n:a.length,wire:sum(a,t=>t.wire||0),reported:sum(a,t=>t.reported||0),
          revalidated:a.filter(t=>t.code===304).length,direct:a.filter(t=>t.code===200).length,
          cached:a.filter(t=>t.cached||t.disk||t.wire===0).length,
          immutable:a.filter(t=>t.immutable).length,untracked:a.filter(t=>t.wire==null).map(t=>t.path)});
        const early=summary(cut),all=summary(rows);
        record.push({index,v,k,warm,ready:ready.ready,early,all,rows,remaining,errors:p.errors.slice()});
        save(out+'/manifest.json',record);
        console.log(index,v,k,warm,early.n,early.wire,early.reported,early.revalidated,early.cached,early.untracked.length);
        assert.equal(p.errors.length,0);assert(early.n>40&&!rows.some(t=>t.service||t.status>=400));
      }
    }finally{await client.detach();await c.close()}
  }
}finally{await browser.close()}
