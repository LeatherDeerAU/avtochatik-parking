import {launch,context,pageFor,go,save,root,target} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='city-views',server='B',...pick]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),results=[];
const presets=[
  ['entry'],
  ['mall',[235,2.38,429],[278,4.35,414],58],
  ['stop',[260,2.5,470],[289,4,419],58],
  ['avenue',[591,2.8,295],[671,8,309],58],
  ['avenue-reverse',[760,2.5,337],[670,5,316],56],
  ['crossing',[900,2.3,338],[884,3,382],55],
  ['park',[459,1.98,7],[464,2.54,89],57],
  ['north',[1000,3,-197],[910,4,-164],62],
  ['garden',[310,162,526],[268,0,290],52],
  ['garden-dusk',[247,2.5,440],[287,4,413],60,true],
  ['april-dusk',[610,3.54,303],[703,4,328],56,true],
  ['ferrum',[126,2.13,-141],[125.8,2,-175],60],
  ['ferrum-head',[150,2.3,-34.54],[151,16,-129],41],
  ['shelter',[125,2.25,-103],[107,1.8,-106],56],
  ['stop-front',[114.5,2.1,-94.5],[108,1.8,-106],56],
  ['between',[131,2.05,-101],[130,3,-129],57],
  ['avenue-beds',[126,1.95,-134],[139,2.75,-137],54],
  ['bike',[-.7,1.8,-70.6],[5,1.27,-75.5],46],
  ['sports',[-5.8,2.3,-66],[41,2.55,-65],57],
  ['benois',[58,2.26,24],[0,2.9,24],57]
];
try{
  const c=await context(browser),p=await pageFor(c);
  await instrument(p);
  await go(p,target(server,server==='A'?'benois':'place=garden'));
  await p.waitForFunction(()=>document.querySelector('#loading').hidden);
  for(const [id,eye,look,fov,night=false] of presets){
    if(pick.length&&!pick.includes(id))continue;
    await p.evaluate(({eye,look,fov,night})=>{
      if(eye){
        lab.setEvening(night);
        lab.aim(eye,look,fov);
        lab.state.photo=true;document.body.classList.add('photo-mode');
        document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
        lab.cars.forEach(c=>c.label.visible=false);
      }
    },{eye,look,fov,night});
    await p.waitForTimeout(720);
    const data=await p.evaluate(()=>{const s=lab.resources().benois.stream;return {stats:s?.stats,cells:s&&[...s.loaded.keys()],...lab.info()}});
    await p.screenshot({path:out+'/'+id+'.jpg',quality:98,scale:'css'});
    results.push({id,data,eye,look,fov,night});save(out+'/views.json',results);
    console.log(id,data.stats?.live,data.stats?.failed,data.draw.calls,data.draw.triangles,data.memory.geometries);
    assert.deepEqual(p.errors,[]);
  }
  await c.close();
}finally{await browser.close()}
