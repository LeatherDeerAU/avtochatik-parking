import {courses,crosses,progress,previewInput,advancePacer} from '../dist/courses.js';
import {profiles,stepMotion,resetMotion,stepTime as dt} from '../dist/handling.js';
import {carDescriptions} from '../dist/vehicles.js';
import {hitsFootprint,hitsBox,vehicleHits} from '../dist/footprint-collision.js';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){return specifier==='three'?{url:new URL('../dist/assets/three.module.js',import.meta.url).href,shortCircuit:true}:next(specifier,context);}});
const THREE=await import('../dist/assets/three.module.js');
const {buildBenois}=await import('../dist/benois.js');
// Canvas text/pixels do not affect geometry. All production planning, geometry,
// material ownership and batching code below is executed without a renderer.
globalThis.document={createElement(){return {width:1,height:1,getContext(){return new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get(target,key){return target[key]||(()=>{});}});}};}};
const cache=new Map();
function material(color,roughness=.8,metalness=0){const key=[color,roughness,metalness].join('|');if(!cache.has(key))cache.set(key,new THREE.MeshStandardMaterial({color,roughness,metalness}));return cache.get(key);}
function mesh(group,geometry,surface,x,y,z){const m=new THREE.Mesh(geometry,typeof surface==='string'?material(surface):surface);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;group.add(m);return m;}
const {districtCore}=await import('../dist/city/core.js');
const campus=buildBenois({neighbourhood:districtCore(),material,vehicleCount:carDescriptions.length,
 box:(g,w,h,d,m,x,y,z)=>mesh(g,new THREE.BoxGeometry(w,h,d),m,x,y,z),
 cylinder:(g,a,b,h,m,x,y,z,n=12)=>mesh(g,new THREE.CylinderGeometry(a,b,h,n),m,x,y,z),
 sphere:(g,r,m,x,y,z,scale=[1,1,1])=>{const s=mesh(g,new THREE.SphereGeometry(r,12,8),m,x,y,z);s.scale.set(...scale);return s;},
 sign:(g,t,w,h,x,y,z)=>mesh(g,new THREE.PlaneGeometry(w,h),material('#fff'),x,y,z),
 asphaltTexture:()=>new THREE.Texture(),
});


const {colliders,spawn,angles,limits}=campus;
// Pre-filter distant polygons before running the production capsule tests.
const obstacles=colliders.map(o=>o.polygon?{...o,minX:Math.min(...o.polygon.map(p=>p[0])),maxX:Math.max(...o.polygon.map(p=>p[0])),minZ:Math.min(...o.polygon.map(p=>p[1])),maxZ:Math.max(...o.polygon.map(p=>p[1]))}:o);

function blocked(p,r){
  if(p.x-r<limits.minX||p.x+r>limits.maxX||p.z-r<limits.minZ||p.z+r>limits.maxZ)return true;
  for(const o of obstacles){
    if(o.polygon){
      if(p.x>o.minX-r&&p.x<o.maxX+r&&p.z>o.minZ-r&&p.z<o.maxZ+r&&hitsFootprint([p.x,p.z],r,o.polygon,o.holes))return true;
    }else if(o.radius){
      if(Math.hypot(p.x-o.x,p.z-o.z)<r+o.radius)return true;
    }else if(hitsBox(p,r,o,o.rotation||0,o.halfX,o.halfZ))return true;
  }
  return spawn.some(([x,,z],i)=>hitsBox(p,r,{x,z},angles[i],carDescriptions[i].halfWidth,carDescriptions[i].length/2));
}

assert.deepEqual(courses.map(t=>t.laps),[1,2,1,1]);
const results=[];
for(const t of courses){
  assert.equal(t.gates.length,t.count*t.laps);
  assert.equal(t.gates.filter(g=>g.finish).length,1);
  assert.ok(t.gates.at(-1).finish);
  if(t.closed){
    assert.ok(t.gates[t.count-1].lap&&!t.gates[t.count-1].finish);
    assert.ok(Math.abs(progress(t,t.count,t.at(0))-t.length)<1);
  }
  for(const g of t.gates){
    assert.ok(crosses(g,t.at(g.d-1),t.at(g.d+1)));
    assert.ok(!crosses(g,t.at(g.d+1),t.at(g.d-1)));
    assert.ok(!crosses(g,t.at(g.d-1,8),t.at(g.d+1,8)));
  }
  const pace={track:t,rival:0,rivalSpeed:0,rivalTime:0,time:0};
  while(!pace.rivalTime&&pace.time<130){
    pace.time+=dt;
    advancePacer(pace,dt);
  }
  assert.ok(pace.rivalTime>t.total/17&&pace.rivalTime<130);
 for(const car of carDescriptions){
  const p=profiles[car.profile],m={};resetMotion(m);
  let pos=t.at(0,-1.3),index=0,d=0,time=0,maxDist=0;
  const offset=p.base*p.front+({swift:-1.35,passat:-1.31,golf:-1.37,jimny:-1.040899,pajero:-1.135,univ:-1.31,cayman:-1.259,bike:-.7})[car.profile];
  while(time<130&&index<t.gates.length){
   const input=previewInput(t,d,pos,pos.yaw,m.speed);
   stepMotion(m,p,input);time+=dt;
   const turn=m.yawRate*dt,mid=pos.yaw+turn/2,side=m.lateral-offset*m.yawRate;
   const next={x:pos.x+(Math.sin(mid)*m.speed+Math.cos(mid)*side)*dt,z:pos.z+(Math.cos(mid)*m.speed-Math.sin(mid)*side)*dt,yaw:pos.yaw+turn};
   assert.ok(!vehicleHits(next,next.yaw,car,blocked),t.id+' '+car.profile+' collision at '+d+' m '+JSON.stringify(next));
   if(crosses(t.gates[index],pos,next))index++;
   pos=next;
   d=progress(t,index,pos);
   const proj=t.at(d);
   maxDist=Math.max(maxDist,Math.hypot(proj.x-pos.x,proj.z-pos.z));
   assert.ok(maxDist<5,t.id+' '+car.profile+' left route at '+d+' m');
  }
  assert.equal(index,t.gates.length,t.id+' '+car.profile+' missed gate '+(index+1));
  results.push({track:t.id,car:car.profile,gates:index,seconds:+time.toFixed(2),rival:+pace.rivalTime.toFixed(2),maxOffset:+maxDist.toFixed(2)});
 }
}
console.table(results);
