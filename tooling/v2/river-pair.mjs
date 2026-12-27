// Two signed-in drivers. Only steering, pedals and the choice of a real
// club start are supplied. No position, snapshots, path packets or time
// are injected. The game server owns all movement and collisions.
import {launch,context,pageFor,go,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {startVideo,finishVideo} from './video.mjs';
import {trialLab} from '../network/trial-lab.mjs';
import {riverGrid} from '../../server/campus.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const filming=process.env.ROADSIDE==='1';
const [name='river-pair']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),room=await trialLab(),report={steps:[],checks:[]},team=[];
const store=()=>save(out+'/log.json',report);
const pause=t=>new Promise(r=>setTimeout(r,t));
const wait=(p,fn,arg,timeout=16000)=>p.waitForFunction(fn,arg,{timeout});
async function open(user,model){
  const c=await context(browser,{deviceScaleFactor:filming?model===1?1.5:1:1.55});
  const [name,value]=user.cookie.split('=');
  await c.addCookies([{name,value,url:room.origin+'/',httpOnly:true,sameSite:'Strict'}]);
  await c.addInitScript(id=>sessionStorage.setItem('parking.club.driver',String(id)),user.id);
  const p=await pageFor(c);team.push(p);p.model=model;p.setDefaultTimeout(7500);
  if(filming&&model===1)await instrument(p);
  await p.route(/\/net\/fleet\.js(\?.*)?$/,async route=>{
    const response=await route.fetch(),body=await response.text();
    await route.fulfill({response,body:body.replace('const carsById=new Map();','const carsById=lab.carsById=new Map();')});
  });
  await p.route(/\/net\/session\.js(\?.*)?$/,async route=>{
    const response=await route.fetch(),body=await response.text();
    await route.fulfill({response,body:body.replace('this.model=model;', 'this.model=model;lab.session=this;')});
  });
  await go(p,room.origin+'/?online=1');
  await wait(p,()=>document.getElementById('loading').hidden&&document.getElementById('club-button').hidden===false);
  await p.locator('[data-person="'+model+'"]').click();await p.locator('#race-open').click();
  await p.getByRole('button',{name:'К Неве · прогулка',exact:true}).click();
  await wait(p,()=>lab.session?.ready&&lab.session.placed);
  await p.evaluate(o=>{
    const session=lab.session,step=session.frame.bind(session),contact=session.onContact;
    const s=Math.sin(o.yaw),c=Math.cos(o.yaw);
    const delta=x=>Math.atan2(Math.sin(x),Math.cos(x));
    const local=a=>({f:(a.x-o.x)*s+(a.z-o.z)*c,d:(a.x-o.x)*c-(a.z-o.z)*s,
      yaw:delta(a.yaw-o.yaw),v:a.speed,model:a.model,x:a.x,z:a.z});
    lab.crashes=[];lab.frames=[];lab.seen={};lab.current={};lab.from=performance.now();
    session.onContact=h=>{lab.crashes.push([h.speed,h.a,h.b,h.x,h.z]);contact(h)};
    session.frame=(input,now)=>{
      const self=session.client?.state;
      const goal=lab.goal;
      if(goal&&self){
        const {f,d,yaw,v}=local(self),{cruise,stop,lane,reverse,turn}=goal;
        const sign=reverse?-1:1,dist=Math.max(0,(stop-f)*sign);
        let vel=Math.min(cruise,Math.sqrt(4.3*dist)),right=0;
        if(dist<.35||goal.park)vel=0;
        const look=Math.max(4.4,Math.min(10,4+v*.48));
        if(turn){
          // Left-hand arc in local road coordinates. Both drivers have
          // enough space to turn around before the return pass.
          if(Math.abs(yaw)>2.79){goal.turn=false;goal.reverse=true}
          right=-.80;vel=4.2;
        }else{
          const target=Math.atan2(lane-d,look*sign);
          right=Math.max(-1,Math.min(1,-2.36*delta(target-yaw)));
        }
        input={...input,forward:v<vel-.16?1:0,brake:v>vel+.17||vel===0,right};
      }
      const state=step(input,now);
      if(!state)return;
      const own=local(state.own),peer=state.others[0],other=peer&&local(peer);
      const car=peer&&lab.carsById.get(peer.id);
      if(lab.frames.length<20000){
        const dt=now-lab.from,sep=other?Math.hypot(own.x-other.x,own.z-other.z):Infinity;
        const d=car?.detail,l=car?.levels?.[d],t=car?.transition;
        const visible=car?.levels?.flatMap((q,i)=>q.roots[0].visible?[i]:[]);
        const wheel=l?.wheels[0],steer=wheel?.pivot.rotation.y,spin=wheel?.spin.rotation.x;
        const entry={dt,own,other,sep,lod:d,visible,active:car?.group.visible,
          wheels:l?.wheels.length,spin,steer,blend:t?.to,error:session.client.error,
          name:car?.label?.visible,crashes:lab.crashes.length};
        lab.current=entry;lab.frames.push(entry);
        if(Number.isInteger(d))lab.seen[d]=(lab.seen[d]||0)+1;
      }
      return state;
    };
  },riverGrid[0]);
  return p;
}
const goTo=(p,stop,lane,cruise,reverse=false,turn=false)=>p.evaluate(goal=>{lab.goal=goal},{stop,lane,cruise,reverse,turn});
const passed=(p,f)=>wait(p,f=>lab.current.own.f>f,f,23000);
const stopped=(p,f)=>wait(p,f=>Math.abs(lab.current.own.f-f)<1.9&&Math.abs(lab.current.own.v)<.08,f,32000);
// The stationary camera is independent of the two authoritative cars.
// Only the view and label layer are changed in this recording pass.
async function kerbsideCamera(p){
  const film=report.movie={key:'river',v:'B',errors:p.errors};
  film.camera=await p.evaluate(o=>{
    const f=146,d=9.05,s=Math.sin(o.yaw),c=Math.cos(o.yaw);
    const eye=[o.x+f*s+d*c,1.46,o.z+f*c-d*s];
    const car=lab.carsById.get(lab.resources().peers[0].id);
    const start=lab.orient,mask=lab.camera.layers.mask;
    // Keep a tight view as the white Mini crosses the lens. A 41 degree
    // vertical field shows the full profile while it passes at about 5.5 m.
    const aim=()=>{
      const u=car.group.position;
      lab.aim(eye,[u.x,u.y+.81,u.z],41);
      lab.camera.layers.disable(3);start();
    };
    lab.orient=aim;aim();
    lab.restoreShot=()=>{lab.orient=start;lab.camera.layers.mask=mask;lab.override=null};
    lab.reelPose=()=>{
      const u=car.group.position;
      return {x:u.x,z:u.z,v:lab.current.other.v,detail:car.detail,blend:car.transition?.to,
        lead:lab.current.other.f-lab.current.own.f,yaw:lab.current.other.yaw};
    };
    return {f,d,eye,fov:41,size:car.size};
  },riverGrid[0]);
  console.log('Roadside view',film.camera);
  await pause(620);
  film.support=await p.evaluate(startVideo,process.env.CODEC||'');
  await pause(180);
}
async function checkFilm(p){
  const film=report.movie;
  await finishVideo(p,out,film);
  const frames=film.video.states;
  let active;
  film.switches=[];
  for(const [ms,x,z,v,,,,detail,blend] of frames){
    if(detail===active)continue;
    active=detail;
    film.switches.push({ms,detail,x,z,v});
  }
  film.blends=frames.filter(t=>t[8]!=null).length;
  film.visible=frames.filter(t=>t[7]!=null).length;
  console.log('Levels',film.blends,film.switches.map(t=>t.detail));
  const order=film.switches.map(t=>t.detail);
  assert(order.join('').includes('3210'));
  assert(order.join('').includes('012'));
  assert(film.blends>12&&frames.every(t=>t[7]!=null));
  assert(film.distance>195&&film.kmh>35);
  await p.evaluate(()=>lab.restoreShot());
  film.passed=true;
  save(out+'/river.json',film);
  delete report.movie.video;
}
async function sample(label,shots=true){
  const pair=await Promise.all(team.map(p=>p.evaluate(()=>({...lab.current,seen:lab.seen,contacts:lab.crashes}))));
  report.steps.push({label,pair});store();
  console.log(label,...pair.map(q=>[q.own.f,q.own.d,q.own.v,q.own.yaw,q.sep,q.lod,q.crashes].map(x=>x?.toFixed(2)).join(' ')));
  if(shots&&!filming)await Promise.all(team.map(p=>p.screenshot({path:out+'/'+p.model+'-'+label+'.jpg',quality:94,scale:'css'})));
  for(const p of team)assert.deepEqual(p.errors,[]);
  return pair;
}

