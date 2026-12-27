// Isolate the first camera switch from steady driving. The no-override mode
// keeps the browser cache enabled and never changes the delivered game.
import {launch,context,pageFor,go,target,root,save,describe,metadata} from './browser.mjs';
import {mkdirSync,readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [name='seat',v='B',runs='2',...modes]=process.argv.slice(2);
const points=(process.env.SEATS||'fast,wait,lesson').split(','),out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const bench=process.env.PROBE==='1',trace=process.env.TRACE==='1';
const browser=await launch(),report=[];
function watch(full){
  const marks=[],timeline=[],calls=[],events=[],load=[],busy=[];
  const now=()=>performance.now();
  const tap=e=>{
    if(!e.isTrusted)return;
    const k=e.code||e.target.closest?.('button')?.id;
    if(k){events.push([k,now()]);performance.mark('seat-'+k);}
  };
  addEventListener('keydown',tap,true);addEventListener('click',tap,true);
  let start;
  function tick(t){
    if(lab.ready){
      start??=now();timeline.push([t,now()]);
    }
    if(!start||now()-start<5500)requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  addEventListener('DOMContentLoaded',()=>{
    const speed=document.getElementById('speed-value');
    const changed=new MutationObserver(()=>{
      if(Number(speed.textContent)<1)return;
      events.push(['moving',now(),Number(speed.textContent)]);changed.disconnect();
    });
    changed.observe(speed,{childList:true,subtree:true,characterData:true});
  });
  window.seat={marks,timeline,calls,events,load,busy,mark:(name,fn)=>{
    const start=now();
    try{return fn()}finally{marks.push([name,start,now()-start])}
  }};
  if(!full)return;
  const proto=WebGL2RenderingContext.prototype,programs=new WeakMap(),ids=new WeakMap(),shaders=new WeakMap();
  let n=0;
  const source=proto.shaderSource,attach=proto.attachShader;
  proto.shaderSource=function(s,text){
    const type=text.match(/#define SHADER_TYPE (\S+)/)?.[1];
    if(type)shaders.set(s,[type,text.match(/#define SHADER_NAME (\S+)/)?.[1],
      text.includes('lodAmount')?'fade':'',text.includes('USE_INSTANCING\n')?'instanced':'',
      text.match(/#define NUM_SPOT_LIGHTS (\S+)/)?.[1]]);
    return source.apply(this,arguments);
  };
  proto.attachShader=function(pr,s){
    if(shaders.has(s))programs.set(pr,shaders.get(s));
    return attach.apply(this,arguments);
  };
  for(const key of ['getProgramInfoLog','getShaderInfoLog','getActiveUniform','getUniformLocation','getActiveAttrib','getAttribLocation',
    'getProgramParameter','linkProgram','compileShader','getError','bufferData','texImage2D','texSubImage2D','texStorage2D','generateMipmap','useProgram',
    'createVertexArray','readPixels','bindFramebuffer','getParameter','flush','finish']){
    const fn=proto[key];
    proto[key]=function(){
      const at=now();
      try{return fn.apply(this,arguments)}
      finally{
        const time=now()-at;
        if(key==='linkProgram'||key==='getProgramInfoLog'){
          const pr=arguments[0];
          if(!ids.has(pr))ids.set(pr,++n);
          calls.push([at,time,key,ids.get(pr),programs.get(pr)]);
        }else if(time>.45)busy.push([at,time,key]);
      }
    };
  }
}
function profile(s){
  const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b)};
  replace('  requestAnimationFrame(animate);',"  requestAnimationFrame(animate);seat.marks.push(['start',performance.now(),0]);");
  replace("    if (state.driving) {updateDriving(delta,drivingInput());","    if (state.driving) {seat.mark('drive',()=>updateDriving(delta,drivingInput()));");
  replace("      updateContact(state.participant);\n      renderFrame(delta,frameTime);","      seat.mark('contact',()=>updateContact(state.participant));\n      renderFrame(delta,frameTime);");
  replace("!races.active)guide.ride(frameTime,drivenPose(),", "!races.active)seat.mark('guide',()=>guide.ride(frameTime,drivenPose(),");
  replace("members:session?.convoy,others:peers}:undefined);","members:session?.convoy,others:peers}:undefined));");
  replace("  if(t.convoy&&club.enabled&&!club.id){","  seat.marks.push(['task',performance.now(),0]);if(t.convoy&&club.enabled&&!club.id){");
  replace("  if(!await backToGarage())return false;","  if(!await backToGarage())return false;seat.marks.push(['back',performance.now(),0]);");
  replace("  $('toast').classList.remove('visible');clearInput();lastFrame=undefined;","  seat.marks.push(['task-done',performance.now(),0]);$('toast').classList.remove('visible');clearInput();lastFrame=undefined;");
  replace('  renderer.render(scene,camera);',"  seat.mark('main',()=>renderer.render(scene,camera));");
  replace("  const extra=inForest()?", "  const extra=seat.mark('reflection',()=>inForest()?");
  replace('refreshWetShadow||dirtyScene||state.driving&&Math.abs(state.speed)>.01,frameTime,state.driving&&!state.photo&&Math.abs(state.speed)>.8);','refreshWetShadow||dirtyScene||state.driving&&Math.abs(state.speed)>.01,frameTime,state.driving&&!state.photo&&Math.abs(state.speed)>.8));');
  replace('  updateCamera(delta);',"  seat.mark('camera',()=>updateCamera(delta));");
  replace('    treeLOD(camera,state.evening,shadowCenter);',"    seat.mark('trees',()=>treeLOD(camera,state.evening,shadowCenter));");
  replace("  if (event.code === 'KeyE') toggleDriving();","  if (event.code === 'KeyE') seat.mark('E',()=>toggleDriving());");
  replace('  parkedInFog.restore();',"  parkedInFog.restore();seat.load.push([performance.now(),renderer.info.render.calls,renderer.info.render.triangles,renderer.info.programs.length,renderer.info.memory.geometries]);");
  return s;
}
async function probe(p,mode,point,warm,i){
  const route=point==='lesson'?'guide=start':'benois';
  await go(p,target(v,route));
  if(point!=='fast'){
    await p.waitForFunction(()=>document.querySelector('#loading').hidden);
    await p.waitForTimeout(1040);
  }
  let session;
  const traceEvents=[];
  if(process.env.TIMELINE){
    session=await p.context().newCDPSession(p);
    session.on('Tracing.dataCollected',({value})=>traceEvents.push(...value));
    await session.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,toplevel,v8.execute,disabled-by-default-devtools.timeline'+(process.env.TIMELINE==='full'?',blink,blink.animations,blink.resource,cc,viz,gpu,loading,renderer.scheduler,v8,latencyInfo,fonts':''),transferMode:'ReportEvents'});
    await p.evaluate(()=>performance.mark('before-seat'));
  }
  if(point==='lesson')await p.locator('#trip-go').click();
  else await p.keyboard.press('KeyE');
  await p.waitForFunction(()=>document.body.classList.contains('driving'));
  await p.keyboard.down('KeyW');
  await p.waitForTimeout(1250);
  await p.keyboard.up('KeyW');
  if(session){
    const done=new Promise(resolve=>session.once('Tracing.tracingComplete',resolve));
    await session.send('Tracing.end');await done;await session.detach();
    const button=traceEvents.find(e=>e.name==='seat-trip-go'||e.name==='seat-KeyE');
    const events=traceEvents.filter(t=>!button||t.ts>button.ts-70000&&t.ts<button.ts+200000||t.ph==='M');
    save(out+'/'+[point,mode,i,+warm].join('-')+'.json',events);
  }
  const row=await p.evaluate(()=>({...window.seat,mark:undefined,ready:lab.ready,first:lab.first,after:lab.after,long:lab.long,
    selection:document.body.dataset.view,speed:document.getElementById('speed-value').textContent}));
  const {events,timeline,ready}=row;
  const seat=events.find(t=>t[0]==='KeyE'||t[0]==='trip-go')?.[1],pedal=events.find(t=>t[0]==='KeyW')?.[1],moving=events.find(t=>t[0]==='moving')?.[1];
  assert(seat>0&&pedal>seat&&moving>pedal);
  const a=timeline.slice(1).map(([time,t],j)=>[timeline[j][1],time-timeline[j][0],t-timeline[j][1]]);
  const motion=a.filter(([t])=>t>=seat-18&&t<=seat+1000);
  const intro=a.filter(([t])=>t>=ready-1&&t<seat-18);
  const detail=describe(motion.map(t=>t[1]));
  const peak=(q,index)=>q.length?Math.max(...q.map(t=>t[index])):0;
  const used=row.calls.filter(t=>t[2]==='getProgramInfoLog'&&t[0]>=seat);
  const stats={ready:row.ready,seat:seat-ready,pedal:pedal-ready,move:moving,latency:moving-seat,
    peak:detail.max,delay:peak(motion,2),start:peak(intro.slice(1),2),
    long:row.long.filter(([t])=>t>seat-3).map(t=>t[1]),
    before:row.long.filter(([t])=>t>=ready&&t<=seat-3).map(t=>t[1]),
    count:used.length,wait:used.reduce((s,t)=>s+t[1],0),other:row.busy.filter(t=>t[0]>=seat).reduce((s,t)=>s+t[1],0)};
  return {i,mode,point,v,bench,trace,warm,stats,detail,...row,errors:p.errors.slice()};
}
try{
  const variants=modes.length?modes:['live'];
  for(let i=0;i<Number(runs);i++)for(const point of points)for(const mode of i%2?[...variants].reverse():variants){
    const c=await context(browser),p=await pageFor(c);
    try{
      await p.addInitScript(watch,trace);
      let fingerprint,reflection;
      if(mode!=='native'){
        assert(v!=='A'&&/^[a-z0-9_-]+$/.test(mode));
        const campus=root+'runs/seat-options/'+mode+'.campus.js';
        if(mode!=='live'&&process.env.RAIN_ONLY!=='1'&&existsSync(campus)){
          const body=readFileSync(campus,'utf8');
          await p.route(u=>u.pathname==='/benois-campus.js',q=>q.fulfill({contentType:'application/javascript',body}));
        }
        const wet=root+'runs/seat-options/'+mode+'.rain.js';
        if(mode!=='live'&&existsSync(wet)){
          const body=readFileSync(wet,'utf8');
          reflection=createHash('sha256').update(body).digest('hex');
          await p.route(u=>u.pathname==='/rain.js',q=>q.fulfill({contentType:'text/javascript',body}));
        }
        await p.route(u=>u.pathname==='/world.js',async q=>{
          const response=await q.fetch();
          let body=mode==='live'||process.env.RAIN_ONLY==='1'?await response.text():readFileSync(root+'runs/seat-options/'+mode+'.js','utf8');
          fingerprint=createHash('sha256').update(body).digest('hex');
          if(bench)body=profile(body);
          await q.fulfill({response,body});
        });
      }
      for(const warm of mode==='native'?[false,true]:[false]){
        const row=await probe(p,mode,point,warm,i);
        if(mode.endsWith('check'))row.flatHash=await p.evaluate(()=>Promise.all(window.seat.meshResults));
        row.hash=fingerprint??(await metadata(p,browser)).version;
        row.rain=reflection??createHash('sha256').update(await (await p.request.get(new URL('/rain.js',p.url()).href)).body()).digest('hex');
        report.push(row);save(out+'/log.json',report);
        const x=row.stats;
        console.log(i,point,mode,+warm,...['ready','seat','latency','peak','delay','start','count','wait','other'].map(k=>x[k].toFixed(1)),x.long.join('/'));
        assert.deepEqual(p.errors,[]);
        if(process.env.SHOTS==='1')await p.screenshot({path:out+'/'+point+'-'+mode+'-'+i+'.jpg',quality:94,scale:'css'});
      }
    }finally{await c.close()}
  }
}finally{await browser.close()}

