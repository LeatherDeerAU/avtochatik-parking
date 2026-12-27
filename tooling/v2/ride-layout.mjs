import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {fordInputs} from './guide-inputs.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='ride-layout',v='B',...routes]=process.argv.slice(2);
const sizes=[[390,844],[844,390],[320,568],[568,320],[320,480],[360,720],[667,375],[1024,768],[768,1024],[1180,720]];
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={issues:[],rows:[]};
const store=()=>save(out+'/log.json',report);
function probe(){
  const controls=['#trip-hud','#ride-menu','#layout','#trip-access','#touch-brake','#touch-slide','#joystick',
    '#place','#time-toggle','#help-toggle','#drive-audio','#photo-toggle','#trail-open','#trail-scan','#trail-recover',
    '#enter-car','#district-map','#winch-open','#winch-toggle','#winch-assist','#winch-reel','#winch-next'];
  const issues=[],boxes=[];
  for(const key of controls){
    const e=document.querySelector(key);
    const {x,y,width:w,height:h}=e.getBoundingClientRect();
    if(!w||!h||e.hidden||getComputedStyle(e).visibility==='hidden')continue;
    if(x<-.5||y<-.5||x+w>innerWidth+.5||y+h>innerHeight+.5)issues.push('edge '+key);
    const t=document.elementFromPoint(x+w/2,y+h/2);
    if(!e.contains(t)&&!e.disabled)issues.push(key+' under '+(t?.id||t?.className));
    for(const [b,r,s,u,v] of boxes){
      if(Math.min(x+w,r+u)-Math.max(x,r)>2&&Math.min(y+h,s+v)-Math.max(y,s)>2)issues.push('overlap '+key+' '+b);
    }
    boxes.push([key,x,y,w,h]);
  }
  const expanded=document.body.classList.contains('ride-expanded');
  const has=k=>boxes.some(b=>b[0]==='#'+k);
  if(!has('ride-menu')||!has('trip-hud')||!has('joystick')||!has('touch-brake'))issues.push('missing controls');
  if(expanded!==has('place')||expanded!==has('photo-toggle')||has('enter-car'))issues.push('menu state');
  if(lab.trail&&expanded!==has('trail-open'))issues.push('trail tools');
  const map=document.getElementById('minimap');
  const m=map.getBoundingClientRect();
  if(m.width<85||m.height<55||getComputedStyle(map).visibility==='hidden')issues.push('missing minimap');
  if(m.left<0||m.top<0||m.right>innerWidth||m.bottom>innerHeight)issues.push('map beyond screen');
  for(const [b,r,s,u,v] of boxes){
    if(Math.min(m.right,r+u)-Math.max(m.left,r)>2&&Math.min(m.bottom,s+v)-Math.max(m.top,s)>2)issues.push('map covered by '+b);
  }
  return {issues,boxes,speed:lab.state.speed,expanded,map:map.offsetWidth,area:[m.x,m.y,m.width,m.height]};
}
try{
 for(const route of routes.length?routes:['ford','brick']){
  const c=await context(browser,{hasTouch:true,isMobile:true,viewport:{width:390,height:844},deviceScaleFactor:1.2});
  const p=await pageFor(c);p.setDefaultTimeout(4500);await instrument(p);
  try{
    await go(p,target(v,'guide='+route));await p.waitForSelector('#trip-go:visible');
    await p.locator('#trip-go').tap();
    await p.waitForFunction(()=>!document.getElementById('journey').open&&lab.state.driving);
    await p.waitForTimeout(740);
    if(route==='ford')await p.evaluate(commands=>lab.begin({commands,duration:20e3}),fordInputs());
    else await p.keyboard.down('KeyW');
    await p.waitForSelector('#ride-menu:visible');
    for(const [width,height] of sizes){
      await p.setViewportSize({width,height});
      for(let n=0;n<2;n++){
        const key=route+'-'+width+'x'+height+'-'+n;
        if(n)await p.locator('#ride-menu').tap();
        await p.waitForTimeout(70);
        const info=await p.evaluate(probe);
        if(!!n!==info.expanded)info.issues.push('toggle');
        if(info.issues.length||[390,844,320,568,1024].includes(width))await p.screenshot({path:out+'/'+key+'.jpg',quality:92,scale:'css'});
        if(info.issues.length){report.issues.push([key,info.issues]);console.log(key,info.issues)}
        report.rows.push({key,...info});store();
        if(n)await p.keyboard.press('Escape');
      }
    }
    assert.deepEqual(p.errors,[]);console.log(route,report.rows.length,report.issues.length);
  }finally{await c.close()}
 }
 assert.deepEqual(report.issues,[]);report.passed=true;
}finally{store();await browser.close()}