try{
  const owner=await room.post('claim',null,{code:room.host,name:'Тест 01'});
  const {code}=await room.post('room',owner,{},201);
  const friend=await room.post('claim',null,{code,room:true,name:'Тест 02'});
  const a=await open(owner,7),b=await open(friend,1);
  for(const p of team)await wait(p,()=>lab.current.active);
  await wait(a,()=>lab.current.name);
  const grid=await sample('grid');
  assert(grid[0].own.f<1&&grid[1].own.f>4);
  for(const p of team){
    const hits=await p.evaluate(()=>['club-button','trip-access','enter-car','meet-open'].map(id=>{
      const o=document.getElementById(id),r=o.getBoundingClientRect();
      return o.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    assert(hits.every(Boolean),'a club HUD action is covered');
  }
  // With the convoy stationary, orbit in front of the second car. On the
  // road the chase camera itself stays 6–7 m behind its driver.
  const orbit=async (x,end)=>{
    await a.mouse.move(x,438);await a.mouse.down();await a.mouse.move(end,438,{steps:20});await a.mouse.up();
    await pause(900);
  };
  await orbit(937,362);await sample('near');
  await orbit(362,937);
  await a.keyboard.press('F3');await wait(a,()=>!lab.session.panel.hidden);
  await a.keyboard.press('F3');await wait(a,()=>lab.session.panel.hidden);
  await a.keyboard.press('KeyG');await a.locator('#meet-list button').first().click();
  await wait(a,()=>!document.querySelector('#meet-pin').hidden);
  await goTo(b,110,0,11);
  for(const f of [15,39,75,97]){
    await passed(b,f);await sample('leader-'+f);
  }
  await stopped(b,110);await sample('far');
  if(filming)await kerbsideCamera(b);
  await goTo(a,102,0,13);
  for(const f of [24,69,87]){
    await passed(a,f);await sample('approach-'+f);
  }
  await stopped(a,102);
  await pause(450);
  const behind=await sample('brake');
  assert(behind[0].sep>5&&behind[0].sep<11&&!behind[0].crashes);
  await a.locator('#meet-pin').click();
  await goTo(b,149,0,4.35);await pause(480);
  await goTo(a,216,3.55,11.8);
  await wait(a,()=>lab.current.other.f-lab.current.own.f<6);
  await sample('passing');
  await wait(a,()=>lab.current.own.f-lab.current.other.f>.6);
  await sample('passed');
  await passed(a,155);await sample('lead');
  await passed(a,195);await stopped(b,149);
  await goTo(a,211,4.2,5.4);
  await passed(a,205);
  await goTo(a,105,3.75,9.85,true,true);
  await wait(a,()=>lab.current.own.yaw>1.17);
  await sample('turn');
  await wait(a,()=>lab.current.own.f<192);
  await goTo(b,192,0,6.1);
  await sample('oncoming');
  await wait(a,()=>lab.current.own.f-lab.current.other.f<19);
  await sample('closing');
  await wait(a,()=>lab.current.own.f-lab.current.other.f<8);
  await sample('opposite');
  await wait(a,()=>lab.current.own.f<lab.current.other.f-10);
  const separated=await sample('clear');
  assert(separated.every(q=>q.crashes===0&&q.own.v>2.5));
  await Promise.all([stopped(a,105),stopped(b,192)]);
  if(filming)await checkFilm(b);
  const end=await sample('end');
  assert(end.every(q=>!q.crashes));
  assert(Object.keys(end[1].seen).length===4);
  // One deliberate low-speed contact in the free-drive room after both
  // passes are over. The partner should react to the same impulse.
  await goTo(b,101,3.75,7.3,true,true);
  await wait(b,()=>lab.current.own.f<124,null,23000);
  await goTo(b,101,3.75,3.1,true);
  await wait(b,()=>lab.crashes.length>0,null,12000);
  await goTo(b,0,3.75,0);await pause(350);
  const impact=await sample('contact');
  assert(impact.every(q=>q.crashes>0));
  assert.equal(impact[0].name,false);assert.equal(impact[1].name,true);
  for(const p of team){
    const model=p.model,frames=await p.evaluate(()=>lab.frames);
    save(out+'/'+model+'-frames.json',frames);
    const trace=frames.filter(f=>f.active&&f.wheels===4);
    const min=(q,field)=>Math.min(...q.map(t=>t[field]));
    const moving=trace.filter(f=>f.other.v>2);
    const passing=trace.filter(f=>f.own.f>105&&f.other.f>105&&f.own.v>2&&f.other.v>2&&Math.cos(f.own.yaw-f.other.yaw)>.8);
    const opposite=trace.filter(f=>f.own.v>2&&f.other.v>2&&Math.cos(f.own.yaw-f.other.yaw)<-.85);
    const changes=trace.filter(f=>f.visible.length===2);
    const q={model,trace:trace.length,moving:moving.length,passing:passing.length,opposite:opposite.length,
      minPassing:min(passing,'sep'),minOpposite:min(opposite,'sep'),lod:impact[team.indexOf(p)].seen,
      blend:changes.length,names:trace.filter(f=>f.name).length,spins:new Set(moving.map(f=>Math.round(f.spin))).size,
      steering:Math.max(...moving.map(f=>Math.abs(f.steer))),worstError:Math.max(...trace.map(f=>f.error))};
    report.checks.push(q);console.log(q);store();
    assert(trace.every(f=>f.visible.length>0&&f.visible.length<=2));
    assert(q.spins>80&&q.steering>.05&&q.names>0&&q.minOpposite>2.5&&q.minOpposite<5.4&&q.minPassing>2.5&&q.minPassing<5.4);
  }
  assert(impact.every(q=>Object.keys(q.seen).length===4));
  report.passed=true;
}catch(e){
  report.error=String(e.stack);console.error(report.error);
  await sample('issue').catch(()=>{});
  for(const p of team){
    await p.screenshot({path:out+'/'+p.model+'-issue.jpg',scale:'css'}).catch(()=>{});
    const rows=await p.evaluate(()=>lab.frames).catch(()=>null);
    if(rows)save(out+'/'+p.model+'-frames.json',rows);
  }
  process.exitCode=1;
}finally{store();await browser.close();room.child.kill()}
