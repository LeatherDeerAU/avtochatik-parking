import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync,readFileSync} from 'node:fs';
import {PNG} from 'pngjs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const out=root+'runs/'+(process.argv[2]||'garage-review');
mkdirSync(out,{recursive:true});
const rain=process.env.RAIN_REFERENCE,campus=process.env.CAMPUS_REFERENCE;
assert(!(rain&&campus));
const reference=rain||campus;
const browser=await launch(),report={},capture={};
const shots=[
 ['line',[12,2.1,-4.73],[18.6,.89,1.4],32],
 ['side',[26.14,1.47,-3.94],[22,.78,2.38],34],
 ['lot',[17,51,-8],[17,0,3],53],
 ['ferrum',[131,2.05,-101],[130,3,-129],57],
 ['dusk',[58,2.26,24],[0,2.9,24],57,true]
];
if(reference){
  for(const k of ['benois','feodo']){
    const {initial:r}=JSON.parse(readFileSync(root+'runs/reference/A0-'+k+'.json'));
    shots.push(['drive-'+k,r.camera,r.look,r.fov,true]);
  }
}
const hash=item=>createHash('sha256').update(JSON.stringify(item)).digest('hex');
try{
 for(const previous of [true,false]){
  const mode=previous?'original':'updated';
  const c=await context(browser),p=await pageFor(c),row=report[mode]={layout:{},frames:{},errors:p.errors};
  try{
    await instrument(p,{previous:previous&&!reference,lot:true});
    if(reference){
      const url=rain?'/rain.js':'/benois-campus.js';
      const body=readFileSync(previous?reference:'dist'+url);
      row[rain?'rain':'campus']=createHash('sha256').update(body).digest('hex');
      if(previous)await p.route(u=>u.pathname===url,r=>r.fulfill({contentType:'application/javascript',body}));
    }
    await go(p,target('B','benois'));
    await p.waitForFunction(()=>document.getElementById('loading').hidden);
    const layout=await p.evaluate(lock=>{
      if(lock){
        const {traffic}=lab.resources().benois;
        traffic.reset();
        const update=traffic.update;
        traffic.update=function(view,dt,...args){return update.call(this,view,0,...args)};
      }
      lab.state.photo=true;
      lab.cars.forEach(c=>c.label.visible=false);
      document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
      const {colliders,angles,spawn,mapFeatures,limits,treePositions,lights,landmarks}=lab.resources().benois;
      return {...lab.lot,colliders,angles,spawn,mapFeatures,limits,treePositions,lights,landmarks};
    },!!reference);
    assert(layout.bays?.length>100);
    for(const [k,item] of Object.entries(layout))row.layout[k]={n:Array.isArray(item)?item.length:Object.keys(item).length,sha256:hash(item)};
    save(out+'/'+mode+'-map.json',layout);
    save(out+'/manifest.json',report);
    console.log(mode,Object.entries(row.layout).map(([k,v])=>[k,v.n]));
    if(!previous)assert.deepEqual(row.layout,report.original.layout);
    for(const [name,eye,look,fov,dusk=false] of shots){
      if(reference&&name==='drive-benois')await p.keyboard.press('KeyE');
      await p.evaluate(({eye,look,fov,dusk})=>{
        lab.setEvening(dusk);lab.aim(eye,look,fov);
      },{eye,look,fov,dusk});
      await p.waitForTimeout(760);
      await p.waitForFunction(()=>lab.cars.every(car=>!car.transition)&&!lab.resources().benois.stream.stats.loading);
      const frame=row.frames[name]=await p.evaluate(()=>({
        info:lab.info(),lod:lab.cars.map(c=>c.detail),layers:lab.cars.map(c=>c.levels?.map((q,i)=>q?.roots[0].visible?i:null))
      }));
      assert.deepEqual(frame.info.camera,eye);
      const image=PNG.sync.read(await p.screenshot({path:out+'/'+mode+'-'+name+'.png',scale:'css'}));
      if(previous)capture[name]=image;
      else{
        const base=report.original.frames[name];
        assert.deepEqual(frame.lod,base.lod);
        assert.deepEqual(frame.layers,base.layers);
        assert.deepEqual(frame.info.draw.calls,base.info.draw.calls);
        assert.deepEqual(frame.info.draw.triangles,base.info.draw.triangles);
        const a=capture[name].data,b=image.data;
        let delta=0,changed=0,worst=0,overTen=0;
        for(let i=0;i<a.length;i+=4){
          const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
          delta+=d;worst=Math.max(worst,d);
          if(d>0)changed++;
          if(d>10)overTen++;
        }
        frame.diff={pixels:a.length/4,changed,overTen,worst,meanPeak:delta*4/a.length};
        console.log(name,frame.diff);
      }
      save(out+'/manifest.json',report);
    }
    assert.deepEqual(p.errors,[]);
    if(reference&&!previous){
      const key=rain?'rain':'campus';
      assert.notEqual(report.original[key],row[key]);
      assert(Object.values(row.frames).every(frame=>frame.diff.overTen===0));
    }
  }finally{await c.close()}
 }
}finally{await browser.close()}
