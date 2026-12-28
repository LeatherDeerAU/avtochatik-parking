import {winchBody} from './debris.js';
import {clamp,regionFor} from './ground.js';
import {stepTime} from '../handling.js';

export const reach=26;
const {floor,sin,cos,hypot,abs,min,max}=Math;
// Body-space attachment points in metres. The projected anchors used in
// physics and the fully articulated render sockets share these measurements.
const h58a=[[ -.015,.335,-1.59],[0,.373,1.683]];
const jb74=[[0,.431,-1.775],[0,.429,1.775]];
export const socket=(model,side)=>(model===7?h58a:jb74)[+(side>0)];
const fixedAlignment=.48;
export function fairlead(s,side){
  const [offset,,d]=socket(s.model,side),a=sin(s.yaw),b=cos(s.yaw);
  return {x:s.x+a*d+b*offset,z:s.z+b*d-a*offset};
}
function direction(s,p){
  return (p.x-s.x)*sin(s.yaw)+(p.z-s.z)*cos(s.yaw)>=0?1:-1;
}

function clearLine(a,b,objects,end){
  const dx=b.x-a.x,dz=b.z-a.z,scale=1/(dx*dx+dz*dz);
  for(const o of objects){
    if(o.owner===end||o===end)continue;
    const t=((o.x-a.x)*dx+(o.z-a.z)*dz)*scale;
    if(t<=0||t>=.9999)continue;
    if((a.x+dx*t-o.x)**2+(a.z+dz*t-o.z)**2<(o.r+.06)**2)return false;
  }
  return true;
}

// The client offers IDs only. Rebuild and validate this list on the server
// from the actual car pose, the world seed and willing, unoccupied drivers.
export function targets(ground,s,peers=[]){
  const {anchors,signs}=regionFor(ground.zone);
  const choices=[],objects=anchors.map(([x,z])=>({x,z,r:.14}));
  for(const [x,z] of signs)objects.push({x,z,r:.09});
  for(const p of peers){
    if(p.inactive||abs(p.x-s.x)>31||abs(p.z-s.z)>31)continue;
    for(const d of [-.96,0,.96])
      objects.push({owner:p,x:p.x+d*sin(p.yaw),z:p.z+d*cos(p.yaw),r:p.model===7?.74:.82});
  }
  const nearby=[];
  for(let i=floor((s.x-29)/32);i<=floor((s.x+29)/32);i++)
    for(let j=floor((s.z-29)/32);j<=floor((s.z+29)/32);j++){
      const list=ground.obstacles(i,j);
      for(let n=0;n<list.length;n++){
        const o=list[n];
        if((s.x-o.x)**2+(s.z-o.z)**2>29*29)continue;
        objects.push(o);
        if(!o.rock&&o.h>=9)nearby.push([o,'t:'+i+':'+j+':'+n]);
      }
    }
  function offer(id,p,kind){
    const side=direction(s,p),endSide=kind==='car'?direction(p,s):0;
    const a=fairlead(s,side),b=endSide?fairlead(p,endSide):p;
    const dx=b.x-a.x,dz=b.z-a.z,length=hypot(dx,dz);
    if(length<1.38||length>reach)return;
    const straight=side*(dx*sin(s.yaw)+dz*cos(s.yaw))/length;
    if(straight<(endSide?.27:fixedAlignment)||!clearLine(a,b,objects,p))return;
    if(endSide&&-endSide*(dx*sin(p.yaw)+dz*cos(p.yaw))/length<.2)return;
    const score=(kind==='car'?-90:kind==='post'?-34:(kind==='log'||kind==='stone')?-65:0)+(side===-1?17:0)+length*.4-19*straight;
    choices.push({id,kind,...(p.kind?{body:p.id}:{}),side,endSide,x:b.x,z:b.z,peer:endSide?p.id:0,length,score});
  }
  for(const other of peers){
    if(other.assist&&!other.rope&&!other.inactive&&abs(other.speed)<2)offer('v:'+other.id,other,'car');
  }
  anchors.forEach(([x,z],i)=>offer('p:'+i,{x,z},'post'));
  if(ground.live?.zone===1)for(const b of ground.live.objects)offer('b:'+b.id,b,b.kind);
  for(const [tree,id] of nearby)offer(id,tree,'tree');
  return choices.sort((a,b)=>a.score-b.score);
}

