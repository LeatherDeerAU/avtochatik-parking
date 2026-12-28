import {impact,FLAT,ROLLED} from './damage.js';
import {clamp} from './ground.js';
import {stepTime} from '../handling.js';

const {sin,cos,min,max,abs,sign}=Math;
const damper=(x,y,n,t)=>x+(y-x)*(1-Math.exp(-n*t));
// The JB74 wheel centres in the authored GLB. Left is +X, nose is +Z.
const jimny=[[.6975,1.095],[-.6975,1.095],[.7025,-1.155],[-.7025,-1.155]];
// H58A has independent front suspension, a narrower track and a 4AT.
const h58a=[[.635,1.145],[-.635,1.145],[.635,-1.135],[-.635,-1.135]];
export function undercarriage(ground,x,z,yaw,wheels=[{},{},{},{}],mini=false){
  const corners=mini?h58a:jimny;
  const a=sin(yaw),b=cos(yaw);
  for(let n=0;n<4;n++){
    const [u,v]=corners[n];
    const px=x+u*b+v*a,pz=z-u*a+v*b;
    const w=ground.sample(px,pz,wheels[n]);
    w.x=px;w.z=pz;
  }
  const [l,r,p,q]=wheels,front=(l.y+r.y)/2,rear=(p.y+q.y)/2;
  const grade=(front-rear)/(corners[0][1]-corners[2][1]);
  const crossF=(l.y-r.y)/(2*corners[0][0]),crossR=(p.y-q.y)/(2*corners[2][0]);
  const bank=(crossF+crossR)*.5;
  const datum=rear-corners[2][1]*grade;
  const bump=mini?.093:.11,droop=mini?.128:.155;
  let lift=0;
  for(let i=0;i<4;i++){
    const [u,v]=corners[i],w=wheels[i];
    w.plane=datum+u*bank+v*grade;
    lift=max(lift,w.y-w.plane-bump);
  }
  // With the compressed side against the bump stop the opposite wheel
  // hangs at full droop. Airborne tyres carry no traction or rolling drag.
  for(const w of wheels)w.gap=max(0,w.plane+lift-droop-w.y);
  return {wheels,y:datum+lift,grade,bank,crossF,crossR,lift};
}

export function tyre(w,wet){
  const moisture=Number(wet);
  const water=clamp((.02-w.y)*3.3),peat=moisture*(w.peat||0);
  const rock=w.rock||0,logs=w.logs||0,mud=w.bog*(.27+.73*moisture)*(1-.83*rock-.74*logs);
  const loose=clamp(w.road*.36+w.sand*.48+(1-w.road)*.59);
  const pressed=w.cut?clamp(w.cut/(w.firm?.039:.11)):0;
  const rutGrip=pressed*(w.firm?.148:-.123)*(.38+.62*moisture);
  const friction=clamp(rutGrip+.79+.08*w.asphalt-.31*loose-.39*mud-.19*water+.12*rock-(.02+.14*moisture)*logs-.1*peat,.105,.95);
  const drag=pressed*(w.firm?-.17:1.04)*(.18+.82*moisture)+.18+.62*loose+.29*w.sand+1.28*mud+water*2.9+3.45*peat*peat+.27*rock;
  return {friction,drag,mud,water};
}
export function surface(w,wet){
  if(w.cut>.009)return w.firm?'Укатано · твёрдое дно':'Колея · '+Math.round(w.cut*1000)+' мм';
  return w.peat>.52&&wet?'Торфяная яма':w.logs>.5?'Гать':w.rock>.6?'Каменные ступени':w.ford>.3&&w.y<0?'Брод · '+Math.round(-w.y*100)+' см':w.y<=0?'Мелководье':w.asphalt>.6?'Асфальт':w.bog>.55&&wet?'Топь':
    w.bog>.24&&wet?'Грязь':w.sand>.56?'Песок':w.road>.45?'Грунтовка':'Лесная подстилка';
}

