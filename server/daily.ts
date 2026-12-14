import type {DatabaseSync} from 'node:sqlite';
import {taskById,deadlineSeconds,holdSeconds,limitKmh,parked} from '../dist/net/tasks.js';
import {carDescriptions} from '../dist/vehicles.js';
import type {Player} from './room.ts';
import type {createTrial} from '../dist/net/trial.js';

const day=86400000,reset=6*3600000; // 09:00 MSK
const epoch=Date.UTC(2026,11,14,6);
export function period(now:number){
  const today=Math.floor((now-reset)/day)*day+reset;
  const sprint=epoch+Math.floor((today-epoch)/(14*day))*14*day;
  return {today,sprint,ends:sprint+14*day};
}
type Entry={name:string,mine:number,points:number,sprintPoints:number};
export function openDaily(db:DatabaseSync){
  db.exec(`CREATE TABLE IF NOT EXISTS awards(
    driver INTEGER NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
    day INTEGER NOT NULL, task TEXT NOT NULL, sp INTEGER NOT NULL,
    PRIMARY KEY(driver,day,task)
  );
  CREATE INDEX IF NOT EXISTS awards_day ON awards(day);
  CREATE INDEX IF NOT EXISTS awards_driver_task ON awards(driver,task);`);
  // Existing clubs can have several paid days for one task. Preserve every
  // historical payment, but check the full history atomically before an insert.
  const award=db.prepare(`INSERT INTO awards(driver,day,task,sp)
    SELECT id,?,?,? FROM passes WHERE id=? AND until>?
    AND NOT EXISTS (SELECT 1 FROM awards WHERE driver=passes.id AND task=?)`);
  const done=db.prepare('SELECT DISTINCT task FROM awards WHERE driver=?');
  const top=db.prepare(`SELECT name,driver=? AS mine,SUM(sp) AS points,
      SUM(CASE WHEN day>=? AND day<? THEN sp ELSE 0 END) AS sprintPoints
    FROM awards JOIN passes ON driver=passes.id
    GROUP BY driver ORDER BY points DESC, name`);
  function earn(id:number,ids:string[],now=Date.now()){
    const {today}=period(now);
    return ids.filter(key=>award.run(today,key,taskById[key].sp,id,now,key).changes>0);
  }
  function completed(id:number){
    return done.all(id).map(r=>String(r.task));
  }
  function report(id:number,now=Date.now()){
    const {sprint,ends}=period(now);
    const rows=(top.all(id,sprint,ends) as Entry[]).map(r=>({...r,mine:!!r.mine}));
    return {sprint,ends,rows,done:completed(id)};
  }
  return {earn,report,completed};
}

export function raceTasks(run:ReturnType<typeof createTrial>,target?:number){
  const keys:string[]=[];
  if(!run.done)return keys;
  if(run.route.id==='ferrum'&&run.ticks<=deadlineSeconds*120)keys.push('standup');
  if(run.route.id==='benois'&&!run.collided)keys.push('deploy');
  if(target&&run.ticks<target)keys.push('owner');
  if(run.fastJimny)keys.push('brick');
  return keys;
}

// Only the authoritative room loop advances the parking timer.
export class DriveTasks {
  held=0;
  credited:Set<string>;
  constructor(done:string[]=[]){this.credited=new Set(done);}
  step(s:Player['state'],bay:{x:number,z:number,yaw:number}){
    const car=carDescriptions[s.model];
    if(!this.credited.has('brick')&&car.profile==='jimny'&&s.speed*3.6>=limitKmh)return 'brick';
    if(!this.credited.has('parking')){
      this.held=parked(s,car,bay)?this.held+1:0;
      if(this.held>=holdSeconds*30)return 'parking';
    }
  }
}
