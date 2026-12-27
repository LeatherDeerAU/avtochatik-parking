import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='boot-cpu',vs='B',...paths]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
 for(const [index,v] of [...vs].entries())for(const k of paths.length?paths:['benois']){
  const c=await context(browser),p=await pageFor(c),cdp=await c.newCDPSession(p);
  try{
    await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:380});
    await cdp.send('Profiler.start');await go(p,target(v,k));
    if(k==='benois')await p.keyboard.press('KeyE');
    await p.keyboard.down('KeyW');await p.waitForTimeout(540);await p.keyboard.up('KeyW');
    const {profile}=await cdp.send('Profiler.stop');
    const data=await p.evaluate(()=>({ready:lab.ready,long:lab.long,speed:document.getElementById('speed-value').textContent}));
    const parent=new Map(),frames=new Map();
    for(const n of profile.nodes){
      const f=n.callFrame;
      for(const id of n.children||[])parent.set(id,n.id);
      const file=f.url.split('?')[0].split('/').pop();
      frames.set(n.id,[file,file+':'+(f.lineNumber+1)+' '+f.functionName]);
    }
    const leaf={},cost={},files={};
    for(const [i,n] of profile.samples.entries()){
      const ms=profile.timeDeltas[i]/1000;
      if(ms<0)continue;
      const stack=[],sources=new Set();
      for(let j=n;j;j=parent.get(j)){
        const [file,label]=frames.get(j);
        if(file)sources.add(file);stack.push(label);
      }
      for(const key of sources)files[key]=(files[key]||0)+ms;
      for(const key of new Set(stack))cost[key]=(cost[key]||0)+ms;
      leaf[stack[0]]=(leaf[stack[0]]||0)+ms;
    }
    const top=a=>Object.entries(a).sort((a,b)=>b[1]-a[1]).slice(0,200).map(([k,v])=>[k,Math.round(v)]);
    const row={...data,v,k,index,leaf:top(leaf),cost:top(cost),files:top(files),errors:p.errors};
    report.push(row);save(out+'/log.json',report);
    save(out+'/'+v+index+'-'+k+'.cpuprofile',profile);
    console.log(v,index,k,row.ready.toFixed(),row.files.slice(0,8));
    assert.deepEqual(p.errors,[]);assert(Number(row.speed)>1);
  }finally{await cdp.detach();await c.close()}
 }
}finally{await browser.close()}
