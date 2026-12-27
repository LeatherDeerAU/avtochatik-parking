import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createGround,regionFor,nearest} from '../../dist/offroad/ground.js';
import {selectStop} from '../../dist/offroad/simulation.js';
import {createEnvironment} from '../../dist/offroad/environment.js';
import {createMotion,advance} from '../../dist/net/motion.js';
import {quantize} from '../../dist/net/protocol.js';
// Re-load only the saved drive model for the control. Resolve every other
// dependency to the production file in this checkout, including recovery.
const baseline=process.env.WEIGHT_BASELINE==='1';
const driveURL=new URL('../../dist/offroad/drive.js',import.meta.url),trackURL=new URL('simulation.js',driveURL);
const driveCode=readFileSync(baseline?new URL('../../tooling/fixtures/baseline-weight/drive-snapshot.js',import.meta.url):driveURL,'utf8');
function link(code,base,drive){
  const text=code.replace(/from '(.+?)';/g,(_,name)=>"from '"+(name==='./drive.js'&&drive||new URL(name,base).href)+"';");
  return 'data:text/javascript;base64,'+Buffer.from(text).toString('base64');
}
const drive=baseline?link(driveCode,driveURL):driveURL.href;
const {articulate}=await import(drive);
const {trailTrack}=await import(baseline?link(readFileSync(trackURL,'utf8'),trackURL,drive):trackURL.href);

const name=process.argv[2]||'weight',out='outputs/v2/runs/'+name;
mkdirSync(out,{recursive:true});
const {paths}=regionFor();
const points={
  dirt:nearest(paths[1],541,887),peat:selectStop(7).point,asphalt:selectStop(0).point,
  ford:selectStop(9).point,hill:selectStop(4).point,
  bench:{x:0,z:0,yaw:0},dry:{x:0,z:0,yaw:0},slab:{x:0,z:0,yaw:0}
};
const data=[],round=n=>Math.round(n*1e4)/1e4;
for(const model of [7,1])for(const site of Object.keys(points))for(const range of ['4L','4H','2H']){
  if(!['bench','dirt','hill','slab'].includes(site)&&range!=='4L')continue;
  for(const action of ['start',...(['bench','dry','dirt','asphalt','slab'].includes(site)?['coast','steer','brake']:[])]){
    if(range!=='4L'&&action!=='start')continue;
    const point=points[site],live=createEnvironment(),g=Object.assign(createGround(),{live});
    if(['bench','dry','slab'].includes(site)){
      live.target=live.moisture=site==='dry'?0:1;
      g.sample=(x,z,o={})=>Object.assign(o,{x,z,y:1,bog:site==='slab'?0:.86,road:1,asphalt:+(site==='slab'),rock:0,water:0,peat:0,logs:0,sand:0,rut:1});
      g.blocked=()=>'';
    }
    const track=trailTrack(g,true,live),s=createMotion(model,point);
    const shell={rotation:{x:0,z:0}},mock={group:{position:s,rotation:{y:point.yaw}},modelParts:[shell],wheels:[-1,1,-1,1].map((x,i)=>({front:i<2,pivot:{userData:{},position:{x,y:.34},rotation:{z:0}}}))};
    const rig=articulate(mock,g,model===7);
    s.fourHigh=range!=='2H';s.lowRange=range==='4L';
    if(action!=='start')Object.assign(s,{speed:3,pedal:1,load:1});
    rig.pose(s,0);
    const steps=site==='peat'?1200:action==='start'?480:240,rows=[];
    let distance=0,stopped=null,firstMetre=null,maxSlip=0,maxRoll=0,maxPitch=0,hit='';
    let mud=0,firstSoft=null,firstBog=null;
    const trace=createHash('sha256');
    for(let i=0;i<steps;i++){
      const input=quantize({forward:+(action==='start'||action==='steer'),brake:action==='brake',right:action==='steer'&&i<54?.6:0,fourHigh:range!=='2H',lowRange:range==='4L'});
      live.begin(false);
      hit=advance(s,input,track);
      const time=(i+1)/120;
      mock.group.rotation.y=s.yaw;
      const c=rig.pose(s,1/120);
      mud+=c.wheels.reduce((v,w)=>v+w.bog,0)*.25;
      if(firstBog===null&&c.wheels.some(w=>w.bog>0))firstBog=round(time);
      if(firstSoft===null&&c.wheels.some(w=>w.bog>.15))firstSoft=round(time);
      trace.update(JSON.stringify([s.x,s.y,s.z,s.speed,s.ax,s.steering,s.yawRate,s.yaw,s.pedal,s.load,s.rpm,s.rearSpin,shell.rotation.x,shell.rotation.z]));
      distance+=s.speed/120;
      if(distance>=1&&firstMetre===null)firstMetre=round(time);
      if(action!=='start'&&s.speed<.01&&stopped===null)stopped=round(time);
      maxPitch=Math.max(maxPitch,Math.abs(shell.rotation.x+Math.atan(c.grade)));
      maxRoll=Math.max(maxRoll,Math.abs(shell.rotation.z-Math.atan(c.bank)));
      maxSlip=Math.max(maxSlip,s.rearSpin);
      if(i%6===5)rows.push([time,distance,s.x,s.z,s.speed,s.ax,s.steering,s.yawRate,s.yaw-point.yaw,s.pedal,s.load,s.rpm,s.rearSpin,s.y-c.y,shell.rotation.x,shell.rotation.z].map(round));
      if(hit)break;
    }
    const r={model,site,range,action,mud:round(mud/(rows.length*6)),metre:firstMetre,v1:rows[19]?.[4],m2:rows[39]?.[1],yaw250:rows[4]?.[7],pitch:round(maxPitch),roll:round(maxRoll),slip:round(maxSlip),distance:round(distance),stopped,hit};
    data.push({r,rows,point,cells:live.ruts.live.size,firstBog,firstSoft,trace:trace.digest('hex')});
  }
}
console.table(data.filter(a=>a.r.range==='4L'&&['start','coast','steer'].includes(a.r.action)&&a.r.site!=='dry').map(a=>a.r));
writeFileSync(out+'/weight.json',JSON.stringify({baseline,hash:createHash('sha256').update(driveCode).digest('hex'),
  columns:'seconds metres x z speed ax steering yawRate yaw pedal load rpm spin heave pitch roll'.split(' '),data},null,1));

