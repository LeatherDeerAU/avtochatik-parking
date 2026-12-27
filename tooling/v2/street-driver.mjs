// Pedals and steering only. Neither player nor traffic poses are changed.
// In a browser the lab override supplies state at the beginning of each step.
export function setupDriver({samples,signals,laps=1,cruise=13,stopAtEnd=false}){
  let d=0,total=samples.length-1,previous,travel=0,steps=0,maxDev=0,still=0,minGap=Infinity;
  const reports=[],lights=new Set(),follow=new Set(),rows=[];
  function at(i){return samples[Math.min(total,Math.max(0,Math.round(i)))];}
  function dist(a,b){return Math.hypot(a.x-b.x,a.z-b.z)}
  function delta(angle){return Math.atan2(Math.sin(angle),Math.cos(angle))}
  const player=(p,cars,time)=>{
    steps++;
    const speed=Math.max(0,p.speed);
    if(previous)travel+=dist(p,previous);
    previous={x:p.x,z:p.z};
    let best=Infinity,near=d;
    for(let i=d;i<=Math.min(d+8,total);i++){
      const gap=dist(at(i),p);
      if(gap<best){best=gap;near=i}
    }
    d=near;maxDev=Math.max(maxDev,best);
    const look=Math.max(4,Math.min(11,speed*.51+3)),q=at(d+look);
    const error=delta(Math.atan2(q.x-p.x,q.z-p.z)-p.yaw);
    const right=Math.max(-1,Math.min(1,-error*2.7));
    let target=Math.min(cruise,at(d+2).pace),reason=0;
    for(const [m,axis] of signals){
      const gap=m-d;
      if(gap<-.55||gap>48)continue;
      const phase=(time+16*axis)%32;
      if(phase<13||phase<15&&gap<speed*speed/9+.6)continue;
      const limit=Math.sqrt(Math.max(0,(gap-1)*6.5));
      if(target>limit){target=limit;reason=-1;lights.add(m)}
    }
    for(const c of cars){
      const centre=dist(p,c);
      if(centre>52)continue;
      minGap=Math.min(minGap,centre);
      if((c.x-p.x)*Math.sin(p.yaw)+(c.z-p.z)*Math.cos(p.yaw)<.5)continue;
      // Track oblique approaches as well as a queued car around a curve.
      const k=Math.round(centre);
      let distAhead=Infinity;
      for(let j=Math.max(0,k-5);j<k+9;j+=2){
        if(dist(c,at(d+j))<4.2){distAhead=j;break}
      }
      if(!Number.isFinite(distAhead))continue;
      const ahead=Math.max(0,Math.cos(c.yaw-p.yaw)*c.speed);
      const room=Math.max(0,distAhead-5.8);
      const limit=Math.min(Math.sqrt(Math.max(0,ahead*ahead+5.25*room)),room*.94+ahead);
      if(target>limit){target=limit;reason=c.id+1;follow.add(c.id)}
    }
    if(stopAtEnd&&d>total-22)target=Math.min(target,Math.sqrt(Math.max(0,6*(total-d-1))));
    const input={forward:speed<target-.06?1:0,right,brake:speed>target+.3||target<.03};
    if(steps%30===0)rows.push([steps,d,p.x,p.z,p.yaw,p.speed,reason,best,time,target]);
    still=speed<.01?still+1:0;
    if(d>=total-1&&(!stopAtEnd||speed<.1)){
      reports.push({steps,travel,maxDev,minGap,lights:[...lights],follow:[...follow]});
      if(reports.length===laps)player.done=true;
      else d=0;
    }
    if(still>120*58||maxDev>7.8||steps>120*680){player.failed=true;player.done=true}
    player.d=d;player.steps=steps;player.reason=reason;
    return player.done?{forward:0,right:0,brake:true}:input;
  };
  Object.assign(player,{reports,rows,done:false,failed:false,steps:0,d:0});
  if(typeof window!=='undefined')window.lab.driver=player;
  else return player;
}
