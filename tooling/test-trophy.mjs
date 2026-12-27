import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,createMotion} from '../dist/net/motion.js';
import {quantize} from '../dist/net/protocol.js';
import {targets,attach} from '../dist/offroad/recovery.js';
import {nearest,clamp,createGround} from '../dist/offroad/ground.js';
import {attempt,selectStop,trailTrack} from '../dist/offroad/simulation.js';
import {stages,trophyRun,trophyLine,lengthMetres,gateCount,itinerary} from '../dist/offroad/trophy.js';
import {createEnvironment} from '../dist/offroad/environment.js';
const ground=createGround();
const lengths=[0];
for(let i=1;i<trophyLine.length;i++){
  const [x,z]=trophyLine[i-1],[u,v]=trophyLine[i];
  lengths.push(lengths.at(-1)+Math.hypot(u-x,v-z));
}
test('all 15 gates are connected along the Shapki shore road with no jumps',()=>{
  assert.equal(gateCount,15);
  assert.equal(lengthMetres,1355);
  for(let i=1;i<itinerary.length;i++)assert.deepEqual(itinerary[i-1].p.at(-1),itinerary[i].p[0]);
  for(let i=1;i<trophyLine.length;i++){
    const [x,z]=trophyLine[i-1],[u,v]=trophyLine[i],d=lengths[i]-lengths[i-1];
    assert(d>0&&d<=52);
    for(let n=0;n<d;n+=.42)for(const mini of [false,true])
      assert.equal(ground.blocked(x+(u-x)*n/d,z+(v-z)*n/d,Math.atan2(u-x,v-z),mini),'');
  }
});

// A simple look-ahead driver. Only the pedals, steering, transfer case and
// winch are controlled. Positions come entirely from the 120 Hz integrator.
function pursuit(s){
  const p=nearest(trophyLine,s.x,s.z),t=p.along+4+.15*s.speed;
  let k=1;
  while(k<trophyLine.length-1&&lengths[k]<t)k++;
  const [x,z]=trophyLine[k-1],[u,v]=trophyLine[k],q=(t-lengths[k-1])/(lengths[k]-lengths[k-1]);
  const diff=Math.atan2(x+(u-x)*q-s.x,z+(v-z)*q-s.z)-s.yaw;
  const turn=-clamp(Math.atan2(Math.sin(diff),Math.cos(diff))*1.67,-1,1);
  return {p,turn};
}
for(const dynamic of [false,true])for(const model of [1,7])test((model===1?'JB74':'H58A')+' can drive the whole trophy on wet ground'+(dynamic?' with live ruts':''),()=>{
  const ground=createGround(),world=dynamic?createEnvironment():null;
  ground.live=world;
  const track=trailTrack(ground,true,world);
  const s=createMotion(model,selectStop(9).point);
  const section=attempt(),series=trophyRun(),history=[],observer=attempt(),replay=trophyRun();
  let stuck=0,winches=0,finish;
  for(let n=0;n<48000&&!series.finished;n++){
    const {p,turn}=pursuit(s);
    assert(p.distance<2.5);
    if(n>220&&Math.abs(s.speed)<.25&&!s.rope){
      if(++stuck===42){
        const c=targets(ground,s).find(t=>t.side===1);
        assert.equal(c?.id,'p:1');
        s.rope=attach(c);winches++;
      }
    }else stuck=0;
    const tight=Math.abs(turn)>.43&&s.speed>3.1;
    const input=quantize({forward:tight?.17:1,right:turn,fourHigh:true,lowRange:true,reel:!!s.rope});
    world?.begin(false);
    assert(!advance(s,input,track));
    const done=section.update(s,1/120);
    finish=series.update(s,1/120,section.status,done);
    if(done)history.push(done.id);
    // The browser receives server poses every 4 or 8 physics steps.
    if(n%12===3||n%12===11||finish){
      const step=n%12===11?8/120:4/120;
      const pass=observer.update(s,step);
      replay.update(s,step,observer.status,pass);
    }
  }
  if(dynamic)assert(world.ruts.live.size>250);
  console.log({model,dynamic,elapsed:finish?.elapsed,history,winches,cells:world?.ruts.live.size});
  assert.deepEqual(history,['ford','peat','ridge']);
  assert.equal(winches,1);
  assert(finish?.winched&&finish.id==='trophy'&&finish.elapsed>210&&finish.elapsed<295);
  assert.equal(series.gates,15);assert.equal(replay.gates,15);
  assert(Math.abs(replay.elapsed-series.elapsed)<.14);
});
test('switches, resets and missing stages cannot manufacture a trophy finish',()=>{
  const run=trophyRun(),p={x:476,z:1505,model:7,epoch:2},one={section:stages[0],gate:1,elapsed:0};
  run.update(p,.05,one);
  run.update(p,.05,null,{id:'ridge'});
  assert.equal(run.leg,0);
  run.update(p,.05,null,{id:'ford'});assert.equal(run.leg,1);
  run.update(p,.05,null,{id:'ridge'});assert.equal(run.leg,1);
  run.update({...p,epoch:3},.05,null);
  assert.equal(run.gates,0);
  run.update(p,.05,one);
  run.update({...p,z:840},.05,null,{id:'peat'});assert(!run.started);
  run.update(p,.05,one);
  run.update({...p,model:1},.05,null);assert(!run.started);
});
