import test from 'node:test';
import assert from 'node:assert/strict';
import {Expedition} from '../server/expedition.ts';
import {advance,createMotion} from '../dist/net/motion.js';
import {targets,attach,reach} from '../dist/offroad/recovery.js';
import {trailTrack,trailGrid,selectStop,attempt} from '../dist/offroad/simulation.js';
import {trailSnapshot,maxTrailPacket,readTrailSnapshot} from '../dist/offroad/wire.js';
import {command,quantize,readCommand,MAX_PLAYERS} from '../dist/net/protocol.js';
import {sections,stops,gateX,fordLine,depthLimit,peatLevel,pool,waterDepth} from '../dist/offroad/sections.js';
import {dropAhead,classify} from '../dist/offroad/scout.js';
import {clamp} from '../dist/offroad/ground.js';
import {undercarriage} from '../dist/offroad/drive.js';

const room=new Expedition(),ground=room.track.ground;
const full={forward:1,right:0,fourHigh:true,lowRange:true},idle={...full,forward:0};
const held={...idle,brake:true};
test('all marked stops have clear room for a pair, spit has twenty seats',()=>{
  for(let i=0;i<stops.length;i++){
    const grid=trailGrid(ground,selectStop(i));
    assert(grid.length>=(i===1||i>=7?MAX_PLAYERS:2));
    if(i>=7){
      const trial=sections[i-7];
      assert.equal(grid[1].yaw,Math.PI);
      assert.equal(grid[1].x,trial.x);
      assert(grid[1].z>trial.start+5);
      for(const q of grid)assert(Math.abs(q.x-trial.x)>5||q.z>trial.markers[0]||q.z<trial.end-12);
      for(const model of [1,7]){
        const car=createMotion(model,grid[1]);
        for(let n=0;n<600&&car.z>trial.markers[0]-.1;n++)assert(!advance(car,full,room.track));
        assert(car.z<trial.markers[0]&&Math.abs(car.x-trial.x)<1.4);
      }
    }
    for(const p of grid){
      assert(!ground.blocked(p.x,p.z,p.yaw));
      assert(!ground.blocked(p.x,p.z,p.yaw,true));
      for(const q of grid)if(p!==q)assert(Math.hypot(p.x-q.x,p.z-q.z)>5);
    }
  }
  for(const s of sections)for(let i=1;i<s.path.length;i++){
    const [x,z]=s.path[i-1],[u,v]=s.path[i],d=Math.hypot(u-x,v-z);
    for(let n=0;n<d;n+=.25)assert.equal(ground.blocked(x+(u-x)*n/d,z+(v-z)*n/d,Math.atan2(u-x,v-z)),'');
  }
});
test('sand bar and rain pit use the contact surface, including every bank',()=>{
  const {x,z,halfWidth:w,halfLength:h}=pool;
  for(let n=-100;n<=100;n++)for(const d of [-1,1]){
    for(const [a,b] of [[x+d*w,z+n*h/100],[x+n*w/100,z+d*h]]){
      const g=ground.sample(a,b);
      assert(g.y>peatLevel);assert.equal(waterDepth(a,b,g,true),0);
    }
  }
  const peat=ground.sample(x,z);
  assert(waterDepth(x,z,peat,true)>.08);assert.equal(waterDepth(x,z,peat,false),0);
  assert.equal(classify(x,z,peat,true),'danger');
  assert.notEqual(classify(x,z,peat,false),'danger');
  const ford=sections.find(s=>s.id==='ford');
  for(const z of ford.markers.slice(1,-1)){
    const x=gateX(ford,z);
    const g=ground.sample(x,z),deep=ground.sample(x+2.2,z);
    assert.equal(classify(x,z,g,true),'water');
    assert.equal(classify(x+2.2,z,deep,false),'danger');
    assert(waterDepth(x,z,g,true)<depthLimit&&waterDepth(x+2.2,z,deep,true)>depthLimit);
  }
});
test('a move, a reverse crossing or skipping a gate cannot finish a trial',()=>{
  const a=attempt(),p={x:512,z:902};
  a.update(p,0);p.z=883;a.update(p,.1);assert(!a.status);
  for(;p.z<902;p.z++)a.update(p,.1);
  assert(!a.status);
  for(;p.z>846;p.z--){p.x=p.z<=884&&p.z>=882?514.25:512;assert(!a.update(p,.1));}
  assert(!a.status);
});
for(const model of [1,7]){
  const name=model===7?'H58A':'JB74';
  test(name+' scout predicts the drop, both steering and stopping follow the bathymetry',()=>{
    for(const steer of [false,true]){
      const s=createMotion(model,selectStop(9).point),run=attempt();
      s.coat=1;
      assert.deepEqual(dropAhead(ground,s),{metres:14,side:'справа'});
      assert.equal(dropAhead(ground,s,6),null,'No warning at the start gate');
      assert.equal(dropAhead(ground,{...s,z:1485}).side,'слева');
      assert.equal(dropAhead({sample(x,z,g){g.y=-.7;}},s,6).side,'');
      let result,hit,dev=0;
      for(let n=0;n<3600&&!result&&!hit;n++){
        const r=4+.15*s.speed,d=Math.atan2(fordLine(s.z-r)-s.x,-r)-s.yaw;
        const delta=Math.atan2(Math.sin(d),Math.cos(d));
        hit=advance(s,{...full,right:steer?-clamp(delta*1.67,-1,1):0},room.track);
        dev=Math.max(dev,Math.abs(s.x-fordLine(s.z)));
        result=run.update(s,1/120);
      }
      if(steer){
        assert(!hit);assert.equal(result?.id,'ford');
        assert(!result.winched&&result.elapsed<15&&result.elapsed>9);
        assert(dev<.28);assert(s.coat<.1);
      }else{
        assert.equal(hit,'Глубокая вода');assert(!result);
        assert(s.z>1495&&s.z<1496&&s.speed===0);
        const stuck=s.z;
        for(let i=0;i<1200;i++)assert(!advance(s,{...full,forward:-1},room.track));
        assert(s.z>stuck+13&&s.z>sections[2].start);
        assert(ground.sample(s.x,s.z).y>0);
      }
    }
  });
  test(name+' a consenting, immobilised driver can be reached from another route',()=>{
    const lab=new Expedition();
    const car=lab.arrive('car',model,7),helper=lab.arrive('helper',model===1?7:1,2);
    const meet={trail:'meet',peer:car.id,x:0,z:0};
    for(let n=0;n<1000;n++)advance(car.state,full,lab.track);
    const anchorAt=helper.state.z;
    assert(lab.action(helper,meet));assert.equal(helper.state.z,anchorAt);
    lab.action(car,{trail:'assist',allow:true});
    helper.enqueue(readCommand(new DataView(command(1,Array(4).fill({...full,lowRange:false}))),true));
    assert(!lab.action(helper,meet));
    assert.equal(helper.ack,1);assert.equal(helper.queue.length,0);
    lab.step(1);
    assert(helper.state.lowRange);assert(helper.state.z>898&&helper.state.z<905);
    assert(!helper.state.rope&&!car.state.rope);
    assert(!lab.action(helper,{trail:'hook',id:'v:'+car.id}));
    assert.equal(car.state.rope.peer,helper.id);
    assert(lab.action(helper,meet));
    lab.action(car,{trail:'detach'});
    assert(lab.action(helper,meet));assert.equal(helper.state.rope,null);
  });
  test(name+' bog, dry bypass, winch recovery and whole rock trial without teleporting',()=>{
    for(const [id,wet] of [[7,false],[7,true],[8,true]]){
      const car=createMotion(model,selectStop(id).point),run=attempt(),track=trailTrack(ground,wet);
      let result,twist=0,pull=0;
      for(let i=0;i<3600&&!result;i++){
        if(id===7&&wet&&i===940){
          assert.equal(car.speed,0);assert(car.rearSpin>.6);
          assert(ground.sample(car.x,car.z).peat>.95);
          const choice=targets(ground,car)[0];
          assert.equal(choice.id,'p:1');
          car.rope=attach(choice);
        }
        const prev={...car};
        assert(!advance(car,{...full,reel:true},track));
        assert(Math.hypot(car.x-prev.x,car.z-prev.z)<.09);
        const c=undercarriage(ground,car.x,car.z,car.yaw,undefined,model===7);
        twist=Math.max(twist,Math.abs(c.crossF-c.crossR));pull=Math.max(pull,car.rope?.tension??0);
        result=run.update(car,1/120);
      }
      assert.equal(result?.id,sections[id-7].id);
      assert.equal(result.winched,wet&&id===7);
      if(id===8)assert(twist>.35);
      if(id===7&&wet)assert(pull>.6);
    }
  });
  test(name+' winches a fixed pine, brake holds, line breaks on overreach',()=>{
    const s=createMotion(model,selectStop(2).point);
    const tree=targets(ground,s).find(c=>c.kind==='tree'&&c.side===1);
    assert(tree&&tree.length<reach);
    s.rope=attach(tree);
    const x=s.x,z=s.z;
    for(let i=0;i<144;i++)advance(s,{...held,reel:true},room.track);
    assert(s.rope.tension>.7);assert.equal(x,s.x);assert.equal(z,s.z);
    for(let i=0;i<90;i++)advance(s,{...idle,reel:true},room.track);
    assert(Math.hypot(x-s.x,z-s.z)>.3);
    s.rope.x+=100;
    advance(s,idle,room.track);assert.equal(s.rope,null);
  });
}
test('lossless winch replay in a full room; wire blocks reject wrong mode and truncation',()=>{
  const crew=Array.from({length:MAX_PLAYERS},(_,i)=>room.arrive('car'+i,i%2?7:1));
  assert(crew.every(Boolean));
  const packet=command(1,Array(4).fill({...full,reel:true}));
  assert.throws(()=>readCommand(new DataView(packet)));
  const block=readCommand(new DataView(packet),true).steps;
  for(const p of crew){
    p.state.rope=attach(targets(ground,p.state)[0]);
    for(const step of block)advance(p.state,step,room.track);
  }
  const owner=crew[3],buf=trailSnapshot(owner,crew,1,1,1);
  assert.equal(buf.byteLength,maxTrailPacket);
  assert.throws(()=>readTrailSnapshot(buf.slice(0,-1),owner.state.model));
  const f=readTrailSnapshot(buf,owner.state.model);
  assert.equal(f.others.length,19);
  assert.deepEqual(f.state.rope,owner.state.rope);
  for(let i=0;i<144;i++){
    const input=i<80?{...idle,reel:true}:full;
    advance(f.state,input,room.track);
    advance(owner.state,input,room.track);
  }
  for(const k of ['x','z','yaw','steering','speed','spins','frontSpin','rearSpin','rope'])assert.deepEqual(f.state[k],owner.state[k]);
  for(let i=0;i<MAX_PLAYERS;i++)room.leave('car'+i,0,true);
});
test('mutual rescue needs consent, respects a braked anchor and disconnects on relocation or exit',()=>{
  const a=room.arrive('a',7,7),b=room.arrive('b',1,7);
  const completed=[];
  room.onRescue=(driver,helper)=>completed.push([driver.id,helper.id]);
  let seq=0;
  function tick(left,right){
    seq++;
    for(const [p,v] of [[a,left],[b,right]])p.enqueue(readCommand(new DataView(command(seq,Array(4).fill(quantize(v)))),true));
    room.step(seq*1000/30);
  }
  for(let i=0;i<240;i++)tick(full,held);
  assert.equal(a.state.speed,0);
  const x=b.state.x,z=b.state.z;
  const hook={trail:'hook',id:'v:'+b.id};
  assert(room.action(a,hook));assert(!a.state.rope);
  assert(!room.action(b,{trail:'assist',allow:true}));
  assert(room.action(a,{trail:'hook',id:'p:7',x:512,z:889}));
  assert(!room.action(a,hook));
  assert.equal(b.state.rope.peer,a.id);
  for(let i=0;i<225;i++)tick(idle,{...held,reel:true});
  assert(a.state.z>897);
  assert.deepEqual(completed,[[a.id,b.id]]);
  assert.equal(b.state.x,x);assert.equal(b.state.z,z);
  room.action(a,{trail:'jump',stop:7});
  assert(!a.state.rope&&!b.state.rope);
  room.action(b,{trail:'assist',allow:true});assert(!room.action(a,hook));
  room.leave('b',0);
  assert(!a.state.rope&&!b.state.rope&&!b.state.assist);
  assert.equal(completed.length,1);
});
