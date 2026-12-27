import {launch,context,pageFor,go,target,root,save,metadata} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='paint',versions='ABP',...models]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
 for(const v of versions)for(const route of models.length?models:['peat','jimny']){
  const c=await context(browser),p=await pageFor(c);
  try{
    await instrument(p);
    await go(p,target(v==='P'?'B':v,route)+(v==='P'?'&textures=plain':''));
    await p.waitForFunction(()=>document.getElementById('loading').hidden);
    await p.evaluate(()=>{lab.trail.put({x:512,z:906,yaw:Math.PI});lab.freeze=13.24;lab.state.photo=true;document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'})});
    const car=await p.evaluate(()=>{
      const car=lab.selectedCar(),maps=new Map();
      car.group.traverse(o=>{if(o.isMesh)for(const t of [o.material.aoMap,o.material.normalMap])if(t)maps.set(t.name,t)});
      maps.set('soil',lab.trail.materials.clay);
      return {lights:[car.headlights.length,car.brakeLights.length],maps:[...maps].map(([n,t])=>({n,compressed:!!t.isCompressedTexture,format:t.format,space:t.colorSpace,mips:t.mipmaps.length,bytes:t.mipmaps.reduce((s,m)=>s+m.data.byteLength,0)||t.image.width*t.image.height*4*4/3}))};
    });
    const data={route,v,car,meta:await metadata(p,browser),pictures:[],errors:p.errors};
    report.push(data);
    for(const [key,x,y,z,fov] of [['front',3.35,1.42,4.92,33],['side',5.38,1.18,0,31],['rear',-3.46,1.40,-4.76,33],['top',1.22,6.45,1.45,39],['lamps',1.6,.72,3.54,34]]){
      const fixed=report.find(r=>r.v==='A'&&r.route===route)?.pictures.find(t=>t.key===key)?.params;
      const params=await p.evaluate(({x,y,z,fov,fixed})=>{
        if(fixed){
          lab.aim(fixed.eye,fixed.look,fixed.fov);
          return fixed;
        }
        const {group}=lab.selectedCar(),p=group.position;
        const eye=new lab.THREE.Vector3(x,y,z).applyQuaternion(group.quaternion).add(p).toArray();
        const look=[p.x,p.y+.82,p.z];
        lab.aim(eye,look,fov);
        return {eye,look,fov};
      },{x,y,z,fov,fixed});
      await p.waitForTimeout(330);
      const file=v+'-'+route+'-'+key+'.jpg';
      assert((await p.screenshot({path:out+'/'+file,quality:96,scale:'css'})).length>30000);
      const info=await p.evaluate(()=>({...lab.info(),clock:lab.trail.materials.clock.value,evening:lab.state.evening}));
      assert.deepEqual(info.camera,params.eye);assert.deepEqual(info.look,params.look);assert.equal(info.fov,params.fov);
      assert(info.wet&&!info.evening&&info.clock===13.24);
      data.pictures.push({key,file,params,info});
    }
    console.log(v,route,JSON.stringify(car),p.errors.length);
    save(out+'/report.json',report);
    assert.deepEqual(p.errors,[]);
  }finally{await c.close()}
 }
}finally{await browser.close()}
