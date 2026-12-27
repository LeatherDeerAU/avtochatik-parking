// A changing twentieth driver, nine city clients and ten Shapki clients.
// No saved data, external proxies or existing game ports.
import {launch,context,pageFor,go,root,save,metadata,percentile} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {server,connect,steer} from '../network/lab.mjs';
import {expedition} from '../network/trail-lab.mjs';
import {once} from 'node:events';
import {mkdirSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';

const name=process.argv[2]||'crossing-room',out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),room=await server(),crew=[],street=[],dirt=[];
const c=await context(browser),p=await pageFor(c);await instrument(p);
const report={steps:[],errors:p.errors,connections:[],trail:dirt.length,city:street.length};
const store=()=>save(out+'/log.json',report);
const sample=[],sockets=new Set();
let wave=0,send,clock,previous;
const keep=async f=>{
  const t0=performance.now();
  while(!f()){
    if(performance.now()-t0>4200)throw Error('wrong counts on room clients');
    await delay(55);
  }
};
p.on('websocket',s=>{
  assert.equal(s.url(),room.url);
  const rec={open:performance.now()};
  report.connections.push(rec);sockets.add(s);
  s.on('close',()=>{sockets.delete(s);rec.close=performance.now()});
});
function record(car,pool){
  crew.push(car);pool.push(car);
  let old=car.frame.state;
  car.frames=car.travel=0;
  car.ws.on('message',(_,binary)=>{
    if(!binary)return;
    const pos=car.frame.state;
    car.frames++;car.travel+=Math.hypot(pos.x-old.x,pos.z-old.z);old=pos;
  });
}
async function check(place,i){
  const before=performance.now();
  if(i===0){
    await go(p,room.url.replace('ws://','http://').replace('/net','/')+'?online=1&place=shapki&stop=peat&car=pajero');
    report.spec=await metadata(p,browser);
  }else{
    await p.selectOption('#place',place);
    await p.waitForFunction(place=>lab.info().place===place,place,{timeout:21500});
    if(place==='benois'||place==='garden'){
      await p.waitForFunction(()=>!lab.state.driving&&!lab.resources().session);
      await p.locator('#enter-car').click();
    }
  }
  // Restore keyboard focus after choosing a region, as a driver would.
  await p.locator('#world').focus();
  const peers=place==='shapki'?dirt:place==='north'?[]:street;
  await p.waitForFunction(({place,count})=>{
    const s=lab.resources().session;
    return lab.info().place===place&&lab.state.driving&&s?.ready&&
      (['shapki','north'].includes(place)||s.placed)&&s.client.latest.connected===count;
  },{place,count:peers.length+1},{timeout:20000});
  const ready=performance.now()-before;
  await keep(()=>sockets.size===1&&street.every(x=>x.frame.connected===street.length+Number(peers===street))&&
    dirt.every(x=>x.frame.connected===dirt.length+Number(peers===dirt)));
  await p.waitForTimeout(720);
  const view=await p.evaluate(()=>{
    const {session:s}=lab.resources(),g=lab.info();
    return {place:g.place,driver:g.driver,timeOrigin:performance.timeOrigin,session:s.id,
      total:s.client.latest.connected,others:s.client.latest.others.map(t=>t.id).sort((a,b)=>a-b),
      position:g.position,camera:g.camera,alive:s.ready,mem:g.memory,zone:s.client.latest.environment?.zone??0,
      models:s.client.latest.others.map(t=>[t.id,t.model]).sort((a,b)=>a[0]-b[0]),
      roster:lab.resources().peers.map(q=>q.id).sort((a,b)=>a-b)};
  });
  const expected=peers.map(t=>t.id).sort((a,b)=>a-b);
  const stats=await room.stats();sample.push(stats);
  const label=i+'-'+place;
  const row={label,ready,view,expected,sockets:sockets.size,players:stats.players,
    connected:[street[0].frame.connected,dirt[0].frame.connected],skipped:stats.skipped-previous.skipped};
  report.steps.push(row);previous=stats;store();
  console.log(label,Math.round(ready),stats.players,view.driver,view.total,view.others.length,view.roster.length,row.skipped);
  if(i<=4||i===10)await p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
  assert.equal(view.timeOrigin,report.steps[0].view.timeOrigin);
  assert.equal(stats.players,20);assert.equal(view.total,expected.length+1);
  assert.deepEqual(view.others,expected);assert(!view.others.includes(view.session));
  assert.deepEqual(view.roster,expected);
  assert.deepEqual(view.models,peers.map(t=>[t.id,t.model]).sort((a,b)=>a[0]-b[0]));
  assert.equal(view.zone,place==='shapki'?1:place==='north'?2:0);
  assert(street.every(t=>!t.frame.environment)&&dirt.every(t=>t.frame.environment?.zone===1));
  assert(peers.every(t=>t.frame.others.some(q=>q.id===view.session&&q.model===view.driver)));
  assert.equal(row.sockets,1);assert(view.alive&&view.position.every(Number.isFinite)&&view.camera.every(Number.isFinite));
  assert(crew.every(c=>c.ws.readyState===1));
  assert.deepEqual(p.errors,[]);
  await p.keyboard.down('KeyW');await p.waitForTimeout(545);
  await p.keyboard.up('KeyW');await p.keyboard.down('Space');await p.waitForTimeout(680);await p.keyboard.up('Space');
  const after=await p.evaluate(()=>lab.info());
  row.speed=after.speed;
  row.distance=Math.hypot(after.position[0]-view.position[0],after.position[2]-view.position[2]);
  assert(Number.isFinite(row.distance)&&after.connected);
  store();
}
try{
  send=setInterval(()=>{
    for(const [i,t] of street.entries())if(t.ws.readyState===1)steer(t,.3*Math.sin(wave/15+i),.19*Math.sin(i+wave/11));
  },1000/30);
  clock=setInterval(()=>{
    wave++;
    for(const [i,t] of dirt.entries()){
      t.input={...t.input,forward:(wave+i)%16<10?.8:-.79,right:.28*Math.sin(i+wave*.37),brake:false};
    }
  },243);
  for(let i=0;i<9;i++)record(await connect(room.url,(i+1)%8),street);
  for(let i=0;i<10;i++)record(await expedition(room,i%2?7:1,i===7?10:i),dirt);
  report.city=street.length;report.trail=dirt.length;
  await delay(650);
  const first=previous=await room.stats();
  assert.equal(first.players,19);
  const order=['shapki','benois','shapki','north','garden','shapki','benois','north','shapki','garden','shapki'];
  for(const [i,place] of order.entries())await check(place,i);
  await p.selectOption('#place','benois');
  await p.waitForFunction(()=>lab.info().place==='benois'&&!lab.state.driving&&!lab.resources().session);
  await keep(()=>!sockets.size&&street.every(b=>b.frame.connected===9)&&dirt.every(b=>b.frame.connected===10));
  await delay(500);
  const final=await room.stats();
  assert.equal(final.players,19);assert.equal(report.connections.length,order.length);
  assert(report.connections.every(s=>Number.isFinite(s.close)));
  sample.push(final);
  report.bots=crew.map(c=>({id:c.id,model:c.model,metres:c.travel,frames:c.frames}));
  const ticks=sample.flatMap(s=>s.ticks);
  report.metrics={ticks:ticks.length,p95:percentile(ticks,.95),p99:percentile(ticks,.99),
    peak:Math.max(...ticks),seconds:(final.now-first.now)/1000,skipped:final.skipped-first.skipped,
    remaining:final.players,minTravel:Math.min(...crew.map(b=>b.travel)),minFrames:Math.min(...crew.map(b=>b.frames))};
  assert(crew.every(c=>c.travel>.2&&c.frames>100));
  assert.deepEqual(p.errors,[]);
  report.passed=true;
}catch(e){
  report.error=String(e.stack);console.error(report.error);
  await p.screenshot({path:out+'/error.jpg',scale:'css'}).catch(()=>{});
  console.error(await p.evaluate(()=>[lab.info().place,lab.info().driver,lab.info().connected,lab.resources().session?.placed,
    lab.resources().session?.client?.latest?.connected]).catch(()=>null));
  process.exitCode=1;
}finally{
  clearInterval(send);clearInterval(clock);save(out+'/ticks.json',sample);store();
  for(const t of crew)t.ws.terminate();
  await browser.close();
  if(room.child.exitCode===null&&!room.child.signalCode){
    const exited=once(room.child,'exit');room.child.kill();await exited;
  }
}

