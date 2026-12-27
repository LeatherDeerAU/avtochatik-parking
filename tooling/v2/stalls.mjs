// Fast repro for streamed driving stalls. This is a profiler, NOT a driving
// validation. Replay real poses at accelerated speed, no changes to game files.
import {launch,context,pageFor,go,target,root,save,describe} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {generateTraffic} from '../../dist/city/flow.js';
import {mkdirSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='stalls',omit='',input='april-2']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),c=await context(browser),p=await pageFor(c),cdp=await c.newCDPSession(p);
const data=JSON.parse(readFileSync(root+'runs/'+input+'/path.json'));
const sim=generateTraffic();
const route=data.map(([step,d,x,z,yaw,speed,,,t])=>{
  while(sim.time<t)sim.step([{model:2,x,z,yaw}],1/30);
  return {d,x,z,yaw,speed,time:t,cars:omit==='traffic'?[]:sim.cars.map(q=>({...q}))};
});
try{
  await instrument(p,{omit});
  if(omit==='lamps')await p.route(/\/net\/fleet\.js/,async r=>{
    const f=await r.fetch(),text=await f.text();
    await r.fulfill({response:f,body:text.replace('  const {group,nodes}=subtree(source.group);','  const {group,nodes}=subtree(source.group);for(const n of nodes.values())if(n.isLight)n.removeFromParent();')});
  });
  await p.route(/\/city\/motorpool.js/,async r=>{
    const f=await r.fetch(),text=await f.text();
    await r.fulfill({response:f,body:text.replace('    mode=type;', '    if(lab.snap)frame=lab.snap;mode=type;')});
  });
  await go(p,target('B','benois'));
  await p.waitForFunction(()=>document.querySelector('#loading').hidden);
  await p.keyboard.press('KeyJ');await p.locator('[data-chapter=city]').click();await p.locator('[data-trip=metal]').click();
  await p.locator('#trip-go').click();await p.waitForSelector('#trip-hud:visible');
  await p.waitForTimeout(1000);
  await cdp.send('Profiler.enable');await cdp.send('Profiler.start');
  const log=await p.evaluate(async route=>{
    const r=lab.renderer,gl=r.getContext();
    const log={slow:[],frames:[],marks:[]};
    function wrap(o,k,limit,detail=()=>[]){
      const fn=o[k];if(!fn)return;
      o[k]=function(...args){
        const t=performance.now(),res=fn.apply(this,args),ms=performance.now()-t;
        if(ms>=limit)log.slow.push({t,ms,d:lab.snap?.d,k,args:detail(args)});
        return res;
      };
    }
    for(const k of ['texSubImage2D','texImage2D','generateMipmap','texStorage2D','getProgramInfoLog','getShaderInfoLog','getProgramParameter','getShaderParameter','drawElements','compileShader','getActiveUniform','drawArrays','uniformMatrix4fv','bindBuffer','bufferData','bufferSubData','shaderSource','linkProgram','useProgram','getError','getUniformLocation','checkFramebufferStatus','bindVertexArray','clear','flush','getParameter','bindFramebuffer']){
      wrap(gl,k,4,a=>a.slice(0,7).map(q=>q?.width?[q.width,q.height]:typeof q==='number'?q:''));
    }
    wrap(r,'renderBufferDirect',5,([cam,scene,g,m,o])=>[cam===lab.camera,o.name,o.parent?.name,g.attributes?.position?.count,m.name,m.type,m.map?.image?.width,m.onBeforeCompile.toString().slice(0,68)]);
    wrap(r,'render',18,([s,cam])=>[cam===lab.camera]);
    const b=lab.resources().benois;
    wrap(b.stream,'update',3);
    wrap(b.traffic,'update',3);
    const driver=lab.selectedCar().group;
    let last=0,lights=-1;
    for(let n=0;n<2;n++){
      for(let i=0;i<route.length;i++){
        const s=route[i];lab.snap=s;
        const u=Math.sin(s.yaw),v=Math.cos(s.yaw);
        driver.position.set(s.x,.105,s.z);driver.rotation.set(0,s.yaw,0);
        lab.aim([s.x-u*6.6,3.38,s.z-v*6.6],[s.x,1.05,s.z],54);
        const t=await new Promise(requestAnimationFrame);
        const beams=[];
        lab.scene.traverseVisible(o=>{if(o.isSpotLight)beams.push([o.parent?.name,o.intensity])});
        if(lights!==beams.length){log.marks.push({n,d:s.d,lights:beams,programs:r.info.programs.length});lights=beams.length}
        log.frames.push([n,s.d,t-last,performance.now(),r.info.programs.length,r.info.memory.geometries,r.info.memory.textures,r.info.render.calls,b.traffic.stats().visible,lights]);
        last=t;
      }
    }
    return log;
  },route);
  const {profile}=await cdp.send('Profiler.stop');
  save(out+'/cpu.json',profile);
  log.errors=p.errors;log.omit=omit;
  log.stats=[0,1].map(n=>describe(log.frames.filter((q,i)=>i>0&&q[0]===n).map(q=>q[2])));
  save(out+'/result.json',log);
  console.log(log.stats,log.marks.slice(0,8),log.slow.sort((a,b)=>b.ms-a.ms).slice(0,4));
  assert.deepEqual(p.errors,[]);
}finally{await c.close();await browser.close()}
