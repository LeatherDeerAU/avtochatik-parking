import {shapki} from '../assets/shapki.js';
import {gateX,sections} from './sections.js';
import {paths,nearest} from './ground.js';

const byKey=id=>sections.find(s=>s.id===id);
export const stages=['ford','peat','ridge'].map(byKey);
export const gateCount=stages.reduce((n,s)=>n+s.markers.length,0);
const [ford,peat,ridge]=stages;
const start=s=>[s.x,s.start],end=s=>[s.x,s.end];
const same=([x,z],[u,v])=>x===u&&z===v;
const part=(line,from,to)=>{
  const a=line.findIndex(p=>same(p,from)),b=line.findIndex(p=>same(p,to));
  if(a<0||b<a)throw Error('Missing Shapki trail junction');
  return line.slice(a,b+1);
};
const quarryRoad=shapki.track.find(p=>same(p.at(-1),ford.path.at(-1))&&same(p[0],[548,986]));
const east=quarryRoad.slice().reverse();
// Keep the real road beside quarry 5. Only the marked sections, and the
// adapted links on the northern route, have game-specific geometry.
export const itinerary=[
  {game:true,p:[start(ford),...ford.path.slice(ford.path.findIndex(([,z])=>z<ford.start))]},
  {game:false,p:east},
  {game:true,p:part(paths[2],east.at(-1),peat.path[0])},
  {game:true,p:peat.path},
  {game:true,p:part(paths[2],peat.path.at(-1),ridge.path[0])},
  {game:true,p:[...ridge.path.slice(0,ridge.path.findIndex(([,z])=>z<ridge.end)),end(ridge)]}
];
export const trophyLine=itinerary.flatMap(({p},i)=>p.slice(i?1:0));
export const lengthMetres=Math.round(nearest(trophyLine,...end(ridge)).along);
const starts=stages.map(s=>nearest(trophyLine,...start(s)).along);
export function legInfo(pose,index){
  const stage=stages[index];
  if(!stage)return '';
  const near=nearest(trophyLine,pose.x,pose.z);
  const [x,z]=start(stage),direct=Math.hypot(pose.x-x,pose.z-z);
  const back=near.along>starts[index]+12;
  const remaining=back||near.distance>18?direct:Math.max(direct,starts[index]-near.along);
  return (back?'Назад · ':'')+stage.name+' · '+Math.round(remaining)+' м';
}
export function nextGate(leg,run){
  const stage=stages[leg];
  if(!stage)return;
  const z=stage.markers[stage===run?.section?run.gate:0];
  return {x:gateX(stage,z),z};
}

// Each leg must be a complete, validated five-gate pass. Exploring a forest
// shortcut between legs is fine. A teleport, car switch, reconnect or weather
// change starts a fresh attempt. No wall clock is used for saved times.
export function trophyRun(){
  let leg,elapsed,started,winched,last,gate;
  function reset(){
    leg=elapsed=gate=0;started=winched=false;last=null;
  }
  reset();
  function update(p,dt,active,done){
    if(last&&(p.model!==last.model||p.epoch!==last.epoch||
      Math.hypot(p.x-last.x,p.z-last.z)>3||dt>.35))reset();
    last={x:p.x,z:p.z,model:p.model,epoch:p.epoch};
    if(leg>=stages.length)return;
    const here=active?.section===stages[leg];
    if(!started&&here){started=true;elapsed=active.elapsed;}
    else if(started)elapsed+=dt;
    if(started&&p.rope?.tension>.05)winched=true;
    gate=here?active.gate:0;
    if(!started||done?.id!==stages[leg].id)return;
    winched ||= done.winched;
    leg++;gate=0;
    if(leg===stages.length)return {id:'trophy',elapsed,winched};
  }
  return {update,reset,get leg(){return leg;},get gates(){return leg*5+gate;},
    get elapsed(){return elapsed;},get started(){return started;},get finished(){return leg===stages.length;}};
}
