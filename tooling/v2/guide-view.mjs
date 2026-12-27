import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='ux',v='B',...sizes]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
 for(const [w,h,touch] of [[1280,720,false],[390,844,true],[844,390,true],[320,568,true],[568,320,true],[360,720,true],[1440,900,false],[667,375,true],[768,1024,true],[1024,768,true]]){
  if(sizes.length&&!sizes.includes(String(w)))continue;
  const c=await context(browser,{viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1.75});
  const p=await pageFor(c);await instrument(p);
  p.setDefaultTimeout(16500);
  const tap=sel=>touch?p.locator(sel).first().tap():p.locator(sel).first().click();
  const shot=async label=>{
    await p.waitForTimeout(370);
    const data=await p.evaluate(()=>{
      const rect=el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return [x,y,width,height,el.scrollHeight-el.clientHeight,el.scrollWidth-el.clientWidth].map(Math.round);
      };
      const a=['#daily-open','#garage','.actions','.participants','#journey','.trip-catalog','.trip-text','#trip-go','#trip-hud','#trip-access','#recovery','#trail-tools','.map-card','.mode-pill','#joystick','.touch-pedals','#trail-panel','#race-dialog'];
      return {visible:Object.fromEntries(a.map(id=>[id,rect(document.querySelector(id))]).filter(([,r])=>r[2])),
        status:document.querySelector('#trip-status').innerText,tip:document.querySelector('#trip-tip').innerText,title:document.querySelector('#trip-name').innerText,
        empty:[...document.querySelectorAll('#journey img')].filter(o=>o.src&&o.naturalWidth===0).map(o=>o.src),info:lab.info(),size:[innerWidth,innerHeight]};
    });
    report.push({w,h,label,data,errors:p.errors});save(out+'/views.json',report);
    await p.screenshot({path:out+'/'+w+'-'+label+'.jpg',quality:94,scale:'css'});
    console.log(w,label,data.info.place,data.info.driver,data.visible['.trip-text']?.[4],data.status,data.empty.length);
    assert.deepEqual(data.empty,[]);
    const controls=await p.evaluate(()=>{
      if(!document.getElementById('journey').open)return [];
      const b=[...document.querySelectorAll('#trip-tabs button:not([hidden]),#trip-close,#trip-index,#trip-go')];
      const rect=el=>el.getBoundingClientRect();
      return b.filter(el=>{
        const r=rect(el);
        return (el.nextElementSibling&&!el.nextElementSibling.hidden&&el.parentElement.id==='trip-tabs'&&
          rect(el.nextElementSibling).left-r.right<3)||
          !el.contains(document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5));
      }).map(el=>el.innerText);
    });
    assert.deepEqual(controls,[]);
    assert.deepEqual(p.errors,[]);
  };
  try{
    await go(p,target(v,'benois',1));
    await p.waitForFunction(()=>document.querySelector('#loading').hidden);
    await shot('garage');
    if(!touch)await p.keyboard.press('KeyJ');else await tap('#daily-open');
    await shot('first');
    await tap('#trip-index');await shot('all');
    assert.equal(await p.locator('#trip-list [data-trip]').count(),22);
    assert(await p.locator('[data-filter=done]').isDisabled());
    await tap('[data-filter=left]');await tap('#trip-more');await shot('all-next');
    await tap('#trip-index');
    await tap('#trip-go');await p.waitForFunction(()=>!document.querySelector('#trip-hud').hidden);
    await shot('parking');
    await tap('#trip-hud');await tap('[data-chapter=city]');await tap('[data-trip=metal]');await shot('city');
    await tap('[data-chapter=forest]');await tap('[data-trip=peat]');await shot('peat-card');
    await tap('#trip-go');await p.waitForFunction(()=>lab.info().place==='shapki');
    await p.waitForTimeout(850);await shot('peat');
    await tap('#trail-open');await shot('map');
    await tap('#trip-from-map');await p.waitForFunction(()=>document.querySelector('#journey').open);
    await tap('[data-trip=large]');await shot('north-card');
    await tap('#trip-go');await p.waitForFunction(()=>lab.info().place==='north');
    await p.waitForTimeout(800);await shot('north');
    await tap('#trip-hud');await tap('[data-chapter=pair]');await shot('pair');
    await tap('[data-trip=garage]');await shot('convoy-card');
    await tap('#trip-go');await p.waitForFunction(()=>lab.info().connected&&lab.info().place==='benois'&&!document.querySelector('#trip-hud').hidden);
    await shot('convoy-start');
    assert(await p.locator('#minimap').isVisible());
    await tap('#district-map');await shot('convoy-map');
    assert.equal(await p.locator('#district-map').getAttribute('aria-pressed'),'true');
    await tap('#district-map');
    assert.equal(await p.locator('#district-map').getAttribute('aria-pressed'),'false');
    assert(await p.locator('#trip-status').innerText().then(s=>s.includes('Колонна')));
    await tap('#trip-hud');await tap('#trip-garage');
    await p.waitForFunction(()=>lab.info().place==='benois'&&!lab.state.driving);
    if(!touch)await p.keyboard.press('KeyJ');else await tap('#daily-open');
    await tap('[data-chapter=club]');await tap('[data-task=owner]');await shot('owner');
    await tap('#trip-index');await tap('#trip-index');
    assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-task'),'owner');
    await tap('#trip-garage');await p.waitForFunction(()=>lab.info().place==='benois'&&!lab.state.driving);
    await tap('#race-open');await shot('races');
    await tap('#race-close');
    await tap('#trail-enter');await p.waitForFunction(()=>lab.info().place==='shapki');
    await p.waitForTimeout(780);await shot('free-trail');
    await tap('#trip-access');await tap('#trip-garage');await p.waitForFunction(()=>lab.info().place==='benois');
  }catch(error){
    await p.screenshot({path:out+'/'+w+'-issue.jpg',scale:'css'}).catch(()=>{});
    console.log('ERROR',w,String(error).slice(-600));
    process.exitCode=1;
  }finally{await c.close()}
 }
}finally{await browser.close()}
