// Compare the source and shipping car at L0. Intercept only GLB model
// requests in the lab. Read RGB differences in the unedited PNGs.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';
const [name='accuracy',right='packed',...ids]=process.argv.slice(2);
assert(['packed','live'].includes(right));
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={variants:{},pictures:[]};
const store=()=>save(out+'/manifest.json',report);
const checks=JSON.parse(readFileSync('outputs/precision/measurements.json'));
const hash=body=>createHash('sha256').update(body).digest('hex');
function diff(left,right){
  const a=PNG.sync.read(left),b=PNG.sync.read(right);
  assert(a.width===b.width&&a.height===b.height);
  const x=a.data,y=b.data;
  let changed=0,over10=0,over32=0,peak=0,total=0;
  for(let i=0;i<x.length;i+=4){
    const err=Math.max(Math.abs(x[i]-y[i]),Math.abs(x[i+1]-y[i+1]),Math.abs(x[i+2]-y[i+2]));
    if(err>0)changed++;
    if(err>10)over10++;
    if(err>32)over32++;
    total+=err;peak=Math.max(peak,err);
  }
  return {pixels:x.length/4,changed,over10,over32,peak,mean:total*4/x.length};
}
function prepare(){
  lab.state.photo=true;
  const traffic=lab.resources().benois.traffic,step=traffic.update;
  traffic.update=function(pos,dt,...rest){return step.call(this,pos,0,...rest)};
  document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
}
function setup(model){
  lab.selectParticipant(model);
  lab.stage({x:606,z:299.6,yaw:1.35});
  lab.state.photo=true;lab.setEvening(false);
  lab.cars.forEach(c=>c.label.visible=false);
}
function face(key){
  const car=lab.selectedCar(),g=car.group,T=lab.THREE;
  const height=[7,1].includes(lab.state.participant)?.88:.74;
  const fov=[7,1].includes(lab.state.participant)?26:30;
  const wheels=car.wheels.map(w=>w.pivot.getWorldPosition(new T.Vector3()).toArray());
  let [x,y,z,angle]={
    front:[4.1,1.52,5.02,fov],rear:[-4.9,1.33,-5.27,fov-2],sky:[1.1,7.85,1.99,37],
    wheel:[0,0,0,36],dusk:[5.54,1.2,-2.16,fov+3]
  }[key];
  lab.setEvening(key==='dusk');
  const eye=new T.Vector3(x,y,z),look=new T.Vector3(0,height,0);
  if(key==='wheel'){
    const front=car.wheels.find(w=>w.front&&w.pivot.position.x>0);
    look.copy(front.pivot.position);
    eye.copy(look).add(new T.Vector3(1.67,.31,.52));
  }
  for(const a of [eye,look])a.applyQuaternion(g.quaternion).add(g.position);
  lab.aim(eye.toArray(),look.toArray(),angle);
  return {pose:[...g.position.toArray(),g.rotation.y],eye:eye.toArray(),look:look.toArray(),angle,wheels,
    lights:[car.headlights.length,car.brakeLights.length],id:car.assetName};
}
try{
  for(const variant of ['original',right]){
    const c=await context(browser),p=await pageFor(c),seen={};
    const log=report.variants[variant]={seen,errors:p.errors};
    try{
      await instrument(p);
      const isModel=u=>u.pathname.startsWith('/assets/models/')&&u.pathname.endsWith('.glb');
      if(variant!=='live')await p.route(isModel,r=>{
        const file=new URL(r.request().url()).pathname.split('/').pop();
        assert(checks.some(t=>t.key+'.glb'===file));
        const body=readFileSync('outputs/precision/'+variant+'/'+file);
        return r.fulfill({body,contentType:'model/gltf-binary'});
      });
      const reads=[];
      p.on('response',r=>{
        const u=new URL(r.url());
        if(isModel(u))reads.push(r.body().then(b=>{seen[u.pathname.split('/').pop()]=hash(b)}));
      });
      await go(p,target('B','benois'));
      await p.waitForFunction(()=>document.getElementById('loading').hidden);
      await Promise.all(reads);
      for(const check of checks)assert.equal(seen[check.key+'.glb'],variant==='original'?check.source:check.target);
      await p.evaluate(prepare);
      for(const model of ids.length?ids.map(Number):[7,1,2,0,4,5,6]){
        await p.evaluate(setup,model);
        await p.waitForTimeout(425);
        for(const key of ['front','rear','sky','wheel','dusk']){
          const params=await p.evaluate(face,key);
          await p.waitForFunction(()=>lab.selectedCar().detail===0&&!lab.selectedCar().transition&&!lab.resources().benois.stream.stats.loading);
          await p.waitForTimeout(355);
          const info=await p.evaluate(()=>lab.info());
          assert.deepEqual(info.camera,params.eye);assert.deepEqual(info.look,params.look);assert.equal(info.fov,params.angle);
          const path=variant+'-'+model+'-'+key+'.png';
          const bytes=await p.screenshot({path:out+'/'+path,scale:'css'});
          const row={variant,model,key,params,draw:info.draw,path};
          if(model===1&&key==='sky')row.glass=await p.evaluate(()=>{
            const {THREE:T,camera}=lab;
            const ray=new T.Raycaster();
            ray.setFromCamera(new T.Vector2((730.5/innerWidth)*2-1,1-2*(381.5/innerHeight)),camera);
            const hits=ray.intersectObjects(lab.selectedCar().levels[0].meshes,false);
            return hits.slice(0,8).map(h=>({distance:h.distance,name:h.object.material.name,face:h.faceIndex,
              side:h.object.material.side,transparent:h.object.material.transparent,normal:h.normal.toArray(),
              z:h.object.geometry.boundingSphere.center.clone().applyMatrix4(h.object.matrixWorld).project(camera).z}));
          });
          if(variant!=='original'){
            const a=report.pictures.find(t=>t.model===model&&t.key===key);
            assert.deepEqual(a.params,params);
            row.diff=diff(readFileSync(out+'/'+a.path),bytes);
            console.log(variant,model,key,row.diff.mean.toFixed(5),row.diff.over10,row.diff.over32);
          }
          report.pictures.push(row);
          store();assert.deepEqual(p.errors,[]);
        }
      }
      log.count=Object.keys(seen).length;
    }finally{await c.close()}
  }
  report.passed=true;
}finally{store();await browser.close()}
