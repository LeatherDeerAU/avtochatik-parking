// Locally synthesised engine orders and filtered road noise. No samples,
// downloads or AudioContext until the driver enables sound.
function createMotor() {
  const ctx=new AudioContext();
  const master=ctx.createGain();
  master.gain.value=0;
  master.connect(ctx.destination);
  const filter=ctx.createBiquadFilter();
  filter.type='lowpass';
  filter.Q.value=.4;
  filter.connect(master);
  const tone=ctx.createGain();
  tone.connect(filter);
  const makeOsc=(harmonics)=>{
    const oscillator=ctx.createOscillator();
    oscillator.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(harmonics.length),Float32Array.from(harmonics)));
    oscillator.connect(tone);
    oscillator.start();
    return oscillator;
  };
  const fire=makeOsc([0,1,.48,.29,.12,.19,.04,.08,.03,.055]);
  const crank=makeOsc([0,.66,.15,.22,.11,.08,.05]);
  const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  const noise=ctx.createBufferSource();
  noise.buffer=buffer;
  noise.loop=true;
  const road=ctx.createBiquadFilter();
  road.type='bandpass';
  road.Q.value=.66;
  const hiss=ctx.createGain();
  noise.connect(road).connect(hiss).connect(master);
  const tyre=ctx.createBiquadFilter(),squeal=ctx.createGain();
  tyre.type='bandpass';tyre.Q.value=12;
  squeal.gain.value=0;
  noise.connect(tyre).connect(squeal).connect(master);
  noise.start();
  let last=-1;
  function update(s,p,enabled){
    const t=ctx.currentTime;
    if(!enabled){
      master.gain.setTargetAtTime(0,t,.025);
      last=-1;
      return;
    }
    if(t-last<.02)return;
    if(last<0)master.gain.setTargetAtTime(.38,t,.06);
    last=t;
    const set=(param,value)=>param.setTargetAtTime(value,t,.027);
    set(crank.frequency,s.rpm/60);
    set(fire.frequency,s.rpm*p.cylinders/120);
    set(filter.frequency,240+s.rpm*.099+1050*s.load);
    set(tone.gain,.052+.16*s.load+.04*s.rpm/p.limit);
    const slip=Math.min(1,Math.max(0,Math.max(s.frontSlip,s.rearSlip)-.115)*6);
    set(road.frequency,420+Math.abs(s.speed)*15+slip*790);
    set(hiss.gain,Math.min(.18,Math.abs(s.speed)*.005)+slip*.11);
    const slide=Math.min(1,Math.max(s.handbrake*.8,(s.rearSlip-.15)*3.2,0))*Math.min(1,Math.abs(s.speed)/7);
    set(tyre.frequency,670+290*slide+5*Math.abs(s.speed)+16*Math.sin(37*t));
    set(squeal.gain,.54*slide);
  }
  function impact(energy){
    const t=ctx.currentTime;
    // Low thud and short gravel burst, through the same mute control.
    const hit=ctx.createBufferSource(),body=ctx.createBiquadFilter(),env=ctx.createGain();
    hit.buffer=buffer;
    body.type='lowpass';body.Q.value=4;
    body.frequency.setValueAtTime(1900,t);
    body.frequency.exponentialRampToValueAtTime(105,t+.055);
    env.gain.setValueAtTime(.9*energy,t);
    env.gain.exponentialRampToValueAtTime(.001,t+.31);
    hit.connect(body).connect(env).connect(master);hit.start(t);hit.stop(t+.32);
  }
  return {ctx,update,impact};
}

export function driverAudio(button) {
  let motor,enabled=false,playing=false;
  async function toggle(){
    try {
      if(!motor)motor=createMotor();
      enabled=!enabled;
      button.setAttribute('aria-pressed',String(enabled));
      if(enabled)await motor.ctx.resume();
    } catch {
      enabled=false;
      button.setAttribute('aria-pressed','false');
      button.title='Звук недоступен в этом браузере';
    }
  }
  button.addEventListener('click',toggle);
  function update(s,p,paused) {
    if(!motor)return;
    const active=enabled && s.driving && !paused && !document.hidden;
    if(active || playing)motor.update(s,p,active);
    playing=active;
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden && motor)motor.update(null,null,false);
  });
  return {toggle,update,impact:energy=>{if(enabled&&playing)motor.impact(energy);}};
}
