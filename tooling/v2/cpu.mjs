// Separate Chromium sampling pass. Frame times from this run must not be
// included in the uninstrumented comparison. Durations are main-thread wall
// times for submission, not GPU execution or time in parallel workers.
import {save,percentile} from './browser.mjs';
function summarize(profile){
  const frames=new Map(),parent=new Map(),byStack={},byFunction={};
  for(const n of profile.nodes){
    frames.set(n.id,n.callFrame);
    for(const child of n.children||[])parent.set(child,n.id);
  }
  let sum=0;
  for(const [i,id] of (profile.samples||[]).entries()){
    const dt=profile.timeDeltas[i]*.001;
    if(!(dt>0))continue;
    sum+=dt;
    const chain=[];
    for(let k=id;k;k=parent.get(k))chain.push(frames.get(k));
    const top=chain[0],file=top.url.split('?')[0].split('/').slice(-2).join('/');
    const name=top.functionName||'(anonymous)',label=file?file+' '+name:name;
    const names=chain.map(n=>n.functionName);
    const files=chain.map(n=>n.url).join(' ');
    const type=name==='(garbage collector)'?'gc':name==='(idle)'?'idle':
      names.some(n=>/^onFirstUse|^WebGLProgram$/.test(n))?'shader':
      names.includes('shadowPass')?'shadow':
      names.includes('mirrorPass')?'mirror':names.includes('scenePass')?'draw':
      names.some(n=>/^(updateDriving|stepTrail|advance|moveOnline|trailOnline)$/.test(n))?'drive':
      names.includes('drawMinimap')?'map':
      names.some(n=>/^(updateCamera|updateSunShadow)$/.test(n))?'camera':
      /terrain-|tile-data|landscape|stream\.js/.test(files)?'stream':
      /GLTFLoader|GLTFParser|KTX2Loader|basis_transcoder|meshopt|RGBELoader/.test(files)?'assets':
      names.includes('animate')?'otherFrame':name==='(program)'?'program':'tasks';
    byStack[type]=(byStack[type]||0)+dt;
    byFunction[label]=(byFunction[label]||0)+dt;
  }
  return {ms:sum,byStack,byFunction:Object.entries(byFunction).sort((a,b)=>b[1]-a[1]).slice(0,40)};
}
export async function beginProfile(p){
  const cdp=await p.context().newCDPSession(p);
  await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:500});
  await p.evaluate(()=>{
    const r=lab.renderer,shadow=r.shadowMap;
    const render=r.render,depth=shadow.render;
    const rows=lab.charges=[];
    let charge;
    shadow.render=function shadowPass(...args){
      const start=performance.now();
      try{return depth.apply(this,args)}
      finally{if(charge)charge[3]+=performance.now()-start}
    };
    function mirrorPass(args){return render.apply(r,args)}
    r.render=function scenePass(scene,cam){
      if(!lab.active||scene!==lab.scene)return render.apply(this,arguments);
      const stamp=lab.elapsed;
      if(!charge||charge[0]!==stamp){charge=[stamp,0,0,0];rows.push(charge)}
      const start=performance.now(),previous=charge[3];
      try{return cam===lab.camera?render.apply(this,arguments):mirrorPass(arguments)}
      finally{charge[cam===lab.camera?1:2]+=Math.max(0,performance.now()-start-(charge[3]-previous))}
    };
  });
  await cdp.send('Profiler.start');
  return async dest=>{
    const {profile}=await cdp.send('Profiler.stop');
    await cdp.detach();
    const samples=await p.evaluate(()=>lab.charges);
    const summarizeTimes=(a)=>({n:a.length,total:a.reduce((s,n)=>s+n,0),p50:percentile(a,.5),p95:percentile(a,.95),p99:percentile(a,.99)});
    const result={...summarize(profile),view:summarizeTimes(samples.map(r=>r[1])),
      mirror:summarizeTimes(samples.map(r=>r[2]).filter(x=>x>0)),
      shadow:summarizeTimes(samples.map(r=>r[3]).filter(x=>x>0))};
    save(dest+'.cpuprofile',profile);
    save(dest+'-charge.json',{result,samples});
    return result;
  };
}
