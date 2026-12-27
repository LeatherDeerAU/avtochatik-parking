import {launch,context,pageFor,go,target,root,save,describe,metadata,percentile} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {setupDriver} from './street-driver.mjs';
import {spec,pathFor} from './lane-paths.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='traffic-browser',v='B',key='metal',mode='shots',count='1']=process.argv.slice(2);
const laps=Number(count),out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),c=await context(browser),p=await pageFor(c);
await instrument(p);
const cdp=await c.newCDPSession(p);
const report={key,mode,laps,poses:[],sensors:[]},write=()=>save(out+'/manifest.json',report);
const measure=async(label,photo=false)=>{
  const data=await p.evaluate(()=>{
    const {benois}=lab.resources(),s=benois.stream,t=benois.traffic;
    const active=t.cars.map(q=>[q.id,q.model,q.x,q.z,q.speed,q.brake]);
    const g=lab.selectedCar().group.position;
    return {t:performance.now(),...lab.info(),stats:s.stats,cells:[...s.loaded.keys()],traffic:t.stats(),active,
      near:Math.min(...active.map(([id,m,x,z])=>Math.hypot(g.x-x,g.z-z))),
      d:lab.driver?.d,laps:lab.driver?.reports.length,step:lab.driver?.steps,reason:lab.driver?.reason,
      road:s.road.visible&&s.road.children.length,done:lab.driver?.done,failed:lab.driver?.failed,
      tip:document.querySelector('#trip-tip').textContent,title:document.querySelector('#trip-status').textContent};
  });
  report.poses.push({label,...data});write();
  if(photo)await p.screenshot({path:out+'/'+label+'.jpg',quality:96,scale:'css'});
  console.log(label,data.d,data.step,data.title,data.stats.live,data.stats.evicted,data.traffic.visible,data.draw.calls);
  return data;
};
const gc=async label=>{
  await cdp.send('HeapProfiler.collectGarbage');
  report[label]=await cdp.send('Runtime.getHeapUsage');write();
};
const shotList={
  metal:[7,105,143,190,258,335,414,503,572,618,680,820,963,1138,1183,1212,1268,1500,1740,1830,1890,1990],
  garage:[2,49,102,146,209,273,344,475,575,692,795,894,1060,1161,1245,1356,1466,1513,1558,1680,1755,1830,1960,2080,2146,2316,2400],
  garden:[45,129,218,347,465,516,690,744,872,950,1174,1288,1388]
};
try{
  await go(p,target(v,'benois',0));await p.waitForFunction(()=>document.getElementById('loading').hidden);
  if(key==='metal'||key==='garage'&&mode==='guided'){
    await p.keyboard.press('KeyJ');await p.locator('[data-chapter=city]').click();await p.locator('[data-trip='+key+']').click();
    await p.locator('#trip-go').click();await p.waitForSelector('#trip-hud:visible');
  }else if(key==='garage')await p.keyboard.press('KeyE');
  else await p.evaluate(q=>lab.stage(q),pathFor(key).at(0,-1.3));
  await p.waitForTimeout(1150);
  report.meta=await metadata(p,browser);
  const a=await measure('start',mode==='shots');
  assert.equal(a.traffic.mode,'solo');assert.equal(a.traffic.active,12);assert(a.road);
  if(mode==='shots'&&key==='metal'){
    await p.keyboard.press('KeyB');await p.waitForTimeout(460);await measure('whole',true);await p.keyboard.press('KeyB');
  }
  await gc('heapBefore');
  await p.evaluate(()=>{
    const {benois:b}=lab.resources();
    const arr=lab.telemetry=new Float64Array(55000*17);
    lab.n=0;lab.events=[];let prior=0,lap=0;
    lab.hit=false;lab.trace=()=>{
      if(!lab.driver||lab.driver.done)return;
      const t=performance.now(),o=lab.selectedCar().group.position;
      const i=lab.renderer.info,s=b.stream.stats,flow=b.traffic.stats();
      if(lab.n>0&&Math.abs(lab.state.speed)<.005&&Math.abs(arr[lab.n-13])>2)lab.hit=true;
      const row=[t,lab.driver.steps,lab.driver.d,lab.driver.reports.length,lab.state.speed,o.x,o.z,
        s.live,s.evicted,s.fetched,flow.visible,i.memory.textures,i.memory.geometries,performance.memory.usedJSHeapSize,i.render.calls,i.render.triangles,lab.driver.reason];
      arr.set(row,lab.n);lab.n+=17;
      if(lap!==lab.driver.reports.length){
        lab.events.push({time:t,lap:++lap,stats:{...s},memory:{...i.memory},flow,position:o.toArray(),heap:performance.memory.usedJSHeapSize});
      }
    };
  });
  await p.evaluate(setupDriver,spec(key,laps));
  await p.evaluate(()=>{
    lab.last=0;lab.interval=[];
    const frame=t=>{
      if(!lab.driver.done){
        lab.trace();
        if(lab.last)lab.interval.push(t-lab.last);
        lab.last=t;
        requestAnimationFrame(frame);
      }
    };
    requestAnimationFrame(frame);
  });
  let n=0,seen=-1,previous=-1;
  const points=shotList[key];
  const started=Date.now();
  while(Date.now()-started<740000){
    const row=await p.evaluate(()=>[lab.driver.d,lab.driver.steps,lab.driver.done,lab.driver.reports.length]);
    const [d,step,done,lap]=row;
    if(done)break;
    if(mode==='shots'&&lap===0&&d>=points[n]){
      const at=points[n++];
      await measure('road-'+String(at).padStart(4,'0'),true);
      if(key==='metal'&&at===335){
        await p.evaluate(()=>{
          const o=lab.selectedCar().group,x=o.position.x,z=o.position.z,yaw=o.rotation.y;
          const a=Math.sin(yaw),b=Math.cos(yaw);
          lab.aim([x+7*a,3.8,z+7*b],[x-17*a,1.63,z-17*b],54);
        });
        await p.waitForTimeout(205);await measure('u-turn',true);
        await p.evaluate(()=>{lab.override=null;lab.resetCamera('drive')});
        await p.waitForTimeout(235);await measure('return',true);
      }
    }
    const sec=Math.floor(step/3600);
    if(sec>seen||lap!==previous){
      seen=sec;previous=lap;
      const msg=await p.evaluate(()=>{
        const {benois:b}=lab.resources();
        return [lab.driver.d,lab.driver.steps,b.stream.stats,b.traffic.stats(),lab.renderer.info.memory,performance.memory.usedJSHeapSize];
      });
      console.log('30s',sec,...msg.slice(0,2),'lap',lap,msg[2].live,msg[3].allocations,msg[4].geometries);
      report.sensors.push(msg);write();
    }
    await p.waitForTimeout(mode==='shots'?180:1380);
  }
  await p.keyboard.down('Space');await p.waitForTimeout(480);await p.keyboard.up('Space');
  const end=await measure('finish',mode==='shots');
  report.result=await p.evaluate(()=>({records:lab.driver.reports,hit:lab.hit,events:lab.events,done:lab.driver.done,failed:lab.driver.failed,
    timings:lab.long.filter(q=>q[0]>lab.telemetry[0]),storage:JSON.parse(localStorage.getItem('parking.journeys.1')||'{}')}));
  report.errors=p.errors;write();
  const data=await p.evaluate(()=>({rows:lab.driver.rows,interval:lab.interval}));
  save(out+'/path.json',data.rows);
  const rows=[];
  for(let i=0;;i+=3000){
    const f=await p.evaluate(i=>Array.from(lab.telemetry.subarray(i*17,Math.min(lab.n,(i+3000)*17))),i);
    for(let k=0;k<f.length;k+=17)rows.push(f.slice(k,k+17));
    if(f.length<3000*17)break;
  }
  writeFileSync(out+'/frames.json',JSON.stringify({columns:'now step d lap speed x z live evicted fetched visible textures geometries heap calls tris reason',interval:data.interval,rows}));
  report.raf=describe(data.interval);
  report.resources=[];
  for(let n=0;n<laps;n++){
    const r=rows.filter(q=>q[3]===n);
    if(!r.length)continue;
    const resources={lap:n+1,frames:r.length,secs:(r.at(-1)[0]-r[0][0])*.001};
    for(const [key,i] of [['live',7],['visible',10],['tex',11],['geo',12],['heap',13],['calls',14],['tris',15]]){
      const a=r.map(q=>q[i]);
      resources[key]=[Math.min(...a),percentile(a,.5),percentile(a,.95),Math.max(...a),a.at(-1)];
    }
    report.resources.push(resources);
  }
  await p.evaluate(()=>{lab.telemetry=null;lab.interval=null;lab.driver=null;lab.trace=null});
  await gc('heapAfter');write();
  assert(end.done&&!end.failed);
  assert.equal(end.laps,laps);
  assert.equal(report.result.hit,false);assert.equal(end.stats.failed,0);
  assert.deepEqual(p.errors,[]);
  if(key==='metal'||mode==='guided')assert(report.result.storage[key]>0);
  report.passed=true;
  console.log('Pass',report.raf,report.result.records.at(-1));
}catch(error){
  console.error(error);report.error=String(error.stack);
  await measure('failure',true).catch(()=>{});process.exitCode=1;
}finally{write();await c.close();await browser.close()}
