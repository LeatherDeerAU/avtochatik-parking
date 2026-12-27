import test from 'node:test';
import assert from 'node:assert/strict';
import {archive,nextTrip,trips,trip,chapters,sprintGap,otherGoal} from '../dist/route-book.js';
import {checkpoints,fromStop,line,bearing,parkingBay,parkingCue} from '../dist/directions.js';
import {regionFor,createGround,clamp} from '../dist/offroad/ground.js';
import {trailTrack,selectStop} from '../dist/offroad/simulation.js';
import {createEnvironment} from '../dist/offroad/environment.js';
import {createMotion,advance} from '../dist/net/motion.js';
import {quantize} from '../dist/net/protocol.js';
import {parked} from '../dist/net/tasks.js';
import {carDescriptions} from '../dist/vehicles.js';

test('First bay gives a way out after a sideways stop, overrun and early braking',()=>{
  const car=carDescriptions[0];
  for(const yaw of [0,.38,Math.PI,-Math.PI,4.7]){
    const bay=parkingBay({x:34,z:-12,yaw});
    const cue=(ahead,side,speed=0,turn=0)=>parkingCue({
      x:bay.x-ahead*Math.sin(yaw)+side*Math.cos(yaw),
      z:bay.z-ahead*Math.cos(yaw)-side*Math.sin(yaw),yaw:yaw+turn,speed,lateral:0
    },car,bay);
    assert.equal(cue(10.7,0),'drive');
    assert.equal(cue(.81,0,1.9),'brake');
    assert.equal(cue(1,0),'creep');
    assert.equal(cue(-1.3,0),'reverse');
    assert.equal(cue(-.8,0,-1.7),'brake');
    assert.equal(cue(0,0),'stay');
    assert.equal(cue(0,0,1.1),'brake');
    assert.equal(cue(.2,1.1),'align');
    assert.equal(cue(0,0,0,Math.PI/2),'align');
    assert.equal(cue(0,0,0,Math.PI),'stay');
  }
});
test('Route book is connected, two solo campaigns lead to every independent activity',()=>{
  const keys=trips.map(t=>t.key);
  assert.equal(new Set(keys).size,keys.length);assert.equal(keys.length,23);
  assert.deepEqual(new Set(chapters.flatMap(c=>c[2])),new Set(keys));
  const done={};
  while(nextTrip(done)){
    const t=nextTrip(done);
    assert(!done[t.key]);assert(t.title&&t.tips.length===2&&t.start&&carDescriptions[t.model]);
    done[t.key]=1;
  }
  assert.deepEqual(Object.keys(done),keys);
  assert.equal(keys.at(-1),'rescue');
  for(const [, ,ids] of chapters.slice(0,2)){
    assert.equal(new Set(ids).size,6);
    assert(ids.every(k=>!trip[k].pair));
  }
  assert.equal(new Set(chapters.slice(0,2).flatMap(c=>c[2])).size,12);
});
test('Import personal times without guessing clean driving, local times survive tabs and inaccessible storage',()=>{
  const db=new Map([['parking.race.v3.ferrum.swift','34.657'],['parking.race.v3.benois.jimny','71'],['shapki.2.peat.1.wet','15.5'],['shapki.2.peat.7.dry','14.75'],['shapki.2.ford.1.wet','-2'],['parking.journeys.1','{"unknown":2,"trophy":true}']]);
  const storage=()=>({getItem:id=>db.get(id),setItem:(k,v)=>db.set(k,v)});
  const a=archive(storage),b=archive(storage);
  assert.deepEqual({...a.completed},{ferrum:34.657,standup:34.657,benois:71,peat:14.75});
  a.record('ridge',13);b.record('ridge',15);b.record('ford',15.11);a.record('parking',12);
  for(const key of ['__proto__','bad','0'])a.record(key,1);
  a.record('garden',Infinity);a.record('trophy',0);
  assert.deepEqual({...archive(storage).completed},{...a.completed,ridge:13,ford:15.11,parking:12});
  assert.equal(a.completed.ridge,13);assert.equal(a.completed.garden,undefined);
  assert.equal(db.size,6);
  const local=archive(()=>{throw Error('Storage disabled')});
  local.record('parking',8);assert.equal(local.completed.parking,8);assert.equal(local.persistent,false);
});
test('An interrupted drive cannot complete an unvisited loop, and distances remain correct across its seam',()=>{
  const points=[[0,0],[0,40],[40,40],[40,0],[0,0]],start=[40,40];
  const path=fromStop(points,start),r=checkpoints(path);
  assert.deepEqual(path[0],start);assert.deepEqual(path.at(-1),start);
  assert.equal(r.left,160);assert.equal(r.count,10);
  const p={x:40,z:40,yaw:Math.PI};
  assert(Math.abs(bearing(p,r.target).turn)<1e-8);
  assert(!r.update(p));assert(!r.update({x:40,z:29}));assert.equal(r.index,1);
  assert(!r.update({x:0,z:0}));assert.equal(r.index,0);assert(!r.update(p));
  assert.equal(r.index,0);assert.throws(()=>fromStop(points,[3,2]));
  const bay=parkingBay(p);
  assert(!parked({...p,speed:0,lateral:0},carDescriptions[0],bay));
  assert(parked({...bay,speed:0,lateral:0},carDescriptions[0],bay));
});
for(const t of trips.filter(t=>t.tour!=null)){
 test('All checkpoints in order from real start, wet Jimny, '+t.key,()=>{
  const z=t.place==='north'?2:1,reg=regionFor(z),i=reg.stopKeys.indexOf(t.stop);
  const path=fromStop(reg.paths[t.tour],reg.stops[i].slice(1,3)).slice(0,t.vertices);
  assert.equal(Math.round(line(path).total),t.metres);
  const s=createMotion(t.model,selectStop(i,1,z).point),goal=checkpoints(path);
  const live=createEnvironment(z),ground=Object.assign(createGround(z),{live});
  const track=trailTrack(ground,true,live);
  assert.deepEqual(path[0],[s.x,s.z]);
  let q=1,steps=0,stopped=0,travel=0,lowRange=false,switches=0;
  const length=i=>Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
  while(q<path.length&&steps<155000){
    const [a,b]=path[q-1],[u,v]=path[q],d=length(q);
    const along=((s.x-a)*(u-a)+(s.z-b)*(v-b))/d;
    if(along>=d-.3||Math.hypot(u-s.x,v-s.z)<1.2){q++;continue}
    let i=q,r=along+3.1+Math.abs(s.speed)*.13;
    while(r>length(i)&&i<path.length-1){r-=length(i);i++}
    const k=clamp(r/length(i)),[x,z]=path[i].map((n,j)=>n*k+path[i-1][j]*(1-k));
    const delta=Math.atan2(x-s.x,z-s.z)-s.yaw;
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    if(stopped>=60&&!lowRange&&s.speed<.05){lowRange=true;switches++}
    const slow=clamp(Math.abs(turn)*2.1);
    const command=quantize({right:-clamp(turn*1.88,-1,1),forward:+(s.speed<(lowRange?4.7:6.25)-(lowRange?2.45:3.85)*slow),fourHigh:true,lowRange});
    live.begin(false);
    const hit=advance(s,command,track);
    assert(!hit,t.key+' hit '+hit+' at '+s.x+', '+s.z);
    travel+=s.speed/120;steps++;
    stopped=s.speed<.14?stopped+1:0;
    assert(stopped<420,'stuck at '+s.x+', '+s.z);
    goal.update(s);
  }
  console.log(t.key,goal.index+'/'+goal.count,'travel',travel.toFixed(2),'seconds',(steps/120).toFixed(2),'4L',switches);
  assert.equal(q,path.length);assert.equal(goal.index,goal.count);assert.equal(goal.left,0);
  assert.equal(s.damage||0,0);
 });
}

