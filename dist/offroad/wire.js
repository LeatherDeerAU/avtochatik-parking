import {maxEnvironment,readEnvironment} from './environment.js';
import {MAX_PLAYERS,MAX_SNAPSHOT,snapshot,snapshotSize,readSnapshot} from '../net/protocol.js';

// Optional forest-only suffix. The city still sends its original packet.
// Wheel slip and the owner's cable state are lossless for command replay.
// Remote endpoints are sent only for deployed cables.
const kinds=['','post','tree','car'];
const head=7,slip=17,line=4+5*8;
export const maxTrailPacket=MAX_SNAPSHOT+slip+(head+line)*MAX_PLAYERS;
export const maxWorldPacket=maxTrailPacket+maxEnvironment;
export function trailSnapshot(owner,players,tick,now,cost,views,environment){
  const base=snapshot(owner,players,tick,now,cost,views);
  const ordered=[owner,...players.filter(p=>p!==owner)];
  const size=base.byteLength+slip+head*players.length+line*players.filter(p=>p.state.rope).length;
  const d=new DataView(new ArrayBuffer(size+(environment?.length??0)));
  new Uint8Array(d.buffer).set(new Uint8Array(base));
  let o=base.byteLength;
  d.setUint8(o++,owner.state.model);
  for(const key of ['frontSpin','rearSpin']){d.setFloat64(o,owner.state[key],true);o+=8;}
  for(const {state:s} of ordered){
    const r=s.rope;
    d.setUint8(o++,+!!s.lowRange|(+!!s.assist<<1)|(r?((r.body?1:kinds.indexOf(r.kind))<<2)|
      (r.side>0?16:0)|(r.endSide>0?32:0)|(r.partnerReel?64:0):0));
    d.setUint16(o,s.epoch??0,true);o+=2;
    d.setUint8(o++,Math.round((s.coat??0)*255));
    d.setUint8(o++,s.damage||0);d.setUint8(o++,Math.round((s.grace||0)*120));
    d.setUint8(o++,r?.body||0);
    if(!r)continue;
    d.setUint32(o,r.peer,true);o+=4;
    for(const key of ['x','z','rest','tension','haul']){d.setFloat64(o,r[key],true);o+=8;}
  }
  if(environment)new Uint8Array(d.buffer,o).set(environment);
  return d.buffer;
}

export function readTrailSnapshot(buffer,model){
  const d=new DataView(buffer);
  const count=d.getUint8(1);
  if(count<1||count>MAX_PLAYERS||buffer.byteLength>maxWorldPacket)throw Error('trail size');
  let o=snapshotSize(count);
  const frame=readSnapshot(buffer.slice(0,o),model);
  const own=d.getUint8(o++);
  if(own!==1&&own!==7)throw Error('trail model');
  frame.state.model=own;
  for(const key of ['frontSpin','rearSpin']){frame.state[key]=d.getFloat64(o,true);o+=8;}
  for(const s of [frame.state,...frame.others]){
    const f=d.getUint8(o++),kind=kinds[(f>>2)&3];
    s.lowRange=!!(f&1);s.assist=!!(f&2);s.epoch=d.getUint16(o,true);o+=2;
    s.coat=d.getUint8(o++)/255;
    s.damage=d.getUint8(o++);s.grace=d.getUint8(o++)/120;
    const body=d.getUint8(o++);
    if(s.damage>15||body>4||body&&kind!=='post')throw Error('trail condition');
    s.rope=null;
    if(!kind)continue;
    const peer=d.getUint32(o,true);o+=4;
    const r=s.rope={kind,peer,side:f&16?1:-1,endSide:peer?(f&32?1:-1):0,partnerReel:!!(f&64)};
    if(body){r.body=body;r.kind=body>2?'stone':'log'}
    for(const key of ['x','z','rest','tension','haul']){r[key]=d.getFloat64(o,true);o+=8;}
  }
  if(o!==buffer.byteLength)frame.environment=readEnvironment(buffer,o);
  return frame;
}
