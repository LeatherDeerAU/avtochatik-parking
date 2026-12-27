import {launch,context,pageFor,target,root,save} from './browser.mjs';
import {mkdirSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const [name='map',v='B',...sizes]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
const url=new URL('/route-map.html',target(v,'benois')).href;
assert.deepEqual(readFileSync(root+'map.html'),readFileSync('dist/route-map.html'));
try{
 for(const [w,h,touch] of [[1280,720,false],[390,844,true],[844,390,true],[360,720,true],[1440,900,false]]){
  if(sizes.length&&!sizes.includes(String(w)))continue;
  const c=await context(browser,{viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1.75});
  const p=await pageFor(c);p.setDefaultTimeout(7500);
  const tap=sel=>touch?p.locator(sel).first().tap():p.locator(sel).first().click();
  const shot=async label=>{
    await p.waitForTimeout(100);
    const data=await p.evaluate(()=>{
      const pos=s=>{
        const el=document.querySelector(s),{x,y,width,height}=el.getBoundingClientRect();
        return [x,y,width,height,el.scrollHeight-el.clientHeight,el.scrollWidth-el.clientWidth].map(Math.round);
      };
      return {page:[innerWidth,innerHeight,document.documentElement.scrollWidth,document.documentElement.scrollHeight],
        garage:pos('svg'),action:pos('#action'),bar:pos('#position'),meter:document.querySelector('#meter').textContent,
        key:document.querySelector('nav [aria-pressed=true]').dataset.key,href:document.querySelector('#action').href,
        pointer:document.querySelector('#pointer').getAttribute('transform')};
    });
    report.push({w,h,label,data,errors:p.errors});save(out+'/views.json',report);
    await p.screenshot({path:out+'/'+w+'-'+label+'.jpg',quality:96,scale:'css',fullPage:true});
    console.log(w,label,data.page.join(' '),data.key,data.meter);
    assert.deepEqual(p.errors,[]);assert.equal(w,data.page[2]);
    return data;
  };
  try{
    await p.goto(url);
    const garage=await shot('garage');
    assert.equal(garage.key,'garage');assert.equal(garage.meter,'0 м');
    for(const k of ['garden','metal']){
      await tap('[data-key='+k+']');await tap('#play');
      await p.waitForFunction(()=>Number(document.querySelector('#position').value)>10);
      await tap('#play');
      const value=Number(await p.locator('#position').inputValue());assert(value>10);
      await p.waitForTimeout(100);assert.equal(Number(await p.locator('#position').inputValue()),value);
      const b=await p.locator('#position').boundingBox();
      if(touch)await p.touchscreen.tap(b.x+b.width*.66,b.y+b.height/2);
      else await p.mouse.click(b.x+b.width*.66,b.y+b.height/2);
      const d=await shot(k);assert.equal(d.key,k);assert(parseInt(d.meter)>800);assert.notEqual(d.pointer,garage.pointer);
      assert.equal(new URL(d.href).searchParams.get('guide'),k);
      assert.equal(new URL(d.href).origin,new URL(url).origin);
      assert.equal(new URL(p.url()).hash,'#'+k);
      if(k==='metal'){
        const whole=await p.locator('svg').getAttribute('viewBox');
        await tap('#zoom');
        const zoomed=await p.locator('svg').getAttribute('viewBox');assert.notEqual(whole,zoomed);
        await shot('zoom');
        const m=await p.locator('svg').boundingBox();
        await p.mouse.move(m.x+m.width*.45,m.y+m.height*.4);await p.mouse.down();
        await p.mouse.move(m.x+m.width*.7,m.y+m.height*.2,{steps:10});await p.mouse.up();
        assert.notEqual(await p.locator('svg').getAttribute('viewBox'),zoomed);
        await tap('#zoom');assert.equal(await p.locator('svg').getAttribute('viewBox'),whole);
      }
    }
    await p.goto(url+'#garden');await p.waitForSelector('[data-key=garden][aria-pressed=true]');assert.equal(await p.locator('[aria-pressed=true]').getAttribute('data-key'),'garden');
    if([1280,390,844].includes(w)){
      await tap('#action');await p.waitForSelector('#journey[open]',{timeout:35000});
      assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),'garden');
      await p.waitForFunction(()=>document.querySelector('#loading').hidden);
      await p.screenshot({path:out+'/'+w+'-card.jpg',quality:96,scale:'css'});
      const opened=p.waitForEvent('popup');await tap('#trip-map');const q=await opened;
      await q.waitForSelector('[aria-pressed=true]');assert.equal(q.url(),url+'#garden');
      await q.close();assert.deepEqual(p.errors,[]);
    }
    if(w===1280){
      await p.goto(pathToFileURL(root+'map.html').href+'#metal');
      const a=await p.locator('#action').getAttribute('href');
      assert.equal(a,'http://127.0.0.1:4361/?online=0&guide=metal');
    }
  }catch(error){
    await p.screenshot({path:out+'/'+w+'-issue.jpg',scale:'css'}).catch(()=>{});
    console.log('ERROR',w,String(error).slice(-600));process.exitCode=1;
  }finally{await c.close()}
 }
}finally{await browser.close()}
