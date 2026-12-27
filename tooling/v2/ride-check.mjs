import {launch,context,pageFor,go,target,root,save,percentile} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {fordInputs,raceInputs} from './guide-inputs.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='ride-check',versions='B',...routes]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report=[];
function observe(){
  const m=document.getElementById('minimap'),c=m.getContext('2d');
  const paint=c.fillRect,blit=c.drawImage,arc=c.arc,finish=lab.finishFrame;
  const rows=lab.ride=[];
  let count=0,mx,mz,zoom,px,pz;
  c.fillRect=function(x,z,w,h){
    if(w===300&&h===200&&x===0&&z===0)count++;
    return paint.apply(this,arguments);
  };
  c.drawImage=function(image,x,z,w,h,dx,dz,dw,dh){
    if(dw===300&&dh===200){
      const b=lab.resources().benois.limits;
      const d=Math.min(2.05,2304/Math.max(b.maxX-b.minX+96,b.maxZ-b.minZ+96));
      zoom=d*300/w;mx=b.minX-48+(x+w/2)/d;mz=b.minZ-48+(z+h/2)/d;
    }
    return blit.apply(this,arguments);
  };
  c.arc=function(x,z,r){
    if((r===10||r===14)&&!x&&!z){const t=c.getTransform();px=t.e;pz=t.f}
    return arc.apply(this,arguments);
  };
  lab.finishFrame=(t,extra)=>{
    const g=lab.selectedCar().group;
    rows.push({t,count,extra:!!extra,v:lab.state.speed,x:g.position.x,z:g.position.z,yaw:g.rotation.y,
      zoom,mx,mz,px,pz,turn:lab.trail?.view.self.yaw});
    count=0;finish(t,extra);
  };
}
try{
 for(const route of routes.length?routes:['ford','brick','benois'])for(const v of versions){
  const c=await context(browser),p=await pageFor(c);await instrument(p);
  p.setDefaultTimeout(11000);
  const id=v+'-'+route,shots=[];
  const shot=async label=>{
    await p.screenshot({path:out+'/'+id+'-'+label+'.jpg',quality:96,scale:'css'});
    const s=await p.evaluate(()=>{
      const show=k=>!!document.getElementById(k)?.offsetWidth;
      const visible=['ride-menu','recovery','trail-tools','winch-panel','trip-hud','place','minimap','trail-info','scan-readout','enter-car','trail-online'].filter(show);
      return {pose:lab.info(),visible,tip:document.getElementById('trip-tip').textContent,
        debug:document.getElementById('scan-readout')?.textContent,scouting:lab.resources().forest?.scouting,
        scanPresent:!!document.getElementById('scan-readout')};
    });
    shots.push({label,...s});console.log(id,label,+s.pose.speed.toFixed(2),s.visible.join(','),s.tip);
    return s;
  };
  try{
    await go(p,target(v,'guide='+route));await p.waitForSelector('#trip-go:visible');
    assert.equal(await p.locator('#trip-list [aria-pressed=true]').getAttribute('data-trip'),route);
    await p.locator('#trip-go').click();
    await p.waitForFunction(()=>!document.getElementById('journey').open&&lab.state.driving);
    await p.waitForTimeout(1150);
    const start=await shot('start');
    if(route==='ford'&&v!==process.env.PRIOR_RIDE){
      assert(!start.scanPresent&&start.scouting);assert(!start.visible.includes('trail-info'));
      const eye=await p.evaluate(()=>lab.camera.position.y);
      await p.keyboard.press('KeyB');assert(!await p.evaluate(()=>lab.resources().forest.scouting));
      await p.waitForFunction(y=>lab.camera.position.y<y-1.1,eye);
      await p.keyboard.press('KeyB');
      await p.waitForFunction(y=>lab.camera.position.y>y-.25,eye);
    }
    await p.evaluate(observe);
    let at;
    if(route==='ford'||route==='benois'){
      if(route==='benois')await p.waitForTimeout(1750);
      await p.evaluate(commands=>lab.begin({commands,duration:20e3}),route==='ford'?fordInputs():raceInputs('benois',4));
      await p.waitForFunction(frame=>lab.step>=frame,route==='ford'?788:555);
      at=await shot('moving');
    }else{
      await p.keyboard.down('KeyW');
      await p.waitForFunction(()=>lab.state.speed>19,null,{timeout:12000});
      at=await shot('moving');
      if(v!==process.env.PRIOR_RIDE){
        await p.locator('#ride-menu').click();await p.waitForSelector('#place:visible');
        await shot('menu');await p.keyboard.press('Escape');
        assert(!await p.locator('#place').isVisible());
      }
      await p.keyboard.up('KeyW');await p.keyboard.down('Space');
      await p.waitForFunction(()=>Math.abs(lab.state.speed)<.08);
      await p.keyboard.up('Space');await p.waitForTimeout(2900);await shot('stopped');
    }
    const rows=await p.evaluate(()=>lab.ride);
    const moving=rows.filter(q=>Math.abs(q.v)>2.1);
    const span=(moving.at(-1)?.t-moving[0]?.t)/1000;
    const painted=moving.filter(q=>q.count>0);
    const maps=painted.filter(q=>q.zoom&&q.px!==undefined);
    const error=maps.map(q=>Math.hypot((q.x-q.mx)*q.zoom+150-q.px,(q.z-q.mz)*q.zoom+100-q.pz));
    const stats={id,frames:moving.length,painted:painted.length,hz:(painted.length-1)/span,span,
      mirror:moving.filter(q=>q.extra).length,zoomStart:rows[1]?.zoom,zoomFast:Math.min(...maps.map(q=>q.zoom)),
      zoomEnd:rows.at(-1)?.zoom,positionError:maps.length?Math.max(...error):null,p95:percentile(moving.slice(1).map((q,i)=>q.t-moving[i].t),.95)};
    console.log(JSON.stringify(stats));
    save(out+'/'+id+'.json',{stats,shots,rows,errors:p.errors});report.push(stats);save(out+'/manifest.json',report);
    assert.deepEqual(p.errors,[]);assert(moving.length>30);
    if(v!==process.env.PRIOR_RIDE){
      assert.equal(painted.length,moving.length);assert(!at.visible.includes('scan-readout')&&!at.visible.includes('trail-info'));
      if(route!=='benois')assert(!at.visible.includes('trail-tools')&&!at.visible.includes('recovery')&&at.visible.includes('ride-menu'));
      if(route!=='ford'){assert(maps.length>30);assert(stats.positionError<.01);assert(stats.zoomFast<1.6)}
      if(route==='brick')assert(stats.zoomEnd>2.01);
    }
  }catch(e){await shot('failed').catch(()=>{});throw e}
  finally{await c.close()}
 }
}finally{await browser.close()}
