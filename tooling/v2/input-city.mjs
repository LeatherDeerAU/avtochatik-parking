// Real keyboard, pointer, touch and select changes. The lab only reads state.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {carDescriptions} from '../../dist/vehicles.js';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='input-city',v='B',...sizes]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
try{
 for(const [w,h,touch] of [[1280,720,false],[390,844,true],[844,390,true],[320,568,true],[568,320,true],[360,720,true],[667,375,true],[740,360,true],[812,375,true],[1024,768,true],[768,1024,true]]){
  if(sizes.length&&!sizes.includes(String(w)))continue;
  const c=await context(browser,{viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1.75});
  const p=await pageFor(c);await instrument(p);
  p.setDefaultTimeout(15500);
  const tap=sel=>touch?p.locator(sel).first().tap():p.locator(sel).first().click();
  const key=k=>p.keyboard.press(k);
  const wait=(fn,arg,timeout=6000)=>p.waitForFunction(fn,arg,{timeout});
  const pause=n=>p.waitForTimeout(n);
  const shot=async label=>{
    const row=await p.evaluate(()=>{
      const val=id=>document.getElementById(id)?.textContent;
      const car=lab.selectedCar(),s=lab.state,{session}=lab.resources();
      const bounds={},occluded=[];
      for(const id of ['enter-car','trip-hud','district-map','minimap','layout','joystick','touch-slide','touch-brake','race-back','race-pause','race-boost','trip-access','meet-open','trail-open','winch-target']){
        const el=document.getElementById(id);if(!el?.offsetWidth)continue;
        const r=el.getBoundingClientRect();
        bounds[id]=[r.x,r.y,r.width,r.height].map(Math.round);
        const point=document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5);
        if(id!=='minimap'&&!el.contains(point))occluded.push([id,point?.id||point?.className]);
      }
      return {pose:lab.info(),stamp:performance.now(),wheels:car.wheels.map(w=>w.spin.rotation.x),
        driving:s.driving,model:s.participant,steering:s.steering,pivot:car.steeringPivot?.rotation.y,
        lean:car.group.rotation.z,speed:s.speed,hand:s.handbrake,foot:s.brake,debug:session?.panel.hidden===false,
        readout:val('speed-value'),labels:['marque','car-name','driver','car-year','touch-slide','mode-label'].map(val),
        visible:car.group.visible,bounds,occluded,ring:document.body.classList.contains('ring-map')};
    });
    report.push({w,h,label,row,errors:p.errors});save(out+'/log.json',report);
    await p.screenshot({path:out+'/'+w+'-'+label+'.jpg',quality:94,scale:'css'});
    console.log(w,label,row.model,row.pose.place,row.speed.toFixed(2),row.occluded);
    assert.deepEqual(p.errors,[]);
    return row;
  };
  const clear=r=>assert.deepEqual(r.occluded.filter(([k])=>k!=='layout'&&k!=='winch-target'),[]);
  const path=async id=>{await p.selectOption('#place',id);await wait(id=>lab.info().place===id,id,18000);await pause(950)};
  const press=async(k,ms)=>{await p.keyboard.down(k);await pause(ms);await p.keyboard.up(k)};
  try{
    await go(p,target(v,'benois',1));
    await p.waitForFunction(()=>document.querySelector('#loading').hidden);
    if(!touch){
      for(const [i,t] of carDescriptions.entries()){
        await tap('[data-person="'+i+'"]');await pause(1060);
        const car=await shot(t.profile);
        assert.equal(car.model,i);assert(car.visible);
        assert.deepEqual(car.labels,[t.brand,t.name,t.badge||t.owner,t.year,t.motorcycle?'ЗАДНИЙ':'РУЧНИК','Обзор']);
        assert.equal(car.wheels.length,t.motorcycle?2:4);
        assert.equal(await p.locator('[data-person][aria-pressed=true]').count(),1);
        assert.equal(await p.locator('[data-person][aria-pressed=true]').getAttribute('data-person'),String(i));
      }
    }
    await tap('[data-person="3"]');await pause(880);
    if(touch)await tap('#enter-car');else await key('KeyE');
    await wait(()=>lab.info().connected&&lab.resources().session.placed);
    await pause(450);
    const ride=await shot('bike-seat');assert(ride.driving&&ride.pose.connected);clear(ride);
    assert.equal(ride.labels.at(-1),carDescriptions[3].name);
    if(!touch){
      await key('F3');await pause(370);assert((await shot('network')).debug);
      await key('F3');await key('KeyB');await pause(240);assert((await shot('rings')).ring);
      await key('KeyB');
      await p.keyboard.down('KeyW');
      await wait(()=>lab.state.speed>4);
      await p.keyboard.down('KeyA');await wait(()=>Math.abs(lab.state.steering)>.06);
      await pause(85);
      const left=await shot('left');
      await p.keyboard.up('KeyA');await p.keyboard.up('KeyW');await p.keyboard.down('KeyD');
      await wait(a=>a*lab.state.steering<-.001,left.steering);await pause(105);
      const right=await shot('right');await p.keyboard.up('KeyD');
      assert(left.pivot*right.pivot<0&&Math.abs(left.lean)+Math.abs(right.lean)>.001);
      assert(left.wheels.every((k,i)=>Math.abs(k-ride.wheels[i])>.5));
      await p.keyboard.down('KeyX');await wait(()=>lab.state.handbrake>.08);
      assert((await shot('rear-brake')).hand>.06);await p.keyboard.up('KeyX');
      await p.keyboard.down('Space');await wait(()=>Math.abs(lab.state.speed)<.08);
      await pause(340);await p.keyboard.up('Space');
      await p.keyboard.down('KeyS');await wait(()=>lab.state.speed<-.17);await pause(240);
      assert((await shot('back')).speed<0);await p.keyboard.up('KeyS');
      await press('Space',640);
      await key('KeyJ');await p.waitForSelector('#journey[open]');await pause(360);await shot('trips');await key('KeyJ');
      await key('KeyE');await wait(()=>!lab.state.driving&&!lab.resources().session);
      for(const location of ['ferrum','garden','feodosiyskaya','benois']){
        await path(location);await shot(location);
      }
      await key('KeyG');await p.waitForSelector('#race-dialog[open]');await shot('races');
      await tap('#race-close');
    }else{
      assert(ride.bounds.minimap);
      await tap('#district-map');await pause(270);const full=await shot('overview');assert(full.ring);clear(full);
      await tap('#district-map');await tap('#enter-car');await wait(()=>!lab.state.driving);
    }
    if(touch)await tap('#daily-open');else await key('KeyJ');
    await tap('[data-trip=ferrum]');await tap('#trip-go');
    await wait(()=>lab.resources().races.active);
    await pause(1020);const grid=await shot('grid');assert(grid.bounds.minimap);clear(grid);
    await pause(2660);
    if(touch){
      const cdp=await c.newCDPSession(p);
      const point=async(id,y,n)=>{
        const r=await p.locator('#'+id).boundingBox();
        return {x:Math.round(r.x+r.width*.5),y:Math.round(r.y+r.height*y),id:n};
      };
      const a=await point('joystick',.14,1),b=await point('race-boost',.5,2);
      const test=await p.evaluate(({a,b})=>[a,b].map(({x,y})=>document.elementFromPoint(x,y)?.closest('#joystick,#race-boost')?.id),{a,b});
      assert.deepEqual(test,['joystick','race-boost']);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
      await wait(()=>lab.state.speed>3.5);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a,b]});
      await wait(()=>lab.resources().races.boost>.45);await pause(225);
      clear(await shot('boost'));
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await cdp.detach();
    }else{
      await p.keyboard.down('KeyW');
      await wait(()=>lab.state.speed>4);await pause(325);await p.keyboard.up('KeyW');
    }
    const before=await shot('sprint');clear(before);
    if(touch)await tap('#race-back');else await key('KeyR');
    await wait(()=>Math.abs(lab.state.speed)<.2);await pause(590);
    const after=await shot('reset');
    assert(Math.hypot(before.pose.position[0]-after.pose.position[0],before.pose.position[2]-after.pose.position[2])>1.3);
    if(touch)await tap('#race-pause');else await key('Escape');
    await p.waitForSelector('#race-dialog[open]');await pause(280);await shot('pause');
    await tap('#race-actions button:has-text("Выйти из гонки")');
    await wait(()=>!lab.resources().races.active);await pause(320);await shot('return');
  }catch(e){
    await shot('issue').catch(()=>{});console.error(String(e.stack).slice(0,800));process.exitCode=1;
  }finally{await c.close()}
 }
}finally{await browser.close()}
