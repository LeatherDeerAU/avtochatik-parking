import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='crash',v='B',online='1']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
  const c=await context(browser),p=await pageFor(c);
  await instrument(p);
  await go(p,target(v,'place=north&stop=neck&car=pajero',online));
  await p.waitForFunction(()=>document.getElementById('loading').hidden);
  if(+online)await p.waitForFunction(()=>lab.info().connected);
  async function shot(label){
    await p.waitForTimeout(330);
    await p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
    const s=await p.evaluate(()=>{
      const {x,z,damage,speed}=lab.trail.view.self,c=lab.selectedCar();
      const levers=c.wheels.map(w=>[w.pivot.position.x,w.pivot.position.z,w.pivot.scale.y]);
      return {x,z,damage,speed,levers,rotation:c.group.rotation.z,connected:lab.info().connected,
        message:document.getElementById('trail-info').innerText,previous:lab.maxSpeed};
    });console.log(label,s.damage,s.previous,s.rotation,s.message);
    report.push({label,s,errors:p.errors});save(out+'/log.json',report);
    assert.deepEqual(p.errors,[]);return s;
  }
  async function crash(){
    await p.evaluate(()=>{lab.maxSpeed=0;const run=()=>{lab.maxSpeed=Math.max(lab.maxSpeed,lab.state.speed);if(!lab.state.damage)requestAnimationFrame(run)};run()});
    await p.keyboard.down('KeyW');await p.waitForFunction(()=>!!lab.state.damage,null,{timeout:19500});
    await p.keyboard.up('KeyW');await p.waitForTimeout(790);
  }
  await crash();const flat=await shot('puncture');
  assert.equal(flat.damage,7);assert.equal(flat.levers.filter(w=>w[2]<1).length,1);
  await p.keyboard.press('KeyG');await p.locator('#trail-repair').click();
  await p.waitForFunction(()=>!lab.state.damage);
  const fixed=await shot('service');assert(fixed.levers.every(w=>w[2]===1));
  await p.keyboard.press('KeyG');await p.locator('[data-stop="0"]').click();
  await p.waitForFunction(()=>lab.resources().forest.track.stop===0);
  await crash();const rolled=await shot('rollover');
  assert.equal(rolled.damage,15);assert(rolled.rotation>1.49);
  await p.keyboard.press('KeyR');await p.waitForFunction(()=>!lab.state.damage);
  const back=await shot('recovered');assert(back.rotation<.02);
  await p.keyboard.down('KeyW');await p.waitForTimeout(1000);await p.keyboard.up('KeyW');
  assert((await shot('moving')).speed>.1);
  await p.evaluate(()=>lab.resources().session?.close());
}finally{await browser.close()}
