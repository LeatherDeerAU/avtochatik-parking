import type {DatabaseSync} from 'node:sqlite';
import {period} from './daily.ts';
import {tasks,parked,deadlineSeconds} from '../dist/net/tasks.js';
import {carDescriptions} from '../dist/vehicles.js';
import type {Player} from './room.ts';
import type {createTrial} from '../dist/net/trial.js';

const day=86400000;
type Stats={driver:number,points:number,days:number,completed:number,rank:number};
type Review=Stats & {sprint:number};
export function openCareer(db:DatabaseSync){
  db.exec(`
    CREATE TABLE IF NOT EXISTS badges(
      driver INTEGER REFERENCES passes(id) ON DELETE CASCADE,
      badge TEXT NOT NULL, earned INTEGER NOT NULL, selected INTEGER NOT NULL,
      PRIMARY KEY(driver,badge));
    CREATE UNIQUE INDEX IF NOT EXISTS equipped ON badges(driver) WHERE selected=1;
    CREATE TABLE IF NOT EXISTS attempts(
      driver INTEGER REFERENCES passes(id) ON DELETE CASCADE,
      course TEXT NOT NULL, model INTEGER NOT NULL, ticks INTEGER NOT NULL,
      PRIMARY KEY(driver,course,model));
    CREATE TABLE IF NOT EXISTS reviews(
      driver INTEGER REFERENCES passes(id) ON DELETE CASCADE,
      sprint INTEGER NOT NULL, points INTEGER NOT NULL, days INTEGER NOT NULL,
      completed INTEGER NOT NULL, rank INTEGER NOT NULL, PRIMARY KEY(driver,sprint));
  `);
  const grant=db.prepare(`INSERT OR IGNORE INTO badges(driver,badge,earned,selected)
    VALUES(?,?,?,NOT EXISTS(SELECT 1 FROM badges WHERE driver=?))`);
  const equipped=db.prepare('SELECT badge FROM badges WHERE driver=? AND selected=1');
  const owned=db.prepare('SELECT badge FROM badges WHERE driver=? ORDER BY earned');
  const previous=db.prepare('SELECT ticks FROM attempts WHERE driver=? AND course=? AND model=?');
  const save=db.prepare('INSERT OR REPLACE INTO attempts VALUES(?,?,?,?)');
  const checklist=db.prepare('SELECT DISTINCT task FROM awards WHERE driver=?');
  const totals=db.prepare(`SELECT driver,SUM(sp) AS points,COUNT(DISTINCT day) AS days,
      COUNT(*) AS completed,RANK() OVER(ORDER BY SUM(sp) DESC) AS rank
    FROM awards WHERE day>=? AND day<? GROUP BY driver`);
  const archive=db.prepare('INSERT INTO reviews(driver,sprint,points,days,completed,rank) VALUES(?,?,?,?,?,?)');
  const latest=db.prepare('SELECT * FROM reviews WHERE driver=? ORDER BY sprint DESC LIMIT 1');

  function unlock(id:number,keys:string[],now:number){
    return keys.filter(key=>grant.run(id,key,now,id).changes>0);
  }
  function active(id:number){return equipped.get(id)?.badge as string|undefined;}
  function select(id:number,key:unknown){
    if(key!==null&&!owned.all(id).some(r=>r.badge===key))return false;
    db.prepare('UPDATE badges SET selected=0 WHERE driver=?').run(id);
    if(typeof key==='string')db.prepare('UPDATE badges SET selected=1 WHERE driver=? AND badge=?').run(id,key);
    return true;
  }
  function checkList(id:number){
    const done=new Set(checklist.all(id).map(r=>r.task));
    return tasks.every(task=>task.cooperative||done.has(task.id))?['burn']:[];
  }
  // Existing drivers may have finished the whole set across different days.
  for(const row of db.prepare(`SELECT DISTINCT driver FROM awards
    WHERE NOT EXISTS(SELECT 1 FROM badges b WHERE b.driver=awards.driver AND b.badge='burn')`).all()){
    const id=Number(row.driver);
    unlock(id,checkList(id),Date.now());
  }
  function finish(id:number,run:ReturnType<typeof createTrial>,now:number){
    if(!run.done)return [];
    const {route,state,ticks}=run;
    const keys=checkList(id);
    if(route.id==='ferrum'&&ticks>(deadlineSeconds-1)*120&&ticks<deadlineSeconds*120)keys.push('call');
    const before=previous.get(id,route.id,state.model);
    if(before&&Math.abs(Number(before.ticks)-ticks)<=12)keys.push('repeat');
    save.run(id,route.id,state.model,ticks);
    return unlock(id,keys,now);
  }
  // Close every missed sprint after downtime. Store ranks before a later
  // membership change can affect them. Caller wraps settlement in a transaction.
  function settle(now:number){
    const {sprint}=period(now);
    const pending=db.prepare(`SELECT DISTINCT day FROM awards WHERE day<? AND day>=
      COALESCE((SELECT MAX(sprint) FROM reviews)+?,0)`).all(sprint,14*day);
    const starts=new Set(pending.map(r=>period(Number(r.day)).sprint));
    for(const start of starts){
      const end=start+14*day;
      for(const row of totals.all(start,end) as Stats[]){
        archive.run(row.driver,start,row.points,row.days,row.completed,row.rank);
        if(row.rank===1)unlock(row.driver,['lead'],end);
      }
    }
  }
  function profile(id:number,now:number){
    const {sprint,ends}=period(now);
    const row=(totals.all(sprint,ends) as Stats[]).find(r=>r.driver===id);
    const current={sprint,points:row?.points??0,days:row?.days??0,completed:row?.completed??0,rank:row?.rank??null};
    const last=latest.get(id) as Review|undefined;
    return {owned:owned.all(id).map(r=>r.badge),active:active(id)??null,current,last:last??null};
  }
  return {active,select,finish,unlock,checkList,profile,settle};
}

export class Impacts {
  times:number[]=[];
  hit(now:number,speed:number){
    if(Math.abs(speed)<2||now-(this.times.at(-1)??-Infinity)<700)return false;
    this.times=this.times.filter(t=>now-t<=60000);
    this.times.push(now);
    return this.times.length===5;
  }
}

export class ReverseParking {
  reversing=false;
  held=0;
  reset(){this.reversing=false;this.held=0;}
  step(s:Player['state'],bay:{x:number,z:number,yaw:number}){
    const d=Math.hypot(s.x-bay.x,s.z-bay.z);
    if(d>5||s.speed>.1)this.reset();
    // Require a genuine approach from outside the bay, not a tap of S at rest.
    if(d>=2.5&&d<5&&s.speed<-.3&&
       (s.x-bay.x)*Math.sin(s.yaw)+(s.z-bay.z)*Math.cos(s.yaw)>2)this.reversing=true;
    const aligned=Math.abs(Math.sin(s.yaw-bay.yaw))<=Math.sin(Math.PI/30);
    this.held=this.reversing&&d<=.25&&aligned&&parked(s,carDescriptions[s.model],bay)?this.held+1:0;
    return this.held===60;
  }
}
