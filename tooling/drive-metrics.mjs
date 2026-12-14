// Feed the production fixed-step equations. No nitro, flat straight, full
// pedal, warm drivetrain at each brake entry. Distances include pedal ramp.
import {profiles,stepTime as dt,resetMotion,stepMotion} from '../dist/handling.js';
const gas={forward:1,right:0},lift={forward:0,right:0};
const foot={forward:-1,right:0},hard={...lift,brake:true};
const round=x=>Number(x.toFixed(2));
function straight(p){
  const s={};resetMotion(s);
  const mark={};
  let jerk=0,prior=0;
  for(let i=1;i<=25/dt;i++){
    const v=s.speed;
    stepMotion(s,p,gas);
    const acc=(s.speed-v)/dt;
    if(i>120)jerk=Math.max(jerk,Math.abs(acc-prior)/dt);
    prior=acc;
    for(const n of [10,30,50,80,100])if(s.speed*3.6>=n&&!mark[n])mark[n]={...s,speed:n/3.6,t:i*dt};
    if(mark[100])break;
  }
  const brake=(n,cmd)=>{
    const state={...mark[n]};
    let dist=0;
    for(let i=0;i<8/dt&&state.speed>0;i++){
      const v=state.speed;
      stepMotion(state,p,cmd);
      dist+=.5*(v+state.speed)*dt;
    }
    if(state.speed!==0)throw Error('Failed to stop');
    return round(dist);
  };
  const pulse={...mark[50]};
  for(let i=0;i<12;i++)stepMotion(pulse,p,foot);
  for(let i=0;i<12;i++)stepMotion(pulse,p,lift);
  const coast={...mark[50]};
  let increase=0;
  for(let i=0;i<120;i++){
    stepMotion(coast,p,lift);
    increase=Math.max(increase,coast.speed*3.6-50);
  }
  return {t10:round(mark[10].t),t30:round(mark[30].t),t50:round(mark[50].t),t100:round(mark[100].t),
    rolling:round(mark[100].t-mark[50].t),peakJerk:round(jerk),liftGain:round(increase),coast:round(coast.speed*3.6),
    tapLoss:round(50-pulse.speed*3.6),S50:brake(50,foot),Space50:brake(50,hard),Space100:brake(100,hard)};
}
const data=Object.fromEntries(Object.entries(profiles).map(([name,p])=>[name,straight(p)]));
if(process.argv.includes('--json'))console.log(JSON.stringify(data,null,2));
else console.table(data);
