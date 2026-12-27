import {routes,stops,garageRoute} from '../../dist/city/flow.js';
export const garage=garageRoute();
export const pathFor=key=>key==='garage'?garage:routes[key==='metal'?1:0];
export function spec(key,laps=1,opts={}){
  const r=pathFor(key);
  const samples=r.samples.map((p,i)=>({...p,pace:r.pace[i]}));
  const signals=[];
  for(const [j,row] of stops.entries())for(const {d,axis} of row){
    const p=routes[j].at(d);
    const i=samples.findIndex(q=>Math.hypot(q.x-p.x,q.z-p.z)<1.02&&Math.cos(p.yaw-q.yaw)>.86);
    if(i>0&&!signals.some(([m])=>Math.abs(i-m)<7))signals.push([i,axis]);
  }
  return {samples,signals,laps,...opts};
}
