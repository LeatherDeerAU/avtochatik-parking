import {course,courses,wrap} from '../courses.js';
import {circuit,garageLoop} from './itinerary.js';
import {colourAt} from './signals.js';
import {carDescriptions} from '../vehicles.js';
import {hitsBox} from '../footprint-collision.js';

export const routes=[courses.find(t=>t.id==='garden'),course('metal','Апрельская','',1,'#71c6d9',circuit('metal'),true)];
// The long driveway is available as a guided outing. Traffic stays on
// the two public circuits and never spawns between the parked cars.
let returnTrip;
export function garageRoute(){
  return returnTrip??=course('garage','Из гаража и обратно','',1,'#ffdd49',garageLoop,true);
}
const mod=(x,n)=>(x%n+n)%n;
const position=(route,d)=>route.at(mod(d,route.total),-1.42);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const ahead=(p,q)=>Math.sin(p.yaw)*(q.x-p.x)+Math.cos(p.yaw)*(q.z-p.z);
const models=[6,0,4,2,4,6,0,2,0,4,2,6];
const count=models.length;
export function vehicleAt(id,d,speed,brake){
  const route=routes[id%2],p=position(route,d);
  const steering=Math.atan(wrap(position(route,d+2).yaw-position(route,d-2).yaw)*.64);
  return {...p,d,id,model:models[id],steering,speed,brake};
}
// Mapped signals on the approaches. A second pole across the same
// intersection must never stop a turning vehicle in the conflict zone.
const control=[
  [[427.15,246.51,0],[314.16,497.48,1],[154.94,315.32,0],[55.98,171.05,0],[457.87,.82,0]],
  [[427.15,246.51,0],[866.06,377.73,1],[1051.07,-184.64,0],[479.63,-37.76,1]]
];
export const stops=routes.map((r,j)=>control[j].map(([x,z,axis])=>{
  let best=Infinity,d=0;
  for(const [i,p] of r.samples.entries()){
    const gap=Math.hypot(p.x-x,p.z-z);
    if(gap<best){best=gap;d=i}
  }
  return {d:mod(d-9,r.total),axis};
}));
export function trafficContact(cars,p,r){
  for(const other of cars){
    if(!other||Math.abs(other.x-p.x)>5||Math.abs(other.z-p.z)>5)continue;
    const desc=carDescriptions[other.model];
    if(hitsBox(p,r,other,other.yaw,desc.halfWidth-.07,desc.length/2-.055))return true;
  }
  return false;
}
export function generateTraffic(){
  let cars=[],time=0,stopped=0,yielded=0,blocked=0,travel=0;
  const start=(players)=>{
    cars=[];
    for(let id=0;id<count;id++){
      const route=routes[id%2];
      for(let j=0;j<21;j++){
        const d=mod((Math.floor(id*.5)+.19+(id%2)*.3)*route.total/(count/2)+j*61,route.total);
        const car=vehicleAt(id,d,0,0);
        if(cars.some(c=>dist(c,car)<62)||players.some(p=>dist(p,car)<82))continue;
        cars.push(car);break;
      }
    }
  };
  function step(players,dt){
    if(!cars.length)start(players);
    time+=dt;
    for(const c of cars){
      const road=c.id%2,r=routes[road],D=r.total;
      const v=c.speed;
      let target=Math.min(10.2+c.id%4,r.pace[Math.floor(mod(c.d+3,D))]*.83);
      let limit=Infinity,reason='';
      for(const s of stops[road]){
        const gap=mod(s.d-c.d,D);
        if(gap>47||gap>limit)continue;
        const light=colourAt(s.axis,time);
        if(light===0||light===1&&gap>v*v/8){limit=gap;reason='red'}
      }
      // A forward sweep follows the rounded lane, including the approach
      // to a bend. It also covers the shared segment where the loops merge.
      const obstacles=[];
      for(const p of players){
        if(dist(c,p)<48)obstacles.push(p);
      }
      for(const other of cars){
        if(other===c||dist(c,other)>47)continue;
        if(other.id%2===road){
          const gap=mod(other.d-c.d,D)-6.7;
          if(gap<limit){limit=gap;reason='queue'}
        }else if(ahead(c,other)>0)obstacles.push(other);
      }
      for(const other of obstacles){
        if(ahead(c,other)<-1)continue;
        const width=carDescriptions[other.model]?.halfWidth??1.04;
        const length=carDescriptions[other.model]?.length??4.8;
        const gap=dist(c,other);
        for(let l=Math.max(0,gap-5.8);l<Math.min(gap+2,limit+4,44);l+=.95){
          const sample=position(r,c.d+l);
          if(!hitsBox(sample,1.25,other,other.yaw,width,length/2+.24))continue;
          if(l-3.1<limit){limit=Math.max(0,l-3.1);reason='obstacle'}
          break;
        }
      }
      if(limit<48)target=Math.min(target,Math.sqrt(Math.max(0,5.9*(limit-.11))));
      const requested=Math.max(0,Math.min(v+1.85*dt,Math.max(v-4.9*dt,target)));
      const step=Math.min(Math.max(0,limit),requested*dt);
      const next=vehicleAt(c.id,mod(c.d+step,D),step/dt,(target<v-.12||step<.05*dt)?1:0);
      if(v>.01&&next.speed<=.01){
        if(reason==='red')stopped++;
        if(reason==='obstacle')yielded++;
      }
      Object.assign(c,next);
      if(reason==='obstacle'&&c.speed<.1)blocked++;
      travel+=step;
    }
  }
  return {step,get cars(){return cars},get time(){return time},
    reset(){cars=[];time=0;stopped=yielded=travel=blocked=0},
    stats:()=>({time,stopped,yielded,blocked,travel,count:cars.length}),
    packet(p,stamp){
      const rows=[];
      for(const c of cars)if(dist(p,c)<355)rows.push([c.id,Math.round(c.d*1000),Math.round(c.speed*100),c.brake]);
      return [stamp,Math.round(time*1000),rows];
    }
  };
}

// Interpolate distance along each lane instead of cutting across the inside
// of turning arcs. Missing frames freeze after a short bounded extrapolation.
export function trafficTimeline(){
  const frames=[];
  return {
    clear(){frames.length=0},
    push(frame){
      if(!Array.isArray(frame)||frame.length!==3||!Array.isArray(frame[2])||frame[2].length>count)return;
      if(frames.length&&frame[0]<=frames.at(-1)[0])return;
      frames.push(frame);if(frames.length>12)frames.shift();
    },
    sample(time){
      if(!frames.length)return {time:0,cars:[]};
      const stamp=time??frames.at(-1)[0];
      while(frames.length>1&&frames[1][0]<=stamp)frames.shift();
      const [a,b]=frames,ms=Math.max(0,Math.min(b?b[0]-a[0]:120,stamp-a[0])),mix=b?ms/(b[0]-a[0]):0;
      const cars=[];
      for(const [id,m,v,brake] of a[2]){
        if(!Number.isInteger(id)||id<0||id>=count)continue;
        const r=routes[id%2],pair=b?.[2].find(q=>q[0]===id);
        const delta=pair?mod((pair[1]-m)*.001,r.total):0;
        const d=m*.001+(pair?Math.min(delta,5)*mix:v*.01*ms*.001);
        cars.push(vehicleAt(id,mod(d,r.total),(v+(pair?mix*(pair[2]-v):0))*.01,brake));
      }
      return {time:(a[1]+ms)*.001,cars};
    }
  };
}
