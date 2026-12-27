import {launch,context,pageFor,go,target} from './browser.mjs';
import {campaigns,trip} from '../../dist/route-book.js';
import assert from 'node:assert/strict';

const browser=await launch();
try{
  const c=await context(browser,{viewport:{width:1280,height:800},deviceScaleFactor:1});
  await c.addInitScript(()=>{
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(node,...args){
      if(node instanceof AudioDestinationNode){
        window.meter=this.context.createAnalyser();
        connect.call(this,window.meter);
      }
      return connect.call(this,node,...args);
    };
  });
  const p=await pageFor(c);p.setDefaultTimeout(20000);
  const click=s=>p.click(s);
  const ready=async(route,online=0)=>{
    await go(p,target('B',route,online));
    await p.waitForSelector('#loading',{state:'hidden',timeout:60000});
  };
  await ready('place=benois&car=cayman');
  assert.equal(await p.textContent('#car-name'),'Cayman');
  await click('#rev');
  const volume=await p.waitForFunction(()=>{
    if(!window.meter)return;
    const wave=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(wave);
    return Math.max(...wave)>.002&&document.querySelector('#rev').innerText.includes('об/мин');
  });
  assert(await volume.jsonValue());
  for(let i=0;i<8;i++){
    await click('[data-person="'+i+'"]');
    assert(await p.innerText('#character span'));
    await click('#blink');
  }
  await click('#daily-open');
  for(const [section,,keys] of campaigns){
    for(const key of keys){
      await click('[data-chapter='+section+']');
      const pin='#atlas [data-pin='+key+']',card='[data-trip='+key+']';
      await p.hover(card);
      await p.waitForSelector(pin+'[aria-pressed=true]');
      await click(pin);
      assert.equal(await p.innerText('#trip-name'),trip[key].title);
      await click(card+' .play');
      if(trip[key].race){
        await p.waitForSelector('body.racing');
        await p.keyboard.press('Escape');
        await click('#race-dialog button:text("Маршруты")');
      }else{
        await p.waitForSelector('body[data-lesson='+key+']',{timeout:45000});
        await click('#trip-hud');
      }
      await p.waitForSelector('#journey[open]');
      console.log('Started',key);
    }
  }
  await click('#trial-menu');await p.waitForSelector('#race-dialog[open]');await click('#race-close');
  await click('#trail-enter');await p.waitForSelector('#nearby');
  assert.match(await p.innerText('#nearby'),/Вдоль косы/);
  await click('#trail-open');await click('#trip-from-map');
  assert.equal(await p.getAttribute('[data-chapter=forest]','aria-pressed'),'true');
  await ready('place=shapki&stop=ford&car=pajero&guide=ford');
  assert.equal(await p.innerText('#trip-name'),trip.ford.title);
  await click('#trip-close');assert.match(await p.textContent('#mode-label'),/Pajero/);
  await ready('place=benois&guide=garage&convoy=1',1);
  assert.equal(await p.getAttribute('[data-chapter=pair]','aria-pressed'),'true');
  assert(await p.isVisible('#trip-copy'));
  await ready('place=benois&guide=parking');
  assert.equal(await p.innerText('#trip-name'),trip.parking.title);
  assert.deepEqual(p.errors,[]);
  console.log('Passed: 12 starts, 8 vehicles, motor audio, free drive, trail panel, duel entry and links');
}finally{await browser.close()}
