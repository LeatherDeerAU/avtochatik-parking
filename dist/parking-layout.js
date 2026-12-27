// A parking bay is a whole rectangle. Accepting isolated divider lines allowed
// opposite rows and connector aisles to paint over one another.
const MAIN_AISLES=new Set(['166227585','166227586','198787433','241723406','204369803']);
// In the Polustrovo aerial tour only the middle pair has a raised strip.
const medianPair=(a,b)=>[a,b].map(s=>s.road.id).sort().join('/')==='166227585/166227586';
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const add=(a,b,s=1)=>[a[0]+b[0]*s,a[1]+b[1]*s];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const length=v=>Math.hypot(...v);
const unit=v=>v.map(x=>x/length(v));
export function pointInRing(p,ring){let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
}return yes;}
export function distanceToSegment(p,a,b){
  const u=b[0]-a[0],v=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*u+(p[1]-a[1])*v)/(u*u+v*v||1)));
  return Math.hypot(p[0]-(a[0]+u*t),p[1]-(a[1]+v*t));
}
function simplify(points,tolerance=.45){
  if(points.length<3)return points;let furthest=0,index=0;
  for(let i=1;i<points.length-1;i++){const d=distanceToSegment(points[i],points[0],points.at(-1));if(d>furthest){furthest=d;index=i;}}
  return furthest>tolerance?[...simplify(points.slice(0,index+1),tolerance).slice(0,-1),...simplify(points.slice(index),tolerance)]:[points[0],points.at(-1)];
}
function sampleEdges(ring,step=.7){const points=[];for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],n=Math.max(1,Math.ceil(length(sub(b,a))/step));
  for(let j=0;j<n;j++)points.push(add(a,sub(b,a),j/n));
}return points;}
export function rectanglesOverlap(a,b,tolerance=.025){
  for(const ring of [a,b])for(let i=0;i<2;i++){
    const d=sub(ring[i+1],ring[i]),axis=unit([-d[1],d[0]]),av=a.map(p=>dot(p,axis)),bv=b.map(p=>dot(p,axis));
    if(Math.min(...av)>=Math.max(...bv)-tolerance||Math.min(...bv)>=Math.max(...av)-tolerance)return false;
  }return true;
}

