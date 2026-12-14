import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createParkingLayout,selectMeetingBays,rectanglesOverlap,pointInRing,distanceToSegment } from '../../dist/parking-layout.js';
const data=JSON.parse(fs.readFileSync(new URL('../../dist/assets/benois-layout.json',import.meta.url)));
const origin=[30.40495,59.95935],heading=Math.PI/6;
const project=([lon,lat])=>{const e=(lon-origin[0])*111320*Math.cos(origin[1]*Math.PI/180),n=(lat-origin[1])*111320;return[e*Math.sin(heading)+n*Math.cos(heading),e*Math.cos(heading)-n*Math.sin(heading)];};
const polygons=f=>f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[];
const parkings=[],buildings=[],roads=[];
for(const f of data.features){const t=f.properties.tags||{};
  if(t.amenity==='parking')parkings.push(...polygons(f).map(p=>p[0].map(project)));
  if(t.building&&t.building!=='no')buildings.push(...polygons(f).map(p=>p[0].map(project)));
  if(!t.highway)continue;
  const walk=['footway','path','pedestrian','steps','cycleway'].includes(t.highway),width=Number.parseFloat(t.width)||(walk?2.6:t.service==='parking_aisle'?5.5:['primary','secondary','tertiary'].includes(t.highway)?10:6.5);
  const lines=f.geometry.type==='LineString'?[f.geometry.coordinates]:f.geometry.type==='MultiLineString'?f.geometry.coordinates:[];
  for(const line of lines)roads.push({id:f.properties.osmId,line:line.map(project),width,walk,crossing:walk&&t.footway==='crossing',tags:t});
}
const layout=createParkingLayout({roads,parkings,buildings});
assert(layout.bays.length>100,'Expected a usable campus parking layout');
assert.equal(layout.islands.length,3,'Two wings with a break at the access road');
assert(layout.islands.every(({a,b})=>a[0]*b[0]>0),'Do not block the central walk');
for(const id of [166227585,166227586]){
  const rows=layout.bays.filter(b=>b.roadId===id);
  for(const wing of [-1,1])for(const side of [-1,1]){
    assert(rows.filter(b=>b.position[0]*wing>0&&Math.cos(b.yaw)*side>0).length>=19,
      'Both sides of the middle drive aisles need a continuous set of spaces on each wing');
  }
}
for(const [i,bay] of layout.bays.entries()){
  assert(bay.depth>=4.45&&bay.depth<=5);
  assert(bay.corners.every(p=>p.every(Number.isFinite)&&parkings.some(r=>pointInRing(p,r))));
  for(const other of layout.bays.slice(i+1))assert(!rectanglesOverlap(bay.corners,other.corners),'Parking bays overlap');
  for(const road of layout.corridors)for(const p of bay.corners)for(let j=1;j<road.line.length;j++){
    const distance=distanceToSegment(p,road.line[j-1],road.line[j]);
    assert(distance>=road.width/2-.05,`Bay on ${bay.roadId} at ${p} blocks aisle ${road.id}: ${distance.toFixed(3)} < ${road.width/2}`);
  }
}
for(const road of layout.corridors)for(const p of road.line){
  const source=roads.find(r=>r.id===road.id),distance=Math.min(...source.line.slice(1).map((b,i)=>distanceToSegment(p,source.line[i],b)));
  assert(distance<.7,'Straightening should not move an aisle away from its mapped position');
}
const center=layout.bays.filter(b=>Math.abs(b.position[0])<90&&b.position[1]>-45&&b.position[1]<55).sort((a,b)=>Math.hypot(...a.position)-Math.hypot(...b.position));
const row=center.filter(b=>b.roadId===center[0].roadId&&Math.abs(b.yaw-center[0].yaw)<.1);
assert(row.length>=5,'The meeting point needs a common row for the three cars');
for(const count of [3,6,7]){
  const meeting=selectMeetingBays(layout.bays,count);
  assert(meeting.length===count&&new Set(meeting.map(s=>s.roadId)).size===1);
  for(const a of meeting)for(const b of meeting)if(a!==b)assert(Math.hypot(a.position[0]-b.position[0],a.position[1]-b.position[1])<=12*(count-1)/2);
}
const meeting=selectMeetingBays(layout.bays);
const courts=project([30.40460,59.95987]),ferrum=project([30.403554028571428,59.96084842857142]);
assert(courts[0]>4&&courts[1]<0,'Courts must be on the right shoulder when leaving Benois');
assert(ferrum[0]>courts[0]&&ferrum[1]<courts[1],'Ferrum must be right of and beyond the courts');
const report={bays:layout.bays.length,markings:layout.markings.length,islands:layout.islands.length,meeting:meeting.map(b=>b.position),overlaps:0};
fs.writeFileSync(new URL('../../outputs/parking-layout-check.json',import.meta.url),JSON.stringify(report,null,2));
console.log(report);