// A fixed-step low-speed model. Resolve each contact before combining axle
// forces. On loose ground an open differential is limited by the weaker tyre.
// 4L allows some torque transfer to the loaded wheel and more engine braking.
export function stepTrail(s,pose,input,ground,wet,dt=stepTime,write=false){
  if(s.grace>0)s.grace=max(0,s.grace-dt);
  if(s.damage&ROLLED){
    s.speed=s.lateral=s.yawRate=s.ax=s.ay=s.pedal=s.load=s.frontSpin=s.rearSpin=0;
    s.gear=1;s.rpm=damper(s.rpm,0,6,dt);return '';
  }
  const flat=!!(s.damage&FLAT);
  const mini=s.model===7;
  const {wheels,grade,bank,crossF,crossR}=undercarriage(ground,pose.x,pose.z,pose.yaw,undefined,mini);
  const v=abs(s.speed),lo=s.lowRange,all=s.fourHigh;
  const front=clamp((mini?.55:.53)-(s.ax/9.81+grade)*(mini?.245:.27),.23,.77);
  const twist=clamp((crossF-crossR)*(mini?.78:.63),-.31,.31);
  const left=clamp(.5-(s.ay/9.81+bank)*.39,.22,.78);
  const lf=clamp(left+twist),lr=clamp(left-twist);
  const loads=[front*lf,front*(1-lf),(1-front)*lr,(1-front)*(1-lr)];
  let resist=0,grip=0,mud=0,soft=0;
  const relief=wheels.reduce((sum,w,i)=>sum+(loads[i]*=1-clamp(w.gap/.045)),0);
  for(let i=0;i<4;i++)loads[i]/=max(.05,relief);
  const forces=wheels.map((w,i)=>{
    const t=tyre(w,wet),f=9.81*loads[i]*t.friction*(flat&&i===0?.37:1);
    resist+=(t.drag+(w.rock||0)*abs(crossF-crossR)*min(v*v,49)*.137+t.water*.21*v*v)*loads[i];
    grip+=f;mud+=t.mud*loads[i];
    // The soil ahead of a loaded tyre has to be displaced before the tyre
    // can roll. A firm rut base and a log deck carry most of this load.
    const give=clamp((t.mud-.15)*1.21)*Number(wet)*(1-.9*(w.ford||0));
    const sunk=clamp((w.cut||0)/.09);
    soft+=loads[i]*give*clamp(.85+.6*loads[i]+(w.firm?-.65:.32)*sunk,0,1.3);
    return f;
  });
  soft=clamp(soft);
  // Pushing a bow of soil costs energy at speed. At a crawl a low gear
  // must still let the driver climb out under steady throttle.
  const plough=soft*(mini?.68:.76)*v/(v+1.85)*(lo?.92:1.13);
  resist+=plough*(1+min(.32,(s.rearSpin||0)*.19));
  if(ground.live)resist+=ground.live.contact(s,wheels,loads,dt,write);
  if(flat)resist+=.54+.004*v*v;
  const axle=(a,b)=>a+b-abs(a-b)*(lo?(mini?.29:.19):.85);
  // A slow, steady pull tends to keep tread engaged. Bias the effective
  // grip only on soft soil and fade the benefit as wheel speed increases.
  const creep=lo?(mini?2.05:2.16)*mud*clamp(1-v/5.5):0;
  const traction=(all?axle(forces[0],forces[1]):0)+axle(forces[2],forces[3])+creep;
  const axis=clamp(input.forward,-1,1);
  const opposite=axis*(s.reversing?-1:1)<-.05;
  if(!opposite)s.directionDelay=0;
  else if(v>.01)s.directionDelay=s.reversing?.1:.4;
  else s.directionDelay=max(0,s.directionDelay-dt);
  if(opposite&&!input.brake&&!s.directionDelay&&v<=.01)s.reversing=!s.reversing;
  const dir=s.reversing?-1:1;
  const brake=input.brake||axis*dir<-.05;
  s.handbrake=+!!input.handbrake;
  s.brake=damper(s.brake,brake?1:0,brake?18:32,dt);
  const foot=brake||input.handbrake?0:max(0,dir*axis);
  const response=mini?(lo?5:7.7):(lo?6:9);
  // Use one time constant in both directions. With a fast release and
  // a slow attack, short taps lost a quarter of the driver's mean command.
  // A real brake still cuts drive torque on the same physics step.
  s.pedal=damper(s.pedal,foot,response/(1+(brake||input.handbrake?0:.5)*soft),dt);
  const limit=s.reversing?(lo?2.45:5):(lo?(mini?5.7:6.2):(mini?21:25));
  // A loaded low-range driveline supports a crawl at part throttle.
  // At most eight extra percentage points, none at zero or full travel.
  const pull=s.pedal*(1+(lo?.32*soft*(1-s.pedal):0));
  const demand=brake||input.handbrake?0:pull*(lo?(mini?6.45:7.2):min(mini?3.37:3.9,(mini?35:45)/max(1,v)))*clamp((limit-v)/(lo?1.9:3.1));
  const spin=max(0,demand-traction)*(lo?.32:1.75)*(1+soft*(lo?.27:.1))+s.pedal*(1-relief)*2.1;
  s.rearSpin=damper(s.rearSpin,spin,9,dt);s.frontSpin=all?s.rearSpin:0;
  s.load=clamp(s.pedal+soft*s.pedal*(1-s.pedal)*.56);
  // Crossing clean water rinses the lower body. The peat pit only adds dirt.
  const rinse=wheels.reduce((n,w)=>n+clamp(-w.y*7),0)*.25;
  if(wet||rinse)s.coat=clamp((s.coat||0)+dt*((Number(wet)*mud)*(v+s.rearSpin+abs(s.rope?.haul||0))*.046-rinse*v*.031));
  s.gear=lo||s.reversing?1:v<8?1:v<16?2:v<22?3:4;
  s.rpm=damper(s.rpm,min(mini?6750:6100,900+v*(mini?1.19:1)*(lo?730:460)/(.28+.72*s.gear)+spin*740+s.pedal*570),9,dt);
  const drag=resist+mud*(lo?.006:.026)*v*v+.003*v*v+(lo?2.35:.52)*(1-s.pedal)
    +min(grip,grip*s.brake+s.handbrake*4.9);
  // Hill hold at a standstill. A high range approach needs momentum in a bog.
  const thrust=min(traction,demand)-9.81*grade*dir/Math.hypot(1,grade);
  // Entrained soil resists a change of wheel speed in either direction.
  // Never dilute a service brake or the handbrake with this extra inertia.
  const inertia=1+(brake||input.handbrake?0:soft*(mini?.23:.27));
  const speed=v<.02&&(brake||input.handbrake||s.pedal<.06)?0:max(0,v+(thrust-drag)*dt/inertia);
  const next=dir*speed;
  s.ax=damper(s.ax,(next-s.speed)/dt,11,dt);
  s.speed=next;
  const lock=clamp(Math.atan(14/(v*v+5))+.055,.105,mini?.551:.60);
  s.steering=damper(s.steering,-clamp(input.right,-1,1)*lock,9/(1+soft*(mini?.28:.34)),dt);
  const yawGoal=next*Math.tan(s.steering+(flat?.032:0))/(mini?2.28:2.25);
  const maxRate=grip/max(v,3);
  s.yawRate=damper(s.yawRate,clamp(yawGoal,-maxRate,maxRate)*(1+s.handbrake*.27),(7.8-mud*3)/(1+soft*min(1,v/3)*.26),dt);
  if(!speed)s.yawRate=0;
  s.ay=next*s.yawRate;
  const slip=(s.yawRate-yawGoal)*v*.38-bank*v*.29*(.26+mud);
  s.lateral=damper(s.lateral,slip*(1+s.handbrake),6-mud*2,dt);
  if(!speed)s.lateral=0;
  const mid=pose.yaw+s.yawRate*dt*.5;
  const side=s.lateral-(mini?h58a:jimny)[2][1]*s.yawRate;
  const forward=next/Math.hypot(1,grade);
  const x=pose.x+(sin(mid)*forward+cos(mid)*side)*dt;
  const z=pose.z+(cos(mid)*forward-sin(mid)*side)*dt;
  const yaw=pose.yaw+s.yawRate*dt;
  const hit=speed&&ground.blocked(x,z,yaw,mini);
  if(hit){
    impact(s,speed,hit);
    s.speed=s.lateral=s.yawRate=s.ax=s.ay=0;
    return hit;
  }
  Object.assign(pose,{x,z,yaw});
  return '';
}

