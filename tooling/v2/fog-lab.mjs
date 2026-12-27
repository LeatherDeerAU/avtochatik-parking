import {launch,context,pageFor,go,root,target,save,percentile,describe} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {PNG} from 'pngjs';
import {mkdirSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='fog-lab',ver='B',method='far',repeat='2']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),c=await context(browser),p=await pageFor(c);
await instrument(p,ver==='B'?{omit:method==='mask'?'parked':'garage'}:{});
const report={method,scenes:[],errors:p.errors};
function compare(a,b){
  const px=PNG.sync.read(a).data,py=PNG.sync.read(b).data;
  let diff=0,peak=0,n=0,top=0,col=0,bottom=0;
  for(let i=0;i<px.length;i+=4){
    const d=Math.max(...[0,1,2].map(j=>Math.abs(px[i+j]-py[i+j])));
    diff+=d;
    if(d>10){n++;const y=i/4/1280;if(y<275)top++;else if(y>445)bottom++;else col++}
    peak=Math.max(peak,d);
  }
  return {avg:diff/(px.length/4),peak,over10:n,top,mid:col,bottom};
}
const poses=[];
for(const [file,points] of [['april-2',[540,1264,1454,1879]],['garage-1',[1450,2080,2395]]]){
  const log=JSON.parse(readFileSync(root+'runs/'+file+'/path.json'));
  for(const d of points){
    const [,at,x,z,yaw]=log.find(r=>r[1]>=d);
    poses.push({id:file+'-'+d,at,x,z,yaw});
  }
}
try{
  await go(p,target(ver,'benois'));await p.waitForFunction(()=>document.querySelector('#loading').hidden);
  await p.evaluate(method=>{
    lab.toggleDriving();lab.state.photo=true;
    document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
    const {benois}=lab.resources(),advance=benois.traffic.update;
    benois.traffic.update=function(p,d,...other){return advance.call(this,p,0,...other)};
    const normal=lab.orient;
    lab.sky=lab.scene.children.find(q=>q.geometry?.type==='SphereGeometry'&&q.geometry.parameters.radius===680);
    lab.orient=()=>{
      normal();
      if(method==='mask')return;
      if(method==='parts'){
        for(const [o,visible] of lab.hide||[])o.visible=visible&&!lab.limit;
        return;
      }
      const far=lab.limit?lab.scene.fog.far+32:1100;
      if(far!==lab.camera.far){
        lab.camera.far=far;lab.camera.updateProjectionMatrix();lab.dirty();
        lab.sky.scale.setScalar(far<700?.5:1);
      }
    };
  },method);
  for(const pose of poses){
    const {id}=pose,data={...pose,runs:[]};report.scenes.push(data);
    await p.evaluate(({x,z,yaw})=>{
      for(const [o,v] of lab.hide||[])o.visible=v;lab.hide=[];lab.limit=false;
      const g=lab.selectedCar().group;g.position.set(x,.105,z);g.rotation.set(0,yaw,0);
      lab.resetCamera('drive');lab.aim([x-6.6*Math.sin(yaw),3.38,z-6.6*Math.cos(yaw)],[x,1.05,z],54);
      lab.dirty();
    },pose);
    await p.waitForTimeout(1700);
    if(method==='parts')data.groups=await p.evaluate(()=>{
      const {THREE:T,camera:cam,scene}=lab;
      const fr=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
      const d=new T.Sphere(),v=new T.Vector3(),groups={};
      const color=new T.Color(),direction=cam.getWorldDirection(v);
      scene.traverseVisible(o=>{
        if(!o.isMesh||!cam.layers.test(o.layers)||o.frustumCulled&&!fr.intersectsObject(o))return;
        if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();
        d.copy(o.boundingSphere||o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
        const depth=d.center.sub(cam.position).dot(direction)-d.radius;
        if(depth<scene.fog.far+10)return;
        let s=o,n='';
        while(s&&s!==scene){if(s.name)n=s.name+' / '+n;s=s.parent}
        const car=lab.cars.find(c=>{let s=o;while(s){if(s===c.group)return true;s=s.parent}});
        const key=car?.group.name||n.split(' / ').slice(0,2).join('/')+' '+o.geometry.type;
        const g=groups[key]??={calls:0,tris:0,depth:2000,r:0,h:0};
        g.calls++;g.depth=Math.min(g.depth,Math.round(depth));g.r=Math.max(g.r,Math.round(d.radius));g.h=Math.max(g.h,Math.round(d.center.y+cam.position.y+d.radius));g.tris+=Math.round((o.geometry.index?.count||o.geometry.attributes.position.count)/3)*(o.isInstancedMesh?o.count:1);
        if(car)lab.hide.push([o,o.visible]);
      });
      return groups;
    });
    let first;
    for(let i=0;i<+repeat;i++)for(const limit of i%2?[true,false]:[false,true]){
      await p.evaluate(use=>{lab.limit=use;lab.dirty()},limit);
      await p.waitForTimeout(540);
      if(!i){
        const shot=await p.screenshot({path:out+'/'+id+'-'+(limit?'test':'base')+'.png',scale:'css'});
        if(!limit)first=shot;
        else data.diff=compare(first,shot);
      }
      const run=await p.evaluate(async ()=>{
        lab.begin({duration:1850,profile:true});
        await new Promise(resolve=>{const check=()=>lab.active?requestAnimationFrame(check):resolve();check()});
        return {far:lab.camera.far,fog:lab.scene.fog.far,info:lab.info(),rows:lab.rows.map(r=>[r[0],r[13],r[14],r[16],r[17]]),gpu:lab.gpu,bad:lab.bad};
      });
      const col=i=>run.rows.map(r=>r[i]);
      const summary={limit,far:run.far,raf:describe(col(0)),calls:percentile(col(1),.5),tris:percentile(col(2),.5),cpu95:percentile(col(3),.95),submit95:percentile(col(4),.95),
        gpu50:percentile(run.gpu,.5),gpu95:percentile(run.gpu,.95)};
      data.runs.push({...run,summary});save(out+'/manifest.json',report);
      console.log(id,limit,summary.calls,summary.tris,summary.gpu50,summary.gpu95,'changed',data.diff?.over10);
    }
  }
  assert.deepEqual(p.errors,[]);report.passed=true;
}finally{save(out+'/manifest.json',report);await browser.close()}
