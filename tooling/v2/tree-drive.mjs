import {launch,context,pageFor,go,target,root,save,describe,metadata} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {regionFor,createGround,nearest,clamp} from '../../dist/offroad/ground.js';
import {trailTrack} from '../../dist/offroad/simulation.js';
import {createEnvironment} from '../../dist/offroad/environment.js';
import {createMotion,advance} from '../../dist/net/motion.js';
import {quantize} from '../../dist/net/protocol.js';
import {mkdirSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const route=process.env.TREE_ROUTE||'north';
assert(['north','shapki'].includes(route));
const coast=route==='shapki',zone=coast?1:2;
const path=coast?regionFor(1).paths[0].slice(0,17):regionFor(2).paths[1].slice(9,16),[x,z]=path[0];
const pose={x,z,yaw:Math.atan2(path[1][0]-x,path[1][1]-z)};
const live=createEnvironment(zone),g=Object.assign(createGround(zone),{live});
const track=trailTrack(g,true,live),s=createMotion(1,pose);
const commands=[],samples=[];
let k=1,travel=0,steps=0,maxError=0;
const length=i=>Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
while(k<path.length&&steps<13000){
  const [a,b]=path[k-1],[u,v]=path[k],d=length(k);
  const along=((s.x-a)*(u-a)+(s.z-b)*(v-b))/d;
  if(along>=d-.3||Math.hypot(u-s.x,v-s.z)<1.2){k++;continue;}
  let i=k,r=along+3.1+Math.abs(s.speed)*.27;
  while(r>length(i)&&i<path.length-1){r-=length(i);i++}
  const t=clamp(r/length(i)),[tx,tz]=path[i].map((n,j)=>n*t+path[i-1][j]*(1-t));
  const delta=Math.atan2(tx-s.x,tz-s.z)-s.yaw;
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  const target=coast?(k>=4&&k<=8?10.3:17.5):k===3?clamp((d-along-8)*.21+3.95,3.95,18):k<3?13.5:k===4&&along<10?4.6:12;
  const input=quantize({right:-clamp(turn*1.6,-1,1),forward:+(s.speed<target),brake:s.speed>target+.65,fourHigh:true,lowRange:false});
  commands.push([input.forward,input.right,+input.brake]);
  live.begin(false);
  const hit=advance(s,input,track);
  if(steps%60===0){
    maxError=Math.max(maxError,nearest(path,s.x,s.z).distance);
    samples.push([steps/120,s.x,s.z,s.speed,s.yaw]);
  }
  assert(!hit,'hit '+hit+' at '+s.x+', '+s.z);
  travel+=s.speed/120;steps++;
}
const duration=Math.floor(steps/120*1000),speed=Math.max(...samples.map(a=>a[3]));
console.log({route,travel,steps,maxError,duration,speed});
assert.equal(k,path.length);
if(process.argv[2]==='verify'){
  if(process.env.SAVE_ROUTE==='1'){
    assert(!coast,'The north video uses the north path');
    mkdirSync(root+'runs/tree-line',{recursive:true});
    save(root+'runs/tree-line/path.json',{pose,commands,duration,travel,goal:[s.x,s.z]});
  }
  process.exit(0);
}
const [name='trees',v='B',mode='clean']=process.argv.slice(2);
const dense=process.env.PER_FRAME==='1';
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch();
try{
  const c=await context(browser),p=await pageFor(c);
  await instrument(p);
  if(dense){
    assert(!process.env.TREE_REFERENCE&&mode!=='clean');
    await p.route(u=>u.pathname==='/offroad/landscape.js',async route=>{
      const response=await route.fetch(),src=await response.text();
      const anchor='    arrival.value=start*.001;';
      assert.equal(src.split(anchor).length,2);
      assert(src.includes('start:145,end:184,arrival'));
      await route.fulfill({response,body:src.replace(anchor,anchor+'lab.treesUniforms={focus,arrival};')});
    });
  }
  if(process.env.TREE_REFERENCE==='1'){
    const body=readFileSync(new URL('../../tooling/fixtures/trees-stall-1/landscape.js',import.meta.url));
    await p.route(u=>u.pathname==='/offroad/landscape.js',r=>r.fulfill({contentType:'application/javascript',body}));
  }
  if(mode==='stall')await p.route(/\/terrain-[^/]+\.js/,r=>r.fulfill({contentType:'application/javascript',body:'self.onmessage=()=>{}'}));
  if(mode==='fallback')await p.addInitScript(()=>{globalThis.Worker=undefined});
  if(mode==='late')await p.route(/\/terrain-[^/]+\.js/,async r=>{await new Promise(resolve=>setTimeout(resolve,3000));await r.continue()});
  await go(p,target(v,coast?'place=shapki&stop=start&car=jimny':'place=north&stop=pines&car=jimny'));
  await p.waitForFunction(()=>document.getElementById('loading').hidden);
  const spec=await metadata(p,browser);
  await p.evaluate(({pose,dense})=>{
    lab.trail.put(pose,1,false,true);
    lab.audit=[];
    const prior=new WeakSet();
    lab.additions={hard:0,animated:0,nearestHard:Infinity,nearest:Infinity};
    lab.count=()=>{
      const f=lab.resources().forest,{x,z}=lab.trail.view.self;
      const keys=(x,z)=>Math.round(Math.fround(x)*8192)*10000000+Math.round(Math.fround(z)*8192);
      const near=new Map();
      for(let i=Math.floor((x-64)/32);i<=Math.floor((x+64)/32);i++)
        for(let j=Math.floor((z-64)/32);j<=Math.floor((z+64)/32);j++)
          for(const tree of f.ground.obstacles(i,j))if(!tree.rock&&Math.hypot(tree.x-x,tree.z-z)<=64)near.set(keys(tree.x,tree.z),[0,0]);
      const now=performance.now()/1000;
      f.group.traverseVisible(mesh=>{
        const i=mesh.name==='forest.bark'?0:mesh.name==='forest.crowns'?1:-1;
        if(i<0)return;
        const m=mesh.instanceMatrix.array;
        if(!i&&!prior.has(mesh)){
          prior.add(mesh);
          if(lab.audit.length){
            for(let j=0;j<mesh.count;j++){
              const d=Math.hypot(m[j*16+12]-x,m[j*16+14]-z);
              const active=mesh.instanceColor.array[j*3+1]>=0;
              lab.additions.nearest=Math.min(lab.additions.nearest,d);
              if(d>=184)continue;
              if(!active){
                lab.additions.hard++;lab.additions.nearestHard=Math.min(lab.additions.nearestHard,d);
              }else lab.additions.animated++;
            }
          }
        }
        for(let j=0;j<mesh.count;j++){
          const a=m[j*16+12],b=m[j*16+14];
          if(Math.abs(x-a)>65||Math.abs(z-b)>65)continue;
          const t=near.get(keys(a,b));
          if(t&&mesh.instanceColor.array[j*3+1]+.42<=now)t[i]++;
        }
      });
      const missing=[...near.values()].filter(([b,c])=>b!==1||c!==3).length;
      lab.audit.push([lab.elapsed||0,x,z,near.size,missing,lab.trail.load.stats()]);
    };
    if(dense){
      // Check the state passed to the actual fade shader, at every render.
      // Use individual trunk stamps, not a tile centre or a distance bucket.
      const audit=lab.coverage={frames:0,tests:0,added:0,removed:0,hardIn:0,hardOut:0,
        near:0,incomplete:0,nearestIn:Infinity,nearestOut:Infinity,maxChange:0,
        maxNew:0,maxOld:0,maxDt:0,maxMove:0,maxAt:0};
      let prior=new Map(),old;
      const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
      const original=lab.finishFrame;
      lab.finishFrame=(...args)=>{
        if(lab.active){
          const {focus,arrival}=lab.treesUniforms;
          const x=Math.fround(focus.value.x),z=Math.fround(focus.value.y);
          const time=Math.fround(arrival.value),next=new Map();
          if(old){
            audit.maxDt=Math.max(audit.maxDt,time-old.time);
            audit.maxMove=Math.max(audit.maxMove,Math.hypot(x-old.x,z-old.z));
          }
          lab.resources().forest.group.traverseVisible(mesh=>{
            if(mesh.name!=='forest.bark')return;
            const prev=prior.get(mesh),visible=prev??new Float32Array(mesh.count);
            const pos=mesh.instanceMatrix.array,colour=mesh.instanceColor.array;
            for(let i=0;i<mesh.count;i++){
              const dx=pos[i*16+12]-x,dz=pos[i*16+14]-z,dist=Math.sqrt(dx*dx+dz*dz);
              const fade=(1-smooth((dist-145)/39))*smooth((time-colour[3*i+1])/.42);
              if(dist<=64){
                audit.near++;
                if(fade<.99999)audit.incomplete++;
              }
              if(prev){
                const change=Math.abs(fade-prev[i]);
                if(change>audit.maxChange){audit.maxChange=change;audit.maxAt=lab.elapsed}
              }else if(old){
                audit.added++;
                audit.nearestIn=Math.min(audit.nearestIn,dist);
                audit.maxNew=Math.max(audit.maxNew,fade);
                if(fade>.00001)audit.hardIn++;
              }
              visible[i]=fade;
            }
            audit.tests+=mesh.count;
            next.set(mesh,visible);
          });
          for(const [mesh,weights] of prior)if(!next.has(mesh)){
            const pos=mesh.instanceMatrix.array;
            for(let i=0;i<mesh.count;i++){
              const d=Math.hypot(pos[i*16+12]-x,pos[i*16+14]-z);
              audit.removed++;audit.nearestOut=Math.min(audit.nearestOut,d);
              audit.maxOld=Math.max(audit.maxOld,weights[i]);
              if(weights[i]>.00001)audit.hardOut++;
            }
          }
          old={x,z,time};prior=next;audit.frames++;
        }
        original(...args);
      };
    }
    lab.count();
  },{pose,dense});
  if(mode!=='late')await p.waitForTimeout(2400);
  await p.evaluate(({commands,duration,mode,dense})=>{
    lab.begin({commands,duration});
    if(mode==='clean')return;
    let last=-200,turned=false;
    function inspect(){
      if(dense||lab.elapsed-last>=200){lab.count();last=lab.elapsed}
      const {x,z,yaw}=lab.trail.view.self;
      if(lab.elapsed>15300&&lab.elapsed<18500){
        const y=lab.trail.ground.sample(x,z).y;
        const a=yaw+Math.PI* Math.max(0,Math.min(1,(lab.elapsed-15300)/360,(18500-lab.elapsed)/360));
        lab.aim([x-6*Math.sin(a),y+2.4,z-6*Math.cos(a)],[x,y+1,z],55);
        turned=true;
      }else if(turned){lab.override=null;turned=false;lab.resetCamera('drive')}
      if(lab.active)requestAnimationFrame(inspect);
    }
    inspect();
  },{commands,duration,mode,dense});
  if(mode==='audit'&&!dense)for(const ms of [3300,9700,15100,15600,17800,19300,29000,32000,35100,39000,42100]){
    await p.waitForFunction(t=>lab.elapsed>=t||!lab.active,ms);
    await p.screenshot({path:out+'/t-'+ms+'.jpg',quality:94,scale:'css'});
  }
  await p.waitForFunction(()=>!lab.active,null,{timeout:duration+30000});
  const data=await p.evaluate(()=>{
    lab.count();return {coverage:lab.coverage,additions:lab.additions,rows:lab.rows,audit:lab.audit,tiles:lab.trail.load.stats(),info:lab.info(),long:lab.long.filter(([t])=>t>lab.startAt)}
  });
  const result={route,additions:data.additions,frames:describe(data.rows.map(r=>r[0])),peak:Math.max(...data.rows.map(r=>r[5])),travel,arrival:data.rows.at(-1).slice(3,5),
    expected:[s.x,s.z],tested:data.audit.reduce((n,r)=>n+r[3],0),missing:data.audit.reduce((n,r)=>n+r[4],0),tiles:data.tiles,errors:p.errors};
  console.log(result);
  save(out+'/'+mode+'.json',{result,spec,samples,...data});
  if(dense){
    const t=data.coverage;
    console.log(t);
    assert(t.frames===data.rows.length+1&&data.audit.length>=data.rows.length);
    assert(t.added>0&&t.removed>0&&t.near>0&&t.tests>t.near);
    assert.equal(t.incomplete,0);
    assert.equal(t.hardIn,0);
    assert.equal(t.hardOut,0);
    assert(t.nearestOut>=184&&t.nearestIn>64);
    // Upper Lipschitz bound for the product of two smoothstep gates.
    assert(t.maxChange<=1.5*(t.maxDt/.42+t.maxMove/39)+1e-5);
  }
  assert.equal(data.info.place,route);
  assert.deepEqual(p.errors,[]);assert.equal(result.missing,0);
  if(mode==='stall'&&!process.env.TREE_REFERENCE){
    assert.equal(data.tiles.timeouts,1);
    assert(!data.tiles.worker&&data.tiles.workMs===0&&!data.tiles.flying&&!data.tiles.previews);
  }
  if(mode==='late')assert(data.tiles.worker&&data.tiles.workMs>0&&!data.tiles.timeouts);
  if(mode==='fallback')assert.equal(data.tiles.worker,false);
  if(mode!=='clean')assert.equal(data.additions.hard,0,'solid tree added within visible range');
  assert(Math.hypot(result.arrival[0]-s.x,result.arrival[1]-s.z)<2);
}finally{await browser.close()}
