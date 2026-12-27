// Silent screen captures from the game's actual WebGL output. Recording and
// validation belong in their own browser pass, never in the frame comparison.
// First generate the same approach as tree-drive with SAVE_ROUTE=1 / verify.
import {launch,context,pageFor,go,target,root,save,metadata} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {setupDriver} from './street-driver.mjs';
import {spec} from './lane-paths.mjs';
import {mkdirSync,readFileSync} from 'node:fs';
import {startVideo,finishVideo} from './video.mjs';
import assert from 'node:assert/strict';

const [name='reels',v='B',...pick]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch();

try{
 for(const key of pick.length?pick:['north','peat','metal']){
  const c=await context(browser,{deviceScaleFactor:1.5}),p=await pageFor(c);
  const report={key,v,errors:p.errors};
  try{
    await instrument(p);
    const place={north:'place=north&stop=pines&car=jimny',peat:'jimny',metal:'guide=metal'}[key];
    assert(place);
    await go(p,target(v,place));
    const wait=(f,ms=17500)=>p.waitForFunction(f,null,{timeout:ms});
    await wait(()=>document.querySelector('#loading').hidden);
    const tree=key==='north'?JSON.parse(readFileSync(root+'runs/tree-line/path.json')):null;
    if(tree)await p.evaluate(pose=>lab.trail.put(pose,1,false,true),tree.pose);
    if(key==='metal'){
      await p.locator('#trip-go').click();
      await wait(()=>!document.querySelector('#journey').open&&lab.state.driving);
    }
    await p.waitForTimeout(2450);
    report.spec=await metadata(p,browser);
    report.before=await p.evaluate(()=>lab.info());
    report.support=await p.evaluate(startVideo,process.env.CODEC||'');
    console.log(key,report.support[0]);
    await p.waitForTimeout(560);
    if(tree){
      await p.evaluate(({commands,duration})=>lab.begin({commands,duration}),tree);
      await wait(()=>!lab.active,tree.duration+18000);
      const g=await p.evaluate(()=>lab.info().position);
      report.gap=Math.hypot(g[0]-tree.goal[0],g[2]-tree.goal[1]);
      assert(report.gap<2.8);
    }else if(key==='peat'){
      await p.keyboard.down('KeyW');
      await wait(()=>lab.trail.view.self.z<890&&Math.abs(lab.state.speed)<.16);
      await p.keyboard.up('KeyW');await p.waitForTimeout(550);
      for(let j=0;j<36;j++){
        if(await p.evaluate(()=>lab.trail.winch.aim?.id==='p:1'))break;
        await p.keyboard.press('KeyQ');await p.waitForTimeout(85);
      }
      await p.keyboard.press('KeyF');await wait(()=>!!lab.trail.view.self.rope);
      await p.keyboard.down('KeyL');await p.keyboard.down('KeyW');
      await wait(()=>lab.trail.view.self.z<875);
      await p.keyboard.up('KeyL');
      if(await p.evaluate(()=>!!lab.trail.view.self.rope))await p.keyboard.press('KeyF');
      await wait(()=>lab.trail.view.self.z<858);
      await p.keyboard.up('KeyW');await p.keyboard.down('Space');
      await p.waitForTimeout(850);await p.keyboard.up('Space');
    }else{
      await p.evaluate(setupDriver,spec(key));
      await wait(()=>lab.driver.failed||lab.driver.d>398,80000);
      assert(!await p.evaluate(()=>lab.driver.failed));
    }
    report.after=await p.evaluate(()=>lab.info());
    await finishVideo(p,out,report);
    if(key==='peat')assert(report.maxTension>.25);
    assert.deepEqual(p.errors,[]);report.passed=true;
  }catch(e){report.error=String(e.stack);throw e}
  finally{save(out+'/'+key+'.json',report);await c.close()}
 }
}finally{await browser.close()}
