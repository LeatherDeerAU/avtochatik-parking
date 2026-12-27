import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {routes} from '../../dist/city/flow.js';
import {blocks} from '../../dist/assets/neighbourhood.js';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='stream-check',v='B']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),c=await context(browser),p=await pageFor(c);
await instrument(p);
const stats={requests:[],snapshots:[]},saveState=()=>save(out+'/manifest.json',stats);
let retry,held,hold=false,release;
const paused=new Promise(r=>release=r);
await p.route(/\/assets\/district\/r[^/]+\.bin/,async route=>{
  const id=new URL(route.request().url()).pathname.split('/').at(-1).slice(0,-4);
  stats.requests.push({id,t:Date.now(),headers:route.request().headers()['cache-control']});
  if(!retry){
    retry=id;
    await route.fulfill({status:200,body:Buffer.from('bad'),contentType:'application/octet-stream'});return;
  }
  if(hold&&!held){
    held=id;
    await paused;
  }
  await route.continue().catch(()=>{});
});
const read=async(label,photo=false)=>{
  const data=await p.evaluate(async()=>{
    const b=lab.resources().benois,s=b.stream;
    const {createTrack}=await import('./net/motion.js?v=slide3');
    const track=lab.checkTrack??=createTrack(b);
    const position=lab.selectedCar().group.position;
    return {stats:s.stats,cells:[...s.loaded.keys()],visible:s.road.visible,road:s.road.children.length,blocked:track.blocked(position,.45),
      walls:b.colliders.length,obstacle:track.blocked({x:450,z:318},.7),pose:position.toArray(),place:lab.info().place};
  });
  stats.snapshots.push({label,...data});saveState();
  if(photo)await p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
  console.log(label,data.stats.live,data.stats.failed,data.stats.discarded,data.road,data.blocked,data.obstacle);
  return data;
};
const waitForMount=async id=>p.waitForFunction(id=>lab.resources().benois.stream.loaded.has(id),id,{timeout:8500});
const untilStable=()=>p.waitForFunction(()=>{const s=lab.resources().benois.stream.stats;return s.live>0&&!s.loading&&!s.queued});
try{
  await go(p,target(v,'place=garden'));
  await p.waitForFunction(()=>lab.resources().benois.stream.stats.failed===1);
  const a=await read('base',true);
  assert(!a.cells.includes(retry)&&a.road>0&&a.visible&&a.obstacle&&!a.blocked);
  await waitForMount(retry);await untilStable();
  const b=await read('recovered',true);
  assert.equal(b.road,a.road);assert.equal(b.walls,a.walls);assert(b.obstacle&&!b.blocked);
  const attempts=stats.requests.filter(q=>q.id===retry);
  assert.equal(attempts.length,2);
  stats.reattemptMs=attempts[1].t-attempts[0].t;
  assert(stats.reattemptMs>=2350);
  hold=true;
  const place=d=>p.evaluate(q=>lab.stage(q),routes[1].at(d,-1.3));
  await place(610);
  for(let i=0;i<80&&!held;i++)await p.waitForTimeout(30);
  assert(held);
  const late=await read('lagging',true);
  await place(1220);
  await p.waitForFunction(()=>lab.resources().benois.stream.stats.discarded>=1);
  release();await untilStable();await p.waitForTimeout(200);
  const moved=await read('moved',true);
  assert(!moved.cells.includes(held)&&moved.stats.discarded>=1);
  assert.equal(moved.road,late.road);assert.equal(moved.walls,b.walls);assert(!moved.blocked&&moved.obstacle);
  await place(610);await waitForMount(held);await untilStable();
  const back=await read('revisited',true);
  assert(back.cells.includes(held));assert.equal(back.stats.failed,1);
  await p.evaluate(()=>lab.selectLocation('shapki',true,7));
  const woods=await read('forest');
  assert.equal(woods.place,'shapki');assert.equal(woods.stats.live,0);assert.equal(woods.stats.loading,0);
  await p.evaluate(()=>lab.selectLocation('garden',false));await untilStable();
  const last=await read('return',true);
  assert(last.cells.includes(retry));assert(last.stats.live>0);assert.equal(last.stats.failed,1);
  stats.errors=p.errors;assert.deepEqual(p.errors,[]);
  Object.assign(stats,{retry,held,bytes:blocks.cells.find(c=>c.id===retry).bytes,passed:true});
}catch(e){
  console.error(e);stats.error=String(e.stack);process.exitCode=1;
}finally{release();saveState();await c.close();await browser.close()}
