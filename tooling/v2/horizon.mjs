import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {canopy} from './canopy.mjs';
import {readFileSync,mkdirSync} from 'node:fs';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';
const [name='horizon',newTree='live']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={poses:[],checks:[],errors:[]};
const cameras=[
  ['between',[131,2.05,-101],[130,3,-129],57],
  ['avenue',[591,2.8,295],[671,8,309],58],
  ['elevated',[170,146,69],[61,0,-66],55],
  ['garden',[310,162,526],[268,0,290],52],
  ['court',[-5.8,2.3,-66],[41,2.55,-65],57],
  ['sunset',[610,3.54,303],[703,4,328],56,true]
];
for(const k of ['benois','feodo']){
  const rows=JSON.parse(readFileSync(root+'runs/reference/A0-'+k+'.json')).rows;
  for(const time of [1800,6600,12000,19800]){
    const a=rows.find(r=>r[1]>=time);
    cameras.push([k+'-'+time,a.slice(6,9),a.slice(9,12),a[12]]);
  }
}
function compare(left,right){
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
  lab.state.photo=true;lab.cars.forEach(c=>c.label.visible=false);
  document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
  const benois=lab.resources().benois;
  const advance=benois.traffic.update;
  benois.traffic.update=function(p,d,...other){return advance.call(this,p,0,...other)};
  const [leaves,core,horizon]=['Клёны ближнего плана','Дальние кроны','Клёны у горизонта'].map(s=>lab.scene.getObjectByName(s));
  if(horizon){
    const reduced=horizon.geometry.index;
    const batches=[leaves,core,horizon];
    lab.toggleIndex=full=>{
      horizon.geometry.setIndex(full?core.geometry.index:reduced);
      for(const batch of batches){
        if(batch.userData.shaded===undefined)continue;
        if(full){batch.userData.cut=batch.userData.shaded;batch.userData.shaded=batch.count}
        else batch.userData.shaded=batch.userData.cut;
        batch.castShadow=batch.userData.shaded>0;
      }
      lab.dirty();
    };
  }
  lab.measure=()=>{
    const visible=o=>o?o.count*o.geometry.index.count/3:0;
    const instances=o=>o?o.count:0;
    const values=[leaves,core,horizon].map(visible);
    const info=lab.info();
    return {camera:info.camera,look:info.look,fov:info.fov,draw:info.draw,
      shadowTriangles:[leaves,core,horizon].reduce((n,b)=>n+(b?(b.userData.shaded??b.count)*b.geometry.index.count/3:0),0),
      instances:[leaves,core,horizon].map(instances),values,trees:values.reduce((s,n)=>s+n,0)};
  };
}
const store=()=>save(out+'/manifest.json',report);
try{
  for(const variant of ['old',newTree]){
    const c=await context(browser),p=await pageFor(c);
    try{
      await instrument(p);
      const digest=await canopy(p,variant);
      await go(p,target('B','benois'));
      await p.waitForFunction(()=>document.querySelector('#loading').hidden);
      await p.evaluate(prepare);
      for(const [id,eye,look,fov,night=false] of cameras){
        await p.evaluate(({eye,look,fov,night})=>{lab.setEvening(night);lab.aim(eye,look,fov)},{eye,look,fov,night});
        await p.waitForTimeout(540);
        await p.waitForFunction(()=>{const s=lab.resources().benois.stream?.stats;return !s||!s.loading&&!s.queued});
        await p.waitForTimeout(530);
        const info=await p.evaluate(()=>lab.measure());
        assert.deepEqual(info.camera,eye);
        assert.equal(info.fov,fov);
        const snap=path=>p.screenshot({path:out+'/'+path+'.png',scale:'css'});
        const bytes=await snap(variant+'-'+id);
        const row={variant,digest,id,...info};
        if(variant!=='old'){
          const a=report.poses.find(t=>t.id===id);
          row.diff=compare(readFileSync(out+'/old-'+id+'.png'),bytes);
          assert.equal(a.instances[0],info.instances[0]);
          assert.equal(a.instances[1],info.instances[1]+info.instances[2]);
          assert(info.trees<=a.trees);
          if(['avenue','garden','benois-6600','feodo-12000'].includes(id)){
            assert(info.instances[2]>0);
            // A settled dirtied frame must give the same water as the
            // next render with the full index. Log any stale reflection.
            await p.evaluate(()=>lab.dirty());await p.waitForTimeout(250);
            const steady=await snap('settled-'+id);
            const refreshed=compare(bytes,steady);
            await p.evaluate(()=>lab.toggleIndex(true));await p.waitForTimeout(320);
            await p.evaluate(()=>lab.dirty());await p.waitForTimeout(140);
            const heavy=await snap('full-'+id);
            const extra=await p.evaluate(()=>lab.measure());
            const diff=compare(steady,heavy);
            report.checks.push({id,diff,refreshed,full:extra.draw.triangles,reduced:info.draw.triangles,
              shadows:[extra.shadowTriangles,info.shadowTriangles]});
            assert(extra.draw.triangles>info.draw.triangles);
            await p.evaluate(()=>lab.toggleIndex(false));
          }
        }
        report.poses.push(row);
        console.log(variant,id,info.trees,info.draw.triangles,info.instances,row.diff?.over10);store();
        assert.deepEqual(p.errors,[]);
      }
    }finally{report.errors.push(...p.errors);await c.close()}
  }
  assert(report.checks.length===4&&report.checks.every(c=>c.diff.over10<15));
  if(newTree==='live')assert(report.checks.every(c=>c.refreshed.over10<15));
  report.passed=true;
}finally{store();await browser.close()}