// Find a solid staging area on the axis of a consenting vehicle. Prefer
// pulling it back the way it came in. Never warp another driver or take
// coordinates from the network. A hook is still a separate explicit action.
export function rescueSpot(ground,model,peer,others){
  if(!peer?.assist||peer.rope||peer.inactive||abs(peer.speed)>.25)return;
  for(const angle of [0,.16,-.16,.33,-.33,.55,-.55])for(const side of [-1,1]){
    const yaw=peer.yaw+angle+(side===1?Math.PI:0);
    for(const d of [16,20,24,12,9]){
      const x=peer.x-sin(yaw)*d,z=peer.z-cos(yaw)*d;
      if(others.some(p=>hypot(p.x-x,p.z-z)<5.2))continue;
      const g=ground.sample(x,z);
      if(g.y<.08||g.peat>.12||g.rock>.6||g.logs>.1||g.edge>1.3)continue;
      const h=ground.sample(x+sin(yaw),z+cos(yaw));
      const b=ground.sample(x+cos(yaw),z-sin(yaw));
      if(h.y<.06||abs(h.y-g.y)>.19||abs(b.y-g.y)>.18)continue;
      if(ground.blocked(x,z,yaw,model===7))continue;
      const point={x,z,yaw};
      if(targets(ground,{...point,model},others).some(t=>t.peer===peer.id))return point;
    }
  }
}
export function attach(candidate){
  const {kind,x,z,side,endSide,peer,length}=candidate;
  return {kind,x,z,side,endSide,peer,...(candidate.body?{body:candidate.body}:{}),rest:length+.13,tension:0,haul:0,partnerReel:false};
}
export function tether(a,b,id,choice){
  a.rope=attach(choice);
  b.rope={...a.rope,...fairlead(a,choice.side),side:choice.endSide,endSide:choice.side,peer:id};
  a.assist=b.assist=false;
}
// Cache BOTH fairleads before any participant moves this substep. Each end
// receives the same drum request and length even when both hold the key.
export function couple(a,b,reelA,reelB){
  const r=a.rope,t=b.rope;
  const rest=min(r.rest,t.rest);
  Object.assign(r,fairlead(b,t.side),{rest,partnerReel:!!reelB});
  Object.assign(t,fairlead(a,r.side),{rest,partnerReel:!!reelA});
}

// Short, compliant steel line with a torque-limited drum. A brake holds a
// rescue vehicle. Longitudinal movement is easier than ploughing sideways.
// A small external displacement can pull backwards even in a forward gear.
export function recoverStep(s,input,ground,wet,dt=stepTime){
  const r=s.rope;
  if(!r)return;
  const movable=r.body&&ground.live?.zone===1&&ground.live.objects.find(b=>b.id===r.body);
  if(r.body&&!movable){s.rope=null;return}
  if(movable){r.x=movable.x;r.z=movable.z}
  const a=fairlead(s,r.side);
  const dx=r.x-a.x,dz=r.z-a.z,d=hypot(dx,dz);
  if(d>reach+2||d<.67||d>r.rest+2.35||abs(s.speed)>7){
    s.rope=null;return;
  }
  const u=sin(s.yaw),v=cos(s.yaw),along=(dx*u+dz*v)/d,across=(dx*v-dz*u)/d;
  if(along*r.side<(r.peer?.08:fixedAlignment)){s.rope=null;return;}
  if(input.reel||r.partnerReel)r.rest=max(.8,r.rest-dt*1.72);
  // 14 kN rated pull, soft start, slip clutch at maximum tension.
  r.rest=max(d-.72,r.rest);
  r.tension=clamp((d-r.rest)/.55);
  if(movable){
    if(ground.live.authority)winchBody(movable,s,r.tension,dt);
    r.haul=0;
    if(d<1.17)s.rope=null;
    return;
  }
  const soil=ground.sample(s.x,s.z),mini=s.model===7;
  const drag=(mini?.98:1.13)*(.052+(wet?.19*soil.peat+.07*soil.bog:.025*soil.bog)+.14*abs(across));
  const held=input.brake||input.handbrake;
  const target=held?0:min(2.12,max(0,(r.tension-drag)*3.12/(mini?.98:1.13)));
  r.haul=held?0:r.haul+(target-r.haul)*(1-Math.exp(-11*dt));
  // Counter acceleration away from a taut line. A moving car can tow a
  // second one, but cannot fling it to full road speed with a single jerk.
  if(s.speed*along<0)s.speed*=max(0,1-r.tension*dt*4);
  if(r.haul<.0001)return;
  const l=r.haul*dt;
  const sideways=across*(.055+.12*soil.peat);
  const x=s.x+l*(u*along+v*sideways),z=s.z+l*(v*along-u*sideways);
  const yaw=s.yaw+l*(r.side*across*.0075+along*Math.tan(s.steering)/(mini?2.28:2.25));
  if(ground.blocked(x,z,yaw,mini)){r.haul=0;return;}
  Object.assign(s,{x,z,yaw});
}

