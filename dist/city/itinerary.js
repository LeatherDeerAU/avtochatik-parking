import {lanes} from './lanes.js';

export function connected(keys){
  const out=[];
  for(const id of keys){
    const points=lanes.edges[id];
    if(out.length&&out.at(-1).slice(0,2).join()!==points[0].join())throw Error('Missing intersection '+id);
    for(const [x,z] of points.slice(out.length?1:0))out.push([x,z,16]);
  }
  return out;
}
export function circuit(name){
  const path=connected(lanes[name]).slice(0,-1);
  // Start and finish on a straight, away from a junction.
  const j=path.findIndex(([x,z])=>z===117.59);
  return [...path.slice(j),...path.slice(0,j),path[j]];
}
const start=[18.215247890885948,1.8654360689536986];
export const garageLoop=[
  start,[16.65,-3.18,5],[3.7,.75,6],[-13.96,-3.83,10],[-9.29,-17.25,8],[-6.22,-30.05,9],
  [-3.86,-66.95,8],[42.53,-64.66,18],[82,-64,12],[133.88,-63.38,8],[130.55,-98.67,11],
  [147.41,-101.21,6],[196.51,-109.43,12],[210,-108.6,6],[228.56,-110.91,8],[242.61,-111.79,11],
  [255.09,-19.09,15],[263.29,36.26,9],
  ...connected([516787407,764505979,31370013,70418447,605291336,362911259,362911255,362911256,839400926,172323234,242614490]),[-222.0,52.4,14],[-213.87,24.98,12],
  [-211.73,.61,9],[-205.78,-77.94,15],[-181,-76,10],[-141,-76,6],[-134,-68,6],[-85,-68,12],
  [-3.04,-66.72,8],[-4.73,-54.79,4],[-5.09,-42.88,5],[-6.22,-30.05,6],[-9.29,-17.25,6],[-13.96,-3.83,10],[3.7,.75,6],
  [16.61,-3.2,6],start
];
