// Display one fixed step behind the simulation. Store the last displacement
// relative to the endpoint so network reconciliation can move both together.
export class RenderPose {
  clear(){this.delta=null;}
  capture({x,z,yaw,steering,spins}){
    this.delta={x,z,yaw,steering,spins:spins.slice()};
  }
  commit(s){
    const d=this.delta;
    d.x-=s.x;d.z-=s.z;d.yaw-=s.yaw;d.steering-=s.steering;
    for(let i=0;i<d.spins.length;i++)d.spins[i]-=s.spins[i];
  }
  sample(s,alpha){
    const d=this.delta,t=1-Math.max(0,Math.min(1,alpha));
    if(!d||!t)return {...s};
    return {...s,x:s.x+d.x*t,z:s.z+d.z*t,yaw:s.yaw+d.yaw*t,
      steering:s.steering+d.steering*t,spins:s.spins.map((v,i)=>v+d.spins[i]*t)};
  }
}
