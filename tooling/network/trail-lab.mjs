import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {VERSION,command,PING,BLOCK,TICK} from '../../dist/net/protocol.js';
import {readTrailSnapshot} from '../../dist/offroad/wire.js';
import {until} from './group-lab.mjs';

export const parked={forward:0,right:0,fourHigh:true,lowRange:true,brake:true};
export async function expedition(lab,model,stop=7,user,expected=0,token=randomBytes(16).toString('hex')){
  const ws=new WebSocket(lab.url,user?{headers:{origin:lab.origin,cookie:user.cookie}}:{});
  ws.binaryType='arraybuffer';
  const car={ws,model,token,input:parked,act(trail,msg={}){ws.send(JSON.stringify({trail,...msg}));}};
  ws.on('message',(data,binary)=>{
    if(!binary)Object.assign(car,JSON.parse(data.toString()));
    else if(new DataView(data).getUint8(0)!==PING){
      car.frame=readTrailSnapshot(data,model);
      // A periodic snapshot can arrive before until() polls again. Retain
      // the actual welcome frame, even when the soil hasn't changed since.
      car.firstFrame??=car.frame;
    }
  });
  await once(ws,'open');
  ws.send(JSON.stringify({v:VERSION,driver:user?.id,model,launch:'shapki',stop,token}));
  if(expected)return (await once(ws,'close'))[0];
  let seq=0,previous=performance.now();
  // Pace against a monotonic clock to avoid a backlog in longer field tests.
  const timer=setInterval(()=>{
    if(ws.readyState!==1||!car.input)return;
    const now=performance.now();
    while(now-previous>=TICK){
      previous+=TICK;
      ws.send(command(++seq,Array(BLOCK).fill(car.input)));
    }
  },10);
  ws.on('close',()=>clearInterval(timer));
  await until(()=>car.frame);
  return car;
}
