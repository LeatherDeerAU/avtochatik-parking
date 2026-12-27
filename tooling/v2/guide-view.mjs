import {launch,context,pageFor,go,root,save,ports} from './browser.mjs';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const [name='ux',v='B',...sizes]=process.argv.slice(2);
const out=resolve(root,'runs',name);
const url='http://127.0.0.1:'+(process.env.GAME_PORT||ports[v])+'/?online=0';
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
 for(const [width,height] of [[1280,800],[390,844]]){
  if(sizes.length&&!sizes.includes(String(width)))continue;
  const touch=width<500;
  const c=await context(browser,{viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
  const p=await pageFor(c);p.setDefaultTimeout(14000);
  const tap=sel=>touch?p.tap(sel):p.click(sel);
  const wait=ms=>p.waitForTimeout(ms);
  const shot=async(label,delay=300)=>{
    if(delay)await wait(delay);
    await p.screenshot({path:out+'/'+width+'-'+label+'.jpg',quality:94,scale:'css'});
    console.log(width,label);
  };
  const measure=async(label)=>{
    const data=await p.evaluate(()=>new Promise(resolve=>{
      const gl=document.querySelector('#world canvas').getContext('webgl2');
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      const gpu=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      let start,n=0;
      requestAnimationFrame(function tick(t){
        if(!start)start=t;else n++;
        if(t-start<3500)requestAnimationFrame(tick);
        else resolve({gpu,fps:Math.round(n*10000/(t-start))/10,frames:n,ms:t-start});
      });
    }));
    console.log(label,data);report.push({width,label,...data});
  };
  try{
    await go(p,url);await p.waitForSelector('#loading',{state:'hidden',timeout:60000});
    await shot('garage');await measure('garage');
    await tap('[data-person="1"]');await shot('jimny',850);
    await tap('#rev');await shot('rev',190);
    await tap('#blink');await shot('lights',65);
    await tap('#time-toggle');await shot('day',1200);
    if(!touch)await p.keyboard.press('ArrowLeft');else await tap('[data-person="0"]');
    await wait(800);
    await tap('#daily-open');await shot('city');
    await tap('#trip-index');assert.equal(await p.locator('#trip-list article').count(),23);
    await tap('#trip-index');
    for(const id of ['city','forest']){
      await tap('[data-chapter='+id+']');
      assert.equal(await p.locator('#trip-list article').count(),6);
      await tap('#atlas button:nth-of-type(4)');
      const key=id==='city'?'benois':'peat';
      assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),key);
      await shot(id+'-map');
    }
    await tap('[data-chapter=free]');await shot('free');
    await tap('[data-chapter=pair]');await shot('club');
    await tap('#trip-close');
    await tap('#enter-car');await p.waitForSelector('#nearby:visible');
    await shot('drive',1000);await measure('drive');
    if(!touch){await p.keyboard.press('v');await shot('high');await p.keyboard.press('v');await wait(300);await p.keyboard.press('Enter')}
    else await tap('#nearby');
    await p.waitForSelector('#trip-hud:visible');await shot('parking');
    await p.keyboard.down('w');
    const driving=measure('parking-motion');
    await p.waitForFunction(()=>document.querySelector('#trip-tip').textContent.startsWith('Тормози'),null,{timeout:20000});
    await wait(160);await p.keyboard.up('w');await p.keyboard.down('Space');
    await p.waitForSelector('#arrival[open]');await driving;await p.keyboard.up('Space');await shot('finish');
    await tap('#arrival-next');await p.waitForSelector('body.racing');await shot('next',700);
    await p.keyboard.press('Escape');await tap('#race-dialog button:text("Выйти из гонки")');
    await tap('[data-branch=city]');await shot('progress');
    assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),'ferrum');
    await tap('#trip-close');
    assert.equal(await p.locator('[data-quick=ferrum]').count(),1);
    await tap('[data-quick=ridge]');await p.waitForSelector('body[data-lesson=ridge]',{timeout:45000});
    await tap('#trip-hud');await tap('[data-trip=sand] .play');
    await p.waitForSelector('body[data-lesson=sand]',{timeout:45000});await shot('sand',1400);
    await tap('#trip-hud');await tap('#trip-free');await p.waitForSelector('#nearby:visible');await shot('shapki');
    await tap('#nearby');await p.waitForSelector('body[data-lesson=sand]');
    await tap('#trip-hud');await tap('[data-trip=ridge] .play');await wait(700);await shot('ridge');
    await p.keyboard.down('w');await measure('ridge-motion');await p.waitForSelector('#arrival[open]',{timeout:35000});await p.keyboard.up('w');await shot('forest-finish');
    await tap('#arrival-next');await p.waitForSelector('body[data-lesson=ford]');await shot('ford');
    assert.deepEqual(p.errors,[]);
  }catch(e){console.error(e);await shot('issue').catch(()=>{});process.exitCode=1}
  finally{report.push({width,errors:p.errors});save(out+'/'+width+'-views.json',report.filter(r=>r.width===width));await c.close()}
 }
}finally{await browser.close()}