export function createParkingLayout({roads,parkings,buildings}){
  // Use broad bounds only to skip impossible intersections. Keep the
  // original metric tests for every plausible edge, including crossings.
  function bounds(points,r=0){
    let x=Infinity,z=Infinity,X=-Infinity,Z=-Infinity;
    for(const [a,b] of points){x=Math.min(x,a);z=Math.min(z,b);X=Math.max(X,a);Z=Math.max(Z,b)}
    return {x:x-r,z:z-r,X:X+r,Z:Z+r};
  }
  const contains=(p,b)=>p[0]>=b.x&&p[0]<=b.X&&p[1]>=b.z&&p[1]<=b.Z;
  function index(records){
    const cells=new Map(),empty=[];
    const tile=x=>Math.floor(x/24);
    for(const item of records)for(let z=tile(item.z);z<=tile(item.Z);z++){
      for(let x=tile(item.x);x<=tile(item.X);x++){
        const key=z*8192+x;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(item);
      }
    }
    return p=>cells.get(tile(p[1])*8192+tile(p[0]))||empty;
  }
  const rings=list=>index(list.map(r=>({...bounds(r),r})));
  const lots=rings(parkings),walls=rings(buildings);
  const inside=(p,list)=>list(p).some(b=>contains(p,b)&&pointInRing(p,b.r));
  function edges(list){
    return index(list.flatMap(r=>r.line.slice(1).map((b,i)=>{
      const a=r.line[i];
      return {...bounds([a,b],r.width/2+.56),a,b,id:r.id,r:r.width/2};
    })));
  }
  const driving=roads.filter(r=>!r.walk),crossings=edges(roads.filter(r=>r.crossing));
  const near=(p,list,margin,owner)=>list(p).some(s=>contains(p,s)&&
    distanceToSegment(p,s.a,s.b)<s.r+(owner&&s.id===owner.id?0:margin));
  const segments=[];
  for(const road of driving.filter(r=>r.tags.service==='parking_aisle')){
    const main=MAIN_AISLES.has(String(road.id)),line=simplify(road.line,main ? .68:.45);
    for(let i=1;i<line.length;i++){
      let a=line[i-1],b=line[i];if(length(sub(b,a))<12)continue;
      const mid=add(a,sub(b,a),.5);
      // The two north/south connectors in the central lot carry traffic only.
      if(Math.abs(mid[0])<95&&mid[1]>-45&&mid[1]<65&&!main)continue;
      if(b[0]<a[0])[a,b]=[b,a];
      const d=main?unit([1,mid[0]<3?.264:-.317]):unit(sub(b,a)),n=[-d[1],d[0]],offset=dot(mid,n);
      segments.push({road,a,b,d,n,offset,start:dot(a,d),end:dot(b,d),main});
    }
  }
  const bays=[],markings=[],islands=[],lineKeys=new Set();
  function mark(a,b){const ends=[a,b].map(p=>p.map(x=>x.toFixed(2)).join(',')).sort(),key=ends.join('|');if(lineKeys.has(key))return;lineKeys.add(key);markings.push([a,b]);}
  const at=(s,t,offset)=>add(s.d.map(v=>v*t),s.n,offset);
  // OSM has small digitising bends along otherwise straight parking rows.
  // Use the same straightened centreline for bay clearance and the aisle itself.
  const corridors=driving.flatMap(road=>MAIN_AISLES.has(String(road.id))
    ?segments.filter(s=>s.road===road).map(s=>({...road,line:[at(s,s.start,s.offset),at(s,s.end,s.offset)]})):[road]);
  const lanes=edges(corridors);
  const safe=(p,road)=>inside(p,lots)&&!inside(p,walls)&&!near(p,crossings,.25)&&!near(p,lanes,.3,road);
  for(const s of segments)for(const side of [-1,1]){
    // Use the nearest parallel aisle to reserve a median between back-to-back bays.
    const neighbours=segments.filter(o=>o!==s&&dot(s.d,o.d)>.997&&side*(o.offset-s.offset)>9&&side*(o.offset-s.offset)<19&&Math.min(s.end,o.end)-Math.max(s.start,o.start)>8);
    const other=neighbours.sort((a,b)=>Math.abs(a.offset-s.offset)-Math.abs(b.offset-s.offset))[0];
    // Split the space between aisles evenly. Narrower pairs share a painted
    // spine. Keep the extra clearance at the kerb only on the lamp row.
    const spacing=other?Math.abs(other.offset-s.offset):Infinity;
    const divider=other && medianPair(s,other);
    const clearance=divider ? .03:.12;
    const room=(spacing-s.road.width/2-(other?.road.width||0)/2)/2;
    // The short gap by the courts takes one row facing the meeting
    // aisle. Reserving two half-depth rows used to discard both of them.
    const single=room<4.45+clearance && spacing>12 && String(s.road.id)==='198787433' && side<0;
    const depth=single?5:Math.min(5,room-clearance-(divider ? .215:0));
    if(depth<4.45)continue;
    const pitch=2.8,width=2.8;
    const shared=s.main&&other?.main&&!divider&&!single;
    const far=shared?(s.offset+other.offset)/2:s.offset+side*(s.road.width/2+clearance+depth);
    const near=far-side*depth;
    for(let t=Math.ceil((s.start+3.5+width/2)/pitch)*pitch;t+width/2<s.end-3.5;t+=pitch){
      const corners=[at(s,t-width/2,near),at(s,t+width/2,near),at(s,t+width/2,far),at(s,t-width/2,far)];
      if(!sampleEdges(corners).every(p=>safe(p,s.road)))continue;
      const position=at(s,t,(near+far)/2);
      // The longest bay diagonal is hypot(5,2.8) < 6 metres.
      if(bays.some(b=>Math.abs(position[0]-b.position[0])<6&&Math.abs(position[1]-b.position[1])<6&&rectanglesOverlap(corners,b.corners)))continue;
      bays.push({position,corners,yaw:Math.atan2(-s.n[0]*side,-s.n[1]*side),depth,width,roadId:s.road.id});
      mark(corners[0],corners[3]);mark(corners[1],corners[2]);if(!divider)mark(corners[2],corners[3]);
    }
  }
  // Narrow raised dividers with lamps are visible between rows in the aerial tour.
  for(let i=0;i<segments.length;i++){
    const s=segments[i];if(!s.main)continue;
    for(let j=i+1;j<segments.length;j++){
      const o=segments[j],gap=Math.abs(s.offset-o.offset);if(!o.main||!medianPair(s,o)||dot(s.d,o.d)<.999||gap<13||gap>18)continue;
      const start=Math.max(s.start,o.start)+4.5,end=Math.min(s.end,o.end)-4.5,offset=(s.offset+o.offset)/2;
      let run=null;
      const finish=t=>{if(run!==null&&t-run>2.5)islands.push({a:at(s,run,offset),b:at(s,t,offset),width:.42});run=null;};
      for(let t=start;t<=end;t+=.5){
        const p=at(s,t,offset),clear=inside(p,lots)&&!near(p,crossings,.55)&&!near(p,lanes,.5)&&!inside(p,walls);
        if(clear){if(run===null)run=t;}else finish(t-.5);
      }finish(end);
    }
  }
  return {bays,markings,islands,corridors};
}

