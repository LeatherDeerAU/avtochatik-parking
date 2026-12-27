import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='forest-view',v='B',online='0']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
  const c=await context(browser),p=await pageFor(c);
  await instrument(p);
  const shot=async label=>{
    await p.waitForTimeout(380);
    await p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
    const state=await p.evaluate(()=>{
      const {forest:f}=lab.resources(),s=lab.trail.view.self;
      return {...lab.info(),damage:s.damage,wet:f.live.moisture,cut:f.live.ruts.live.size,tick:f.live.ticks,
        rope:s.rope,objects:f.live.objects.map(b=>[b.id,b.x,b.z,b.awake])};
    });
    report.push({label,state,errors:p.errors});save(out+'/log.json',report);
    console.log(label,state.tick,state.wet,state.position,state.cut,state.damage,state.rope?.kind,state.objects[0],p.errors.length);
    assert.deepEqual(p.errors,[]);
  };
  await go(p,target(v,'place=shapki&stop=timber&car=pajero',online));
  if(+online)await p.waitForFunction(()=>lab.info().connected);
  await p.waitForFunction(()=>document.getElementById('loading').hidden);
  await shot('yard');
  await p.keyboard.press('KeyG');await shot('map');
  await p.locator('#trail-go').click();
  await p.keyboard.press('KeyF');await p.waitForTimeout(300);
  await p.keyboard.down('Space');await p.keyboard.down('KeyL');await p.waitForTimeout(2200);
  await shot('tow');
  await p.keyboard.up('KeyL');await p.keyboard.up('Space');await p.keyboard.press('KeyF');
  await p.keyboard.down('KeyW');await p.waitForTimeout(2150);await shot('push');await p.keyboard.up('KeyW');
  await p.keyboard.press('KeyG');await p.locator('[data-stop="7"]').click();await p.waitForTimeout(410);
  await p.keyboard.down('KeyW');await p.waitForTimeout(5900);await shot('peat');await p.keyboard.up('KeyW');
  await p.keyboard.press('KeyG');await p.locator('#trail-weather').click();
  await p.waitForTimeout(6500);await shot('half-dry');
  await p.waitForTimeout(5800);await shot('dry');
  if(!+online){
    await p.evaluate(async()=>{
      const {impact}=await import('/offroad/damage.js');
      impact(lab.trail.view.self,13,'Валун');
    });
    await shot('damage');
    await p.keyboard.press('KeyG');await p.locator('#trail-repair').click();await shot('repair');
    assert.equal(report.at(-1).state.damage,0);
  }
  assert(report[2].state.rope?.kind==='log');
  assert(report.find(x=>x.label==='peat').state.cut>0);
  assert.equal(report.find(x=>x.label==='dry').state.wet,0);
  await c.close();
}finally{await browser.close()}
