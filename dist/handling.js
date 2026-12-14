// Single-track model. SI units, local +Z forward, +X left, positive yaw left.
// Tunings represent the vehicles in the game, not measured individual cars.
// Gears are defined by road speeds at redline in km/h.
// pickup and shiftTime in seconds, stopG in g, engineDrag in m/s².
// The launch and power limits apply at the driven wheels, after losses.
export const profiles = {
  swift:  {layout:'FWD', base:2.45, front:.62, height:.51, grip:.94, launch:5.85, wattsKg:91, limit:6500, gears:[49,89,130,173,210,239], lock:.57, cylinders:4,
    pickup:.108, shiftTime:.23, cut:.63, engineDrag:.86, stopG:.97},
  jimny:  {layout:'2H', base:2.25, front:.53, height:.74, grip:.81, launch:3.85, wattsKg:54, limit:6200, gears:[38,70,105,143,166], lock:.59, cylinders:4,
    pickup:.152, shiftTime:.31, cut:.73, engineDrag:.94, stopG:.81},
  passat: {layout:'FWD', base:2.71, front:.60, height:.53, grip:.91, launch:4.85, wattsKg:76, limit:6300, gears:[51,86,129,169,208,239], lock:.53, cylinders:4,
    pickup:.135, shiftTime:.17, cut:.31, engineDrag:.66, stopG:.95},
  bike:   {layout:'RWD', base:1.399, front:.51, height:.56, grip:1.04, launch:10.1, wattsKg:295, limit:12600, gears:[98,136,172,209,239,264], lock:.42, cylinders:3,
    pickup:.083, shiftTime:.095, cut:.42, engineDrag:1.47, stopG:.96},
  golf:   {layout:'FWD', base:2.60, front:.61, height:.52, grip:.90, launch:4.8, wattsKg:73, limit:6300, gears:[48,82,125,167,200,234], lock:.55, cylinders:4,
    pickup:.121, shiftTime:.16, cut:.32, engineDrag:.71, stopG:.98},
  cayman: {layout:'RWD', base:2.416, front:.45, height:.46, grip:1.02, launch:6.7, wattsKg:132, limit:7300, gears:[67,113,159,203,244,277], lock:.54, cylinders:6,
    pickup:.09, shiftTime:.215, cut:.60, engineDrag:1.06, stopG:1.075},
  univ:   {layout:'FWD', base:2.75, front:.61, height:.53, grip:.93, launch:5.9, wattsKg:86, limit:6200, gears:[46,79,119,157,196,226,250], lock:.54, cylinders:4,
    pickup:.126, shiftTime:.18, cut:.35, engineDrag:.69, stopG:.955},
  a4:     {layout:'AWD', base:2.808, front:.57, height:.54, grip:.93, launch:5.6, wattsKg:77, limit:4800, gears:[43,79,121,166,211,245], lock:.54, cylinders:4,
    pickup:.15, shiftTime:.27, cut:.66, engineDrag:.8, stopG:.97}
};

export const stepTime = 1/120;
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
const damp = (x,to,rate,dt) => x+(to-x)*(1-Math.exp(-rate*dt));
const G=9.81;

export function resetMotion(s) {
  Object.assign(s,{speed:0, lateral:0, yawRate:0, steering:0, pedal:0, brake:0,
    ax:0, ay:0, rpm:900, gear:1, shift:0, reversing:false, directionDelay:0,handbrake:0,
    frontSlip:0,rearSlip:0, frontSpin:0,rearSpin:0, load:0, elapsed:0});
}

export function driveLayout(p,s) {
  return p.layout==='2H' && s.fourHigh ? '4H' : p.layout;
}

function smooth(x) {
  const t=clamp(x,0,1);
  return t*t*(3-2*t);
}