export function selectMeetingBays(bays,count=3,target=[0,0]){
  const [x,z]=target;
  const local=bays.filter(s=>Math.abs(s.position[0]-x)<75&&Math.abs(s.position[1]-z)<45);
  let chosen=null,score=Infinity;
  const distance=(a,b)=>Math.hypot(a.position[0]-b.position[0],a.position[1]-b.position[1]);
  if(count!==3||x||z){
    for(const start of local){
      const row=local.filter(s=>s.roadId===start.roadId&&Math.abs(s.yaw-start.yaw)<.05)
        .sort((a,b)=>a.position[0]-b.position[0]||a.position[1]-b.position[1]);
      const index=row.indexOf(start),run=row.slice(index,index+count);
      if(run.length!==count||run.some((s,i)=>i&&distance(s,run[i-1])>3))continue;
      const cost=run.reduce((sum,s)=>sum+(s.position[0]-x)**2+(s.position[1]-z)**2,0);
      if(cost<score){score=cost;chosen=run;}
    }
    if(!chosen)throw new Error(`The main lot needs ${count} adjacent bays in one row`);
    const middle=Math.floor((count-1)/2),order=[middle];
    for(let offset=1;order.length<count;offset++){
      if(middle-offset>=0)order.push(middle-offset);
      if(middle+offset<count)order.push(middle+offset);
    }
    return order.map(i=>chosen[i]);
  }
  for(let i=0;i<local.length;i++)for(let j=i+1;j<local.length;j++){
    const a=local[i],b=local[j];if(a.roadId!==b.roadId||Math.abs(a.yaw-b.yaw)>.05||distance(a,b)<5.4||distance(a,b)>12)continue;
    for(let k=j+1;k<local.length;k++){
      const c=local[k];if(a.roadId!==c.roadId||Math.abs(a.yaw-c.yaw)>.05||distance(a,c)<5.4||distance(b,c)<5.4||distance(a,c)>12||distance(b,c)>12)continue;
      const cost=[a,b,c].reduce((sum,s)=>sum+s.position[0]**2+s.position[1]**2,0)+(Math.cos(a.yaw)<0?900:0);
      if(cost<score){score=cost;chosen=[a,b,c];}
    }
  }
  if(!chosen)throw new Error('The main lot needs three nearby bays in one row');
  chosen.sort((a,b)=>a.position[0]-b.position[0]);
  return [chosen[1],chosen[0],chosen[2]];
}
