import {strict as assert} from 'node:assert';
import {writeFileSync,mkdirSync} from 'node:fs';
import {createGround} from '../../dist/offroad/ground.js';
import {createEnvironment} from '../../dist/offroad/environment.js';
import {trailTrack,selectStop} from '../../dist/offroad/simulation.js';
import {createMotion,advance} from '../../dist/net/motion.js';
import {tyre} from '../../dist/offroad/drive.js';

const live=createEnvironment(),ground=Object.assign(createGround(),{live});
const track=trailTrack(ground,true,live);
const input={forward:1,right:0,fourHigh:true,lowRange:true};
function pass(model,writes){
  const s=createMotion(model,selectStop(7).point),rows=[];
  live.authority=writes;
  for(let i=0;i<1200;i++){
    live.begin(false);advance(s,input,track);
    if(i%12===11)rows.push({at:(i+1)/120,x:s.x,z:s.z,speed:s.speed,rearSpin:s.rearSpin,coat:s.coat});
  }
  return rows;
}
function sample(x,z){
  const g=ground.sample(x,z);
  return {x,z,depth:g.cut,height:g.y,firm:g.firm,...tyre(g,true)};
}
const locations=[[511.3,897],[511.3,887],[511.3,884]];
const before=locations.map(([x,z])=>sample(x,z)),baseline=pass(7,false);
const jimny=pass(1,true),after=locations.map(([x,z])=>sample(x,z)),repeated=pass(7,false);
assert(after[0].friction>before[0].friction);
assert(after[1].friction<before[1].friction);
assert(baseline[39].speed>repeated[39].speed&&baseline[39].rearSpin<repeated[39].rearSpin);
assert(repeated[19].z<baseline[19].z);
console.table([...before,...after]);
console.table([baseline[19],repeated[19],baseline[39],repeated[39],baseline.at(-1),repeated.at(-1)]);
const out='outputs/v2/runs/'+(process.argv[2]||'woods');
mkdirSync(out,{recursive:true});
writeFileSync(out+'/soil.json',JSON.stringify({input,contact:'sampled metres, radians, seconds',before,after,baseline,jimny,repeated,cells:live.ruts.live.size},null,2));