// Signed remaining shift time carries both the phase and the previous gear
// through the existing prediction snapshot. No frame-rate-dependent timers.
function gearbox(s,p,kmh,dt,throttle) {
  const bike=p===profiles.bike;
  s.shift=Math.sign(s.shift)*Math.max(0,Math.abs(s.shift)-dt);
  if(s.reversing||kmh<1){
    s.gear=1;s.shift=0;
  }else if(!s.shift){
    // On reapplication, use the driver's intent before pressure has built up.
    // Otherwise a quick lift and full throttle briefly select a taller gear.
    const upAt=.67+.29*Math.max(throttle,s.pedal);
    if(throttle>.05 && s.gear<p.gears.length && kmh>p.gears[s.gear-1]*upAt){
      s.gear++;
      s.shift=p.shiftTime;
    }else if(s.gear>1 && kmh<p.gears[s.gear-2]*(.43+.32*s.pedal)){
      s.gear--;
      s.shift=-p.shiftTime;
    }
  }
  const phase=1-Math.abs(s.shift)/p.shiftTime;
  const from=p.gears[s.gear-1-Math.sign(s.shift)];
  const gearSpeed=from+(p.gears[s.gear-1]-from)*smooth(phase);
  const ratio=kmh/(s.reversing?33:gearSpeed);
  const rpm=bike && s.reversing ? 1280 :
    Math.max((bike?1280:860)+s.pedal*(bike?3100:1400),ratio*p.limit);
  s.rpm=damp(s.rpm,Math.min(p.limit,rpm),s.shift?14:20,dt);
  const clutch=s.shift ? 1-p.cut*Math.sin(Math.PI*phase)**2 : 1;
  s.load=Math.min(s.pedal,throttle)*clutch;
  const rev=s.rpm/p.limit;
  const torque=.82+.18*Math.sin(Math.PI*clamp((rev-.2)/.88,0,1));
  const gearing=p.gears[0]/gearSpeed;
  // Ease away from a standstill without reducing rolling acceleration.
  const takeUp=s.reversing?1:.71+.29*smooth(kmh/12);
  return s.load*takeUp*Math.min(p.launch*gearing**.72*torque,p.wattsKg/Math.max(1,kmh/3.6))
    *clamp((p.gears.at(-1)-kmh)/15,0,1);
}

function tyre(slip,normal,mu,thrust,stiffness,brakingGrip) {
  // Longitudinal and cornering forces share a friction ellipse. Limit wheelspin
  // under power and leave some lateral authority during emergency braking.
  const capacity=normal*brakingGrip;
  const drive=clamp(thrust,-capacity*.95,capacity*.95);
  const remaining=normal*mu*Math.sqrt(Math.max(0,1-(drive/capacity)**2));
  return {drive, side:remaining*Math.tanh(stiffness*slip/mu),
    spin:Math.max(0,Math.abs(thrust)-Math.abs(drive))/capacity};
}

