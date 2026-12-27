// Terrain and wire use exactly the same 1 mm integers. Only an authoritative
// simulation keeps fractional work. Consumers never need a write-back pass.
export const bed=Object.freeze({id:1,x:508,z:866,scale:8,width:64,height:352,limit:6144});
const {x:x0,z:z0,width:w,height:h,scale,limit}=bed;
const {floor,min,max,abs}=Math;
export const hardpan=z=>z>894.8||z<873.1;
export class Ruts{
  data=new Uint8Array(w*h);
  fraction=new Float32Array(w*h);
  dirty=new Set();
  live=new Set();
  history=[];
  revision=0;
  visual=0;
  clear(){
    this.data.fill(0);this.fraction.fill(0);this.live.clear();this.dirty.clear();
    this.history.length=0;this.revision=0;this.visual++;
  }
  depth(x,z){
    const u=(x-x0)*scale,v=(z-z0)*scale;
    if(u<0||u>=w-1||v<0||v>=h-1)return 0;
    const i=floor(u),j=floor(v),a=u-i,b=v-j,k=i+j*w,g=this.data;
    return .001*((g[k]*(1-a)+g[k+1]*a)*(1-b)+(g[k+w]*(1-a)+g[k+w+1]*a)*b);
  }
  // The compacted gravel apron holds a shallow track. Unconsolidated peat
  // shears away under spinning wheels and can sink 14 cm at most.
  impress(contact,load,slip,speed,wet,dt){
    const {x,z,bog,logs}=contact;
    if(x<x0+.45||x>x0+7.5||z<z0+.5||z>z0+43||load<.01||logs>.3||bog<.08)return;
    const work=min(8,abs(speed))*.38+min(5,abs(slip))*.95;
    if(work<.025)return;
    const u=(x-x0)*scale,v=(z-z0)*scale;
    const force=min(1.7,load*4)*(.16+.84*wet)*(.18+.82*bog)*min(3,work);
    const rate=min(125,force*68)*dt;
    const cx=floor(u),cz=floor(v);
    for(let j=cz-2;j<=cz+2;j++)for(let i=cx-2;i<=cx+2;i++){
      const radius=1-((u-i)**2+(v-j)**2)/3.96;
      if(radius<=0)continue;
      const k=i+j*w,cap=hardpan(z0+j/scale)?39:140;
      const n=this.data[k];
      if(n>=cap)continue;
      const addition=rate*radius*radius*(1-.66*n/cap);
      const total=this.fraction[k]+addition;
      this.fraction[k]=total-floor(total);
      if(total<1)continue;
      if(!n&&this.live.size>=limit){
        // Evict the oldest cell, explicitly propagating its zero replacement.
        const first=this.live.values().next().value;
        this.live.delete(first);this.data[first]=0;this.fraction[first]=0;this.dirty.add(first);
      }
      this.live.add(k);
      this.data[k]=min(cap,n+floor(total));this.dirty.add(k);this.visual++;
    }
  }
  flush(){
    if(!this.dirty.size)return;
    const revision=++this.revision;
    if(this.dirty.size>512)this.history.length=0;
    else this.history.push({revision,keys:[...this.dirty]});
    this.dirty.clear();
    if(this.history.length>32)this.history.shift();
  }
  packet(cursor,visible,epoch){
    this.flush();
    const previous=cursor.revision;
    const aged=!this.history.length||this.history[0].revision>previous+1;
    const full=visible&&(!cursor.visible||cursor.epoch!==epoch||previous!==this.revision&&aged);
    cursor.visible=visible;cursor.epoch=epoch;
    if(!visible)return {mode:0,base:0,revision:this.revision,keys:[]};
    cursor.revision=this.revision;
    if(!full&&previous===this.revision)return {mode:0,base:previous,revision:this.revision,keys:[]};
    if(!full){
      const keys=new Set();
      for(const row of this.history)if(row.revision>previous)for(const k of row.keys)keys.add(k);
      if(keys.size<=512)return {mode:1,base:previous,revision:this.revision,keys:[...keys]};
    }
    return {mode:2,base:0,revision:this.revision,keys:[...this.live]};
  }
  apply(packet){
    const {mode,base,revision,keys,values}=packet;
    if(!mode||revision<this.revision||mode===1&&(base!==this.revision||revision===base))return false;
    if(mode===2){this.data.fill(0);this.live.clear()}
    for(let i=0;i<keys.length;i++){
      const k=keys[i];
      this.data[k]=values[i];
      if(values[i])this.live.add(k);else this.live.delete(k);
    }
    this.revision=revision;this.visual++;
    return true;
  }
}
