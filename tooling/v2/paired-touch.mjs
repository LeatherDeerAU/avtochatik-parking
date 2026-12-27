// Two independent touch profiles on a new in-memory test club, never a saved room.
import {launch,context,pageFor,go,root,routes,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {trialLab} from '../network/trial-lab.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='pair-touch',size='standard']=process.argv.slice(2);
assert(['standard','compact'].includes(size));
const [w,h]=size==='compact'?[320,568]:[390,844];
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),room=await trialLab(),report={steps:[],profiles:[]},team=[];
const store=()=>save(out+'/log.json',report);
const pause=t=>new Promise(r=>setTimeout(r,t));
const wait=(p,fn,arg,timeout=8500)=>p.waitForFunction(fn,arg,{timeout});
async function open(user,w,h,route){
  const c=await context(browser,{viewport:{width:w,height:h},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const [name,value]=user.cookie.split('=');
  await c.addCookies([{name,value,url:room.origin+'/',httpOnly:true,sameSite:'Strict'}]);
  await c.addInitScript(id=>sessionStorage.setItem('parking.club.driver',String(id)),user.id);
  const p=await pageFor(c);team.push(p);
  await instrument(p);
  p.cdp=await c.newCDPSession(p);
  p.screenWidth=w;p.setDefaultTimeout(7500);
  await go(p,room.origin+'/?online=1&'+routes[route]+'&guide=rescue');
  await wait(p,()=>document.getElementById('loading').hidden&&lab.info().connected&&matchMedia('(pointer:coarse)').matches);
  await p.evaluate(()=>{
    const s=lab.resources().session,notify=s.onTrail;
    lab.points=[];s.onTrail=m=>{if(m?.rescued)lab.points.push(!!m.earned);notify(m)};
  });
  return p;
}
async function inspect(p){
  return p.evaluate(()=>{
    const q=id=>document.getElementById(id),s=lab.trail.view.self;
    const rect=id=>{
      const el=q(id),{x,y,width,height}=el.getBoundingClientRect();
      if(!width)return;
      const cx=x+width/2,cy=y+height/2,hit=el.contains(document.elementFromPoint(cx,cy));
      return [x,y,width,height,hit];
    };
    return {x:s.x,z:s.z,speed:s.speed,gear:s.lowRange,model:s.model,peers:lab.trail.view.peers.length,
      peer:lab.trail.winch.aim?.peer,assist:s.assist,rope:s.rope?.peer,tension:s.rope?.tension,
      earned:lab.points,status:q('trip-status').innerText,tip:q('trip-tip').innerText,active:!q('trip-hud').hidden,
      hint:q('winch-hint').innerText,target:q('winch-target').innerText,assistName:q('winch-assist').innerText,
      saved:JSON.parse(localStorage.getItem('parking.journeys.1')||'{}').rescue,
      rects:Object.fromEntries(['winch-next','winch-toggle','winch-reel','winch-assist','joystick','touch-brake','touch-slide','trip-hud','trail-open','trail-recover','trail-scan','enter-car','layout'].map(id=>[id,rect(id)]))};
  });
}
async function sample(label){
  await pause(250);
  const pair=await Promise.all(team.map(inspect));report.steps.push({label,pair});store();
  console.log(label,...pair.map(q=>[q.z.toFixed(2),q.target,q.tip,q.earned].join(' / ')));
  for(const p of team){
    await p.screenshot({path:out+'/'+p.screenWidth+'-'+label+'.jpg',quality:94,scale:'css'});
    assert.deepEqual(p.errors,[]);
  }
  for(const s of pair)for(const [id,r] of Object.entries(s.rects))if(r)assert(r[4],id+' obscured in '+label);
  return pair;
}
async function hold(p,ids){
  const touchPoints=[];
  for(const id of ids){
    const r=await p.locator('#'+id).boundingBox();
    assert(r,id+' is hidden');
    touchPoints.push({x:Math.round(r.x+r.width*.5),y:Math.round(r.y+r.height*(id==='joystick'?.12:.5)),id:touchPoints.length+1});
    await p.cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints});
  }
}
const release=p=>p.cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
const tap=(p,id)=>p.locator('#'+id).tap();
async function jump(p,n){
  const old=await p.evaluate(()=>lab.trail.view.self.epoch);
  await tap(p,'trail-open');
  await p.locator('[data-stop="'+n+'"]').tap();
  await wait(p,old=>lab.trail.view.self.epoch!==old,old);
  await pause(390);
}
async function rescue(p,q,k){
  await hold(p,['joystick']);await wait(p,()=>lab.trail.view.self.z<887.8,null,15000);await release(p);
  await wait(p,()=>Math.abs(lab.trail.view.self.speed)<.08);
  const sunk=await sample(k+'-sunk');
  if(k===1){assert.match(sunk[0].tip,/Позвать/);assert.match(sunk[1].tip,/Жди/)}
  await tap(p,'winch-assist');await wait(q,()=>lab.trail.view.peers.some(p=>p.assist));
  for(let n=0;n<36&&!await q.evaluate(()=>!!lab.trail.winch.aim?.peer);n++){await tap(q,'winch-next');await pause(110)}
  const aim=await sample(k+'-consent');assert(aim[k%2].peer);
  await tap(q,'winch-toggle');await wait(q,()=>!!lab.trail.view.self.rope?.peer);
  await q.waitForSelector('#winch-reel:visible');
  await hold(q,['touch-brake','winch-reel']);await pause(830);
  const pair=await sample(k+'-tow');
  assert(pair.every(s=>s.rope&&s.tension>0));
  await wait(p,k=>lab.points.length===k,k,15000);await release(q);await pause(240);
  await tap(q,'winch-toggle');await wait(p,()=>!lab.trail.view.self.rope);
  const safe=await sample(k+'-end');assert(safe.every(s=>s.saved===true&&s.earned.length===k&&s.earned.at(-1)===(k===1)));
  if(k===1)assert(safe.every(s=>s.active&&s.status.includes('готово')));
}
try{
  const owner=await room.post('claim',null,{code:room.host,name:'Тест 01'});
  const {code}=await room.post('room',owner,{},201);
  const friend=await room.post('claim',null,{code,room:true,name:'Тест 02'});
  const profiles=async()=>{
    const rows=[];
    for(const user of [owner,friend]){
      const {owned,current}=await room.post('profile',user);
      const {done}=await room.post('daily',user);
      rows.push({owned,points:current.points,done});
    }
    report.profiles.push(rows);store();return rows;
  };
  assert((await profiles()).every(p=>!p.points&&!p.owned.length));
  const a=await open(owner,w,h,'peat'),b=await open(friend,h,w,'jimny');
  for(const p of team)await wait(p,()=>lab.trail.view.peers.length===1);
  const initial=await sample('start');
  assert(initial[0].active&&initial[1].active&&initial[0].model===7&&initial[1].model===1);
  await rescue(a,b,1);
  const earned=await profiles();
  assert(earned.every(q=>q.points===3&&q.done.length===1&&q.done[0]==='rescue'&&q.owned.includes('rescue')));
  await jump(a,9);await jump(b,7);await jump(a,7);
  await rescue(b,a,2);
  assert.deepEqual(await profiles(),earned);
  report.passed=true;
}catch(e){
  report.error=String(e.stack);console.error(report.error);
  for(const p of team)await p.screenshot({path:out+'/'+p.screenWidth+'-issue.jpg',scale:'css'}).catch(()=>{});
  process.exitCode=1;
}finally{store();await browser.close();room.child.kill()}
