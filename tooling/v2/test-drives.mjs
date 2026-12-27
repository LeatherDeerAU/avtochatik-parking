import {setupDriver} from './street-driver.mjs';
import {spec,pathFor} from './lane-paths.mjs';
import {createMotion,advance} from '../../dist/net/motion.js';
import {track,spawns} from '../../server/campus.mjs';
import {quantize} from '../../dist/net/protocol.js';
import {generateTraffic,trafficContact} from '../../dist/city/flow.js';
import {checkpoints} from '../../dist/directions.js';
import {writeFileSync,mkdirSync} from 'node:fs';
const dir=new URL('../../outputs/v2/runs/traffic-drives/',import.meta.url);
mkdirSync(dir,{recursive:true});
for(const [key,model,laps] of [['metal',2,1],['garage',0,1],['garden',0,3]]){
  const sim=generateTraffic(),r=pathFor(key);
  const road={blocked:(p,x)=>track.blocked(p,x)||trafficContact(sim.cars,p,x)};
  const options=spec(key,laps),drive=setupDriver(options);
  const s=createMotion(model,key==='garage'?spawns[0]:r.at(0,-1.3));
  const guided=checkpoints(r.points.map(q=>[q.x,q.z]),true);
  let guidedAt=-1,hit;
  while(!drive.done){
    if(drive.steps%4===0)sim.step([s],1/30);
    const input=quantize(drive(s,sim.cars,sim.time));
    if(advance(s,input,road)){hit=[s.x,s.z,drive.d,s.yaw];break}
    if(guidedAt<0&&guided.update(s))guidedAt=drive.steps;
  }
  writeFileSync(new URL(key+'.json',dir),JSON.stringify({rows:drive.rows,reports:drive.reports,s,traffic:sim.stats(),signals:options.signals,hit,guidedAt}));
  console.log(key,drive.failed?'failed':hit||'ok',drive.steps/120,drive.d,'m',guided.index,guided.count,'guidedAt',guidedAt,'signals',options.signals,drive.reports.at(-1),drive.rows.slice(-2));
  if(drive.failed||hit||guidedAt<0)process.exitCode=1;
}
