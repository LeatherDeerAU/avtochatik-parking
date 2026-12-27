// Compare pedal response on the recorded approach, keeping the route and
// every fixed-step command unchanged. Runs a few short physics traces only.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createGround,regionFor,nearest} from '../../dist/offroad/ground.js';
import {createMotion} from '../../dist/net/motion.js';
import {selectStop,attempt} from '../../dist/offroad/simulation.js';
import {stepTrail} from '../../dist/offroad/drive.js';
const source=new URL('../../dist/offroad/drive.js',import.meta.url);
const version=readFileSync(new URL('../../tooling/fixtures/weight-r1/drive.js',import.meta.url),'utf8').replace(/from '(.+?)';/g,(_,s)=>"from '"+new URL(s,source).href+"';");
const commands=JSON.parse(readFileSync(new URL('inputs.json',import.meta.url))).ridge.commands;
const dir=new URL('../../outputs/v2/runs/'+(process.argv[2]||'weight-r2')+'/',import.meta.url);
mkdirSync(dir,{recursive:true});
const g=createGround(),dirt=nearest(regionFor().paths[1],541,887);
const log=[];
function simulate(step,kind,model=1){
  const ridge=kind.startsWith('ridge');
  const start=ridge?selectStop(8).point:dirt;
  const s=createMotion(model,start);
  s.lowRange=s.fourHigh=true;
  const run=attempt();
  let dist=0,first=null,stop=null,moving=0,done=false,inputs=0,pedals=0,hit,n=0;
  const rows=[];
  if(kind==='coast'){s.speed=3;s.pedal=s.load=1}
  for(let i=0;i<(ridge?2520:480);i++){
    const [forward,right,brake]=kind==='ridge'?commands[i]:
      kind==='ridge-hold'?[1,0,0]:kind==='ridge-steady'?[7/12,0,0]:kind==='ridge-taps'?[+(i%12<7),0,0]:kind==='coast'?[0,0,0]:[1,0,0];
    const x=s.x,z=s.z;
    hit=step(s,s,{forward,right,brake:!!brake},g,true,1/120);
    const trial=run.update(s,1/120);if(trial)done=trial;
    n++;dist+=Math.hypot(s.x-x,s.z-z);
    if(dist>=1&&first===null)first=n/120;
    if(s.speed<.02&&i>120&&stop===null)stop=n/120;
    if(s.speed>.3)moving++;
    if(i>145&&i<481){pedals+=s.pedal;inputs+=forward}
    if(i%30===29)rows.push([n,s.x,s.z,s.speed,s.pedal,s.ax,s.load,s.rearSpin,dist]);
    if(hit||done&&kind!=='ridge')break;
  }
  return {kind,model,dist,first,stop,moving:moving/n,ratio:inputs?pedals/inputs:null,finish:done?.elapsed,hit,rows};
}
const variants=[
  ['live',null],['asymmetric','(foot>s.pedal?.86:.08)'],
  ['even','(brake||input.handbrake?0:.86)'],
  ['medium','(brake||input.handbrake?0:.48)'],
  ['rise-only','(foot>s.pedal?.86:.40)'],
  ['inertia-only','0'],
  ['symmetric-no-plough','(brake||input.handbrake?0:.86)',true],
  ['mid-0.8','(brake||input.handbrake?0:.53)','(.80)'],
  ['mid-0.6','(brake||input.handbrake?0:.53)','(.6)'],
  ['mid-0.4','(brake||input.handbrake?0:.53)','(.4)'],
  ['mid-0.2','(brake||input.handbrake?0:.53)','(.2)'],
  ['mid-v2','(brake||input.handbrake?0:.53)','(v/(v+2.35))'],
  ['long-v2','(brake||input.handbrake?0:.86)','(v/(v+2.35))'],
  ['long-v3','(brake||input.handbrake?0:.86)','(v/(v+3.8))'],
  ['mid-accelerate','(brake||input.handbrake?0:.53)','(.23+.77*clamp((v-2)/2))'],
  ...[.18,.22,.26,.30,.34,.38].map(k=>['idle-'+k,'(brake||input.handbrake?0:.52)',null,k]),
  ['partial','(brake||input.handbrake?0:.08+.78*clamp((foot-s.pedal-.48)*2))']
];
for(const [id,coefficient,skip,idle] of variants){
  if(process.argv.length>3&&!process.argv.slice(3).includes(id))continue;
  const base=idle?version.replace('0:s.pedal*(lo?', '0:s.pedal*(1+(lo?'+idle+'*soft*(1-s.pedal):0))*(lo?'):version;
  const text=coefficient?base.replace('(foot>s.pedal?.86:.08)',coefficient).replace('resist+=plough*',skip===true?'resist+=0*plough*':skip?'resist+='+skip+'*plough*':'resist+=plough*'):null;
  const step=text?(await import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'))).stepTrail:stepTrail;
  const cases=['ridge','ridge-steady','ridge-taps','coast','dirt'];
  const results=cases.map(x=>simulate(step,x));
  log.push({id,coefficient,skip,results});
  console.log(id,...results.map(r=>[r.dist.toFixed(2),r.finish?.toFixed(2)??'-',r.ratio?.toFixed(2)??'-',r.first?.toFixed(2)??'-'].join('/')));
}
writeFileSync(new URL('ab.json',dir),JSON.stringify(log,null,1));
