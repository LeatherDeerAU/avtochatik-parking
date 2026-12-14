import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {period,openDaily,raceTasks,DriveTasks} from '../../server/daily.ts';
import {spawns,dailyBay,track,speedGrid} from '../../server/campus.mjs';
import {carDescriptions} from '../../dist/vehicles.js';
import {tasks,parked} from '../../dist/net/tasks.js';
import {createMotion,advance} from '../../dist/net/motion.js';
import {createTrial,stepTrial} from '../../dist/net/trial.js';
import {trialLab} from './trial-lab.mjs';

const day=86400000,reset=Date.UTC(2026,11,14,6);
test('tasks remain complete across days, restarts and sprint rollovers',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE passes(id INTEGER PRIMARY KEY,name TEXT,until INTEGER);
    INSERT INTO passes VALUES(1,'One',9999999999999),(2,'Two',9999999999999),(3,'Expired',1);`);
  const daily=openDaily(db),all=tasks.map(t=>t.id);
  assert.equal(period(reset-1).ends,reset);
  assert.equal(period(reset).ends,reset+14*day);
  assert.deepEqual(daily.earn(1,all,reset),all);
  assert.deepEqual(daily.earn(1,all,reset+day-1),[]);
  assert.deepEqual(daily.earn(3,all,reset),[]);
  daily.earn(2,all,reset);
  const reopened=openDaily(db);
  assert.deepEqual(reopened.report(1,reset).rows.map(r=>r.points),[17,17]);
  assert.deepEqual(new Set(reopened.report(1,reset+day).done),new Set(all));
  assert.deepEqual(reopened.earn(1,['deploy','deploy'],reset+day),[]);
  assert.deepEqual(reopened.report(1,reset+day).rows[0],{mine:true,name:'One',points:17,sprintPoints:17});
  assert.deepEqual(reopened.earn(1,all,reset+14*day),[]);
  assert.deepEqual(reopened.report(1,reset+14*day).rows[0],{mine:true,name:'One',points:17,sprintPoints:0});
  assert.deepEqual(new Set(reopened.completed(1)),new Set(all));
  db.exec('DELETE FROM passes WHERE id=1');
  assert.equal(db.prepare('SELECT count(*) n FROM awards WHERE driver=1').get().n,0);
  db.close();
});

test('old daily credits stay intact and count as one completed task',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE passes(id INTEGER PRIMARY KEY,name TEXT,until INTEGER);
    INSERT INTO passes VALUES(1,'One',9999999999999);
    CREATE TABLE awards(driver INTEGER,day INTEGER,task TEXT,sp INTEGER,PRIMARY KEY(driver,day,task));
    INSERT INTO awards VALUES(1,100,'brick',2),(1,200,'brick',2);`);
  const daily=openDaily(db);
  assert.deepEqual(daily.completed(1),['brick']);
  assert.deepEqual(daily.earn(1,['brick','deploy','deploy'],reset),['deploy']);
  assert.equal(daily.report(1,reset).rows[0].points,9);
  assert.equal(daily.report(1,reset).rows[0].sprintPoints,5);
  db.close();
});

test('parking at both orientations, all models, no overhang, reset on motion and 60 consecutive steps',()=>{
  const d=new DriveTasks();
  for(const [model,car] of carDescriptions.entries()){
    const s=createMotion(model,dailyBay);
    assert(parked(s,car,dailyBay));
    s.yaw+=Math.PI;
    assert(parked(s,car,dailyBay));
    assert(!parked({...s,x:s.x+1.6},car,dailyBay));
    assert(!parked({...s,z:s.z+2.6},car,dailyBay));
    assert(!parked({...s,lateral:1/3.6},car,dailyBay));
    assert(!parked(createMotion(model,spawns[0]),car,dailyBay));
  }
  const car=createMotion(0,dailyBay);
  for(let n=0;n<59;n++)assert.equal(d.step(car,dailyBay),undefined);
  d.step({...car,speed:.28},dailyBay);
  for(let n=0;n<59;n++)assert.equal(d.step(car,dailyBay),undefined);
  assert.equal(d.step(car,dailyBay),'parking');
  d.credited.add('parking');
  assert(!d.step(car,dailyBay));
  const resumed=new DriveTasks(['parking','brick']);
  for(let i=0;i<100;i++)assert(!resumed.step(car,dailyBay));
  assert(!resumed.step({...car,model:1,speed:30},dailyBay));
  assert.equal(resumed.held,0);
});

test('speed goal requires a Jimny, true forward speed and is reachable before braking',()=>{
  const d=new DriveTasks(),s=createMotion(1,speedGrid[0]);
  for(const [model,speed] of [[0,30],[1,-28],[1,27.77]])assert(!d.step({...s,model,speed},dailyBay));
  for(const start of speedGrid){
    const s=createMotion(1,start);
    let earned;
    for(let n=0;n<2400;n++){
      const contact=advance(s,{forward:earned?0:1,right:0,brake:!!earned},track);
      assert(!contact);
      earned??=d.step(s,dailyBay);
      if(earned&&s.speed===0)break;
    }
    assert.equal(earned,'brick');
    assert.equal(s.speed,0);
  }
});

test('timed tasks require finish, strict ghost win, inclusive deadline and a collision-free ring',()=>{
  const run=createTrial('ferrum',0);
  assert.deepEqual(raceTasks(run,4400),[]);
  run.done=true;run.ticks=4200;
  assert.deepEqual(raceTasks(run,4201),['standup','owner']);
  run.ticks++;
  assert.deepEqual(raceTasks(run,4201),[]);
  const ring=createTrial('benois',0);
  assert.deepEqual(raceTasks({...ring,done:true}),['deploy']);
  for(let i=0;i<2000&&!ring.collided;i++)stepTrial(ring,{forward:1,right:0},track);
  assert(ring.collided);
  assert.deepEqual(raceTasks({...ring,done:true}),[]);
});

test('daily API requires a pass and ignores client supplied rewards',async t=>{
  const lab=await trialLab();
  t.after(()=>lab.child.kill());
  await lab.post('daily',null,{},403);
  const me=await lab.post('claim',null,{code:lab.host,name:'Тест'});
  const data=await lab.post('daily',me,{done:['brick'],sp:1000,day:1});
  assert.deepEqual(data.rows,[]);
  assert.deepEqual(data.done,[]);
  assert.deepEqual(data.targets,[]);
});
