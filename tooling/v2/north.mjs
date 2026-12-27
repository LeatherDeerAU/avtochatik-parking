import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='north',v='B']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
  const open=async route=>{
    const c=await context(browser),p=await pageFor(c);
    await instrument(p);
    await go(p,target(v,route,1));
    await p.waitForFunction(()=>document.getElementById('loading').hidden&&lab.info().connected);
    return p;
  };
  const n=await open('place=north&stop=neck&car=pajero');
  const data=p=>p.evaluate(()=>{
    const {forest:f,session}=lab.resources(),s=lab.trail.view.self;
    return {map:f.id,zone:f.live.zone,id:session?.id,crew:[...session.names],peers:lab.info().peers.map(p=>p.id),status:session.status,
      car:s.model,x:s.x,z:s.z,wet:f.live.moisture,cells:f.live.ruts.live.size,tiles:lab.trail.load.stats(),stops:document.querySelectorAll('[data-stop]').length};
  });
  const shot=async(p,label)=>{
    await p.waitForFunction(()=>{const t=lab.trail.load.stats();return !t.previews&&!t.flying&&!t.completed&&!t.pending},null,{timeout:16000});
    await p.waitForTimeout(540);
    await p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
    const state=await data(p);report.push({label,state,errors:p.errors});save(out+'/views.json',report);
    console.log(label,state.map,state.zone,state.id,state.crew,state.x,state.z,state.wet,state.tiles.loaded);
    assert.deepEqual(p.errors,[]);assert(state.tiles.worker);
    assert.equal(state.stops,state.zone===1?11:6);
    return state;
  };
  await shot(n,'neck');await n.keyboard.press('KeyG');await shot(n,'map');
  for(const stop of [4,0,2,3,5,1]){
    if(!await n.locator('#trail-panel').isVisible())await n.keyboard.press('KeyG');
    await n.locator('[data-stop="'+stop+'"]').click();
    await n.waitForFunction(stop=>lab.resources().forest.track.stop===stop,stop,{timeout:5000});
    await shot(n,'stop-'+stop);
  }
  await n.keyboard.down('KeyW');await n.waitForTimeout(3300);await n.keyboard.up('KeyW');
  await shot(n,'run');
  const s=await open('jimny');
  await n.keyboard.press('KeyG');await n.locator('#trail-weather').click();
  await s.keyboard.down('KeyW');await s.waitForTimeout(4250);await s.keyboard.up('KeyW');
  const a=await shot(s,'south-alone'),b=await shot(n,'north-alone');
  assert(a.wet===1&&b.wet<.9&&a.cells>0&&b.cells===0);
  assert(a.crew.length===1&&b.crew.length===1&&a.peers.length+b.peers.length===0);
  await n.locator('#place').selectOption('shapki',{force:true});
  await n.waitForFunction(()=>lab.info().connected&&lab.info().place==='shapki'&&lab.trail.view.peers.length===1);
  const c=await shot(n,'south-both');
  assert(c.wet===1&&c.crew.length===2&&c.car===7);
  await n.keyboard.press('KeyG');await n.locator('[data-stop="7"]').click();
  await n.waitForFunction(()=>lab.resources().forest.live.ruts.live.size>0);
  await shot(n,'south-peat');
  await s.locator('#place').selectOption('north',{force:true});
  await s.waitForFunction(()=>lab.info().connected&&lab.info().place==='north');
  await shot(s,'north-solo');
  await n.locator('#place').selectOption('north',{force:true});
  await n.waitForFunction(()=>lab.info().connected&&lab.info().place==='north'&&lab.trail.view.peers.length===1);
  const d=await shot(n,'north-both');
  assert.equal(d.crew.length,2);
  await s.context().close();
  await n.locator('#place').selectOption('benois',{force:true});
  await n.waitForFunction(()=>lab.info().place==='benois');
  assert.equal(await n.evaluate(()=>lab.cars.filter(c=>c.group.visible).length),8);
  await n.locator('#place').selectOption('north',{force:true});
  await n.waitForFunction(()=>lab.info().connected&&lab.info().place==='north');
  await shot(n,'back-again');
  await n.context().close();
}finally{await browser.close()}
