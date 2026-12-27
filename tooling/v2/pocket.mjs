// Entry checks on small touch screens. No game code interception.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='pocket',version='B',...widths]=process.argv.slice(2);
const sizes=[[320,568],[568,320],[320,480],[667,375],[360,740],[740,360],[390,844],[844,390],[412,892],[768,1024],[1024,768]];
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={version,cases:[],errors:[],problems:[]};
const store=()=>save(out+'/log.json',report);
const c=await context(browser,{hasTouch:true,isMobile:true,viewport:{width:320,height:568},deviceScaleFactor:1.55});
const p=await pageFor(c);report.errors=p.errors;
const tap=s=>p.locator(s).first().tap({timeout:3800});
async function check(group){
  await p.waitForTimeout(360);
  const x=await p.evaluate(group=>{
    const ids=group==='menu'?['#daily-open','#race-open','#camera-reset','#lineup','#aerial','.actions label','#enter-car',
      '#trail-enter','#help-toggle','#time-toggle','#photo-toggle','#reset-world','.participant']:
      group==='book'?['#trip-index','#trip-go','#trip-close','#trip-tabs [data-chapter]']:
      ['#trip-hud','#joystick','.touch-brake','#enter-car','#drive-audio','#reset-world','.mode-pill'];
    const issues=[],bounds=[];
    for(const pattern of ids){
      const elems=[...document.querySelectorAll(pattern)];
      if(!elems.length){issues.push('missing '+pattern);continue}
      for(const el of elems){
        const {x,y,width:w,height:h}=el.getBoundingClientRect();
        const key=el.id||el.dataset.chapter||(el.dataset.person?'car'+el.dataset.person:pattern);
        if(!w||!h||el.hidden){issues.push('hidden '+key);continue}
        const top=document.elementFromPoint(x+w/2,y+h/2);
        if(!el.contains(top))issues.push('hit '+key+' → '+(top?.id||top?.className||'-'));
        if(x<-.5||y<-.5||x+w>innerWidth+.5||y+h>innerHeight+.5)issues.push('edge '+key);
        for(const [b,r,t,u,v] of bounds){
          const dx=Math.min(x+w,r+u)-Math.max(x,r),dy=Math.min(y+h,t+v)-Math.max(y,t);
          if(dx>2&&dy>2)issues.push('overlap '+key+' '+b);
        }
        bounds.push([key,x,y,w,h]);
      }
    }
    return {group,issues,bounds,width:innerWidth,height:innerHeight};
  },group);
  const {width:w,height:h}=p.viewportSize();
  if(x.width!==w||x.height!==h)x.issues.push('viewport expanded '+x.width+'x'+x.height);
  const label=w+'x'+h+'-'+group;
  await p.screenshot({path:out+'/'+label+'.jpg',quality:94,scale:'css'});
  if(x.issues.length)report.problems.push([label,x.issues]);
  console.log(label,x.issues);report.cases.push({image:label+'.jpg',...x});store();
}
try{
  await go(p,target(version,'benois'));await p.waitForFunction(()=>document.querySelector('#loading').hidden);
  for(const [width,height] of sizes){
    if(widths.length&&!widths.includes(String(width)))continue;
    await p.setViewportSize({width,height});await check('menu');
    const bad=report.cases.at(-1).issues;
    if(bad.some(s=>s.includes('hit daily-open')||s.includes('hidden daily-open')))continue;
    await tap('#daily-open');await check('book');
    await tap('#trip-close');
  }
  await tap('#daily-open');await tap('#trip-go');await p.waitForSelector('#trip-hud:visible');
  for(const [width,height] of sizes){
    if(widths.length&&!widths.includes(String(width)))continue;
    await p.setViewportSize({width,height});await check('parking');
  }
  assert(report.cases.length>0);assert.deepEqual(p.errors,[]);assert.equal(report.problems.length,0);report.passed=true;
}catch(e){report.error=String(e.stack);console.error(report.error);process.exitCode=1}
finally{store();await browser.close()}