// Mutate velocities for one short step. Position and collision detection are
// owned by the caller so the exact same dynamics can be tested without WebGL.
export function stepMotion(s,p,input,dt=stepTime) {
  const bike=p===profiles.bike;
  const speed=Math.abs(s.speed);
  const command=clamp(input.forward,-1,1);
  const opposite=command*(s.reversing?-1:1)<-.04;
  const brake=input.brake || (opposite && speed>.001) || (input.handbrake&&(speed<2||s.reversing));
  // A full stop is required before a direction change. A deliberate fresh
  // press can select reverse immediately, holding S through a stop takes longer.
  // A Space or network safety stop does not count as a held direction.
  if(!opposite)s.directionDelay=0;
  else if(speed>.001)s.directionDelay=s.reversing ? .16 : .52;
  else s.directionDelay=Math.max(0,s.directionDelay-dt);
  if(opposite&&!brake&&!s.directionDelay)s.reversing=!s.reversing;
  const direction=s.reversing?-1:1;
  const throttle=brake||opposite?0:Math.max(0,command*direction);
  s.pedal=damp(s.pedal,throttle,throttle>s.pedal?1/p.pickup:25,dt);
  // S gives a progressive service brake, easing pressure on the last metres.
  // Space and touch brake request an immediate ABS-limited stop.
  const demand=input.brake?1:brake&&input.handbrake ? .55 : brake?Math.abs(command)*(.47+.345*smooth(speed/5)):0;
  const rate=demand>s.brake?(input.brake?26:7.8):throttle?34:18;
  s.brake=damp(s.brake,demand,rate,dt);
  const thrust=gearbox(s,p,speed*3.6,dt,throttle);
  const drive=driveLayout(p,s);
  const share=drive==='FWD'?1:drive==='4H'? .5:drive==='AWD'? .4:0;
  // X locks the rear axle. The bike has a conventional rear brake instead.
  const pull=input.handbrake&&!brake&&!s.reversing&&speed>1;
  s.handbrake=damp(s.handbrake,pull?1:0,pull?25:share===1?4.6:7,dt);
  if(s.handbrake<.0001||s.reversing||brake)s.handbrake=0;
  const rearLock=s.handbrake*(bike ? .33 : 1);
  // Limit speed in reverse for parking. On the Triumph simulate walking
  // the bike backwards rather than powering a fictitious reverse gear.
  const reverseLimit=bike?1.45:4.7-1.6*Math.min(1,Math.abs(input.right));
  const reverse=bike?1.75*s.load:Math.min(3.35,thrust);
  const request=brake || opposite ? 0 :
    direction*(s.reversing?reverse*clamp((reverseLimit-speed)/.85,0,1):thrust);
  const front=clamp(p.front-s.ax*p.height/(G*p.base),.15,.85);
  const stop=direction*s.brake*p.stopG*G;
  const grip=p.grip+(p.stopG/.935-p.grip)*s.brake;
  const bias=clamp(front+.015,.48,.84);
  const a=p.base*(1-p.front), b=p.base*p.front;
  // Keep the precision of small inputs, but allow a committed turn at speed.
  // Opposite lock must be able to follow the velocity vector in a slide.
  const axis=-clamp(input.right,-1,1);
  const beta=Math.atan2(s.lateral,Math.max(4,speed));
  const counter=!bike&&axis*beta>0?smooth((Math.abs(beta)-.04)/.21):0;
  const baseLock=Math.min(p.lock,Math.atan(p.base*11/(speed*speed+7))+.018);
  const extra=bike?0:Math.max(0,.176-baseLock)*axis*axis+.14*rearLock*smooth((speed-4)/6)+.39*counter;
  const target=axis*Math.min(p.lock,baseLock+extra);
  s.steering=damp(s.steering,target,counter>.1?14:Math.abs(target)<Math.abs(s.steering)?10:6.7,dt);
  const steer=s.steering;
  const sin=Math.sin(steer), cos=Math.cos(steer);
  const frontAngle=direction*steer-Math.atan2(s.lateral+a*s.yawRate,Math.max(2,speed));
  const rearAngle=-Math.atan2(s.lateral-b*s.yawRate,Math.max(2,speed));
  const f=tyre(frontAngle,front*G,p.grip,request*share*(1-.82*rearLock)-stop*bias,8.7,grip);
  const rearLoad=(1-front)*G;
  const powerSlide=!bike&&drive==='RWD'?s.load*smooth((Math.abs(rearAngle)-.18)/.21):0;
  const rearDrive=request*(1-share)*(1-rearLock)-stop*(1-bias)-rearLoad*p.grip*.85*rearLock;
  const r=tyre(rearAngle,rearLoad,p.grip*(1-.82*rearLock)*(1-.18*powerSlide),rearDrive,9.9,grip);
  const side=f.side*cos+f.drive*sin;
  const road=.15+speed*speed*(p===profiles.jimny?.00065:.00031);
  const engine=p.engineDrag*(.38+.96*s.rpm/p.limit);
  const drag=road+(1-s.pedal)*(1-s.brake)*(.42+(engine-.42)*smooth(speed/4));
  const dynamic=clamp((speed-2)/3,0,1);
  const longitudinal=f.drive*cos+r.drive-dynamic*f.side*sin;
  const next=direction*(s.speed+(longitudinal+s.lateral*s.yawRate)*dt)-drag*dt;
  s.speed=direction*Math.max(0,next);
  if(Math.abs(s.speed)<.025 && throttle<.04)s.speed=0;
  // Blend to rolling geometry at parking speeds where slip angles are singular.
  const rolling=s.speed*Math.tan(steer)/p.base;
  const inertia=p.base*p.base*.245;
  const yawMoment=(a*side-b*r.side)/inertia;
  // Let the tail rotate before the stability assist catches excessive slip.
  const assist=bike?1.1+6*clamp((Math.abs(rearAngle)-.09)*5,0,1):
    .28+3.3*smooth((Math.abs(rearAngle)-.10)/.22)*(1-rearLock)*(1-.5*powerSlide)+6*smooth((Math.abs(beta)-.31)/.36);
  const recover=bike?0:Math.sign(beta)*9*smooth((Math.abs(beta)-.49)/.29);
  const yaw=s.yawRate+(yawMoment+recover-assist*s.yawRate)*dt;
  const lateral=s.lateral+(side+r.side-s.speed*s.yawRate)*dt;
  // Fade a slow slide back to rolling over time, including lateral travel.
  const rollMix=smooth((Math.hypot(s.speed,lateral)-1)/4);
  const blend=dynamic===1?1:Math.max(dynamic*dynamic*(3-2*dynamic),rollMix**(dt*12)*smooth(speed));
  s.yawRate=rolling+(yaw-rolling)*blend;
  s.lateral=b*rolling+(lateral-b*rolling)*blend;
  s.ax=damp(s.ax,s.speed?longitudinal-direction*drag:0,9,dt);
  s.ay=damp(s.ay,dynamic*(side+r.side)+(1-dynamic)*rolling*s.speed,9,dt);
  s.frontSpin=brake?0:Math.min(.24,f.spin*.22);
  s.rearSpin=brake?0:(1-rearLock)*(Math.min(.24,r.spin*.22)+powerSlide*.34)-rearLock;
  s.frontSlip=dynamic*Math.abs(frontAngle);
  s.rearSlip=dynamic*Math.abs(rearAngle);
}

// Ackermann geometry, signed lateral offset positive on the left.
export function wheelAngle(steer,base,x) {
  return Math.atan2(base*Math.sin(steer),base*Math.cos(steer)-x*Math.sin(steer));
}

