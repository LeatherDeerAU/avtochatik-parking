import {shapki} from '../assets/shapki.js';
import {north as quarry} from '../assets/north.js';
import {stops,sections,sectionSurface,anchors,depthLimit} from './sections.js';

export const bounds={minX:-300,maxX:1420,minZ:-55,maxZ:1950};
export const tours=['По берегу','Лесная колея','Северные просеки'];
// Game signposts. Anchor posts are included in the independent collision map.
export const signs=[
  [454,1507,-.53,['ШАПКИ   /   4×4','↑   КОСА'],'ЮЖНЫЙ ВЪЕЗД'],
  [420,1335,.35,['←   КАРЬЕР  4','КАРЬЕР  5   →'],'КОСА'],
  [259,1021,.49,['РАЗВИЛКА   →'],'МЫС'],
  [544,983,-1.38,['↖   КОЛЕЯ  /  СЕВЕР','БЕРЕГ   ↗'],'РАЗВИЛКА'],
  [542,918,.17,['ГЛУБОКАЯ КОЛЕЯ','4L   /   30 м'],'КОЛЕЯ'],
  [581,728,-.14,['↑   СЕВЕР','КОЛЕЯ   →'],'СЕВЕРНЫЕ ПРОСЕКИ'],
  [672,746,-1.67,['ПОДЪЁМ   /   4L'],'СПУСК   /   4L'],
  [1260,1129,-1.97,['ВЫЕЗД','СТАРТ   →'],'ВОСТОЧНЫЙ ВЫЕЗД'],
  [543,923,-.32,['←   ТОРФЯНОЕ ОКНО','ОБЪЕЗД   ↑'],'ОБЪЕЗД ТОРФА'],
  [622,640,.29,['КАМЕННЫЙ ГРЕБЕНЬ  →','ОБЪЕЗД   ↑'],'ОБЪЕЗД ГРЕБНЯ'],
  [508.6,899,.16,['02  /  ТОРФ','4L  +  ЛЕБЁДКА'],'ТОРФЯНОЕ ОКНО'],
  [673.6,629,.18,['03  /  ГРЕБЕНЬ','4L  /  46 м'],'КАМЕННЫЙ ГРЕБЕНЬ'],
  [450,1512,-.48,['КОСА   ↑','БРОД   →'],'КАРЬЕРЫ'],
  [472.45,1506,.24,['01  /  БРОД','4L  ·  ПО ОТМЕЛИ'],'БРОД У КОСЫ']
];
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b));
function smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
const {sin,cos,hypot,floor,max,min}=Math;
export function seed(x,z,n=0){
  let a=Math.imul(x,1597334677)^Math.imul(z,3812015801)^Math.imul(n,1013904223);
  a=Math.imul(a^(a>>>16),0x7feb352d);a=Math.imul(a^(a>>>15),0x846ca68b);
  return ((a^(a>>>16))>>>0)/4294967296;
}

function edges(p,fn){
  for(let i=1;i<p.length;i++){
    const [x,z]=p[i-1],[u,v]=p[i],dx=u-x,dz=v-z,l=dx*dx+dz*dz;
    if(l)fn({x,z,u,v,dx,dz,inv:1/l});
  }
}
function fraction(e,x,z){return clamp(((x-e.x)*e.dx+(z-e.z)*e.dz)*e.inv);}
function dist2(e,x,z,t=fraction(e,x,z)){
  const a=e.x+e.dx*t-x,b=e.z+e.dz*t-z;
  return a*a+b*b;
}
export function nearest(path,x,z){
  let best=Infinity,point,offset=0;
  edges(path,e=>{
    const t=fraction(e,x,z),d=dist2(e,x,z,t),length=Math.sqrt(1/e.inv);
    if(d<=best){
      best=d;
      point={x:e.x+e.dx*t,z:e.z+e.dz*t,yaw:Math.atan2(e.dx,e.dz),along:offset+t*length,distance:Math.sqrt(d)};
    }
    offset+=length;
  });
  return point;
}
const lines=data=>data.routes.map(r=>r.flatMap(({p},i)=>p.slice(i?1:0)));
export const paths=lines(shapki);
const main={id:'shapki',zone:1,map:shapki,bounds,tours,stops,signs,paths,anchors,sections,
  stopKeys:['start','spit','fork','mud','hill','north','exit',...sections.map(s=>s.id)],
  overview:[623,947,1700,1920],title:'Шапки · Карьеры'};
