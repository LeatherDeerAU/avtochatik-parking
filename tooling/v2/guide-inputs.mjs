import {courses,crosses,progress,previewInput} from '../../dist/courses.js';
import {quantize} from '../../dist/net/protocol.js';
import {createMotion,advance} from '../../dist/net/motion.js';
import {track} from '../../server/campus.mjs';
import {createGround,nearest,clamp} from '../../dist/offroad/ground.js';
import {createEnvironment} from '../../dist/offroad/environment.js';
import {attempt,selectStop,trailTrack} from '../../dist/offroad/simulation.js';
import {trophyLine} from '../../dist/offroad/trophy.js';
import {line} from '../../dist/directions.js';
import assert from 'node:assert/strict';

export function raceInputs(id,model,offset=-1.3,pace=1){
  const t=courses.find(t=>t.id===id);
  const s=createMotion(model,t.at(0,offset)),words=[];
  let i=0,d=0;
  while(i<t.gates.length&&words.length<24000){
    const pre={x:s.x,z:s.z};
    const command=quantize(previewInput(t,d,s,s.yaw,s.speed/pace));
    words.push([command.forward,command.right,+command.brake]);
    assert(!advance(s,command,track));
    if(crosses(t.gates[i],pre,s))i++;
    d=progress(t,i,s);
  }
  assert.equal(i,t.gates.length);
  for(let n=0;n<45;n++)words.push(words.at(-1));
  return words;
}
export function fordInputs(){
  const live=createEnvironment(),ground=Object.assign(createGround(),{live});
  const terrain=trailTrack(ground,true,live),s=createMotion(7,selectStop(9).point);
  const road=line(trophyLine),trial=attempt(),words=[];
  while(words.length<4500){
    const near=nearest(trophyLine,s.x,s.z),p=road.at(near.along+4+.15*s.speed);
    const diff=Math.atan2(p.x-s.x,p.z-s.z)-s.yaw;
    const turn=-clamp(Math.atan2(Math.sin(diff),Math.cos(diff))*1.67,-1,1);
    const command=quantize({right:turn,forward:Math.abs(turn)>.43&&s.speed>3.1?.17:1,lowRange:true,fourHigh:true});
    live.begin(false);assert(!advance(s,command,terrain));
    words.push([command.forward,command.right,+command.brake]);
    if(trial.update(s,1/120)?.id==='ford'){words.push([0,0,1]);return words;}
  }
  throw Error('Ford unreachable');
}
