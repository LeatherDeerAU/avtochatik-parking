import {Room} from '../../server/room.ts';
import {track,spawns} from '../../server/campus.mjs';
import {Client} from '../../dist/net/client.js';
import {readSnapshot,readCommand,snapshot,TICK,quantize} from '../../dist/net/protocol.js';
import {courses,previewInput,progress,crosses} from '../../dist/courses.js';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

import {channel} from './channel.mjs';

const snapHz=Number(process.argv[3]||20);
const seed=Number(process.argv[4]||0);
const allLinks=process.argv.includes('--all-links');
function test(players,rtt,jitter,loss){
  const route=courses[0],room=new Room(track,spawns);
  const all=Array.from({length:players},(_,i)=>room.join(String(i),i%7));
  const owner=all[0];
  const channels=all.map((p,i)=>channel(seed+735+i,rtt,jitter,loss));
  let remote,remotePeak=0,largeSteps=0;
  Object.assign(owner.state,route.at(0,-1.3));
  const up=channel(152+seed*players,rtt,jitter,loss),down=channel(207+seed*players,rtt,jitter,loss);
  const clockOrigin=17731;
  let time=0,gate=0,dist=0,snapshotPhase=0,err=[],peak=0,gaps=0,starved=0,travel=0,prev;
  const client=new Client(track,packet=>up.add(time,()=>{
    try{owner.enqueue(readCommand(new DataView(packet)));}
    catch(e){console.error({players,rtt,jitter,loss,time,ack:owner.ack,received:owner.received,depth:client.depth,rate:client.rate});throw e;}
  }));
  function publish(){
    const buf=snapshot(owner,all,room.tick,time+clockOrigin,0);
    down.add(time,arrival=>{
      client.receive(readSnapshot(buf,0),arrival);
      if(time>1000)err.push(client.error);
    });
  }
  publish();
  let elapsed=0, nextFrame=0, lateMs=0, observed=0;
  const pattern=[17,16,16,33,12,16,21,17,14,16,43,11,18,24,16,65];
  let f=0;
  for(let n=1;n<=120*15;n++){
    time=n*TICK/4;
    up.pump(time);
    down.pump(time);
    if(allLinks)for(const c of channels)c.pump(time);
    if(n%120===1){
      const sent=time;
      up.add(time,at=>down.add(at,now=>client.timeline.clock(sent,at+clockOrigin,now)));
    }
    const s=client.state;
    if(s&&time>=nextFrame){
      const dt=elapsed?time-elapsed:0;
      elapsed=time;
      nextFrame+=pattern[f++%pattern.length];
      if(nextFrame<time)nextFrame=time;
      const input=previewInput(route,dist,s,s.yaw,s.speed);
      const before={x:s.x,z:s.z};
      const view=client.step(dt,input);
      if(prev)travel+=Math.hypot(view.x-prev.x,view.z-prev.z);
      prev=view;
      const other=client.timeline.sample(time)[0];
      if(remote&&other&&dt){
        const displacement=Math.hypot(other.x-remote.x,other.z-remote.z);
        remotePeak=Math.max(remotePeak,displacement);
        // Allow for 14% playback catch-up, turning and braking at an obstacle.
        const limit=.15+1.25*Math.max(Math.abs(remote.speed),Math.abs(other.speed))*dt/1000;
        if(displacement>limit)largeSteps++;
      }
      remote=other;
      if(time>1000){
        if(client.timeline.frozen)lateMs+=dt;
        observed+=dt;
      }
      if(gate<route.gates.length && crosses(route.gates[gate],before,s))gate++;
      dist=progress(route,gate,s);
      assert(Number.isFinite(view.x)&&client.pending.length<40);
    }
    if(n%4===0){
      const seq=n/4;
      for(let j=1;j<players;j++){
        const step=quantize({forward:Math.sin(seq*.04+j),right:Math.cos(seq*.071+j)});
        const emit=()=>all[j].enqueue({seq,steps:Array(4).fill(step)});
        if(allLinks)channels[j].add(time,emit);
        else emit();
      }
      room.step(time);
      if(owner.missed)starved++;
      if(owner.missed===1)gaps++;
      peak=Math.max(peak,owner.queue.length);
      snapshotPhase+=snapHz;
      if(snapshotPhase>=30){snapshotPhase-=30;publish();}
    }
  }
  err.sort((a,b)=>a-b);
  assert(travel>10);
  return {players,rtt,jitter,loss,seed,snapHz,allLinks,largeSteps,remotePeak:+remotePeak.toFixed(3),latePct:+(100*lateMs/observed).toFixed(2),gaps,starved,peak,travel:Math.round(travel),
    p95mm:Math.round(err[Math.floor(err.length*.95)]*1000),maxmm:Math.round(client.largest*1000),
    corrections:client.corrections,visible:client.noticeable,underruns:client.timeline.underruns};
}
const rows=[];
for(const players of [2,8,12,20])for(const rtt of [0,30,80,150,250])
  for(const jitter of [10,30,50])for(const loss of [1,3,5])rows.push(test(players,rtt,jitter,loss));
writeFileSync(process.argv[2]||'outputs/network/matrix.json',JSON.stringify(rows,null,2));
for(const rtt of [0,30,80,150,250]){
  const set=rows.filter(r=>r.rtt===rtt);
  const summary={rtt};
  for(const k of ['largeSteps','remotePeak','latePct','travel','gaps','starved','peak','p95mm','maxmm','corrections','visible','underruns']){
    const values=set.map(r=>r[k]);
    summary[k]=+(values.reduce((a,b)=>a+b)/set.length).toFixed(2)+'/'+Math.max(...values);
  }
  console.log(summary);
}
