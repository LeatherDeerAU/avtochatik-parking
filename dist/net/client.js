import {RenderPose} from './render-pose.js';
import {STEP,BLOCK,quantize,command} from './protocol.js';
import {advance} from './motion.js?v=slide3';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
const fields=['x','z','yaw','speed','lateral','yawRate','steering','ax','ay'];

// All times are monotonic milliseconds. No dependency on a common timeOrigin.
export class Timeline {
  frames=[];
  samples=[];
  rtt=0;
  jitter=0;
  burst=0;
  delay=90;
  offset=null;
  cursor=null;
  previous=null;
  underruns=0;
  frozen=false;

  clock(sent,server,now){
    const rtt=now-sent;
    if(rtt<0||rtt>5000)return;
    this.rtt=rtt;
    this.samples.push({rtt,offset:server-(sent+now)/2});
    if(this.samples.length>12)this.samples.shift();
    this.offset=this.samples.reduce((a,b)=>a.rtt<=b.rtt?a:b).offset;
  }

  push(frame,now){
    const prev=this.frames.at(-1);
    if(prev){
      const diff=Math.abs((now-this.arrival)-(frame.time-prev.time));
      this.jitter+=(Math.min(200,diff)-this.jitter)*.1;
      this.burst=Math.max(this.burst*.99,Math.min(240,now-this.arrival-67));
    }
    this.arrival=now;
    this.frames.push(frame);
    if(this.frames.length>20)this.frames.shift();
    const target=clamp(80+Math.max(this.jitter*2.7,this.burst)+this.rtt*.5,80,440);
    this.delay+=(target-this.delay)*(target>this.delay?.3:.035);
  }

  sample(now){
    const frames=this.frames;
    if(!frames.length)return [];
    const latest=frames.at(-1);
    const dt=this.previous===null?0:Math.max(0,now-this.previous);
    this.previous=now;
    const target=now+(this.offset??(latest.time-this.arrival))-this.delay;
    if(this.cursor===null)this.cursor=target;
    else {
      const rate=clamp(1+(target-this.cursor-dt)*.002,.86,1.14);
      this.cursor+=dt*rate;
    }
    if(this.cursor>latest.time){
      if(!this.frozen)this.underruns++;
      this.frozen=true;
      this.cursor=latest.time;
    }else this.frozen=false;
    while(frames.length>1&&frames[1].time<=this.cursor)frames.shift();
    const [a,b]=frames;
    if(!b||a.time>=this.cursor)return a.others;
    const t=(this.cursor-a.time)/(b.time-a.time);
    return a.others.map(from=>{
      const to=b.others.find(p=>p.id===from.id);
      if(!to||to.epoch!==from.epoch)return from;
      const out={...from};
      for(const key of fields)out[key]+=t*(to[key]-out[key]);
      out.spins=from.spins.map((v,i)=>v+(to.spins[i]-v)*t);
      return out;
    });
  }
}

export class Client {
  seq=0;
  pending=[];
  partial=[];
  elapsed=0;
  rate=1;
  depth=1;
  reserve=0;
  timeline=new Timeline();
  display=new RenderPose();
  error=0;
  corrections=0;
  noticeable=0;
  largest=0;
  residual={x:0,z:0,yaw:0};

  constructor(track,send){
    this.track=track;
    this.send=send;
  }

  receive(frame,now){
    if(this.latest && frame.tick<=this.latest.tick)return;
    this.latest=frame;
    this.timeline.push(frame,now);
    while(this.pending.length&&this.pending[0].seq<=frame.ack)this.pending.shift();
    // After a rendering stall, the server may have consumed neutral slots.
    // Send missing sequence numbers without applying expired input locally.
    if(frame.ack-this.seq>6)throw Error("ack outside fallback window");
    while(this.seq<frame.ack){
      this.send(command(++this.seq,Array(BLOCK).fill({forward:0,right:0,brake:true})));
    }
    const old=this.state;
    const s=this.state=frame.state;
    // Replay the unacknowledged blocks, including the partially sampled one.
    for(const block of this.pending)for(const step of block.steps)advance(s,step,this.track);
    for(const step of this.partial)advance(s,step,this.track);
    if(old){
      this.error=Math.hypot(s.x-old.x,s.z-old.z);
      const repositioned=this.error>3||s.epoch!==old.epoch;
      if(repositioned)this.display.clear();
      if(this.error>.02)this.corrections++;
      if(this.error>.1)this.noticeable++;
      this.largest=Math.max(this.largest,this.error);
      for(const k of ['x','z','yaw'])
        this.residual[k]=repositioned?0:this.residual[k]+old[k]-s[k];
    }
    // Small rate adjustments absorb clock drift without changing dt.
    const t=this.timeline;
    const floor=t.samples.length?Math.min(...t.samples.map(p=>p.rtt)):0;
    this.reserve=Math.max(this.reserve*.995,frame.started&&frame.queue===0?1:0);
    const target=1+clamp(this.reserve+(t.jitter-3)/15+Math.max(0,floor-80)/53,0,5);
    this.depth+=(frame.queue-this.depth)*.24;
    this.rate=!frame.started?1:clamp(1+.028*(target-this.depth),.95,1.06);
  }

  step(ms,input){
    if(!this.state)return;
    const control=quantize(input);
    this.elapsed+=Math.min(ms,250)*this.rate;
    while(this.elapsed>=STEP){
      this.elapsed-=STEP;
      this.display.capture(this.state);
      advance(this.state,control,this.track);
      this.display.commit(this.state);
      this.partial.push(control);
      if(this.partial.length===BLOCK){
        const block={seq:++this.seq,steps:this.partial};
        this.pending.push(block);
        this.partial=[];
        this.send(command(block.seq,block.steps));
      }
    }
    const fade=Math.exp(-ms/85);
    for(const k of ['x','z','yaw'])this.residual[k]*=fade;
    const {x,z,yaw}=this.residual, s=this.display.sample(this.state,this.elapsed/STEP);
    return {...s,x:s.x+x,z:s.z+z,yaw:s.yaw+yaw};
  }
}
