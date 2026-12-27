import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {planCampus} from '../../server/campus-plan.mjs';
import {pointInRing,distanceToSegment} from '../../dist/parking-layout.js';
import {mergeSurfaceRings,createCrossingMarkings} from '../../dist/surface-layout.js';
import {Cell,local,point,strip,segments,nearest} from './city-geometry.mjs';
import {buildings} from './city-facades.mjs';
import assert from 'node:assert/strict';

const out=new URL('../../outputs/city/',import.meta.url),city=new URL('../../dist/assets/district/',import.meta.url);
mkdirSync(city,{recursive:true});
const read=name=>JSON.parse(readFileSync(new URL(name,out)));
const save=(name,data)=>writeFileSync(new URL(name,out),JSON.stringify(data)+'\n');
const generated=(file,data)=>writeFileSync(new URL('../../dist/'+file,import.meta.url),
  '// Derived from © OpenStreetMap contributors · ODbL 1.0. See CITY-DATA.md.\nexport const '+data+';\n');
const map=read('map.json'),paths=read('paths.json');
generated('city/lanes.js','lanes='+JSON.stringify(paths));
const m=map,base=new Cell(),cells=new Map();
const cellAt=p=>{
  const id='r'+Math.floor(p[0]/112)+'_'+Math.floor(p[1]/112);
  if(!cells.has(id))cells.set(id,new Cell());
  return cells.get(id);
};
const centres=segments(m.roads),main=centres.filter(e=>e.road.lanes>1),pathsOnFoot=segments(m.walk);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const round=p=>p.map(x=>Math.round(x*100)/100);
const rings=m.parking.map(r=>r.ring).concat([m.apron]);
const nb={replace:new Set(m.replace),pave({asphaltRings:road,sidewalkRings:walk}){
  road.push(...rings);
  for(const {a,b,L,road:r} of centres){
    const pad=Math.min(r.width*.29,L/2+1);
    road.push(strip(a,b,r.width,pad));
    if(r.lanes>1)walk.push(strip(a,b,r.width+4.05,pad));
  }
  for(const e of pathsOnFoot)if(!e.road.crossing)walk.push(strip(e.a,e.b,e.road.width,.37));
  // Plaza outside the mall. The lawn and boarding island stay clear of traffic.
  walk.push([[253,444],[272,431],[306,431],[325,415],[351,439],[349,463],[312,496],[286,496]]);
}};
const old=await planCampus(nb);
const {asphalt,sidewalks,shoulders}=old.surfacePlan;
for(const [list,kind,y] of [[asphalt,'asphalt',.105],[sidewalks,'paving',.18],[shoulders,'paving',.09],[mergeSurfaceRings(m.parks.map(p=>p.ring)),'lawn',.071]]){
  for(const [a,...rest] of list)base.layer(kind).polygon(a,rest,y,'#ffffff',kind==='paving'?1:13);
}
const on=(p,polys)=>polys.some(([o,...holes])=>pointInRing(p,o)&&!holes.some(h=>pointInRing(p,h)));
for(const r of m.roads)for(const p of r.line)assert(on(p,asphalt),'Gap '+r.id+' '+p);
for(const p of m.bays)assert(on([p.x,p.z],asphalt));
const crosses=createCrossingMarkings([...m.roads,...m.walk]);
const marking=(a,b,w=.114,y=.109)=>base.layer('markings').polygon(strip(a,b,w),[],y,'#ffffff',13);
for(const c of crosses)marking(c.a,c.b,c.width);
for(const [a,b] of m.markers)marking(a,b,.12);
for(const {a,b,L,road:r,offset} of main){
  if(L<2)continue;
  for(let n=1;n<r.lanes;n++){
    const u=r.width*(n/r.lanes-.5);
    for(let d=Math.ceil((offset-2.55)/8)*8-offset;d<L;d+=8){
      const start=Math.max(d,0),end=Math.min(d+2.55,L);
      if(end-start<.08||offset+start<5||dist(r.line.at(-1),point(a,b,start))<6)continue;
      if(crosses.some(c=>dist(c.a,point(a,b,start))<4.2))continue;
      marking(point(a,b,start,u),point(a,b,end,u));
    }
  }
  if(r.id===1118920573||r.id===1118920574){
    const u=r.width/2-.157;
    if(L>16)marking(point(a,b,.1,u),point(a,b,L-.1,u),.13);
  }
  // Segmented granite kerb along the OUTER shoulder only. Cut it at every
  // public driveway and intersection. Reject edges straddling a junction.
  for(let d=0;d<L-2;d+=2){
    const u=-r.width/2-.08,p=point(a,b,d+1,u),c=cellAt(p);
    if([d,d+1,d+2].some(t=>on(point(a,b,t,u),asphalt)))continue;
    if(crosses.some(c=>dist(p,c.a)<3.3))continue;
    c.add('way/'+r.id,p,1.3);
    c.instance('kerb',[p[0],.144,p[1]],Math.atan2(b[0]-a[0],b[1]-a[1]));
  }
}
save('surfaces.json',{asphalt,sidewalks,shoulders});
const {plans,diagnostics}=buildings(m.building,main,base,cellAt);
save('plans.json',plans);
const props=[],trees=[],lights=[],shelters=[],signs=[],existing=old.treePositions;
const hulls=plans.map(p=>p.outer);
const oldAxes=segments(old.mapFeatures.filter(f=>f.kind==='road'));
const roads=centres.concat(oldAxes),walks=pathsOnFoot;
function near(p,edges,pad){
  return edges.some(({a,b,road:r})=>{
    const d=r.width*.5+pad;
    if((p[0]<Math.min(a[0],b[0])-d)||(p[0]>Math.max(a[0],b[0])+d)||(p[1]<Math.min(a[1],b[1])-d)||(p[1]>Math.max(a[1],b[1])+d))return false;
    return distanceToSegment(p,a,b)<d;
  });
}
function clear(p,pad=.68){
  return !near(p,roads,pad)&&!rings.some(r=>pointInRing(p,r))&&!hulls.some(r=>pointInRing(p,r))&&
    !props.some(q=>dist(p,q)<pad+1.6)&&!old.colliders.some(o=>o.radius&&Math.hypot(o.x-p[0],o.z-p[1])<1.6);
}
const remove=existing.flatMap((p,i)=>near(p,centres,1.35)||rings.some(r=>pointInRing(p,r))||hulls.some(r=>pointInRing(p,r))?[i]:[]);
const steel='#465359';
function addShelter(p,yaw,s,n){
  const at=local(...p,yaw),g=base.layer('solid'),c=cellAt(p),key='stop/'+s.id+'/'+n;
  c.add(key,p,3.8);
  const corners=[[-2.63,-.83],[2.63,-.83],[2.63,.65],[-2.63,.65]].map(([x,z])=>{const [a,,b]=at(x,0,z);return round([a,b])});
  shelters.push({id:s.id,name:s.name,ring:corners});
  g.polygon(corners,[],.189,'#93918b');
  for(const x of [-2.46,0,2.46])g.box(at,x,1.52,-.65,.085,2.77,.11,steel);
  g.box(at,0,2.93,0,5.22,.11,1.84,'#657079');
  g.box(at,0,3.013,0,5.08,.065,1.75,'#adb5b7');
  g.box(at,0,2.72,.87,5.21,.34,.077,'#32455a');
  const glass=c.layer('glass');
  for(const x of [-1.23,1.23])glass.box(at,x,1.55,-.67,2.37,2.29,.032,'#a5c4c9','open');
  c.labels.push([s.name.replace('Администрация Красногвардейского района','Администрация района').split(', угол')[0],at(0,2.72,.929),yaw,4.92,.314,'stop']);
  for(const x of [-1.47,1.47])g.box(at,x,.415,-.29,.105,.52,.33,steel);
  for(let j=0;j<4;j++)g.box(at,0,.699,-.55+j*.133,3.7,.064,.115,'#916648');
  c.layer('solid').box(at,1.7,1.64,-.594,.72,.91,.05,'#e1e3d3');
  for(let j=0;j<9;j++)c.layer('solid').box(at,1.7,1.93-j*.071,-.56,.54,.016,.018,'#455b68');
  props.push(p);
}
for(const s of m.stops){
  const road=nearest(s.point,main),sgn=Math.sign(road.side)||-1;
  const yaw=road.yaw-sgn*Math.PI/2;
  for(const k of (s.id===649585028?[-3,3]:[0])){
    for(const delta of [0,1.3,2.6,-2.6,4.2,-4.2]){
      const p=point(road.a,road.b,road.d+k+delta,sgn*Math.max(Math.abs(road.side),road.road.width/2+1.78));
      if(!clear(p,1.24))continue;
      addShelter(round(p),yaw,s,k);break;
    }
  }
}
const signals=[];
for(const s of m.signals){
  const r=nearest(s.point,main.filter(g=>g.road.id===s.road));
  if(!r||r.offset+r.d<6||signals.some(q=>dist(q.point,s.point)<6))continue;
  const d=r.d-5.7,p=point(r.a,r.b,d,-r.road.width/2-1.11);
  if(!clear(p))continue;
  const yaw=r.yaw+Math.PI,g=base.layer('solid'),at=local(...p,yaw),c=cellAt(p);
  const side=Math.abs(Math.sin(r.yaw))>Math.abs(Math.cos(r.yaw))?1:0;
  props.push(round(p));signals.push({...s,post:round(p),side});c.add('crossing/'+s.id,p,2.4);
  g.box(at,0,2.21,0,.097,4.23,.097,'#879298');
  if(s.light){
    g.box(at,0,3.23,.108,.397,1.04,.26,'#242932');
    for(let i=0;i<3;i++)base.layer('signal-'+side+'-'+i).quad([at(-.13,3.43-i*.313,.245),at(.13,3.43-i*.313,.245),at(.13,3.69-i*.313,.245),at(-.13,3.69-i*.313,.245)],'#ffffff');
    g.box(at,.43,4.26,0,1.01,.067,.088,steel);
  }
  c.instance('crossing',at(s.light?.84:0,4,.09),yaw);
  // One short panel run either side of the crossing, never across an aisle.
  for(let n=0;n<4;n++){
    const mid=d-3.1-n*2.52,q=point(r.a,r.b,mid,-r.road.width/2-.56);
    if(mid<1.5||!clear(q,.34)||near(q,walks,.5))continue;
    c.instance('railing',[q[0],.177,q[1]],r.yaw-Math.PI/2);
    c.add('rail/'+s.id,q,1.34);
  }
}
let seed=49172;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function plant(p){
  if(!clear(p,1.62)||near(p,walks,.66)||trees.some(q=>dist(p,q)<5.97)||existing.some(q=>dist(p,q)<5.97))return;
  trees.push(round(p));
}
const poles=[];
for(const {a,b,L,road:r,offset,yaw} of main){
  for(let d=Math.ceil((offset-14)/32)*32+14-offset;d<L;d+=32){
    const p=point(a,b,d,-r.width/2-1.31);
    if(!clear(p)||poles.some(q=>dist(p,q)<19))continue;
    poles.push(round(p));props.push(round(p));
    const at=local(...p,yaw),g=base.layer('solid');
    g.box(at,0,3.94,0,.107,7.77,.112,steel);
    g.box(at,0,.71,0,.22,1.1,.22,'#363e43');
    g.box(at,1.39,7.72,0,2.91,.083,.11,steel);
    g.box(at,2.61,7.71,0,1.02,.16,.36,'#576772');
    base.layer('glow').box(at,2.61,7.59,0,.93,.068,.282,'#ffffff');
    const [x,y,z]=at(2.61,7.49,0);lights.push([+x.toFixed(2),+z.toFixed(2),y]);
    if(!signs.some(v=>v[0]===r.name)&&L>55){
      const c=cellAt(p);
      c.layer('solid').box(at,0,4.35,0,4.47,.72,.12,'#324150');
      c.add('name/'+r.id,p,2.68);
      c.labels.push([r.name,at(0,4.35,-.087),yaw+Math.PI,4.39,.65,'navy']);
      signs.push([r.name,round(p)]);
    }
  }
  for(let d=6;d<L;d+=8.7)plant(point(a,b,d,-r.width/2-4.8-random()*2.9));
}
const park=m.parks.find(p=>p.id===374105919);
assert(park);
for(let i=0;i<1700&&trees.length<990;i++){
  const p=[68+random()*382,random()*455];
  if(!pointInRing(p,park.ring)||p[0]>277&&p[1]>392)continue;
  if((Math.sin(p[0]*.036)+Math.cos(p[1]*.047))>.86)continue;
  plant(p);
}
for(const [name,marks] of [['Апрельская улица',[1118920573,1118920574]],['проспект Металлистов',[1119076352,1118920569]]]){
  for(const e of main.filter(e=>marks.includes(e.road.id))){
    for(let d=1.5;d<e.L-1.5;d+=2.52){
      const p=point(e.a,e.b,d,-e.road.width/2-3.04);
      if(!clear(p,.84)||near(p,walks,.2))continue;
      const c=cellAt(p);c.add('rail/'+e.road.id,p,1.4);c.instance('railing',[p[0],.087,p[1]],e.yaw-Math.PI/2);
    }
  }
}
// Record layer dependencies and ownership for independent validation.
const records=[],owners=new Map();
for(const [id,c] of cells){
  if(!c.ids.size)continue;
  for(const key of c.ids)if(key.includes('/wall/')){
    assert(!owners.has(key),'Duplicate wall '+key);owners.set(key,id);
  }
  const bytes=c.write(new URL(id+'.bin',city));
  const dependencies=['ground',...Object.keys(c.layers),...Object.keys(c.instances),...(c.labels.length?['labels']:[])];
  records.push({id,bbox:round(c.bbox),dependencies,bytes,objects:[...c.ids]});
}
const bytes=base.write(new URL('ground.bin',city));
const output={
  bounds:m.bounds,replace:m.replace,bays:m.bays,apron:m.apron,remove,trees,props,shelters,lights,
  buildings:plans.map(p=>[+p.osmId,p.outer,p.height,p.name]),parks:m.parks.map(p=>p.ring),
  parking:m.parking.map(p=>p.ring),roads:m.roads.map(r=>[r.id,r.line,r.width]),
  paths:m.walk.filter(w=>w.crossing||w.line.length>3).map(w=>[w.line,w.width]),
  cells:records.map(({objects,...r})=>r),bytes
};
generated('assets/neighbourhood.js','blocks='+JSON.stringify(output));
save('manifest.json',records);
save('buildings.json',diagnostics);save('signals.json',signals);
const report={baseBytes:bytes,tiles:records.length,tileBytes:records.reduce((a,b)=>a+b.bytes,0),trees:trees.length,remove,props:props.length,
    lights:lights.length,stops:shelters.length,signals:signals.length,crossings:m.walk.filter(r=>r.crossing).length,paint:crosses.length,
    facades:owners.size,windows:diagnostics.reduce((n,r)=>n+r.bays,0),balconies:diagnostics.reduce((n,r)=>n+r.balconies,0),doors:diagnostics.reduce((n,r)=>n+r.entries,0)};
save('build.json',report);
console.log(report);
