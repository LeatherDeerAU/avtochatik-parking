// Read the released HTML without injecting testing hooks into the game.
// Navigate with tap events and the on-screen arrows, including the last row.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {trips} from '../../dist/route-book.js';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='route-fit',version='B',...widths]=process.argv.slice(2);
const sizes=[[320,568],[568,320],[320,480],[360,740],[740,360],[390,844],[844,390],[412,892],[768,1024],[1024,768]];
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={version,cases:[],errors:[],problems:[]};
const store=()=>save(out+'/log.json',report);
const c=await context(browser,{hasTouch:true,isMobile:true,viewport:{width:320,height:568},deviceScaleFactor:1.55});
const p=await pageFor(c);report.errors=p.errors;
const tap=s=>p.locator(s).first().tap({timeout:4200});
const shot=s=>p.screenshot({path:out+'/'+s+'.jpg',quality:94,scale:'css'});
async function select(key){
  const row=p.locator('#trip-list [data-trip='+key+']');
  for(let turn=0;turn<20;turn++){
    const dir=await row.evaluate(el=>{
      const r=el.getBoundingClientRect(),catalog=el.parentElement.parentElement;
      const top=catalog.getBoundingClientRect().top, end=top+catalog.clientHeight-document.getElementById('trip-catalog-nav').offsetHeight;
      if(r.top<top-1)return -1;
      if(r.bottom>end+1)return 1;
      return 0;
    });
    if(!dir){await row.tap({timeout:4600});return}
    await tap(dir<0?'#trip-prev':'#trip-more');
  }
  throw Error('Cannot reach a fully visible row for '+key);
}
async function check(group){
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const q=await p.evaluate(()=>{
    const $=s=>document.querySelector(s),box=el=>el.getBoundingClientRect();
    const card=$('#journey'),current=$('#trip-list [aria-pressed=true]'),catalog=$('.trip-catalog');
    const issues=[],gap=(r,s)=>Math.max(s.x-r.right,r.x-s.right,s.y-r.bottom,r.y-s.bottom);
    const checkHit=el=>{
      const r=box(el),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      if(!el.contains(t))issues.push('hit '+(el.id||el.textContent)+' → '+(t?.id||t?.textContent?.slice(0,20)));
      if(r.x<box(card).x-1||r.right>box(card).right+1)issues.push('edge '+(el.id||el.textContent));
    };
    const tabs=[...document.querySelectorAll('#trip-tabs button:not([hidden])')];
    for(const el of [...tabs,current,$('#trip-index'),$('#trip-close'),$('#trip-go')])checkHit(el);
    const gaps=tabs.slice(1).map((el,i)=>gap(box(el),box(tabs[i])));
    if(gaps.some(t=>t<3))issues.push('tabs '+Math.min(...gaps).toFixed(2));
    const end=box(catalog).top+catalog.clientHeight-$('#trip-catalog-nav').offsetHeight;
    if(box(current).bottom>end+1||box(current).top<box(catalog).top-1)issues.push('partial row');
    for(const sel of ['#journey','#trip-tabs','.trip-top','.trip-body','.trip-text','#trip-list','.trip-foot','.trip-actions']){
      const delta=$(sel).scrollWidth-$(sel).clientWidth;
      if(delta>1)issues.push('overflow '+sel+' '+delta);
    }
    const read=$('#trip-read'),area=$('.trip-text');
    if(read.hidden!==(area.scrollHeight-area.clientHeight<=1))issues.push('missing detail control');
    if(!read.hidden)checkHit(read);
    const map=$('#trip-map');
    if(!map.hidden){
      checkHit(map);
      if(gap(box(map),box($('#trip-name')))<0)issues.push('map overlaps heading');
    }
    return {selected:current.dataset.trip||current.dataset.task,width:innerWidth,height:innerHeight,
      minGap:Math.min(...gaps),scroll:area.scrollHeight-area.clientHeight,
      hint:read.hidden?null:read.textContent,paired:!$('#trip-share').hidden,issues};
  });
  const {width:w,height:h}=p.viewportSize();
  if(q.width!==w||q.height!==h){
    q.issues.push('viewport expanded');
    q.bounds=await p.evaluate(w=>({
      html:document.documentElement.scrollWidth,window:innerWidth,scale:visualViewport.scale,
      edges:[...document.querySelectorAll('body *')].map(e=>{
        const r=e.getBoundingClientRect();
        return [e.tagName,e.id,e.className?.baseVal||String(e.className),Math.round(r.left),Math.round(r.right),Math.round(r.width)];
      }).filter(t=>t[5]>0&&(t[4]>w||t[3]<-1)).slice(0,20)
    }),w);
  }
  const label=w+'x'+h+'-'+group+'-'+q.selected;
  if(q.issues.length||group==='book'&&['garden','rescue','deploy'].includes(q.selected)||group!=='book'){
    await shot(label);q.image=label+'.jpg';
  }
  if(group!=='rotation'&&q.hint){
    await tap('#trip-read');
    q.more=await p.evaluate(()=>{
      const body=document.querySelector('.trip-text'),copy=document.getElementById('trip-copy');
      const r=copy.getBoundingClientRect();
      return {atEnd:Math.abs(body.scrollTop+body.clientHeight-body.scrollHeight)<=1,
        copyHit:copy.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),
        text:document.getElementById('trip-read').textContent};
    });
    if(!q.more.atEnd||q.paired&&!q.more.copyHit||q.more.text!=='К цели ↑')q.issues.push('unreachable advice');
    if(q.paired)await shot(label+'-bottom');
    await tap('#trip-read');
    if(!await p.evaluate(()=>document.querySelector('.trip-text').scrollTop===0))q.issues.push('return to goal');
  }
  report.cases.push({group,requested:[w,h],...q});
  if(q.issues.length){
    report.problems.push([label,q.issues]);store();console.log('problem',label,q.issues);
  }
  assert.deepEqual(p.errors,[]);return q;
}
try{
  await go(p,target(version,'guide=deploy'));await p.waitForSelector('#journey[open]');
  await p.waitForFunction(()=>document.querySelector('#loading').hidden);
  for(const [w,h] of sizes){
    if(widths.length&&!widths.includes(String(w)))continue;
    await p.setViewportSize({width:w,height:h});await p.waitForTimeout(360);
    const current=await check('rotation');
    assert.equal(current.selected,'deploy');
    await tap('[data-chapter=club]');await check('club');
    await tap('[data-chapter=pair]');await tap('[data-trip=garage]');await check('convoy');
    await tap('[data-chapter=start]');await tap('#trip-index');
    await tap('[data-filter=left]');
    for(const {key} of trips){
      await select(key);
      const q=await check('book');
      assert.equal(q.selected,key);
    }
    await tap('#trip-index');await tap('[data-chapter=city]');await select('deploy');
    const final=await check('back');
    assert.equal(final.selected,'deploy');
    console.log(w,h,report.cases.length,report.problems.length);store();
  }
  assert(report.cases.length>0);assert.equal(report.problems.length,0);report.passed=true;
}catch(e){
  report.error=String(e.stack);console.error(report.error);
  await shot('failure').catch(()=>{});process.exitCode=1;
}finally{store();await browser.close()}