test('Turn advice follows a rounded junction, flags a nearby missed point and handles the yaw seam',async()=>{
  const {routes}=await import('../dist/city/flow.js');
  const r=routes[1],t=checkpoints(r.points.map(q=>[q.x,q.z]),true);
  const warnings=[];let previous;
  for(let d=0;d<r.total;d++){
    const p=r.at(d,-1.3);
    if(t.update(p))break;
    const hint=t.advice(p);
    assert.equal(hint.missed,false,'false warning at '+d);
    if(hint.direction!==previous&&hint.direction)warnings.push([d,hint.direction,hint.until]);
    previous=hint.direction;
  }
  assert.equal(t.index,73);
  assert.equal(warnings.length,4);
  for(const [i,[start,dir,distance]] of warnings.entries()){
    assert.equal(dir,'налево');
    assert(distance>=60&&distance<=64);
    assert(Math.abs(start+distance-[134,620,1256,1880][i])<=4);
  }
  const short=checkpoints([[0,0],[0,40],[-50,40]],true);
  assert.equal(short.advice({x:0,z:0,yaw:0}).direction,'направо');
  const near=short.advice({x:9.5,z:28,yaw:0});
  assert(near.metres<13&&near.missed);
  assert.equal(near.direction,null);
  assert.equal(short.index,0);
});


