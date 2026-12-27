// Bounded motion on a locally level loading yard. A log is a finite cylinder
// resting on its side. A stone rolls as a sphere. Body contacts use the
// closest point on the cylinder axis in XZ. Y follows the sampled ground.
const {hypot,sin,cos,min,max,sqrt,abs}=Math;
export const yard={x:531,z:954};
const clamp=(t,a,b)=>Math.max(a,Math.min(t,b));
export const inventory=[
  {id:1,kind:'log',x:531,z:962,r:.115,half:1.43,yaw:.14,mass:82},
  {id:2,kind:'log',x:529.86,z:951.5,r:.155,half:1.18,yaw:-.61,mass:116},
  {id:3,kind:'stone',x:532.05,z:947.5,r:.21,half:0,yaw:0,mass:92},
  {id:4,kind:'stone',x:530.28,z:957.4,r:.095,half:0,yaw:0,mass:18}
];
export function createDebris(){
  return inventory.map(p=>({...p,vx:0,vz:0,omega:0,roll:0,awake:false}));
}
function closest(b,x,z){
  const c=cos(b.yaw),s=sin(b.yaw);
  const t=clamp((x-b.x)*c+(z-b.z)*s,-b.half,b.half);
  return {x:b.x+t*c,z:b.z+t*s,t};
}
export function support(b,x,z){
  const p=closest(b,x,z),d2=(p.x-x)**2+(p.z-z)**2;
  // Wheel radius rounds the edge of a step. Keep the actual highest point.
  const radius=b.r+.31;
  return d2<radius*radius?max(0,b.r+sqrt(radius*radius-d2)-.31):0;
}
function impulse(b,x,z,fx,fz){
  b.vx+=fx/b.mass;b.vz+=fz/b.mass;
  const moment=b.mass*(b.half*b.half/3+.5*b.r*b.r);
  b.omega+=((x-b.x)*fz-(z-b.z)*fx)/moment;
}
export function advanceDebris(list,dt,active){
  for(const b of list){
    b.awake=false;
    if(!active){b.vx=b.vz=b.omega=0;continue}
    const speed=hypot(b.vx,b.vz),drop=b.half?1.67:2.86;
    const limit=min(3.4,max(0,speed-dt*drop));
    if(limit>0){b.vx*=limit/speed;b.vz*=limit/speed}else b.vx=b.vz=0;
    b.omega=clamp(b.omega*Math.exp(-dt*5),-2.2,2.2);
    if(abs(b.omega)<.01)b.omega=0;
    if(!limit&&!b.omega)continue;
    b.awake=true;
    b.roll=(b.roll+(b.vz*cos(b.yaw)-b.vx*sin(b.yaw))*dt/b.r)%(2*Math.PI);
    b.yaw=(b.yaw+b.omega*dt)%(2*Math.PI);
    const x=b.x+b.vx*dt,z=b.z+b.vz*dt;
    b.x=clamp(x,yard.x-3.1,yard.x+3.1);
    b.z=clamp(z,yard.z-12,yard.z+12);
    if(x!==b.x)b.vx=0;
    if(z!==b.z)b.vz=0;
  }
  if(!active)return;
  for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
    const a=list[i],b=list[j];
    if(!a.awake&&!b.awake)continue;
    if(hypot(a.x-b.x,a.z-b.z)>a.half+b.half+a.r+b.r)continue;
    // Endpoint and projected centre candidates cover the contacts of two
    // disjoint line segments. Resolve normal impulse without adding energy.
    let best=Infinity,dx,dz,px,pz;
    for(const dir of [-1,0,1])for(const swap of [false,true]){
      const l=swap?b:a,r=swap?a:b;
      const x=l.x+dir*l.half*cos(l.yaw),z=l.z+dir*l.half*sin(l.yaw);
      const p=closest(r,x,z),d=hypot(x-p.x,z-p.z);
      if(d<best){best=d;dx=(x-p.x)*(swap?-1:1);dz=(z-p.z)*(swap?-1:1);px=x;pz=z}
    }
    if(!best||best>=a.r+b.r)continue;
    dx/=best;dz/=best;
    const delta=min(.023,(a.r+b.r-best)*.5);
    a.x+=dx*delta;a.z+=dz*delta;b.x-=dx*delta;b.z-=dz*delta;
    const speed=min(0,(a.vx-b.vx)*dx+(a.vz-b.vz)*dz);
    const force=-speed/(1/a.mass+1/b.mass);
    impulse(a,px,pz,dx*force,dz*force);impulse(b,px,pz,-dx*force,-dz*force);
  }
}
export function contactDebris(list,s,contact,dt,write){
  if(abs(s.x-yard.x)>8||abs(s.z-yard.z)>18)return 0;
  const sx=sin(s.yaw),sz=cos(s.yaw),dir=s.speed<0?-1:1,mini=s.model===7;
  const edge=(mini?1.64:1.74)*dir,clearance=mini?.194:.215;
  let resistance=0;
  for(const b of list){
    const p=closest(b,s.x+edge*sx,s.z+edge*sz);
    const dx=p.x-s.x,dz=p.z-s.z;
    const along=(dx*sx+dz*sz)*dir,across=dx*sz-dz*sx;
    if(abs(across)>(mini?.75:.84)+b.r||along<-.2||along>abs(edge)+b.r)continue;
    const height=2*b.r-clearance;
    const belly=height>0&&along<abs(edge)-.18;
    const tyre=abs(abs(across)-.67)<b.r+.115;
    if(height<=0&&!tyre)continue;
    // A slow crawl loads the tyres. A faster hit passes impulse to the log.
    const delta=max(0,abs(s.speed)-(b.vx*sx+b.vz*sz)*dir);
    const acceleration=min(18,delta*(belly?6.7:4.7));
    const force=b.mass*acceleration*(height>0?1:.38);
    if(write&&force>0)impulse(b,p.x,p.z,sx*force*dir*dt,sz*force*dir*dt);
    resistance+=(belly?.82:.16)+force/(mini?980:1130);
  }
  return min(4.5,resistance);
}
export function winchBody(b,s,tension,dt){
  const dx=s.x-b.x,dz=s.z-b.z,d=hypot(dx,dz)||1;
  const force=min(880,tension*2500)*dt/d;
  impulse(b,b.x,b.z,dx*force,dz*force);
}
