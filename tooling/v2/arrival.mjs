// Follow a normal cold/warm navigation without intercepting the HTTP cache.
// Track the compilation debt around first input independently from entry.mjs.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='arrival',versions='B',...paths]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),log=[];
try{
 for(const [index,v] of [...versions].entries())for(const k of paths.length?paths:['benois','peat']){
  const c=await context(browser),p=await pageFor(c),cdp=await c.newCDPSession(p);
  try{
    await cdp.send('Network.enable');
    let requests;
    const take=id=>requests.get(id)||{};
    cdp.on('Network.requestWillBeSent',({requestId,request})=>{
      const {pathname,search,hostname}=new URL(request.url);
      if(hostname==='127.0.0.1')requests.set(requestId,{url:pathname+search});
    });
    cdp.on('Network.requestServedFromCache',({requestId})=>{take(requestId).memory=true});
    cdp.on('Network.responseReceived',({requestId,response:r})=>{
      const q=take(requestId);
      q.status=r.status;q.disk=!!r.fromDiskCache;
      q.policy=r.headers['Cache-Control']||r.headers['cache-control'];
    });
    cdp.on('Network.responseReceivedExtraInfo',({requestId,statusCode})=>{take(requestId).statusCode=statusCode});
    cdp.on('Network.loadingFinished',({requestId,encodedDataLength})=>{take(requestId).wire=encodedDataLength});
    await p.addInitScript(()=>{
      const gst=WebGL2RenderingContext.prototype,source=gst.shaderSource,attach=gst.attachShader;
      const fragments=new WeakMap(),names=new WeakMap(),frames=[],uses=[],events=[];
      window.work={frames,uses,events};
      let t0;
      function frame(t){
        if(lab.ready){
          t0??=lab.ready;
          frames.push([t,performance.now()]);
          if(performance.now()-t0>3700)return;
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
      addEventListener('keydown',e=>events.push([performance.now(),e.code]),true);
      gst.shaderSource=function(s,txt){
        if(txt.includes('gl_FragColor')||txt.includes('pc_fragColor')){
          const tag=(txt.includes('lodAmount')?'fade ':'')+(txt.match(/#define SHADER_TYPE (\S+)/)?.[1]||'other');
          fragments.set(s,tag);
        }
        return source.apply(this,arguments);
      };
      gst.attachShader=function(pr,s){
        if(fragments.has(s))names.set(pr,fragments.get(s));
        return attach.apply(this,arguments);
      };
      const use=gst.getProgramInfoLog;
      gst.getProgramInfoLog=function(program){
        const t=performance.now();
        try{return use.apply(this,arguments)}
        finally{uses.push([t,performance.now()-t,names.get(program)])}
      };
    });
    for(const warm of [false,true]){
      requests=new Map();
      await go(p,target(v,k));
      if(!await p.evaluate(()=>document.body.classList.contains('driving')))await p.keyboard.press('KeyE');
      await p.keyboard.down('KeyW');await p.waitForTimeout(1620);await p.keyboard.up('KeyW');
      const data=await p.evaluate(()=>({...work,ready:lab.ready,long:lab.long,speed:document.getElementById('speed-value').textContent}));
      const http=[...requests.values()];
      const late=data.uses.filter(a=>a[0]>=data.ready),groups={};
      for(const [,time,key] of late)groups[key]=(groups[key]||0)+time;
      const mb=http.reduce((s,r)=>s+(r.wire||0),0)/1048576;
      const gaps=data.frames.slice(1).map((a,i)=>a[1]-data.frames[i][1]);
      const row={index,v,k,warm,mb,groups,firstKey:data.events[0][0]-data.ready,maxGap:Math.max(...gaps),...data,http,errors:p.errors};
      log.push(row);save(out+'/log.json',log);
      console.log(index,v,k,warm,mb.toFixed(2),data.ready.toFixed(),row.firstKey.toFixed(),row.maxGap.toFixed(),groups);
      assert.deepEqual(p.errors,[]);assert(Number(row.speed)>1);
    }
  }finally{await cdp.detach();await c.close()}
 }
}finally{await browser.close()}