export function articulate(car,ground,mini=false){
  const hubs=car.wheels.map(({pivot,front})=>{
    const d=pivot.userData;
    // A remote copy can be cloned mid-stroke. Always keep its neutral
    // coordinates separate from the current steering and suspension pose.
    d.restX??=pivot.position.x;d.restY??=pivot.position.y;d.restZ??=pivot.position.z;
    return {x:d.restX,y:d.restY,z:d.restZ,slot:(front?0:2)+(d.restX>0?0:1),surface:{}};
  });
  const shell=car.modelParts[0];
  // Rotate around the wheel centre plane. A pivot at ground level sweeps
  // the arch sideways over its tyre on the steep, diagonally opposed rocks.
  // This constraint changes only the rendered rig, never the force samples.
  function seatHubs(wheels){
    const r=hubs[0].y,bump=mini?.093:.11,droop=mini?.128:.155;
    const sp=sin(shell.rotation.x),cp=cos(shell.rotation.x),sr=sin(shell.rotation.z),cr=cos(shell.rotation.z);
    const uy=cp*cr,body=car.group,a=sin(body.rotation.y),b=cos(body.rotation.y);
    let lift=0;
    for(let i=0;i<hubs.length;i++){
      const h=hubs[i],pos=car.wheels[i].pivot.position;
      h.base=r+cp*sr*h.x-sp*h.z;
      h.contact=pos.y;
      lift=max(lift,pos.y-h.base-uy*bump);
    }
    // Project the suspension along the body up vector. Sample again at
    // the projected contact patch so the tyre stays on the rock. Retain
    // the physical gap when the unloaded wheel has reached full droop.
    for(let pass=0;pass<3;pass++){
      let required=0;
      for(let i=0;i<hubs.length;i++){
        const h=hubs[i],pos=car.wheels[i].pivot.position,w=wheels[h.slot];
        const stroke=max(-droop,(pos.y-h.base-lift)/max(.4,uy));
        pos.x=cr*h.x-sr*stroke;
        pos.z=cp*h.z+sp*(sr*h.x+cr*stroke);
        if(pass<2){
          const x=body.position.x+b*pos.x+a*pos.z,z=body.position.z+b*pos.z-a*pos.x;
          const groundY=ground.sample(x,z,h.surface).y;
          pos.y=h.contact+(groundY-w.y);
          required=max(required,pos.y-h.base-uy*bump);
        }else{
          // The rebound stop carries the unloaded wheel with the shell.
          pos.y=h.base+lift+uy*stroke;
        }
      }
      if(pass<2)lift=required;
    }
    shell.position.set(r*sr,r*(1-uy)+lift,-r*sp*cr);
  }
  let settled=false,heave=0,v=0,pitchRate=0,rollRate=0,tip=0;
  // Critically damped body and a faster rebound stop. Integrate with bounded
  // substeps, even when the display skips a frame. Wheel heights follow the
  // contact patch, so changing camera frame rate cannot change grip.
  function pose(s,dt){
    const p=car.group.position;
    const contact=undercarriage(ground,p.x,p.z,car.group.rotation.y,undefined,mini);
    const {wheels,y,grade,bank,crossF,crossR}=contact;
    const flat=!!(s.damage&FLAT),rolled=!!(s.damage&ROLLED);
    const wet=ground.live?.moisture??1;
    let sink=0;
    for(const w of wheels)sink+=.25*wet*clamp((w.bog-.22)*1.31)*(1-.9*(w.logs||0))*(1-.88*(w.rock||0));
    // The tyre and spring settle under sustained drawbar load, then rebound.
    // Contacts and winch endpoints stay on the physical terrain.
    const pitch=-Math.atan(grade)-s.ax*(.005+.004*sink)+(flat?.014:0);
    const roll=Math.atan(bank)+s.ay*(.009+.004*sink)-(flat?.022:0);
    const target=y-(flat?.017:0)-sink*(.009+.013*clamp(s.load||0));
    if(!settled||abs(heave-target)>.28){
      heave=target;shell.rotation.x=pitch;shell.rotation.z=roll;
      v=pitchRate=rollRate=0;
    }else{
      const n=max(1,Math.ceil(dt*120)),t=dt/n;
      for(let j=0;j<n;j++){
        const k=(target>heave?24:19)-sink*5;
        v+=((target-heave)*k*k-v*k*1.48)*t;
        heave=clamp(heave+v*t,target-.049,target+.064);
        const p=17-sink*4.5,r=15-sink*3.4;
        pitchRate+=((pitch-shell.rotation.x)*(p*p)-(24-sink*6.8)*pitchRate)*t;
        rollRate+=((roll-shell.rotation.z)*(r*r)-(20-sink*4.5)*rollRate)*t;
        shell.rotation.x+=pitchRate*t;shell.rotation.z+=rollRate*t;
      }
    }
    car.group.rotation.order='YXZ';
    // The driving loop resets the root yaw before every frame. Keep the
    // tipping motion in the rig like the other independent suspension states.
    tip=damper(tip,rolled?Math.PI*.5:0,rolled?4.8:12,dt);
    car.group.rotation.z=tip;
    p.y=heave+abs(sin(car.group.rotation.z))*(mini?.71:.8);
    car.wheels.forEach(({front,pivot},i)=>{
      const left=hubs[i].x>0;
      const w=wheels[hubs[i].slot];
      const punctured=flat&&front&&left;
      const delta=w.y+w.gap-heave;
      pivot.position.y=hubs[i].y+delta-(punctured?.061:0);
      if(pivot.scale)pivot.scale.y=punctured?.82:1;
      const a=wheels[front?0:2],b=wheels[front?1:3];
      const width=2*(mini?h58a:jimny)[front?0:2][0];
      // Rigid axles share a bank. Each Mini front wishbone changes camber
      // separately with its own deviation from the sprung body's plane.
      pivot.rotation.z=front&&mini?Math.atan(bank)*.48+(left?-1:1)*clamp((w.y-w.plane)*.54,-.093,.093):
        Math.atan((front?crossF:crossR)+(a.gap-b.gap-(flat&&front?.061:0))/width);
    });
    if(shell.position)seatHubs(wheels);
    settled=true;
    return contact;
  }
  function reset(){
    car.wheels.forEach(({pivot},i)=>{
      const h=hubs[i];
      pivot.position.x=h.x;pivot.position.y=h.y;pivot.position.z=h.z;
      pivot.rotation.z=0;if(pivot.scale)pivot.scale.y=1;
    });
    shell.position?.set(0,0,0);
    shell.rotation.set(0,0,0);
    car.group.rotation.z=0;car.group.rotation.order='XYZ';
    settled=false;tip=0;
  }
  return {pose,reset};
}
