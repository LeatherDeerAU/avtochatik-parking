import {hulls} from './vehicle-hulls.js';

// Body contours in the horizontal plane. The track still uses the shared
// wheel probes, so this never changes replay physics or the server tick.
const shapes=new Map();
for(const [id,points] of Object.entries(hulls)){
  const edges=points.map(([x,z],i)=>{
    const [u,v]=points[(i+1)%points.length];
    const len=Math.hypot(u-x,v-z);
    return {x,z,nx:(v-z)/len,nz:(x-u)/len};
  });
  shapes.set(id,{edges,radius:Math.max(...points.map(([x,z])=>Math.hypot(x,z)))});
}

// Test all outward edge normals of both hulls. Transform the normal into
// the opposite model's local frame instead of allocating world vertices.
export function parkedContact(a,yaw,id,b,angle,other){
  const first=shapes.get(id),second=shapes.get(other);
  const dx=b.x-a.x,dz=b.z-a.z;
  if(dx*dx+dz*dz>=(first.radius+second.radius)**2)return null;
  const ca=Math.cos(yaw),sa=Math.sin(yaw),cb=Math.cos(angle),sb=Math.sin(angle);
  let depth=Infinity,x=0,z=0;
  function separated(own,against,c,s,co,so,sign){
    for(const edge of own.edges){
      const nx=c*edge.nx+s*edge.nz,nz=c*edge.nz-s*edge.nx;
      const ux=co*nx-so*nz,uz=so*nx+co*nz;
      const boundary=edge.x*edge.nx+edge.z*edge.nz-sign*(dx*nx+dz*nz);
      let min=Infinity;
      for(const p of against.edges) min=Math.min(min,p.x*ux+p.z*uz);
      const overlap=boundary-min;
      if(overlap<=1e-8)return true;
      if(overlap<depth){depth=overlap;x=-sign*nx;z=-sign*nz;}
    }
    return false;
  }
  if(separated(first,second,ca,sa,cb,sb,1)||separated(second,first,cb,sb,ca,sa,-1))return null;
  return {x,z,depth};
}

// At parking speeds let the bumper glide along the flank. Never permit a
// frontal hit, a large correction, or pushing through a second obstacle.
export function slidePast(from,next,hit){
  const dx=next.x-from.x,dz=next.z-from.z;
  const travel=Math.hypot(dx,dz);
  if(!travel||travel>5/120||hit.depth>travel*.55)return false;
  next.x+=hit.x*(hit.depth+.00001);
  next.z+=hit.z*(hit.depth+.00001);
  return true;
}
