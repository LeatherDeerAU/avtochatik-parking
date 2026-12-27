import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateTraffic,vehicleAt,routes,trafficTimeline,trafficContact} from '../dist/city/flow.js';
import {colourAt} from '../dist/city/signals.js';
import {vehicleHits} from '../dist/footprint-collision.js';
import {carDescriptions} from '../dist/vehicles.js';
import {track} from '../server/campus.mjs';

test('traffic follows both bends and clears every static and moving vehicle in five minutes',()=>{
  const flow=generateTraffic(),turns=new Set(),travel=new Map();
  let min=Infinity,blocked=0,overlap=0;
  for(let i=0;i<9000;i++){
    flow.step([],1/30);
    assert.equal(flow.cars.length,12);
    for(const c of flow.cars){
      if(Math.abs(c.steering)>.08)turns.add(c.id);
      if(vehicleHits(c,c.yaw,carDescriptions[c.model],track.blocked))blocked++;
      travel.set(c.id,(travel.get(c.id)??0)+c.speed/30);
      for(const b of flow.cars)if(c.id<b.id){
        const d=Math.hypot(c.x-b.x,c.z-b.z);
        min=Math.min(min,d);
        if(d<6&&vehicleHits(c,c.yaw,carDescriptions[c.model],(p,r)=>trafficContact([b],p,r)))overlap++;
      }
    }
  }
  console.log({...flow.stats(),turning:turns.size,blocked,overlap,min,shortest:Math.min(...travel.values())});
  assert.equal(turns.size,12);assert(min>4.5);assert.equal(blocked+overlap,0);
  assert(flow.stats().stopped>=12);assert(Math.min(...travel.values())>1250);
});
test('two signal groups cannot show simultaneous green or amber',()=>{
  for(let n=0;n<640;n++)assert(!colourAt(0,n/10)||!colourAt(1,n/10));
});
test('first spawn clears a player, a queue stops behind an obstruction then restarts',()=>{
  const f=generateTraffic();f.step([],1/30);
  const player={...f.cars[0]};f.reset();f.step([player],1/30);
  assert(f.cars.every(c=>Math.hypot(c.x-player.x,c.z-player.z)>=82-.01));
  const lead=f.cars[0],wall=vehicleAt(lead.id,lead.d+21,0,1);
  let min=Infinity;
  for(let i=0;i<32*30;i++){
    f.step([wall],1/30);
    min=Math.min(min,Math.hypot(lead.x-wall.x,lead.z-wall.z));
  }
  assert(min>4.6&&min<9);assert.equal(lead.speed,0);assert(f.stats().blocked>0);
  for(let i=0;i<18*30;i++)f.step([],1/30);
  assert(Math.hypot(lead.x-wall.x,lead.z-wall.z)>18);
});
test('timeline follows the lane through a seam, ignores duplicates and clears on disconnect',()=>{
  const timeline=trafficTimeline(),D=routes[0].total;
  timeline.push([80,1180,[[0,Math.round((D-.5)*1000),1000,0]]]);
  timeline.push([180,1280,[[0,500,1000,0]]]);timeline.push([180,1280,[]]);
  const start=vehicleAt(0,0,10,0),mid=timeline.sample(130).cars[0];
  assert(Math.hypot(mid.x-start.x,mid.z-start.z)<.003);
  assert.equal(timeline.sample(280).cars.length,1);
  assert.deepEqual(timeline.sample(300),timeline.sample(1000));
  timeline.clear();assert.deepEqual(timeline.sample(1700).cars,[]);
  timeline.push([10,30,[[2,1520,0,1]]]);
  assert.equal(timeline.sample(10).cars[0].id,2);
});
