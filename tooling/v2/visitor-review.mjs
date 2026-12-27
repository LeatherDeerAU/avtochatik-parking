import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';
const [name='visitors',mode='live']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={};
const shots=[
 ['parking',[12,2.1,-4.73],[18.6,.89,1.4],32],
 ['evening',[58,2.26,24],[0,2.9,24],57,true],
 ['lot',[17,51,-8],[17,0,3],53],
 ['feodo',[155,6,-488],[166,1,-458],45],
 ['from-sky',[145,123,-390],[81,0,-207],60],
 ['distant',[625,3.54,312],[727,4,328],56,true]
];
const hash=item=>createHash('sha256').update(JSON.stringify(item)).digest('hex');
for(const k of ['benois','feodo']){
  const rows=JSON.parse(readFileSync(root+'runs/reference/A0-'+k+'.json')).rows;
  for(const time of [1800,12000]){
    const a=rows.find(r=>r[1]>=time);
    shots.push([k+'-'+time,a.slice(6,9),a.slice(9,12),a[12]]);
  }
}
function inspect(){
  lab.state.photo=true;lab.cars.forEach(c=>c.label.visible=false);
  document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
  const campus=lab.resources().benois;
  const advance=campus.traffic.update;
  campus.traffic.update=function(p,d,...other){return advance.call(this,p,0,...other)};
  const {colliders,angles,spawn,mapFeatures,limits,treePositions,lights,landmarks,visitors}=campus;
  const cars=visitors.map(v=>[v.style,v.length,...v.group.position.toArray(),v.group.rotation.y,v.color]);
  const meshes=[];
  campus.group.traverse(o=>{if(o.name==='Гостевые машины')meshes.push(o)});
  const cull=campus.parking.cull;
  let last;
  campus.parking.cull=(...args)=>{last=args;cull(...args)};
  lab.drawAll=on=>{
    if(on){
      cull(()=>true,...last.slice(1));
      for(const m of meshes){m.userData.shaded=m.count;m.castShadow=true}
    }else cull(...last);
    lab.dirty();
  };
  lab.vstats=()=>{
    const find=o=>o.count*(o.geometry.index?.count||o.geometry.attributes.position.count)/3;
    return {n:meshes.map(o=>o.count),tri:meshes.reduce((s,o)=>s+find(o),0)};
  };
  return {colliders,angles,spawn,mapFeatures,limits,treePositions,lights,landmarks,cars};
}
function orbit([style,l,x,y,z,yaw],dx,dy,dz){
  return [x+dx*Math.cos(yaw)+dz*Math.sin(yaw),y+dy,z-dx*Math.sin(yaw)+dz*Math.cos(yaw)];
}
try{
  for(const variant of ['0',mode]){
    const c=await context(browser),p=await pageFor(c);
    try{
      const data=report[variant]={layout:{},frames:{},errors:p.errors};
      await instrument(p);
      if(variant!=='live'){
        assert(/^\d+$/.test(variant));
        const body=readFileSync('outputs/visitors-'+variant+'/parked-cars.js','utf8')
          .replace('return vehicles;','return {vehicles,install(){},cull(){}};');
        await p.route(u=>u.pathname==='/parked-cars.js',r=>r.fulfill({contentType:'application/javascript',body}));
      }
      await go(p,target('B','benois'));
      await p.waitForFunction(()=>document.querySelector('#loading').hidden);
      const layout=await p.evaluate(inspect);
      for(const [k,item] of Object.entries(layout))data.layout[k]={n:Array.isArray(item)?item.length:Object.keys(item).length,sha256:hash(item)};
      if(variant==='0'){
        save(out+'/points.json',layout.cars);
        for(const style of [0,1,2]){
          const available=layout.cars.filter(v=>v[0]===style);
          const nearest=v=>Math.min(...layout.cars.filter(p=>p!==v).map(p=>Math.hypot(p[2]-v[2],p[4]-v[4])));
          const car=available.sort((a,b)=>nearest(b)-nearest(a))[0];
          const look=orbit(car,0,.775,0);
          for(const [studio,x,y,z] of [['face',4.24,1.52,5.25],['rear',-4.1,1.36,-5.75],['profile',6,1.08,-.2]]){
            shots.push([studio+'-'+style,orbit(car,x,y,z),look,31]);
          }
        }
      }else assert.deepEqual(data.layout,report[0].layout);
      console.log(variant,data.layout.cars);
      for(const [id,eye,look,fov,night=false] of shots){
        await p.evaluate(({eye,look,fov,night})=>{lab.setEvening(night);lab.aim(eye,look,fov)},{eye,look,fov,night});
        await p.waitForTimeout(540);
        await p.waitForFunction(()=>lab.cars.every(v=>!v.transition)&&!lab.resources().benois.stream.stats.loading);
        const info=await p.evaluate(()=>({info:lab.info(),...lab.vstats()}));
        assert.deepEqual(info.info.camera,eye);
        assert.equal(info.info.fov,fov);
        data.frames[id]=info;
        await p.screenshot({path:out+'/'+variant+'-'+id+'.jpg',quality:96,scale:'css'});
        if(variant==='live'){
          const snap=()=>p.screenshot({scale:'css'});
          const initial=PNG.sync.read(await snap());
          await p.evaluate(()=>lab.drawAll(true));await p.waitForTimeout(157);
          const all=PNG.sync.read(await snap());
          info.full=await p.evaluate(()=>lab.vstats());
          assert.equal(info.full.n.reduce((a,b)=>a+b),layout.cars.length*2);
          const a=initial.data,b=all.data;
          let changed=0,over10=0,worst=0,total=0;
          for(let i=0;i<a.length;i+=4){
            const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
            worst=Math.max(worst,d);total+=d;
            if(d)changed++;if(d>10)over10++;
          }
          info.diff={changed,over10,worst,mean:total*4/a.length};
          await p.evaluate(()=>lab.drawAll(false));
          console.log(id,info.diff.changed,info.diff.over10,info.diff.worst);
        }
        console.log(variant,id,info.tri,info.info.draw.triangles);
        save(out+'/manifest.json',report);
        assert.deepEqual(p.errors,[]);
      }
    }finally{await c.close()}
  }
  if(mode==='live')assert(Object.values(report.live.frames).every(q=>q.diff.over10===0));
}finally{await browser.close()}
