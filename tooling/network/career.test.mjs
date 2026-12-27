import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {openDaily} from '../../server/daily.ts';
import {openCareer,Impacts,ReverseParking} from '../../server/career.ts';
import {tasks} from '../../dist/net/tasks.js';
import {createTrial} from '../../dist/net/trial.js';
import {trialLab} from './trial-lab.mjs';
import {dailyBay,track,riverGrid,reverseGrid} from '../../server/campus.mjs';
import {carDescriptions} from '../../dist/vehicles.js';
import {vehicleHits} from '../../dist/footprint-collision.js';

const day=86400000,start=Date.UTC(2026,11,14,6),all=tasks.map(t=>t.id);
function setup(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE passes(id INTEGER PRIMARY KEY,name TEXT,until INTEGER);
    INSERT INTO passes VALUES(1,'One',9999999999999),(2,'Two',9999999999999),(3,'Three',9999999999999);`);
  return {db,daily:openDaily(db),career:openCareer(db)};
}
test('titles are private, cannot be forged via profile or chosen before unlocking',async t=>{
  const lab=await trialLab();
  t.after(()=>lab.child.kill());
  await lab.post('profile',null,{},403);
  const user=await lab.post('claim',null,{code:lab.host,name:'Тест'});
  await lab.post('profile',user,{title:'lead',owned:['lead']},400);
  const profile=await lab.post('profile',user,{title:null,points:1000,owned:['lead']});
  assert.equal(profile.current.points,0);
  assert.deepEqual(profile.owned,[]);
  assert.equal(profile.active,null);
  assert.equal(profile.last,null);
});
test('sprint settlement keeps joint leads and counts only newly completed tasks',()=>{
  const {db,daily,career}=setup();
  for(const id of [1,2])daily.earn(id,['standup','parking'],start);
  daily.earn(3,['brick'],start);
  career.settle(start+14*day-1);
  assert.equal(career.profile(1,start).last,null);
  for(const id of [1,2,3])daily.earn(id,all,start+14*day);
  career.settle(start+17*day);
  assert.equal(career.active(1),'lead');
  assert.equal(career.active(2),'lead');
  assert.equal(career.active(3),undefined);
  assert.equal(career.profile(3,start+17*day).last.rank,3);
  assert.equal(career.profile(1,start+17*day).last.points,5);
  assert.equal(career.profile(1,start+17*day).current.points,15);
  const reopened=openCareer(db);
  reopened.settle(start+60*day);
  assert.equal(reopened.profile(1,start+60*day).last.sprint,start+14*day);
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get().n,6);
  assert.equal(reopened.profile(3,start+60*day).last.rank,1);
  db.exec('DELETE FROM passes WHERE id=1');
  assert.deepEqual(reopened.profile(1,start+60*day).owned,[]);
  assert.equal(reopened.profile(1,start+60*day).last,null);
  db.close();
});

test('all five city tasks still grant burnout without a co-op driver',()=>{
  const {db,daily,career}=setup();
  daily.earn(1,['standup','parking','owner','brick','deploy'],start);
  assert.deepEqual(career.checkList(1),['burn']);
  assert.equal(daily.report(1,start).rows[0].points,17);
  daily.earn(2,['standup','parking','owner','brick','rescue'],start);
  assert.deepEqual(career.checkList(2),[]);
  db.close();
});

test('full checklist unlocks burnout once, including old awards, without a day streak',()=>{
  const {db,daily,career}=setup();
  for(const id of [1,2]){
    daily.earn(id,all.slice(1),start);
    assert.deepEqual(career.checkList(id),[]);
    daily.earn(id,['standup'],start+60*day);
  }
  const now=start+60*day;
  const run={...createTrial('ferrum',0),ticks:4000,done:true};
  assert.deepEqual(career.finish(1,run,now),['burn']);
  assert.deepEqual(career.unlock(1,career.checkList(1),now),[]);
  assert(career.select(1,null));
  const reopened=openCareer(db);
  assert.equal(reopened.active(1),undefined);
  assert.equal(reopened.active(2),'burn');
  assert.deepEqual(reopened.profile(2,now).owned,['burn']);
  db.close();
});

test('finish window is open, repeat uses previous full attempt for same driver, car and course',()=>{
  const {career,db}=setup();
  function finish(id,ticks,model=0,course='ferrum',done=true){
    return career.finish(id,{...createTrial(course,model),ticks,done},start);
  }
  assert.deepEqual(finish(1,4080),[]);
  assert.deepEqual(finish(1,4200),[]);
  assert.deepEqual(finish(1,4187),['call']);
  assert.deepEqual(finish(1,4187,1),[]);
  assert.deepEqual(finish(1,4187,0,'neva'),[]);
  assert.deepEqual(finish(2,4187),['call']);
  assert.deepEqual(finish(1,3000,0,'ferrum',false),[]);
  assert.deepEqual(finish(1,4199),['repeat']);
  assert.deepEqual(finish(1,4198),[]);
  assert.equal(career.active(1),'call');
  db.close();
});
test('five separate impacts within 60 seconds, wall pressure and timeout do not count',()=>{
  const impacts=new Impacts();
  for(let i=0;i<60;i++)assert(!impacts.hit(i*1000,.1));
  assert(!impacts.hit(60000,3));
  assert(!impacts.hit(60100,3));
  for(let i=1;i<=4;i++)assert(!impacts.hit(120000+1000*i,4));
  assert(impacts.hit(125000,4));
});
test('new grids fit every vehicle, water is solid, both embankment directions and re-entry are open',()=>{
  for(const car of carDescriptions)for(const p of [...riverGrid,...reverseGrid])
    assert(!vehicleHits(p,p.yaw,car,track.blocked));
  assert(track.blocked({x:-360,z:-200},.8));
  const path=[[-277,-448],[-247,-315],[-234,-257],[-225.6,-193],[-219,-136],[-221,-69],[-206,-69],[-135,-68],[-83,-68],[-4,-66]];
  for(let j=1;j<path.length;j++){
    const [x,z]=path[j-1],dx=path[j][0]-x,dz=path[j][1]-z;
    for(let i=0;i<=100;i++)for(const car of carDescriptions)
      assert(!vehicleHits({x:x+dx*i/100,z:z+dz*i/100},Math.atan2(dx,dz),car,track.blocked),j+' / '+i);
  }
});
test('reverse parking needs approach, alignment and two seconds even after daily credit',()=>{
  const check=new ReverseParking(),s={model:0,...dailyBay,lateral:0,speed:0};
  for(let i=0;i<65;i++)assert(!check.step(s,dailyBay));
  const approach={...s,x:s.x+3*Math.sin(s.yaw),z:s.z+3*Math.cos(s.yaw),speed:-1};
  check.step(approach,dailyBay);
  for(let i=0;i<65;i++)assert(!check.step({...s,yaw:s.yaw+.125},dailyBay));
  check.step({...s,speed:.5},dailyBay);
  for(let i=0;i<65;i++)assert(!check.step(s,dailyBay));
  check.step(approach,dailyBay);
  for(let i=0;i<59;i++)assert(!check.step(s,dailyBay));
  assert(check.step(s,dailyBay));
});
