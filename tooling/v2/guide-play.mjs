import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync} from 'node:fs';
import {raceInputs,fordInputs} from './guide-inputs.mjs';
import assert from 'node:assert/strict';
const [name='guide-drive',v='B',...sizes]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
 for(const [w,h,touch] of [[1280,720,false],[390,844,true],[844,390,true],[360,720,true]]){
  if(sizes.length&&!sizes.includes(String(w)))continue;
  const c=await context(browser,{viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1.75});
  const p=await pageFor(c);await instrument(p);
  p.setDefaultTimeout(7500);
  const cdp=await c.newCDPSession(p);
  const tap=sel=>touch?p.locator(sel).first().tap():p.locator(sel).first().click();
  const down=async(k,sel,y=.5)=>{
    if(!touch)return p.keyboard.down(k);
    const r=await p.locator(sel).boundingBox();
    return cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(r.x+r.width*.5),y:Math.round(r.y+r.height*y),id:1}]});
  };
  const up=k=>touch?cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}):p.keyboard.up(k);
  const shot=async label=>{
    if(await p.locator('#journey[open]').isVisible()){
      await p.evaluate(()=>Promise.all([...document.querySelectorAll('#trip-list img')].map(img=>img.decode())));
      await p.waitForTimeout(330);
    }
    const row=await p.evaluate(()=>{
      const val=id=>document.getElementById(id)?.innerText;
      const s=lab.trail?.view.self;
      return {pose:lab.info(),status:val('trip-status'),tip:val('trip-tip'),entry:val('trip-entry'),trip:val('trip-name'),
        runs:JSON.parse(localStorage.getItem('parking.journeys.1')||'{}'),t:performance.now(),
        rig:s&&{z:s.z,x:s.x,four:s.fourHigh,low:s.lowRange,rope:s.rope?.id,aim:lab.trail.winch.aim?.id},
        step:lab.step,race:document.getElementById('race-dialog').open?val('race-dialog'):null,driving:lab.state.driving};
    });
    report.push({w,h,label,row,errors:p.errors});save(out+'/log.json',report);
    await p.screenshot({path:out+'/'+w+'-'+label+'.jpg',quality:94,scale:'css'});
    console.log(w,label,row.status,row.tip,row.rig?.z,row.step,Object.keys(row.runs),row.pose.speed.toFixed(2));
    return row;
  };
  const start=async id=>{
    const selected=await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip');
    assert.equal(selected,id);
    await tap('#trip-go');await p.waitForFunction(()=>!document.getElementById('journey').open);
    if(id!=='ferrum')await p.waitForSelector('#trip-hud:visible');
  };
  const finished=async(id,timeout=12500)=>{
    await p.waitForSelector('#trip-hud.finished',{timeout});
    const row=await shot(id+'-finish');assert(row.runs[id]>0,id);
    return row;
  };
  try{
    await go(p,target(v,'benois',1));
    await p.waitForFunction(()=>document.querySelector('#loading').hidden);
    if(!touch)await p.keyboard.press('KeyJ');else await tap('#daily-open');
    await start('parking');await p.waitForTimeout(540);
    if(!touch){
      await p.keyboard.press('KeyE');await p.waitForTimeout(180);await shot('look');
      await p.keyboard.press('KeyE');await p.waitForTimeout(240);
      assert(!await p.evaluate(()=>lab.resources().session));
    }
    if(!touch&&process.env.RECOVER==='1'){
      const origin=await p.evaluate(()=>lab.info().position);
      await p.keyboard.down('KeyW');await p.waitForTimeout(1860);
      await p.keyboard.down('KeyD');await p.waitForTimeout(990);
      await p.keyboard.up('KeyD');await p.keyboard.up('KeyW');
      await p.keyboard.down('Space');await p.waitForTimeout(620);await p.keyboard.up('Space');
      const align=await shot('off-course');
      assert.match(align.tip,/Выровняй по рамке/);
      assert(!align.runs.parking);
      await tap('#trip-hud');await shot('restart');
      assert.equal(await p.locator('#trip-go').innerText(),'Сначала');
      await start('parking');await p.waitForTimeout(610);
      assert.deepEqual((await shot('fresh')).pose.position,origin);
    }
    await shot('parking-start');
    await down('KeyW','#joystick',.14);
    await p.waitForTimeout(2870);await shot('approach');
    await p.waitForFunction(()=>document.getElementById('trip-tip').textContent.startsWith('Тормози'),null,{timeout:6500});
    const at=await p.evaluate(()=>({now:performance.now(),p:lab.info(),distance:document.getElementById('trip-status').innerText}));
    if(!touch&&process.env.RECOVER==='1'){
      await p.waitForTimeout(1150);await p.keyboard.up('KeyW');
      await p.keyboard.down('Space');await p.waitForTimeout(650);await p.keyboard.up('Space');
      const overrun=await shot('overrun');
      assert.match(overrun.tip,/Сдай назад/);assert(!overrun.runs.parking);
      await p.keyboard.down('KeyS');
      await p.waitForFunction(()=>document.getElementById('trip-tip').textContent.startsWith('Тормози'),null,{timeout:4200});
      await p.waitForTimeout(185);await p.keyboard.up('KeyS');
    }else await p.waitForTimeout(175);
    await up('KeyW');await down('Space','#touch-brake');
    const brake=await p.evaluate(()=>performance.now());
    report.push({w,label:'reaction',at,delay:brake-at.now});
    await p.waitForTimeout(490);await shot('brake');
    await finished('parking',3500);await up('Space');
    await tap('#arrival-map');
    await shot('after-parking');
    await tap('#trip-index');await shot('index');
    assert.equal(await p.locator('#trip-list [data-trip]').count(),23);
    await tap('[data-filter=left]');await shot('remaining');
    assert.equal(await p.locator('#trip-list [data-trip]').count(),22);
    assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),'ferrum');
    await tap('[data-filter=done]');await shot('completed');
    assert.equal(await p.locator('#trip-list [data-trip]').count(),1);
    assert.equal(await p.locator('#trip-go').innerText(),'Повторить');
    await tap('#trip-index');
    assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),'ferrum');
    if(touch||process.env.RECOVER==='1'){
      await tap('#trip-garage');
      await go(p,target(v,'benois',1));await p.waitForFunction(()=>document.querySelector('#loading').hidden);
      await tap('#daily-open');assert.equal((await shot('reload')).trip,'До Феррума');
      assert.deepEqual(p.errors,[]);continue;
    }
    const words=raceInputs('ferrum',0);
    await start('ferrum');
    await p.evaluate(commands=>lab.begin({commands,duration:40e3}),words);
    await p.waitForTimeout(6300);await shot('ferrum');
    await p.waitForSelector('[data-trip-next=brick]',{timeout:38000});
    await p.evaluate(()=>lab.active=false);
    const finish=await shot('ferrum-finish');
    assert(finish.runs.ferrum>20);assert(!finish.race.includes('Пауза'));
    await tap('#race-dialog button:text("Карта миссий")');await tap('[data-chapter=forest]');
    await start('ridge');await p.waitForTimeout(860);await shot('ridge');
    await p.keyboard.down('KeyW');await finished('ridge',19000);await p.keyboard.up('KeyW');
    await tap('#arrival-map');await start('ford');await p.waitForTimeout(760);
    await p.evaluate(commands=>lab.begin({commands,duration:20000}),fordInputs());
    await p.waitForTimeout(6600);await shot('ford');
    await finished('ford',11000);await p.evaluate(()=>lab.active=false);
    await tap('#arrival-map');await tap('[data-trip=peat] .pick');await start('peat');await p.waitForTimeout(900);
    await p.keyboard.down('KeyW');
    await p.waitForFunction(()=>lab.trail.view.self.z<890&&Math.abs(lab.state.speed)<.16,null,{timeout:18000});
    await p.waitForTimeout(360);await shot('peat-stuck');
    await p.keyboard.up('KeyW');
    for(let i=0;i<36;i++){
      if(await p.evaluate(()=>lab.trail.winch.aim?.id==='p:1'))break;
      await p.keyboard.press('KeyQ');
    }
    await p.keyboard.press('KeyF');await p.waitForFunction(()=>!!lab.trail.view.self.rope);
    await p.keyboard.down('KeyL');await p.keyboard.down('KeyW');
    await p.waitForTimeout(1770);await shot('peat-pull');
    await p.waitForFunction(()=>lab.trail.view.self.z<875,null,{timeout:14000});
    await p.keyboard.up('KeyL');
    if(await p.evaluate(()=>!!lab.trail.view.self.rope))await p.keyboard.press('KeyF');
    await finished('peat',18000);await p.keyboard.up('KeyW');
    await tap('#arrival-map');await shot('after-five');
    if(process.env.FULL==='1'){
      await tap('#trip-index');await tap('[data-filter=left]');
      const current=await p.evaluate(()=>JSON.parse(localStorage.getItem('parking.journeys.1')));
      assert.equal(await p.locator('#trip-list [data-trip]').count(),23-Object.keys(current).length);
      assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),'sand');
      await shot('next-after-five');await tap('#trip-index');
      const {finishGuide}=await import('./collection.mjs');
      await finishGuide({p,browser,start,tap,shot,finished,v,out});
      assert.deepEqual(p.errors,[]);continue;
    }
    await tap('[data-chapter=city]');await tap('[data-trip=brick]');await start('brick');
    await p.keyboard.down('KeyW');await p.waitForTimeout(6800);await shot('brick');
    await finished('brick',16000);await p.keyboard.up('KeyW');
    await p.keyboard.down('Space');await p.waitForTimeout(1800);await p.keyboard.up('Space');
    await go(p,target(v,'benois',1));await p.waitForFunction(()=>document.querySelector('#loading').hidden);
    await tap('#daily-open');const stored=await shot('reload');
    for(const id of ['parking','ridge','ferrum','ford','peat','brick'])assert(stored.runs[id]>0,id);
    assert.deepEqual(p.errors,[]);
  }catch(error){
    await shot('issue').catch(()=>{});
    console.log('ERROR',w,String(error.stack).slice(0,900));process.exitCode=1;
  }finally{await c.close()}
 }
}finally{await browser.close()}
