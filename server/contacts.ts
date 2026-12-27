import {parkedContact} from '../dist/parked-contact.js';
import {vehicleHits} from '../dist/footprint-collision.js';
import {carDescriptions as cars} from '../dist/vehicles.js';
import type {advance,createMotion} from '../dist/net/motion.js';

type State=ReturnType<typeof createMotion>;
type Track=Parameters<typeof advance>[2];
type Pose={x:number,z:number,yaw:number};
type Normal={x:number,z:number};

// Relative inertia for contact response. Effective bike mass includes the rider.
const mass:Record<string,number>={swift:1,jimny:1.13,pajero:.98,passat:1.52,bike:.32,golf:1.32,cayman:1.36,univ:1.42};
export function overlap(a:Pose,model:number,b:State){
  const dx=b.x-a.x,dz=b.z-a.z;
  if(dx*dx+dz*dz>36)return null;
  return parkedContact(a,a.yaw,cars[model].profile,b,b.yaw,cars[b.model].profile);
}
function projected(s:State,n:Normal){
  const c=Math.cos(s.yaw),u=Math.sin(s.yaw);
  return {forward:u*n.x+c*n.z,side:c*n.x-u*n.z};
}
function apply(s:State,axis:ReturnType<typeof projected>,change:number){
  // Keep the tangential component for glancing blows. A bumper cannot
  // change the selected gear or launch a parked car down the entire street.
  const speed=s.speed+axis.forward*change;
  s.speed=s.reversing?Math.max(-4.7,Math.min(0,speed)):Math.max(0,Math.min(speed,s.speed+6));
  const limit=Math.min(Math.abs(s.speed)*.9,Math.abs(s.lateral)+4);
  s.lateral=Math.max(-limit,Math.min(limit,s.lateral+axis.side*change));
  s.yawRate*=1-Math.min(.85,Math.abs(change)*.12);
}
function displaced(s:State,n:Normal,amount:number,track:Track){
  const p={x:s.x+amount*n.x,z:s.z+amount*n.z};
  if(track.ground)return track.ground.blocked(p.x,p.z,s.yaw,s.model===7)?null:p;
  return vehicleHits(p,s.yaw,cars[s.model],track.blocked)?null:p;
}

// The separating axis points from B to A. Resolve every physical substep,
// never against the deliberately delayed poses displayed by a client.
export function resolveCars(a:State,b:State,track:Track){
  const hit=overlap(a,a.model,b);
  if(!hit)return;
  const aa=projected(a,hit),bb=projected(b,hit);
  const closing=b.speed*bb.forward+b.lateral*bb.side-a.speed*aa.forward-a.lateral*aa.side;
  const ma=mass[cars[a.model].profile],mb=mass[cars[b.model].profile];
  const depth=hit.depth+.0005;
  let share=mb/(ma+mb);
  let pa=displaced(a,hit,depth*share,track),pb=displaced(b,hit,-depth*(1-share),track);
  // Against a wall the other car takes the full correction.
  if(!pa){share=0;pb=displaced(b,hit,-depth,track);}
  else if(!pb){share=1;pa=displaced(a,hit,depth,track);}
  if(pa)Object.assign(a,pa);
  if(pb)Object.assign(b,pb);
  if(closing>0){
    const impulse=closing*1.06;
    apply(a,aa,impulse*share);
    apply(b,bb,-impulse*(1-share));
  }
  return Math.max(0,closing);
}
