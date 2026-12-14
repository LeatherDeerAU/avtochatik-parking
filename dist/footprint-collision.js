import { insideRing } from './building-plan.js';

export function hitsFootprint(p,radius,outer,holes=[]){
  for(const ring of [outer,...holes])for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
    if(Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz)<radius)return true;
  }
  return insideRing(p,outer)&&!holes.some(hole=>insideRing(p,hole));
}

// A capsule sampled at the ends and the centre keeps rounded bumpers
// clear of the rectangular footprints of other vehicles.
export function vehicleHits(position, angle, vehicle, blocked) {
  const radius=vehicle.halfWidth, end=vehicle.length/2-radius;
  for(const offset of [-end,0,end]){
    const x=position.x+Math.sin(angle)*offset, z=position.z+Math.cos(angle)*offset;
    if(blocked({x,z},radius))return true;
  }
  return false;
}
export function hitsBox(p,radius,center,yaw,halfWidth,halfLength) {
  const dx=p.x-center.x,dz=p.z-center.z;
  const x=dx*Math.cos(yaw)-dz*Math.sin(yaw),z=dx*Math.sin(yaw)+dz*Math.cos(yaw);
  return Math.hypot(Math.max(0,Math.abs(x)-halfWidth),Math.max(0,Math.abs(z)-halfLength))<radius;
}
