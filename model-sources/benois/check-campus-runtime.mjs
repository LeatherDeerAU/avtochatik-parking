import {carDescriptions} from '../../dist/vehicles.js';
import {hitsFootprint,hitsBox,vehicleHits} from '../../dist/footprint-collision.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){return specifier==='three'?{url:new URL('../../dist/assets/three.module.js',import.meta.url).href,shortCircuit:true}:next(specifier,context);}});
const THREE=await import('../../dist/assets/three.module.js');
const {buildBenois}=await import('../../dist/benois.js');
const polygonClipping=(await import('../../dist/assets/polygon-clipping.js')).default;
// Canvas text/pixels do not affect geometry. All production planning, geometry,
// material ownership and batching code below is executed without a renderer.
globalThis.document={createElement(){return {width:1,height:1,getContext(){return new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get(target,key){return target[key]||(()=>{});}});}};}};
const cache=new Map();
function material(color,roughness=.8,metalness=0){const key=[color,roughness,metalness].join('|');if(!cache.has(key))cache.set(key,new THREE.MeshStandardMaterial({color,roughness,metalness}));return cache.get(key);}
function mesh(group,geometry,surface,x,y,z){const m=new THREE.Mesh(geometry,typeof surface==='string'?material(surface):surface);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;group.add(m);return m;}
const campus=buildBenois({material,vehicleCount:7,
 box:(g,w,h,d,m,x,y,z)=>mesh(g,new THREE.BoxGeometry(w,h,d),m,x,y,z),
 cylinder:(g,a,b,h,m,x,y,z,n=12)=>mesh(g,new THREE.CylinderGeometry(a,b,h,n),m,x,y,z),
 sphere:(g,r,m,x,y,z,scale=[1,1,1])=>{const s=mesh(g,new THREE.SphereGeometry(r,12,8),m,x,y,z);s.scale.set(...scale);return s;},
 sign:(g,t,w,h,x,y,z)=>mesh(g,new THREE.PlaneGeometry(w,h),material('#fff'),x,y,z),
 asphaltTexture:()=>new THREE.Texture(),
});
const area=ring=>Math.abs(ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+p[0]*q[1]-q[0]*p[1];},0)/2);
const areaOf=regions=>regions.reduce((sum,[outer,...holes])=>sum+area(outer)-holes.reduce((n,h)=>n+area(h),0),0);
const {asphalt,sidewalks,shoulders,crossingMarkings}=campus.surfacePlan;
// Intersection of emitted polygons can retain only sub-millimetre slivers
// introduced by snapping sweep intersections; never visible paving patches.
const mm=coordinates=>typeof coordinates[0]==='number'?coordinates.map(v=>Math.round(v*1000)):coordinates.map(mm);
const overlap=areaOf(polygonClipping.intersection(mm(asphalt),mm(sidewalks)))/1e6;
assert(overlap<.15,`Raised paving overlaps asphalt by ${overlap} m²`);
const longCrossing=crossingMarkings.filter(p=>String(p.crossingId)==='514312109');
assert(longCrossing.length>0&&longCrossing.length<35,'Central pedestrian route must not become a continuous 70 m zebra');
assert(campus.spawn.every(p=>p[1]===.105),'Vehicles must sit on the asphalt grade');
for(const location of [campus,campus.landmarks.ferrum]){
 assert.equal(location.spawn.length,7,'All seven vehicles need a parking space');
 assert.equal(location.angles.length,7,'Every parking space needs a heading');
 for(let i=0;i<location.spawn.length;i++)for(let j=i+1;j<location.spawn.length;j++){
  const a=location.spawn[i],b=location.spawn[j];
  assert(Math.hypot(a[0]-b[0],a[2]-b[2])>2.7,'Vehicle spawns must occupy distinct bays');
  assert(Math.hypot(a[0]-b[0],a[2]-b[2])<16.81,'All seven vehicles must fit in one adjacent lineup');
 }
}
let exits=0;
for(const location of [campus,campus.landmarks.ferrum]){
  for(const [i,[x,,z]] of location.spawn.entries()){
    const yaw=location.angles[i];
    const blocked=(p,r)=>campus.colliders.some(c=>c.polygon
      ? hitsFootprint([p.x,p.z],r,c.polygon,c.holes)
      : c.radius?Math.hypot(p.x-c.x,p.z-c.z)<c.radius+r:hitsBox(p,r,c,c.rotation||0,c.halfX,c.halfZ))
      ||location.spawn.some(([u,,v],j)=>i!==j&&hitsBox(p,r,{x:u,z:v},location.angles[j],carDescriptions[j].halfWidth,carDescriptions[j].length/2));
    for(let d=0;d<=5.2;d+=.2){
      const pos={x:x+d*Math.sin(yaw),z:z+d*Math.cos(yaw)};
      assert(!vehicleHits(pos,yaw,carDescriptions[i],blocked),carDescriptions[i].name+' blocked on exit at '+d);
    }
    exits++;
  }
}
assert.equal(exits,14);
assert(campus.visitors.length>20);
assert(campus.group.getObjectByName('Свет фонарей'));
let triangles=0,meshes=0;
campus.group.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);assert(Number.isFinite(triangles));}});
const report={exits,asphaltRegions:asphalt.length,asphaltArea:areaOf(asphalt),sidewalkRegions:sidewalks.length,shoulderRegions:shoulders.length,pavingRoadOverlap:overlap,crossingStripes:crossingMarkings.length,centralCrossingStripes:longCrossing.length,triangles,meshes,parkingBays:campus.parkingCount,visitors:campus.visitors.length};
fs.writeFileSync(new URL('../../outputs/campus-runtime-check.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
