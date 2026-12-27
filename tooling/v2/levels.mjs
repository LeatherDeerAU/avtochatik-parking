import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='levels',v='B']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
  for(const route of ['peat','jimny','benois']){
    const c=await context(browser),p=await pageFor(c);
    try{
      await instrument(p);
      await go(p,target(v,route));
      await p.waitForFunction(()=>document.getElementById('loading').hidden);
      await p.evaluate(()=>{lab.state.photo=true;document.querySelectorAll('#app > :not(#world)').forEach(o=>o.style.visibility='hidden')});
      const log={route,errors:p.errors,points:[]};report.push(log);
      if(route==='benois'){
        log.fleet=await p.evaluate(async()=>{
          const {instance,pose}=await import('/net/fleet.js?v=slide3');
          const {detailLevel,disposeLevels}=await import('/net/detail.js');
          return Promise.all(lab.cars.map(async(source,model)=>{
            const a=instance(source),res=[];
            const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
            const lens=lab.camera.clone();lens.fov=52;lens.updateProjectionMatrix();
            if(model===3){
              const points=[];
              for(const v of [-.5,0,.5]){
                pose(a,{model,x:1,z:2,yaw:0,spins:[8,5],ay:2,ax:0,steering:v},.016,false);
                a.group.updateMatrixWorld(true);
                points.push(a.wheels.map(w=>w.spin.getWorldPosition(new lab.THREE.Vector3()).toArray()));
              }
              return {model,points};
            }
            for(const [i,d] of [[0,3],[1,12],[2,50],[3,125]]){
              detailLevel(a,d,false,true,lens,0);
              for(let j=0;j<90&&!a.levels[i];j++)await wait(80);
              pose(a,{model,x:1,z:2,yaw:0,spins:[3,7,9,10],ay:1,ax:2,brake:1,steering:.2},.016,false);
              for(let t=0;t<=1000;t+=250)detailLevel(a,d,false,true,lens,t);
              const l=a.levels[i];
              const sync=!!l&&l.wheels.every((w,j)=>w.spin.rotation.x===a.wheels[j].spin.rotation.x&&w.pivot.rotation.y===a.wheels[j].pivot.rotation.y);
              const lamps=l?.meshes.filter(o=>a.brakeLights.includes(o.material)).length;
              res.push({i,actual:a.detail,lamps,sync});
            }
            disposeLevels(a);
            return {model,res};
          }));
        });
        console.log('fleet',JSON.stringify(log.fleet));
        for(const a of log.fleet)for(const e of a.res||[]){assert(e.sync);assert.equal(e.i,e.actual)}
        await p.evaluate(()=>{lab.selectParticipant(3);lab.state.photo=true});
        await p.waitForTimeout(1000);
        await p.screenshot({path:out+'/triumph.jpg',quality:94,scale:'css'});
      }else{
        await p.evaluate(()=>{
          lab.trail.put({x:512,z:906,yaw:Math.PI});lab.freeze=9;lab.shifts=[];
          function trace(){
            const car=lab.selectedCar();
            const visible=car.levels.flatMap((l,i)=>l.roots[0].visible?[i]:[]);
            lab.shifts.push([performance.now(),car.detail,car.desired,car.mix?.value,visible]);
            requestAnimationFrame(trace);
          }
          trace();
        });
        for(const [i,d] of [[0,5],[1,11],[2,29],[3,82],[2,30],[1,12],[0,5]]){
          await p.evaluate(d=>{
            const {group}=lab.selectedCar(),p=group.position;
            lab.aim([p.x+d*.16,p.y+.75+d*.18,p.z+d*.966],[p.x,p.y+.77,p.z],48);
          },d);
          await p.waitForFunction(i=>lab.selectedCar().detail===i&&!lab.selectedCar().transition,i,{timeout:7500});
          await p.waitForTimeout(90);
          const info=await p.evaluate(()=>lab.info());
          log.points.push({i,d,info});
          console.log(route,i,d,info.draw.triangles,info.draw.calls,p.errors.length);
          await p.screenshot({path:out+'/'+route+'-'+i+'.jpg',quality:96,scale:'css'});
        }
        log.trace=await p.evaluate(()=>lab.shifts);
        assert(log.trace.every(v=>v[4].length>0&&v[4].length<=2));
        assert(log.trace.filter(v=>v[4].length===2).length>=15);
      }
      assert.deepEqual(p.errors,[]);
    }finally{save(out+'/levels.json',report);await c.close()}
  }
}finally{await browser.close()}