const north={id:'north',zone:2,map:quarry,
  bounds:{minX:10,maxX:1010,minZ:25,maxZ:645},
  tours:['Малое кольцо','Большое кольцо','Вокруг карьера'],
  stops:[
    ['Западный въезд',149,350,0],['Перешеек',260,317,1],['Сосновый бор',563,119,1],
    ['Шоссе',673,450,1],['Северный берег',200,200,2],['Развилка',396,533,0]],
  stopKeys:['west','neck','pines','highway','shore','crossing'],
  signs:[
    [130,325,.79,['↑   СЕВЕРНЫЙ БЕРЕГ','КАРЬЕР  1   →'],'ЗАПАДНЫЙ ВЪЕЗД'],
    [249,318,-1.47,['↖   ПЕРЕШЕЕК','РАЗВИЛКА   ↗'],'КАРЬЕР  1'],
    [314,245,-.83,['↑   БОЛЬШОЕ КОЛЬЦО','41А-003'],'ПЕРЕШЕЕК'],
    [913,140,-1.66,['ШОССЕ   →','41А-003'],'СОСНОВЫЙ БОР'],
    [402,526,1.77,['↑   ЗАПАДНЫЙ ВЪЕЗД','ПЕРЕШЕЕК   →'],'РАЗВИЛКА'],
    [196,197,-1.29,['КАРЬЕР  1','СЕВЕРНЫЙ БЕРЕГ'],'КАРЬЕР  1']],
  paths:lines(quarry),anchors:[],sections:[],overview:[489,329,1090,710],title:'Шапки · Карьер 1'};
export const regionFor=(zone=1)=>zone===2?north:main;

// Signed shoreline distance at 2 m intervals, continuous across tile boundaries.
// Small islands cut holes in the water via the same even/odd scanline fill.
function distanceField(rings,range){
  const w=1120,h=1250,grid=new Float32Array(w*h).fill(range*range);
  const cuts=Array.from({length:h},()=>[]);
  for(const p of rings)edges(p,e=>{
    const ax=min(e.x,e.u),az=min(e.z,e.v),bx=max(e.x,e.u),bz=max(e.z,e.v);
    for(let j=max(0,floor((az-range)/2)+150);j<min(h,(bz+range)/2+151);j++){
      const z=2*(j-150);
      if(z>=az&&z<bz)cuts[j].push((e.x+e.dx*(z-e.z)/e.dz)/2+250);
      for(let i=max(0,floor((ax-range)/2)+250);i<min(w,(bx+range)/2+251);i++){
        const k=j*w+i;
        grid[k]=min(grid[k],dist2(e,2*(i-250),z));
      }
    }
  });
  for(let j=0;j<h;j++){
    const row=cuts[j].sort((a,b)=>a-b);
    for(let i=0,k=0;i<w;i++){
      while(k<row.length&&i>=row[k])k++;
      grid[j*w+i]=Math.sqrt(grid[j*w+i])*(k%2?-1:1);
    }
  }
  return (x,z)=>{
    const u=clamp(x/2+250,0,w-2),v=clamp(z/2+150,0,h-2),i=floor(u),j=floor(v);
    const a=u-i,b=v-j,k=j*w+i;
    return (grid[k]*(1-a)+grid[k+1]*a)*(1-b)+(grid[k+w]*(1-a)+grid[k+w+1]*a)*b;
  };
}