test('The garage round trip gives an immediate exit cue and leads back through 88 stops',async()=>{
  const {garageRoute}=await import('../dist/city/flow.js');
  const route=garageRoute(),path=route.points.map(q=>[q.x,q.z]);
  const goal=checkpoints(path,trip.garage.street);
  assert.equal(Math.round(route.total),trip.garage.metres);
  assert.equal(goal.count,88);
  assert.deepEqual(path[0],path.at(-1));
  assert.equal(goal.advice(route.at(0)).direction,'налево');
  assert(goal.advice(route.at(0)).until<=5);
  for(let d=0;d<route.total;d++){
    const p=route.at(d);
    if(goal.update(p))break;
    assert.equal(goal.advice(p).missed,false,'false warning at '+d);
  }
  assert.equal(goal.index,goal.count);
});

test('two recoveries count once even when the second happens outside a timed trip',()=>{
  let json='{"rescue":13.6,"peat":21.4}';
  const storage=()=>({getItem:id=>id==='parking.journeys.1'?json:null,setItem:(k,v)=>json=v});
  const old=archive(storage);assert.equal(old.completed.rescue,true);
  old.record('rescue',0);old.record('rescue',145);old.record('peat',0);
  assert.deepEqual(JSON.parse(json),{rescue:true,peat:21.4});
  assert.equal(archive(storage).completed.rescue,true);
  json='{}';const fresh=archive(storage);fresh.record('rescue');
  assert.deepEqual(JSON.parse(json),{rescue:true});
});

test('the convoy is a second entry to a single trip, preserving model selection and score',async()=>{
  const {forChapter}=await import('../dist/route-book.js');
  assert(chapters.find(c=>c[0]==='pair')[2].includes('garage'));
  assert.equal(forChapter('garage','city',1),trip.garage);
  assert.equal(forChapter('rescue','pair',1),trip.rescue);
  for(let i=0;i<8;i++){
    const c=forChapter('garage','pair',i);
    assert(c.convoy);assert.equal(c.key,trip.garage.key);
    assert.equal(c.model,i);assert(c.street);assert.equal(c.metres,2454);
  }
  assert.equal(trip.garage.model,0);assert(!trip.garage.convoy);
  assert.equal(trips.length,23);
});


test('The journal filters completed and missing drives without duplicating alternate starts',async()=>{
  const {journalKeys}=await import('../dist/route-book.js');
  const done=Object.create(null),keys=trips.map(t=>t.key);
  for(const key of [null,'parking','garage','deploy','benois','rescue',...keys]){
    if(key)done[key]=key==='rescue'?true:12;
    const all=journalKeys(done),left=journalKeys(done,'left'),past=journalKeys(done,'done');
    assert.deepEqual(all,keys);
    assert.deepEqual(left,keys.filter(k=>!done[k]));
    assert.deepEqual(past,keys.filter(k=>done[k]));
    assert.deepEqual(new Set(left.concat(past)),new Set(all));
    assert.equal(left[0],nextTrip(done)?.key);
  }
  assert.equal(journalKeys(done,'left').length,0);
  assert.equal(journalKeys(done,'done').length,23);
});

