import {parked} from './net/tasks.js';

// Coordinates are in the same local metres as physics. A loop begins at the
// chosen stop, even if the mapping data's first vertex lies elsewhere.
export function fromStop(path,point){
  const first=path[0],last=path.at(-1);
  if(first[0]!==last[0]||first[1]!==last[1])return path;
  const cut=path.findIndex(([x,z])=>x===point[0]&&z===point[1]);
  if(cut<0)throw Error('Start must belong to route');
  return path.slice(cut,-1).concat(path.slice(0,cut+1));
}

export function line(path){
  const distance=[0];
  for(let i=1;i<path.length;i++){
    distance.push(distance[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]));
  }
  const total=distance.at(-1);
  function at(d){
    let a=0,b=path.length-1;
    while(b-a>1){
      const m=(a+b)>>1;
      if(distance[m]<d)a=m;else b=m;
    }
    const t=Math.max(0,Math.min(1,(d-distance[a])/(distance[b]-distance[a]||1)));
    const [x,z]=path[a],[u,v]=path[b];
    return {x:x+(u-x)*t,z:z+(v-z)*t};
  }
  return {total,at};
}

// Find bends once in metres, independent of how densely the source was
// sampled. Compare the incoming and outgoing vectors across a window so
// a rounded junction has a single cue, even at the ±π heading seam.
function bends(road,city){
  const half=city?22:9,events=[];
  for(let d=2;d<road.total-1;d+=2){
    const a=road.at(d-half),b=road.at(d),c=road.at(d+half);
    const u=b.x-a.x,v=b.z-a.z,x=c.x-b.x,z=c.z-b.z;
    const turn=Math.atan2(u*z-v*x,u*x+v*z);
    if(Math.abs(turn)<(city?.6:.82))continue;
    const previous=events.at(-1);
    if(previous&&d-previous.end<=half*.7&&Math.sign(previous.turn)===Math.sign(turn)){
      if(Math.abs(turn)>Math.abs(previous.turn))Object.assign(previous,{turn,d});
      previous.end=d;
    }else events.push({turn,d,end:d});
  }
  return events;
}
export function checkpoints(path,city=false){
  const road=line(path),count=Math.ceil(road.total/(city?28:16));
  const step=road.total/count,radius=city?9:5.7;
  const turns=bends(road,city);
  let index=0,previous;
  function advice(p){
    const dst=(index+1)*step,target=road.at(dst);
    const {metres,turn}=bearing(p,target);
    // Project only onto the active segment. Near a crossing or the seam a
    // different branch of the same tour may be nearer to the car.
    const lo=Math.max(0,index*step-radius-2),hi=Math.min(road.total,dst+radius+2);
    let at=lo,best=Infinity;
    for(let d=lo;d<=hi;d+=1){
      const q=road.at(d),err=(q.x-p.x)**2+(q.z-p.z)**2;
      if(err<best){at=d;best=err}
    }
    const missed=metres>step+radius+2||at>dst+2||Math.abs(turn)>2.05&&metres>=radius;
    const bend=!missed&&turns.find(t=>t.d>=at-(city?4:2)&&t.d-at<=(city?64:26));
    const direction=bend?(bend.turn<0?'налево':'направо'):null;
    return {turn,metres,missed,left:Math.round(road.total-at),direction,
      until:bend?Math.max(0,Math.round(bend.d-at)):null};
  }
  function reset(){previous=null;index=0}
  function update(p){
    // Crossing a start line twice cannot complete a loop. A respawn away
    // from the last sample also cannot skip unvisited checkpoints.
    if(previous&&Math.hypot(p.x-previous.x,p.z-previous.z)>12)reset();
    previous={x:p.x,z:p.z};
    const next=road.at((index+1)*step);
    if(index<count&&Math.hypot(p.x-next.x,p.z-next.z)<radius)index++;
    return index===count;
  }
  return {reset,update,advice,count,get index(){return index},get target(){return road.at((index+1)*step)},
    get left(){return Math.round((count-index)*step)},
    draw(ctx,X,Z,overview,reach=125){
      const end=Math.min(road.total,(index+1)*step+(overview?road.total:reach));
      ctx.save();ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();
      for(let d=Math.max(0,(index-1)*step);d<=end;d+=2){
        const p=road.at(d);ctx.lineTo(X(p.x),Z(p.z));
      }
      ctx.lineWidth=overview?4:8;ctx.strokeStyle='#202e36';ctx.stroke();
      ctx.lineWidth=overview?2:4.5;ctx.strokeStyle='#ffcb34';ctx.stroke();
      const p=this.target;
      ctx.beginPath();ctx.arc(X(p.x),Z(p.z),6,0,Math.PI*2);
      ctx.strokeStyle='#18252b';ctx.lineWidth=3;ctx.stroke();ctx.fillStyle='#ffdf55';ctx.fill();
      ctx.restore();
    }};
}
export function bearing(p,target){
  const dx=target.x-p.x,dz=target.z-p.z,angle=p.yaw-Math.atan2(dx,dz);
  return {turn:Math.atan2(Math.sin(angle),Math.cos(angle)),metres:Math.round(Math.hypot(dx,dz))};
}
export function parkingBay(first){
  const {x,z,yaw}=first;
  return {x:x+10.7*Math.sin(yaw),z:z+10.7*Math.cos(yaw),yaw:yaw+Math.PI};
}
// Predict a straight approach with the real vehicle footprint. A stopped
// driver next to the bay should not be told to accelerate past it. The
// prediction never grants credit: only parked() on each actual pose does.
export function parkingCue(p,car,bay){
  const ux=Math.sin(p.yaw),uz=Math.cos(p.yaw);
  const ahead=(bay.x-p.x)*ux+(bay.z-p.z)*uz;
  const fits=d=>parked({x:p.x+d*ux,z:p.z+d*uz,yaw:p.yaw,speed:0,lateral:0},car,bay);
  const moving=Math.hypot(p.speed,p.lateral)>.26;
  if(fits(0))return moving?'brake':'stay';
  if(!fits(ahead))return 'align';
  if(Math.abs(ahead)<.85&&moving&&p.speed*ahead>0)return 'brake';
  if(ahead<0)return 'reverse';
  return ahead<1.6&&!moving?'creep':'drive';
}
export const speedStart={x:229,z:-377,yaw:.059};
