import {launch,context,pageFor,go,save,root,target,metadata,describe,percentile} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync,readFileSync,existsSync} from 'node:fs';
const inputs=JSON.parse(readFileSync(new URL('inputs.json',import.meta.url)));
const [name='drive',versions='ABABAB',seconds=21,...paths]=process.argv.slice(2);
const windowSize=process.env.BENCH_SCREEN?.match(/^(\d+)x(\d+)$/);
const viewport=windowSize?{width:+windowSize[1],height:+windowSize[2]}:undefined;
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),summary=[];
try{
  for(const k of paths.length?paths:['peat','ford','ridge','benois','feodo']){
    for(const [index,v] of [...versions].entries()){
      const id=v+index+'-'+k, dest=out+'/'+id+'.json';
      if(existsSync(dest)){summary.push(JSON.parse(readFileSync(dest)).report);continue}
      const c=await context(browser,viewport?{viewport}:{}),p=await pageFor(c);
      try{
        await instrument(p,{omit:process.env.OMIT,previous:process.env.PREVIOUS===v});
        const canopy=process.env.MAPLE_TEST?await (await import('./canopy.mjs')).canopy(p,v==='P'?'old':process.env.MAPLE_TEST):undefined;
        const visitors=process.env.VISITOR_TEST===v?'box':undefined;
        if(visitors)await p.route(u=>u.pathname==='/parked-cars.js',r=>{
          const body=readFileSync(new URL('../../tooling/fixtures/visitors-0/parked-cars.js',import.meta.url),'utf8')
            .replace('return vehicles;','return {vehicles,install(){},cull(){}};');
          return r.fulfill({contentType:'application/javascript',body});
        });
        await go(p,target(v,k));
        const meta=await metadata(p,browser);
        await p.evaluate(async start=>{
          lab.stage(start);
          if(lab.trail){
            const {attach,targets}=await import('/offroad/recovery.js');
            lab.tow=()=>{
              const s=lab.trail.view.self,anchor=targets(lab.trail.ground,s).find(q=>q.id==='p:1');
              if(anchor)s.rope=attach(anchor);
            };
          }
        },inputs[k].start);
        await p.waitForTimeout(2500);
        const initial=await p.evaluate(()=>lab.info());
        const replay=process.env.REPLAY;
        const route=replay?JSON.parse(readFileSync(root+'runs/'+replay+'/A0-'+k+'.json')).rows.map(a=>[a[1],...a.slice(6,13)]):null;
        const finishProfile=process.env.CPU==='1'?await (await import('./cpu.mjs')).beginProfile(p):null;
        const data=await p.evaluate(async args=>{
          lab.begin(args);
          await new Promise(resolve=>{const check=()=>lab.active?requestAnimationFrame(check):resolve();check()});
          return {rows:lab.rows,gpu:lab.gpu,bad:lab.bad,long:lab.long,ready:lab.ready,compile:lab.compiled-lab.compileStart,
            final:lab.info(),start:lab.startAt,firstInput:lab.rows.find(r=>Math.abs(r[5])>.01)?.[1]};
        },{commands:inputs[k].commands,route,duration:seconds*1000,profile:!!process.env.PROFILE});
        const cpu=finishProfile?await finishProfile(out+'/'+id):undefined;
        const col=n=>data.rows.map(r=>r[n]),dist=data.rows.reduce((d,r,i,a)=>d+(i?Math.hypot(r[3]-a[i-1][3],r[4]-a[i-1][4]):0),0);
        const report={id,v,index,k,cpu,canopy,visitors,previous:process.env.PREVIOUS===v,omit:process.env.OMIT,replay,profile:!!process.env.PROFILE,...describe(col(0)),distance:dist,
          moving:data.rows.filter(r=>Math.abs(r[5])>.3).length/data.rows.length,controlsMs:data.firstInput,
          cpu95:percentile(col(16),.95),submit95:percentile(col(17),.95),calls:percentile(col(13),.5),tris:percentile(col(14),.5),reflection:percentile(col(15),.95),
          gpu95:percentile(data.gpu,.95),gpuN:data.gpu.length,errors:p.errors};
        save(dest,{meta,report,initial,...data});
        summary.push(report);save(out+'/manifest.json',{seed:18073,render:'WebGL2',headless:true,warmupMs:2500,cache:'new context, response hooks, no cache',duration:Number(seconds),players:1,summary});
        console.log(id,report.fps.toFixed(2),report.p95.toFixed(1),report.p99.toFixed(1),Math.round(dist),report.moving.toFixed(2),report.gpu95,p.errors.length);
        if(p.errors.length)throw Error('Page errors');
      }finally{await c.close()}
    }
  }
}finally{await browser.close()}
