import {circuit} from './city/itinerary.js';
// Survey coordinates aligned to the long parking aisles, in metres.
// The third value is the tangent cutback used to round each corner.
const bearing=.30698, c=Math.cos(bearing), s=Math.sin(bearing);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function clockText(seconds){
  const n=Math.floor(seconds*100);
  return Math.floor(n/6000)+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0');
}

export function course(id,title,description,laps,color,knots,world=false){
  const closed=laps>1;
  const vertices=knots.map(([x,z])=>world?{x,z}:({x:x*c+z*s,z:z*c-x*s}));
  const points=[{...vertices[0],d:0}];
  function push(p){
    const prev=points.at(-1),d=distance(p,prev);
    if(d>.001)points.push({...p,d:prev.d+d});
  }
  for(let i=1;i<vertices.length-1;i++){
    const [a,b,d]=vertices.slice(i-1,i+2);
    const cut=Math.min(knots[i][2],distance(a,b)*.49,distance(b,d)*.49);
    const start=mix(b,a,cut/distance(a,b)),end=mix(b,d,cut/distance(b,d));
    push(start);
    for(let j=1;j<=32;j++){
      const t=j/32;
      push(mix(mix(start,b,t),mix(b,end,t),t));
    }
  }
  push(vertices.at(-1));
  const length=points.at(-1).d,total=length*laps;
  function point(d){
    if(closed)d=((d%length)+length)%length;
    let lo=0,hi=points.length-1;
    while(hi-lo>1){
      const m=(lo+hi)>>1;
      if(points[m].d<d)lo=m;
      else hi=m;
    }
    const a=points[lo],b=points[hi];
    return mix(a,b,(d-a.d)/(b.d-a.d));
  }
  function at(d,offset=0){
    const p=point(d),a=point(d-.6),b=point(d+.6);
    const yaw=Math.atan2(b.x-a.x,b.z-a.z);
    return {x:p.x+offset*Math.cos(yaw),z:p.z-offset*Math.sin(yaw),yaw};
  }
  const count=Math.ceil(length/24);
  const gates=Array.from({length:count*laps},(_,i)=>{
    const d=length*(i+1)/count;
    return {...at(d),d,finish:i+1===count*laps,lap:(i+1)%count===0};
  });
  const samples=Array.from({length:Math.ceil(total)+1},(_,i)=>at(Math.min(total,i)));
  // A non-contact pacer accelerates on straights and brakes before corners.
  const pace=samples.map((p,i)=>{
    const curvature=Math.abs(wrap(at(i+3).yaw-at(i-3).yaw))/6;
    return Math.min(17,Math.sqrt(4.5/Math.max(.001,curvature)));
  });
  for(let i=pace.length-2;i>=0;i--)pace[i]=Math.min(pace[i],Math.sqrt(pace[i+1]**2+10));
  return {id,title,description,laps,color,closed,length,total,points,at,gates,count,samples,pace};
}

export const courses=[
  course('ferrum','До Феррума','Разгон вдоль кортов и два поворота у Феррума',1,'#44f5ee',[
    [-67,-6],[-6,33,15],[66,33,12],[81,-11,6],[93,-38,8],[146,-21,8],[159,-69,5],[173,-129]
  ]),
  course('benois','Кольцо Бенуа','Два круга между фасадом Бенуа и кортами',2,'#ff62b0',[
    [5,49.5],[59.7,50.7,13],[76.7,2,13],[3,2,12],[-63.5,-40.5,13],[-88.5,0,13],[-11,49.15,7],[5,49.5]
  ]),
  course('neva','К Неве','От Феррума через проходную на Свердловскую набережную',1,'#ffb341',[
    [126,-177],[133,-64,12],[82,-64,12],[6,-65,15],[-85,-68,12],[-134,-68,6],
    [-141,-76,6],[-181,-76,10],[-206,-78,11],[-207,-136,20],[-222.5,-259,36],
    [-271.6,-475,35],[-284,-513,15],[-330,-633]
  ],true),
  course('garden','Сад «Нева»','От Полюстровского через Среднеохтинский и шоссе Революции',1,'#82e68f',circuit('garden'),true)
];

// Only the next gate can be crossed. Use a swept segment so a slow frame
// cannot skip a gate. Require travel in its forward direction.
export function crosses(g,a,b){
  const x=Math.sin(g.yaw),z=Math.cos(g.yaw);
  const before=(a.x-g.x)*x+(a.z-g.z)*z,after=(b.x-g.x)*x+(b.z-g.z)*z;
  if(before>=0 || after<0)return false;
  const p=mix(a,b,-before/(after-before));
  return Math.abs((p.x-g.x)*z-(p.z-g.z)*x)<5.0;
}

export function progress(track,index,position){
  const from=index?track.gates[index-1].d:0,to=track.gates[index]?.d??track.total;
  let best=Infinity,d=from;
  for(let i=Math.ceil(from);i<=Math.ceil(to);i++){
    const p=track.samples[i],dist=distance(position,p);
    if(dist<best){best=dist;d=i;}
  }
  return clamp(d,from,to);
}

export function advancePacer(r,dt){
  if(r.rivalTime){r.rivalSpeed=0;return;}
  const {track}=r;
  const v=.88*track.pace[Math.min(track.pace.length-1,Math.max(0,Math.round(r.rival)))];
  r.rivalSpeed=clamp(v,r.rivalSpeed-6*dt,r.rivalSpeed+3.45*dt);
  r.rival+=r.rivalSpeed*dt;
  if(r.rival>=track.total)r.rivalTime=r.time;
}

// Preview uses the player's physics and controls, including steering delay.
export function previewInput(track,d,pos,yaw,speed){
  const look=clamp(speed*.51+3,4,11);
  const p=track.at(d+look);
  const error=wrap(Math.atan2(p.x-pos.x,p.z-pos.z)-yaw);
  const target=track.pace[Math.min(track.pace.length-1,Math.round(d+2))];
  return {right:clamp(-error*2.7,-1,1),forward:speed<target?1:0,brake:speed>target+.65};
}
