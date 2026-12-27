// Standalone load check. Always spawns an ephemeral loopback practice server.
import {setTimeout as delay} from 'node:timers/promises';
import {once} from 'node:events';
import {strict as assert} from 'node:assert';
import {MAX_PLAYERS,SNAP,TICK} from '../../dist/net/protocol.js';
import {stops} from '../../dist/offroad/sections.js';
import {server} from './lab.mjs';
import {expedition} from './trail-lab.mjs';

const oldStops=process.argv.includes('--reference'),logging=process.argv.includes('--timber');
const lab=await server(),cars=[];
const round=n=>+n.toFixed(2);
try{
  for(let i=0;i<MAX_PLAYERS;i++){
    const car=await expedition(lab,i%2?7:1,Math.floor(i*(oldStops?10:stops.length)/MAX_PLAYERS));
    cars.push(car);
  }
  await delay(800);
  const baseline=await lab.stats();
  let bytes=0,frames=0,patches=0,changedCells=0,objectsMoving=0,revision=0,biggest=0;
  const awake=new Set();
  for(const car of cars){
    car.input={...car.input,forward:1,brake:false,right:0};
    car.frames=car.travel=0;
    let prev=car.frame.state;
    car.ws.on('message',(data,binary)=>{
      if(!binary||new DataView(data).getUint8(0)!==SNAP)return;
      const current=car.frame.state;
      bytes+=data.byteLength;frames++;car.frames++;
      biggest=Math.max(biggest,data.byteLength);
      const e=car.frame.environment;
      if(e){
        if(e.soil.mode){patches++;changedCells+=e.soil.keys.length}
        revision=Math.max(revision,e.soil.revision);
        if(e.items.some(b=>b.awake))objectsMoving++;
        for(const b of e.items)if(b.awake)awake.add(b.id);
      }
      car.travel+=Math.hypot(current.x-prev.x,current.z-prev.z);
      prev=current;
    });
  }
  for(let n=0;n<40;n++){
    for(const [i,car] of cars.entries()){
      if(logging&&i===MAX_PLAYERS-1){car.input.right=0;car.input.forward=1;continue}
      car.input.right=.32*Math.sin((n+i)*.37);
      car.input.forward=(n+(i%2)*2)%20<15?1:-1;
    }
    await delay(250);
  }
  const {ticks,cpu,rss,players,skipped,now}=await lab.stats();
  const elapsed=(now-baseline.now)/1000;
  ticks.sort((a,b)=>a-b);
  const quantile=q=>round(ticks[Math.ceil(ticks.length*q)-1]);
  const used=cpu.user+cpu.system-baseline.cpu.user-baseline.cpu.system;
  const result={
    scenario:logging?"straight-through-timber":oldStops?"original-stops":"all-stops",patches,changedCells,revision,objectsMoving,awake:[...awake],biggest,players,seconds:round(elapsed),p50Ms:quantile(.5),p95Ms:quantile(.95),p99Ms:quantile(.99),maxMs:quantile(1),
    tickBudgetMs:round(TICK),skipped:skipped-baseline.skipped,serverCorePercent:round(used/elapsed/10000),
    serverRssMiB:round(rss/1048576),snapshotsHz:round(frames/players/elapsed),
    downloadKBpsPerCar:round(bytes/players/elapsed/1000),
    minimumTravelMetres:round(Math.min(...cars.map(c=>c.travel)))
  };
  console.log(JSON.stringify(result,null,2));
  assert.equal(players,MAX_PLAYERS);
  assert(revision>0&&patches>0);if(!oldStops)assert(objectsMoving>0);if(logging)assert(awake.size>=2);
  assert.ok(cars.every(c=>c.frames>elapsed*17&&c.travel>1&&c.frame.connected===players));
}finally{
  for(const car of cars)car.ws.terminate();
  if(lab.child.exitCode===null&&!lab.child.signalCode){
    const closed=once(lab.child,'exit');
    lab.child.kill();await closed;
  }
}
