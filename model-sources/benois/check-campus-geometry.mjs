import assert from 'node:assert/strict';
import fs from 'node:fs';
import {campusLayout} from '../../dist/assets/benois-layout.js';
import {createBuildingPlans,insideRing} from '../../dist/building-plan.js';
import {hitsFootprint} from '../../dist/footprint-collision.js';
import {mergeSurfaceRings,subtractSurfaceRegions} from '../../dist/surface-layout.js';

const origin=[30.40495,59.95935],heading=Math.PI/6;
function project([lon,lat]){
  const east=(lon-origin[0])*111320*Math.cos(origin[1]*Math.PI/180),north=(lat-origin[1])*111320;
  return [east*Math.sin(heading)+north*Math.cos(heading),east*Math.cos(heading)-north*Math.sin(heading)];
}
const convert=coords=>typeof coords[0]==='number'?project(coords):coords.map(convert);
const features=campusLayout.features.filter(f=>f.properties.tags?.building&&f.properties.tags.building!=='no').map(f=>({...f,geometry:{...f.geometry,coordinates:convert(f.geometry.coordinates)}}));
const plans=createBuildingPlans(features);
assert.deepEqual(plans,createBuildingPlans(features),'Plan must be deterministic');
const ids=new Set();
for(const plan of plans){
  for(const wall of plan.facades){
    assert(!ids.has(wall.id),'Duplicate facade owner');ids.add(wall.id);
    assert(wall.length>.25&&wall.bayWidth>0&&Number.isFinite(wall.yaw));
    assert(Math.abs(Math.hypot(...wall.normal)-1)<1e-8);
  }
  if(['benois','ferrum'].includes(plan.kind)){
    assert(insideRing(plan.roofAnchor,plan.outer),`${plan.id} roof equipment is off roof`);
    assert(!plan.holes.some(h=>insideRing(plan.roofAnchor,h)),`${plan.id} roof equipment in courtyard`);
  }
}
const ferrum=plans.find(p=>p.osmId==='14421385');
assert.equal(ferrum.holes.length,1,'Ferrum II courtyard must stay open');
const hole=ferrum.holes[0].slice(0,-1),courtyard=hole.reduce((sum,p)=>[sum[0]+p[0]/hole.length,sum[1]+p[1]/hole.length],[0,0]);
assert(!hitsFootprint(courtyard,.3,ferrum.outer,ferrum.holes),'Courtyard must not be a solid collider');
const benois=plans.filter(p=>p.kind==='benois');
for(const p of benois)assert(p.diagnostics.hiddenFacadeMetres>1,'Shared Benois wall is still decorated');
assert.equal(plans.find(p=>p.osmId==='1067792743').kind,'canopy');
const square=[[0,0],[10,0],[10,10],[0,10]],inner=[[3,3],[7,3],[7,7],[3,7],[3,3]];
assert(hitsFootprint([-.1,5],.2,square),'Open ring closing edge must collide');
assert(!hitsFootprint([5,5],.2,square,[inner]));
assert(hitsFootprint([3.1,5],.2,square,[inner]));
const merged=mergeSurfaceRings([square,[[5,0],[15,0],[15,10],[5,10]]]);
const area=ring=>Math.abs(ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+p[0]*q[1]-q[0]*p[1];},0)/2);
const areaOf=regions=>regions.reduce((sum,[outer,...holes])=>sum+area(outer)-holes.reduce((n,h)=>n+area(h),0),0);
assert.equal(areaOf(merged),150,'Road union must remove overlapping areas');
assert.equal(areaOf(subtractSurfaceRegions(merged,mergeSurfaceRings([inner]))),134,'Paving cutout must retain holes');
const report={plans:plans.length,facades:ids.size,benois:benois.map(p=>({id:p.id,...p.diagnostics})),ferrumCourtyard:true,busStop:'open canopy',surfaceUnion:true,footprintCollision:true};
fs.writeFileSync(new URL('../../outputs/campus-geometry-check.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
