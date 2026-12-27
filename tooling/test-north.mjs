import test from 'node:test';
import assert from 'node:assert/strict';
import {regionFor,createGround,nearest,clamp} from '../dist/offroad/ground.js';
import {trailTrack,trailGrid,selectStop} from '../dist/offroad/simulation.js';
import {createEnvironment,readEnvironment,encodeEnvironment} from '../dist/offroad/environment.js';
import {createMotion,advance} from '../dist/net/motion.js';
import {quantize} from '../dist/net/protocol.js';
import {overviewPoint,mapPick} from '../dist/offroad/navigation.js';
import {Expedition} from '../server/expedition.ts';
const area=regionFor(2),live=createEnvironment(2),g=Object.assign(createGround(2),{live});
const track=trailTrack(g,true,live);
test('North has six independent spawn grids, map picking, clear signs and connected OSM ways',()=>{
  assert.equal(area.map.lake.length,4);
  assert.deepEqual(area.map.routes.map(r=>r.filter(s=>s.game).length),[0,0,1]);
  for(const [i,[,x,z]] of area.stops.entries()){
    const p=overviewPoint(720,760,x,z,2);
    assert.deepEqual(mapPick(720,760,p.x,p.z,[],2),{stop:i});
    const grid=trailGrid(g,selectStop(i,1,2));
    assert(grid.length>=20);
    assert(grid.every(p=>!g.blocked(p.x,p.z,p.yaw)));
  }
  for(const [x,z,,,name] of area.signs){
    const d=Math.min(...area.paths.map(p=>nearest(p,x,z).distance));
    assert(d>3.7&&g.sample(x,z).y>.2,name+' '+d);
  }
  for(const path of area.paths)assert.deepEqual(path[0],path.at(-1));
});
test('Forest weather, ground and occupants belong to their own expedition',()=>{
  const north=new Expedition(2),south=new Expedition();
  const a=north.arrive('same',1,1),b=south.arrive('same',7,7);
  assert.notEqual(a,b);assert.equal(a.state.x,260);assert.equal(b.state.x,512);
  assert.throws(()=>north.arrive('bad',1,7));
  north.action(a,{trail:'weather',allow:false});north.step(1);
  assert.equal(south.world.target,1);assert.equal(north.world.target,0);
  north.action(a,{trail:'jump',stop:4,route:2});
  assert.equal(a.state.x,200);assert.equal(a.state.z,200);
  north.action(a,{trail:'recover'});assert.equal(a.state.z,200);
  const bytes=encodeEnvironment(north.world,{},b.state);
  const e=readEnvironment(bytes.buffer,0);
  assert.equal(e.zone,2);assert.equal(e.soil.mode,0);assert.equal(e.items.length,0);
  north.leave('same',1,true);assert.equal(north.world.target,1);assert.equal(south.players.size,1);
});
for(const [id,path] of area.paths.entries())for(const model of [1,7]){
  test('North wet circuit '+id+' / '+(model===7?'Mini':'Jimny')+' in 4L, no pose corrections',()=>{
    const [x,z]=path[0];
    const s=createMotion(model,{x,z,yaw:Math.atan2(path[1][0]-x,path[1][1]-z)});
    let k=1,travel=0,steps=0,still=0,maxError=0;
    const length=i=>Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
    while(k<path.length&&steps<130000){
      const [a,b]=path[k-1],[u,v]=path[k],d=length(k);
      const along=((s.x-a)*(u-a)+(s.z-b)*(v-b))/d;
      if(along>=d-.3||Math.hypot(u-s.x,v-s.z)<1.2){k++;continue;}
      let i=k,r=along+3.1+Math.abs(s.speed)*.13;
      while(r>length(i)&&i<path.length-1){r-=length(i);i++}
      const t=clamp(r/length(i)),[tx,tz]=path[i].map((n,j)=>n*t+path[i-1][j]*(1-t));
      const delta=Math.atan2(tx-s.x,tz-s.z)-s.yaw;
      const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
      const input=quantize({right:-clamp(turn*1.88,-1,1),forward:+(s.speed<3.7-1.6*clamp(Math.abs(turn)*1.6)),fourHigh:true,lowRange:true});
      live.begin(false);
      const hit=advance(s,input,track);
      if(steps%60===0)maxError=Math.max(maxError,nearest(path,s.x,s.z).distance);
      assert(!hit,'hit '+hit+' at '+s.x+', '+s.z);
      travel+=s.speed/120;steps++;
      still=s.speed<.14?still+1:0;
      assert(still<420,'stuck at '+s.x+', '+s.z);
    }
    assert.equal(k,path.length);
    assert(Math.hypot(s.x-x,s.z-z)<3);
    assert.equal(s.damage||0,0);
    console.log({id,model,travel,steps,maxError});
  });
}
