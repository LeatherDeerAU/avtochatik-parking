import {server} from '../network/lab.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {command,STOP,VERSION,readSnapshot,quantize} from '../../dist/net/protocol.js';
import {course,previewInput,progress,crosses} from '../../dist/courses.js';
import {vehicleAt} from '../../dist/city/flow.js';
import {track,gardenGrid} from '../../server/campus.mjs';
import {createMotion,advance} from '../../dist/net/motion.js';
import {writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const name=process.argv[2]||'city-traffic',out=new URL('../../outputs/v2/runs/'+name+'/',import.meta.url);
mkdirSync(out,{recursive:true});
const p=gardenGrid[0],s=createMotion(0,p);
const path=course('exit','','',1,'',[[p.x,p.z],[234.95,403.27,5],[246.67,420.38,7],[235.64,427.93,6],[217.15,401.3]],true);
let n=0;const controls=[];
for(let i=0;i<1800;i++){
  const prev={...s},d=progress(path,n,s);
  const input=d>48?{...STOP}:previewInput(path,d,s,s.yaw,s.speed);
  if(s.speed>5)input.forward=0;
  const u=quantize(input);
  controls.push(u);assert(!advance(s,u,track));
  if(crosses(path.gates[n],prev,s))n++;
}
console.log('blocked here',s.x,s.z,s.yaw);
const round=x=>+x.toFixed(2);
for(const N of (process.argv.length>3?process.argv.slice(3).map(Number):[1,2,20])){
 const lab=await server(),bots=[],frames=[],same=new Map(),sample=[];
 let running=false,timer,bytes=0,pairs=0,ticks=0,trafficBytes=0,stopped=0,nearest=Infinity,mismatches=0;
 try{
  for(let i=0;i<N;i++){
    const ws=new WebSocket(lab.url,{headers:{origin:'http://127.0.0.1:'+lab.port}});
    ws.binaryType='arraybuffer';
    const b={ws,i,seq:0,model:i%8,steps:0};
    bots.push(b);
    ws.on('message',(data,binary)=>{
      if(running)bytes+=data.byteLength;
      if(binary){
        b.frame=readSnapshot(data,b.model);
        if(running)ticks++;
        return;
      }
      const msg=JSON.parse(data.toString());
      if(msg.id)b.id=msg.id;
      if(!msg.traffic||!running)return;
      trafficBytes+=data.byteLength;
      const [stamp,ms,rows]=msg.traffic;
      const states=same.get(stamp)??new Map();
      for(const row of rows){
        if(states.has(row[0])){
          pairs++;if(states.get(row[0])!==row.join())mismatches++;
        }
        states.set(row[0],row.join());
      }
      same.set(stamp,states);
      if(i!==0)return;
      const own=b.frame.state;
      const close=rows.map(([id,d,v,h])=>vehicleAt(id,d*.001,v*.01,h))
        .map(q=>[q.id,round(Math.hypot(q.x-own.x,q.z-own.z)),round(q.speed),round(q.x),round(q.z)]).sort((a,b)=>a[1]-b[1]);
      if(close.length&&ms>15500){
        nearest=Math.min(nearest,close[0][1]);
        if(close[0][1]<11&&close[0][2]<.1)stopped++;
      }
      frames.push([ms,round(own.x),round(own.z),round(own.speed),close,b.frame.ack,b.seq]);
    });
    await once(ws,'open');
    ws.send(JSON.stringify({v:VERSION,model:b.model,token:randomBytes(16).toString('hex'),launch:'garden'}));
    while(!b.frame)await once(ws,'message');
  }
  await delay(190);
  const from=await lab.stats();
  running=true;
  const baseTime=performance.now();
  timer=setInterval(()=>{
   while(bots[0].seq<=3+Math.floor((performance.now()-baseTime)*.03)&&bots[0].ws.readyState===1){
    for(const b of bots)if(b.ws.readyState===1){
      let step;
      if(!b.i)step=Array.from({length:4},()=>controls[b.steps++]??STOP);
      else{
        // Ease the other cars forward within their own bays, then hold.
        const go=b.seq>40&&b.seq<63;
        step=Array(4).fill(go?{forward:.65,right:0}:STOP);
      }
      b.ws.send(command(++b.seq,step));
    }
   }
  },8);
  for(let i=0;i<45;i++){
    await delay(1000);
    const q=bots[0].frame.state;
    sample.push([i,round(q.x),round(q.z),round(q.speed),stopped]);
    if(i%10===0)console.log(N,sample.at(-1),bots[0].frame.connected);
    if(stopped>=15&&i>33)break;
  }
  const metrics=await lab.stats();
  running=false;
  const {ticks:cpu,cpu:used,now,players,skipped,rss,traffic}=metrics;
  const elapsed=(now-from.now)*.001;
  cpu.sort((a,b)=>a-b);
  const q=t=>round(cpu[Math.ceil(cpu.length*t)-1]);
  const report={players,elapsed:round(elapsed),p50:q(.5),p95:q(.95),p99:q(.99),max:q(1),skipped:skipped-from.skipped,
    rss:round(rss/1048576),core:round((used.user+used.system-from.cpu.user-from.cpu.system)/elapsed/1e4),
    snapshotsHz:round(ticks/N/elapsed),trafficKBps:round(trafficBytes/1e3/N/elapsed),allKBps:round(bytes/1e3/N/elapsed),pairs,mismatches,stopped,nearest,traffic};
  writeFileSync(new URL(N+'.json',out),JSON.stringify({report,sample,frames,cpu}));
  console.log(report);
  assert.equal(players,N);assert.equal(mismatches,0);assert(N===1||pairs>=500);
  assert(stopped>5);assert(nearest>3.9);
 }finally{
  clearInterval(timer);for(const b of bots)b.ws.terminate();
  const closed=once(lab.child,'exit');lab.child.kill();await closed;
 }
}
