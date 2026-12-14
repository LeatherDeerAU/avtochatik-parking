// 20 poses per second. Angles and wheel phases stay unwrapped in motion.js.
// Include the exact finish even if the last interval is shorter than six ticks.
const stride=6, fields=11;

export function recorder(){
  const data=[];
  return {
    sample({state:s,ticks,done}){
      if(ticks%stride&&!done)return;
      data.push(s.x,s.z,s.yaw,s.steering,s.ax,s.ay,s.brake,...s.spins);
    },
    bytes(){
      const view=new DataView(new ArrayBuffer(data.length*4));
      data.forEach((v,i)=>view.setFloat32(i*4,v,true));
      return new Uint8Array(view.buffer);
    }
  };
}

export function playback(bytes,ticks,model){
  const count=Math.ceil(ticks/stride);
  if(!Number.isInteger(ticks)||ticks<=0||bytes.byteLength!==(count+1)*fields*4)throw Error('replay size');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const state={model,spins:[0,0,0,0]};
  return tick=>{
    const time=Math.min(ticks,Math.max(0,tick));
    const i=Math.min(count-1,Math.floor(time/stride));
    const fraction=(time-i*stride)/Math.min(stride,ticks-i*stride);
    function mix(k){
      const offset=(i*fields+k)*4;
      const a=view.getFloat32(offset,true);
      return a+(view.getFloat32(offset+fields*4,true)-a)*fraction;
    }
    state.x=mix(0);state.z=mix(1);state.yaw=mix(2);state.steering=mix(3);
    state.ax=mix(4);state.ay=mix(5);state.brake=mix(6);
    for(let w=0;w<4;w++)state.spins[w]=mix(w+7);
    return state;
  };
}