test('restricted profile uses the current tab on reload without publishing its records',()=>{
  let session;
  const blocked=()=>{throw new Error('blocked')},tab=()=>({getItem:()=>session,setItem:(_,s)=>{session=s}});
  const a=archive(blocked,tab);
  assert.equal(a.scope,'tab');assert.equal(a.persistent,false);
  a.record('parking',9.4);a.record('parking',10.7);a.record('rescue');
  const reload=archive(blocked,tab);
  assert.equal(reload.scope,'tab');
  assert.deepEqual({...reload.completed},{parking:9.4,rescue:true});
  assert.deepEqual({...archive(blocked,()=>({getItem:()=>null})).completed},{});
  let published=0;
  const available=()=>({getItem:()=>null,setItem:()=>{published++}});
  const next=archive(available,tab);
  next.record('trophy',282);
  assert.equal(next.scope,'tab');assert.equal(published,0);
  assert.equal(archive(blocked,tab).completed.trophy,282);
});
test('quota errors fall back to a tab or just the page, keeping the best known results',()=>{
  const nowhere=()=>{throw new Error('blocked')};
  const key='parking.journeys.1';
  const full=()=>({getItem:k=>k===key?'{"ridge":17}':null,setItem:()=>{throw Error('quota')}});
  const data=new Map(),session=()=>({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)});
  const a=archive(full,session);
  assert.equal(a.scope,'browser');
  a.record('ridge',14);a.record('peat',13);
  assert.equal(a.scope,'tab');
  const b=archive(full,session);
  assert.equal(b.scope,'tab');
  assert.deepEqual({...b.completed},{ridge:14,peat:13});
  const page=archive(full,full);page.record('ridge',12);page.sync();
  assert.equal(page.scope,'page');assert.equal(page.completed.ridge,12);
  assert.equal(archive(nowhere,nowhere).scope,'page');
});
test('ordinary browsers keep a single persistent journal without redundant tab copies',()=>{
  const db=new Map();
  const storage=()=>({getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)});
  const session=()=>({getItem:()=>null,setItem:()=>assert.fail('unneeded tab journal')});
  const log=archive(storage,session);
  log.record('ford',14.2);
  assert.equal(log.scope,'browser');assert.equal(log.persistent,true);
  assert.equal(archive(storage,session).completed.ford,14.2);
  assert.equal(db.size,1);
});

test('a slower first sprint offers a shortcut without duplicating a scored or selected challenge',()=>{
  const unfinished={parking:8,ferrum:39.1767,benois:80};
  const link=(course,selected=course,next='ridge',ranked=false)=>otherGoal(course,unfinished,selected,next,ranked);
  assert.equal(link('ferrum').key,'standup');
  assert.equal(link('benois').key,'deploy');
  assert.equal(link('garden'),undefined);
  assert.equal(link('ferrum','standup'),undefined);
  assert.equal(link('ferrum','ferrum','standup'),undefined);
  assert.equal(link('benois','benois','ridge',true),undefined);
  unfinished.standup=35;unfinished.deploy=79;
  assert.equal(link('ferrum'),undefined);assert.equal(link('benois'),undefined);
});
test('missed sprint by a fraction of a tick still gives a positive goal',()=>{
  for(const time of [undefined,null,Infinity,NaN,29.09,35])assert.equal(sprintGap(time),'');
  assert.equal(sprintGap(35.0001),'0,01 с');
  assert.equal(sprintGap(35.01),'0,01 с');
  assert.equal(sprintGap(35.01003),'0,02 с');
  assert.equal(sprintGap(39.1767),'4,18 с');
});

test('The two solo cups are independent of co-op, bonus challenges and long tours',async()=>{
  const {campaigns,progress,followUp,medal}=await import('../dist/route-book.js');
  const done={rescue:true,garage:50,standup:32,deploy:45,large:170};
  assert.equal(progress('city',done).count,0);
  assert.equal(progress('forest',done).count,0);
  for(const [id,,keys] of campaigns){
    for(const [i,key] of keys.entries()){
      assert.equal(progress(id,done).next.key,key);
      done[key]=10;
      assert.equal(progress(id,done).count,i+1);
      if(i<5)assert.equal(followUp(key,done).key,keys[i+1]);
      else if(id==='city')assert.equal(followUp(key,done).key,'ridge');
      else assert.equal(followUp(key,done),undefined);
    }
    assert.equal(progress(id,done).next,undefined);
  }
  assert.equal(medal(trip.parking,9),'Золото');
  assert.equal(medal(trip.parking,10),'Серебро');
  assert.equal(medal(trip.parking,20),'Бронза');
  assert.equal(medal(trip.rescue,true),'');
  delete done.ford;
  assert.equal(followUp('peat',done).key,'ford');
});

test('Discovery markers use the course grid and the real Shapki gate positions',async()=>{
  const {origins}=await import('../dist/mission-map.js');
  const {courses}=await import('../dist/courses.js');
  const points=origins({x:1,z:2,yaw:0});
  for(const t of courses)assert.deepEqual(points[t.id],t.at(0));
  for(const s of regionFor().sections){
    assert.deepEqual([points[s.id].x,points[s.id].z],[s.x,s.start]);
  }
  assert.deepEqual([points.sand.x,points.sand.z],regionFor().paths[0][0]);
});
