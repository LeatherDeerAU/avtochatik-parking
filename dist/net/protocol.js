// Little endian throughout. Only the owner needs lossless gearbox/tyre state.
// Remote phases are continuous, including across turns of more than pi radians.
export const VERSION = 5, STEP = 1000/120, BLOCK = 4, TICK = STEP*BLOCK;
export const MAX_PLAYERS = 20;
export const INPUT = 1, PING = 2, SNAP = 3, SLEEP = 4;
export const STOP = Object.freeze({right:0, forward:0, brake:true});
export const selfFields = ['x','z','yaw','speed','lateral','yawRate','steering','ax','ay',
  'gear','shift','rpm','pedal','brake','directionDelay','load','frontSlip','rearSlip','handbrake'];
const viewFields = ['x','z','yaw','speed','lateral','yawRate','steering','ax','ay'];
const HEADER = 24, SELF = 1 + 8*(selfFields.length+4), OTHER = 6 + 4*(viewFields.length+4);
export const snapshotSize=count=>HEADER + SELF + OTHER*(count-1);
export const MAX_SNAPSHOT = snapshotSize(MAX_PLAYERS);

const axis = value => Math.round(Math.max(-1,Math.min(1,value))*127);
export function quantize(input) {
  return {forward:axis(input.forward)/127, right:axis(input.right)/127,
    brake:!!input.brake, fourHigh:!!input.fourHigh, handbrake:!!input.handbrake,
    ...(input.lowRange!==undefined?{lowRange:!!input.lowRange,reel:!!input.reel}:{})};
}

export function command(seq,steps) {
  const d=new DataView(new ArrayBuffer(5+3*BLOCK));
  d.setUint8(0,INPUT);
  d.setUint32(1,seq,true);
  for(let i=0;i<BLOCK;i++){
    const s=steps[i], start=5+3*i;
    d.setInt8(start,axis(s.forward));
    d.setInt8(start+1,axis(s.right));
    d.setUint8(start+2,+s.brake | (+s.fourHigh << 1) | (+s.handbrake << 3) | (+s.lowRange << 2) | (+s.reel << 4));
  }
  return d.buffer;
}

export function readCommand(d,trail=false) {
  if(d.byteLength!==5+3*BLOCK || d.getUint8(0)!==INPUT)throw Error('input size');
  const steps=[];
  for(let i=5;i<d.byteLength;i+=3){
    const forward=d.getInt8(i),right=d.getInt8(i+1),flags=d.getUint8(i+2);
    if(forward===-128 || right===-128 || (flags & ~(trail?31:11)) || (flags&4)&&!(flags&2))throw Error('axis/flags');
    steps.push({forward:forward/127,right:right/127,brake:!!(flags&1),fourHigh:!!(flags&2),handbrake:!!(flags&8),
      ...(trail?{lowRange:!!(flags&4),reel:!!(flags&16)}:{})});
  }
  return {seq:d.getUint32(1,true),steps};
}

/** @param {number} client @param {number} [server] */
export function clockPacket(client,server) {
  const d=new DataView(new ArrayBuffer(server===undefined?9:17));
  d.setUint8(0,PING);
  d.setFloat64(1,client,true);
  if(server!==undefined)d.setFloat64(9,server,true);
  return d.buffer;
}

const flags=s=>+s.reversing | (+s.fourHigh<<1) | (s.gear<<2) | ((s.brake>.07||s.handbrake>.15?1:0)<<6);
function readFlags(v) {
  return {reversing:!!(v&1),fourHigh:!!(v&2),gear:(v>>2)&15,brake:(v>>6)&1};
}

export function packViews(players){
  const d=new DataView(new ArrayBuffer(OTHER*players.length));
  let o=0;
  for(const p of players){
    const r=p.state;
    d.setUint32(o,p.id,true);o+=4;
    d.setUint8(o++,r.model);
    d.setUint8(o++,flags(r)|(Number.isFinite(p.expires)||p.sleeping?128:0));
    for(const key of viewFields){d.setFloat32(o,r[key],true);o+=4;}
    for(const spin of r.spins){d.setFloat32(o,spin,true);o+=4;}
  }
  return new Uint8Array(d.buffer);
}

export function snapshot(owner,players,tick,now,cost,views=packViews(players)) {
  const d=new DataView(new ArrayBuffer(HEADER+SELF+OTHER*(players.length-1)));
  d.setUint8(0,SNAP);
  d.setUint8(1,players.length);
  d.setUint8(2,owner.queue.length);
  d.setUint8(3,+owner.started);
  d.setUint32(4,tick,true);
  d.setUint32(8,owner.ack,true);
  d.setFloat64(12,now,true);
  d.setFloat32(20,cost,true);
  let o=HEADER;
  const s=owner.state;
  d.setUint8(o++,flags(s));
  for(const key of selfFields){d.setFloat64(o,s[key],true);o+=8;}
  for(const spin of s.spins){d.setFloat64(o,spin,true);o+=8;}
  // O(N) float packing per tick, two contiguous copies per recipient.
  const index=players.indexOf(owner)*OTHER;
  const bytes=new Uint8Array(d.buffer);
  bytes.set(views.subarray(0,index),o);
  bytes.set(views.subarray(index+OTHER),o+index);
  return d.buffer;
}

export function readSnapshot(buffer,model) {
  const d=new DataView(buffer);
  const count=d.getUint8(1);
  if(d.getUint8(0)!==SNAP || count<1 || count>MAX_PLAYERS ||
     buffer.byteLength!==HEADER+SELF+OTHER*(count-1))throw Error('snapshot size');
  let o=HEADER;
  const state={...readFlags(d.getUint8(o++)),model,spins:[]};
  for(const key of selfFields){state[key]=d.getFloat64(o,true);o+=8;}
  for(let i=0;i<4;i++){state.spins.push(d.getFloat64(o,true));o+=8;}
  const others=[];
  let connected=count;
  for(let n=1;n<count;n++){
    const id=d.getUint32(o,true);o+=4;
    const inactive=!!(d.getUint8(o+1)&128);
    if(inactive)connected--;
    const remote={id,inactive,model:d.getUint8(o++),...readFlags(d.getUint8(o++)),spins:[]};
    for(const key of viewFields){remote[key]=d.getFloat32(o,true);o+=4;}
    for(let i=0;i<4;i++){remote.spins.push(d.getFloat32(o,true));o+=4;}
    others.push(remote);
  }
  return {count,connected,queue:d.getUint8(2),started:!!d.getUint8(3),tick:d.getUint32(4,true),
    ack:d.getUint32(8,true),time:d.getFloat64(12,true),cost:d.getFloat32(20,true),state,others};
}