export function createGround(zone=1){
  const region=regionFor(zone);
  const {map:shapki,anchors,sections,signs,bounds}=region;
  const quarry=zone===2;
  const water=distanceField([...shapki.lake,...shapki.island],48);
  const beach=distanceField(shapki.beach,9);
  const cell=24,network=new Map(),key=(i,j)=>i+j*4096;
  function add(p,width,type){
    edges(p,e=>{
      Object.assign(e,{width,type});
      for(let j=floor((min(e.z,e.v)-11)/cell);j<=floor((max(e.z,e.v)+11)/cell);j++)
        for(let i=floor((min(e.x,e.u)-11)/cell);i<=floor((max(e.x,e.u)+11)/cell);i++){
          const k=key(i,j);
          if(!network.has(k))network.set(k,[]);
          network.get(k).push(e);
        }
    });
  }
  shapki.road.forEach(p=>add(p,3.8,3));
  shapki.track.forEach(p=>add(p,2.1,2));
  shapki.trail.forEach(p=>add(p,.64,1));
  for(const r of shapki.routes)for(const {p,game} of r)add(p,game?1.64:2.45,game?1:2);
  for(const s of sections)add(s.path,2.12,1);
  function sample(x,z,out={}){
    const list=network.get(key(floor(x/cell),floor(z/cell)));
    let edge=10,d=12,type=0,asphalt=0;
    if(list)for(const e of list){
      const a=Math.sqrt(dist2(e,x,z)),b=a-e.width;
      if(e.type===3)asphalt=max(asphalt,smooth(.36,-.18,b));
      if(b<edge){edge=b;d=a;type=e.type;}
    }
    // At the two tight hairpins a stock JB74 needs room to turn. A sand
    // apron at the end of the spit and a small clearing in the pines keep
    // the real turnaround coordinates without forcing a multi-point reverse.
    if(!quarry&&x>242&&x<273&&z>1015&&z<1050)edge=min(edge,hypot(x-259,z-1033)-8.8);
    if(!quarry&&x>692&&x<733&&z>204&&z<248)edge=min(edge,hypot(x-716,z-226)-11.2);
    if(quarry){
      // Give a long-wheelbase vehicle space at the junctions. Keep every
      // shoreline fixed, including the narrow passage between the lakes.
      if(x<133&&z>306&&z<335)edge=min(edge,hypot(x-120,z-321)-7.4);
      if(x>912&&z<150)edge=min(edge,hypot(x-923,z-137)-9.8);
      if(x<244&&z>548)edge=min(edge,hypot(x-229,z-562)-9.2);
      if(x>379&&x<410&&z>517)edge=min(edge,hypot(x-396,z-533)-7.7);
      if(x>295&&x<321&&z>240&&z<265)edge=min(edge,hypot(x-308,z-251)-6.8);
    }
    const coast=water(x,z);
    const sand=max(smooth(8,1,coast),smooth(5,-1,beach(x,z)));
    const road=smooth(1.35,-.35,edge+.22*sin(x*1.3+z*.8)+.13*sin(z*2.7-x));
    const trail=type===1?road:0;
    const north=quarry?0:smooth(1130,350,z);
    const rock=sin(x*.085-z*.15)*sin(z*.072+x*.18);
    const wetSpot=.5+.24*sin(x*.14+z*.181)+.19*cos(z*.31-x*.12)+.12*sin(z*.34+x*.67);
    const basin=quarry?smooth(47,6,hypot(x-134,z-218))*.74:max(smooth(50,9,hypot(x-546,z-886)),smooth(50,12,hypot(x-688,z-751)));
    const mud=max(smooth(.54,.91,wetSpot)*(.35+trail*.62+north*.18),basin*(.67+.33*road));
    const bog=clamp(mud*(1-asphalt)*(1-sand*.89));
    const rut=smooth(.41,.035,Math.abs(d-.71-.06*sin(x*.63+z*.27)))*road*(1-asphalt);
    const wild=smooth(-.2,5,edge);
    const high=quarry?2.54+1.54*sin(z*.039+x*.016)*cos(x*.042-z*.014)+
      smooth(330,130,z)*(2.2+1.2*sin(x*.02+z*.037)):1.6+1.18*sin(z*.036+x*.022)*cos(x*.055-z*.015)
      +north*(11+4.4*sin(x*.026+z*.029)+2.8*cos(z*.056-x*.024)+.82*rock);
    const rough=(.68*rock+.17*sin(x*.62+z*.33)*sin(z*.76-x*.17)+.058*sin(x*1.52-z*1.8))*(.13+.83*wild+.21*trail);
    const rise=smooth(-1,43,coast);
    // Keep a narrow, low causeway above the quarry waterline.
    const bank=clamp(coast*.165,-3,1.08);
    const shore=bank+max(0,.89-bank)*smooth(3.9,-1,edge);
    const y=shore+high*rise+rough*smooth(-.2,7,max(coast,4-edge))*(1-sand*.74)
      -(.039+.086*bog)*rut-.09*bog+.025*road+.035*sin(x*.6-z*.74)*trail;
    out.y=y;out.d=d;out.edge=edge;out.coast=coast;out.sand=sand;out.road=road;
    out.bog=bog;out.rut=rut;out.asphalt=asphalt;out.type=type;
    if(!quarry)return sectionSurface(x,z,out);
    out.peat=out.rock=out.logs=out.ford=0;
    return out;
  }

  // Trees and boulders are independent of streamed meshes, so the same trunk
  // is solid even while a neighbouring tile is being built or retired.
  const chunks=new Map();
  function obstacles(i,j){
    const k=key(i,j);
    let list=chunks.get(k);
    if(list)return list;
    list=[];
    for(let a=0;a<8;a++)for(let b=0;b<8;b++){
      const u=i*8+a,v=j*8+b,s=seed(u,v,1),x=4*u+.35+seed(u,v,2)*3.3,z=4*v+.35+seed(u,v,3)*3.3;
      const rock=s<.074;
      if(s>.66+.21*sin(x*.062+z*.176)*sin(x*.251))continue;
      const g=sample(x,z);
      if(g.y<.46||g.edge<.98||g.sand>.48&&(!rock||g.edge<2))continue;
      if(!quarry&&Math.abs(x-531)<5.2&&Math.abs(z-954)<15)continue;
      if(anchors.some(([a,b])=>(x-a)**2+(z-b)**2<1.6))continue;
      const h=rock?.32+.75*seed(u,v,5):6+seed(u,v,6)*12;
      list.push({x,y:g.y,z,h,r:rock?h*.84:.065+h*.007,rock,s:seed(u,v,9)});
    }
    // Deterministic cache, shared by tyre contacts and winch targets.
    // Avoid retaining every visited square across a long expedition.
    if(chunks.size>=640)chunks.delete(chunks.keys().next().value);
    chunks.set(k,list);
    return list;
  }
  const temp={};
  function blocked(x,z,yaw,mini=false){
    const sx=sin(yaw),sz=cos(yaw);
    for(const delta of mini?[-.997,0,1.009]:[-1.03,0,1.12]){
      const u=x+delta*sx,v=z+delta*sz;
      if(u<bounds.minX||u>bounds.maxX||v<bounds.minZ||v>bounds.maxZ)return 'Край карты';
      if(sample(u,v,temp).y < -depthLimit)return 'Глубокая вода';
      for(const [a,b] of anchors)if((a-u)**2+(b-v)**2<(mini?.80:.91)**2)return 'Якорь';
      for(const post of signs)if((post[0]-u)**2+(post[1]-v)**2<.96)return 'Указатель';
      for(let i=floor((u-2)/32);i<=floor((u+2)/32);i++)
        for(let j=floor((v-2)/32);j<=floor((v+2)/32);j++)
          for(const o of obstacles(i,j))if((o.x-u)**2+(o.z-v)**2<((mini?.736:.83)+o.r)**2)return o.rock?'Валун':'Дерево';
    }
    return '';
  }
  const result={zone,region,baseSample:sample,obstacles,blocked,live:null,
    sample(x,z,out={}){
      const g=sample(x,z,out);
      return result.live?result.live.sample(x,z,g):g;
    }};
  return result;
}
