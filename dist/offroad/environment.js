import {Ruts,bed,hardpan} from './ruts.js';
import {yard,createDebris,support,advanceDebris,contactDebris} from './debris.js';
import {stepTime} from '../handling.js';

const {abs,min,max,round}=Math;
export const weatherDuration=12;
const version=1,header=25,bodySize=10;
const props=createDebris();
export const maxEnvironment=header+props.length*bodySize+bed.limit*3;
export const byPeat=(x,z)=>abs(x-512)<180&&abs(z-887)<192;
export const byYard=(x,z,r=140)=>abs(x-yard.x)<r&&abs(z-yard.z)<r+15;
export function createEnvironment(zone=1){
  const ruts=new Ruts(),objects=createDebris();
  const live={
    ruts,objects,zone,authority:true,ticks:0,moisture:1,target:1,rainStart:0,changeId:0,changeAt:-Infinity,
    lastAccepted:-1,stamp:0,bodyActive:false,
    get changing(){return this.moisture!==this.target},
    reset(){
      ruts.clear();
      createDebris().forEach((b,i)=>Object.assign(objects[i],b));
      Object.assign(this,{ticks:0,moisture:1,target:1,rainStart:0,changeId:0,changeAt:-Infinity,
        lastAccepted:-1,bodyActive:false});
      this.stamp++;
    },
    weather(wet){
      if(!this.authority||this.changing||this.ticks-this.changeAt<18*120||Number(wet)===this.target)return false;
      this.target=Number(wet);this.changeAt=this.ticks;this.changeId=(this.changeId+1)&65535;
      return true;
    },
    begin(active,dt=stepTime){
      if(!this.authority)return;
      this.ticks++;
      const amount=min(1,(this.ticks-this.changeAt)/(120*weatherDuration));
      this.moisture=this.target?amount:1-amount;
      if(this.zone!==1)return;
      if(active||this.bodyActive)advanceDebris(objects,dt,active);
      this.bodyActive=active;
    },
    contact(s,wheels,loads,dt,write){
      if(this.zone!==1)return 0;
      if(write&&this.authority&&byPeat(s.x,s.z))for(let i=0;i<4;i++){
        ruts.impress(wheels[i],loads[i],i<2?s.frontSpin:s.rearSpin,s.speed,this.moisture,dt);
      }
      return contactDebris(objects,s,wheels,dt,write&&this.authority);
    },
    sample(x,z,g){
      g.cut=0;g.firm=false;g.support=0;
      if(this.zone!==1)return g;
      if(x>=508&&x<=516&&z>=866&&z<910){
        g.cut=ruts.depth(x,z);g.firm=hardpan(z);g.y-=g.cut;
      }
      if(byYard(x,z,6)){
        for(const b of objects)g.support=max(g.support,support(b,x,z));
        g.y+=g.support;
      }
      return g;
    },
    apply(frame){
      if(!frame||this.authority||frame.zone!==this.zone||frame.ticks<this.lastAccepted)return false;
      const {ticks,changeId,moisture,target,changeAt,items,soil}=frame;
      if(this.lastAccepted>=0&&ticks===this.lastAccepted&&changeId===this.changeId&&soil.mode!==2)return false;
      if(soil.mode===1&&soil.base!==ruts.revision)throw Error('Missing ground revision');
      if(soil.mode)ruts.apply(soil);
      if(items.length)items.forEach((v,i)=>Object.assign(objects[i],v));
      Object.assign(this,{ticks,changeId,moisture,target,changeAt,lastAccepted:ticks});
      this.stamp++;
      return true;
    }
  };
  return live;
}

// Optional extension after the standard forest frame. Resume, relocation and
// return from outside the area all get a fresh keyframe. The cursor belongs
// to the connection, so one slow player cannot stall everyone else's deltas.
export function encodeEnvironment(e,cursor,s){
  const soil=e.ruts.packet(cursor,e.zone===1&&byPeat(s.x,s.z),s.epoch??0);
  const items=e.zone===1&&byYard(s.x,s.z,210)?e.objects:[];
  const d=new DataView(new ArrayBuffer(header+items.length*bodySize+soil.keys.length*3));
  d.setUint8(0,version);d.setUint8(1,e.zone);d.setUint32(2,e.ticks,true);
  d.setUint16(6,e.changeId,true);d.setUint16(8,round(e.moisture*65535),true);
  d.setUint8(10,(e.target?1:0)|(soil.mode<<1)|(items.length?8:0));
  d.setUint16(11,min(65535,e.ticks-e.changeAt),true);
  d.setUint16(13,e.zone===1?bed.id:0,true);
  d.setUint32(15,soil.base,true);d.setUint32(19,soil.revision,true);
  d.setUint16(23,soil.keys.length,true);
  let o=header;
  for(const b of items){
    d.setUint8(o++,b.id);d.setUint8(o++,+b.awake);
    for(const n of [(b.x-yard.x)*1000,(b.z-yard.z)*1000,b.yaw*5000,b.roll*5000]){
      d.setInt16(o,round(n),true);o+=2;
    }
  }
  for(const k of soil.keys){d.setUint16(o,k,true);o+=2;d.setUint8(o++,e.ruts.data[k])}
  return new Uint8Array(d.buffer);
}
export function readEnvironment(buffer,offset){
  const d=new DataView(buffer,offset);
  if(d.byteLength<header||d.byteLength>maxEnvironment||d.getUint8(0)!==version)throw Error('Environment version');
  const zone=d.getUint8(1),ticks=d.getUint32(2,true),flags=d.getUint8(10);
  const changeId=d.getUint16(6,true),moisture=d.getUint16(8,true)/65535,target=flags&1;
  const changeAt=ticks-d.getUint16(11,true),mode=(flags>>1)&3;
  const base=d.getUint32(15,true),revision=d.getUint32(19,true),count=d.getUint16(23,true);
  const size=flags&8?props.length:0;
  if((zone!==1&&zone!==2)||flags>15||mode>2||base>revision||count>(mode===2?bed.limit:mode===1?512:0)||
    (zone!==1&&(mode||size))||d.getUint16(13,true)!==(zone===1?bed.id:0)||
    header+size*bodySize+3*count!==d.byteLength)throw Error('Environment size');
  const keys=new Uint16Array(count),values=new Uint8Array(count),items=[];
  let o=header;
  for(let i=0;i<size;i++){
    const id=d.getUint8(o++),awake=!!d.getUint8(o++);
    const x=yard.x+d.getInt16(o,true)*.001,z=yard.z+d.getInt16(o+2,true)*.001;
    const yaw=d.getInt16(o+4,true)/5000,roll=d.getInt16(o+6,true)/5000;
    o+=8;
    if(id!==props[i].id||abs(x-yard.x)>5||abs(z-yard.z)>15)throw Error('World object');
    items.push({id,x,z,yaw,roll,awake});
  }
  for(let i=0;i<count;i++){
    keys[i]=d.getUint16(o,true);o+=2;values[i]=d.getUint8(o++);
    if(keys[i]>=bed.width*bed.height||values[i]>140)throw Error('Invalid peat patch');
  }
  return {zone,ticks,changeId,moisture,target,changeAt,items,soil:{mode,base,revision,keys,values}};
}
