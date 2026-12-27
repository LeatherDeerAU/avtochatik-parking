// DevTools response overrides exist only in the isolated lab context. The
// practice server (including A) and distributable game have no test endpoints.
import {readFileSync} from 'node:fs';
const prior=name=>readFileSync(new URL('../../tooling/fixtures/arrival-0/'+name+'.js',import.meta.url),'utf8');

const injection=`
Object.assign(lab,{THREE,renderer,scene,camera,controls,state,cars,selectedCar,
  selectLocation,resetCamera,toggleDriving,selectParticipant,setEvening,dirty:()=>dirtyScene=true,
  info:()=>({place:currentLocation.id,driver:state.participant,view,session:session?.id,peers,
    connected:session?.ready,model:selectedCar().assetName,speed:state.speed,
    position:selectedCar().group.position.toArray(),yaw:selectedCar().group.rotation.y,
    camera:camera.position.toArray(),look:controls.target.toArray(),fov:camera.fov,
    memory:{...renderer.info.memory,heap:performance.memory?.usedJSHeapSize,programs:renderer.info.programs.length},
    draw:{...renderer.info.render},wet:forest?.track.wet}),
  resources:()=>({forest,session,benois,races,track,remotes,peers}),
  stage(p){
    if(!state.driving)toggleDriving();
    const g=selectedCar().group;
    if(p){g.position.set(p.x,.105,p.z);g.rotation.set(0,p.yaw,0);
      cars.forEach((v,i)=>{v.group.visible=i===state.participant;updateContact(i)});
      resetMotion(state);resetCamera('drive');dirtyScene=true}
  },
  aim(eye,look,fov=42){
    lab.override={eye,look,fov};
    camera.clearViewOffset();dirtyScene=true;
  },
  orient(){
    let v=lab.override;
    if(lab.route&&lab.active){
      const samples=lab.route,sec=lab.elapsed;
      while(lab.cursor+1<samples.length&&samples[lab.cursor+1][0]<sec)lab.cursor++;
      const a=samples[lab.cursor],b=samples[lab.cursor+1]||a;
      const t=Math.max(0,Math.min(1,(sec-a[0])/(b[0]-a[0]||1)));
      const c=a.map((n,i)=>n+t*(b[i]-n));
      v={eye:c.slice(1,4),look:c.slice(4,7),fov:c[7]};
    }
    if(!v)return;
    camera.position.fromArray(v.eye);controls.target.fromArray(v.look);
    camera.lookAt(controls.target);sky.position.copy(camera.position);
    if(camera.fov!==v.fov){camera.fov=v.fov;camera.updateProjectionMatrix()}
    camera.updateMatrixWorld();
  },
  begin({commands,duration,route,mode='drive',profile=false}){
    Object.assign(lab,{commands,duration,mode,profile,route,active:true,step:0,startAt:0,lastAt:0,elapsed:0,cursor:0,rows:[],gpu:[],pending:[],bad:0});
    state.elapsed=0;
    lab.gl=renderer.getContext();
    lab.timer=profile&&lab.gl.getExtension('EXT_disjoint_timer_query_webgl2');
  },
  before(t){
    if(!lab.active)return;
    lab.startAt||=t;
    lab.elapsed=t-lab.startAt;
    lab.cpu=performance.now();
  },
  graphics(){
    if(!lab.active)return;
    lab.gpuStart=performance.now();
    const gl=lab.gl,ext=lab.timer;
    if(!ext)return;
    const disjoint=gl.getParameter(ext.GPU_DISJOINT_EXT);
    while(lab.pending.length&&(disjoint||gl.getQueryParameter(lab.pending[0],gl.QUERY_RESULT_AVAILABLE))){
      const q=lab.pending.shift();
      if(!disjoint){const n=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;if(n>0)lab.gpu.push(n);else lab.bad++}
      else lab.bad++;
      gl.deleteQuery(q);
    }
    if(lab.pending.length>=32)return;
    lab.query=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,lab.query);
  },
  finishFrame(t,reflected){
    if(!lab.active)return;
    const end=performance.now();
    if(lab.query){lab.gl.endQuery(lab.timer.TIME_ELAPSED_EXT);lab.pending.push(lab.query);lab.query=null}
    const g=selectedCar().group,r=renderer.info.render;
    if(lab.lastAt)lab.rows.push([t-lab.lastAt,lab.elapsed,lab.step,g.position.x,g.position.z,state.speed,
      ...camera.position.toArray(),...controls.target.toArray(),camera.fov,r.calls,r.triangles,reflected,
      lab.gpuStart-lab.cpu,end-lab.gpuStart,renderer.info.memory.geometries,renderer.info.memory.textures,
      performance.memory?.usedJSHeapSize,g.rotation.y]);
    lab.lastAt=t;
    if(lab.elapsed>=lab.duration){
      if(lab.timer)for(const q of lab.pending)lab.gl.deleteQuery(q);
      lab.active=false;
    }
  }
});
`;
export async function instrument(page,{omit='',previous=false,lot=false}={}){
  if(previous)await page.route(u=>u.pathname==='/parked-cars.js',r=>r.fulfill({
    contentType:'application/javascript',body:readFileSync(new URL('../../tooling/fixtures/visitors-0/parked-cars.js',import.meta.url))
  }));
  if(previous||lot)await page.route(/\/(?:net\/detail|parking-layout|street-detail|benois-campus)\.js(\?.*)?$/,async route=>{
    const ref=new URL(route.request().url()).pathname.split('/').pop().split('.')[0];
    if(!previous&&ref!=='parking-layout')return route.continue();
    const response=await route.fetch();
    let body=previous?prior(ref):await response.text();
    if(lot&&ref==='parking-layout')body=body.replace('return {bays,markings,islands,corridors};','lab.lot={bays,markings,islands,corridors};return lab.lot;');
    await route.fulfill({response,body});
  });
  await page.route(/\/world\.js(\?.*)?$/,async route=>{
    const response=await route.fetch();
    let body=previous?prior('world'):await response.text();
    const edit=(a,b)=>{if(!body.includes(a))throw Error('Missing lab anchor '+a);body=body.replace(a,b)};
    edit('start().catch(',injection+'\nstart().catch(');
    edit('  requestAnimationFrame(animate);','  requestAnimationFrame(animate);lab.before(frameTime);');
    edit('    state.elapsed-=stepTime;',`    state.elapsed-=stepTime;
    if(lab.driver?.done)input={...input,forward:0,right:0,brake:true};
    else if(lab.driver){
      const car=selectedCar().group;
      const p={x:car.position.x,z:car.position.z,yaw:car.rotation.y,speed:state.speed};
      const flow=benois.traffic;
      const choice=lab.driver(p,flow.cars,flow.time);
      input={...input,...choice};
    }
    if(lab.active&&lab.commands){
      const a=lab.commands[Math.min(lab.step++,lab.commands.length-1)];
      if(a[3]&&lab.step===821)lab.tow();
      input={...input,forward:a[0],right:a[1],brake:!!a[2],reel:!!a[3]};
    }`);
    edit('  updateCamera(delta);','  updateCamera(delta);lab.orient();');
    edit('  const extra=inForest()?', '  lab.graphics();const extra=inForest()?');
    const draw=body.includes('  else renderer.render(scene,camera);')?'  else renderer.render(scene,camera);':'  renderer.render(scene,camera);';
    edit(draw,draw+'lab.finishFrame(frameTime,extra);');
    edit('  renderer.compile(scene,camera);','  lab.compileStart=performance.now();renderer.compile(scene,camera);lab.compiled=performance.now();');
    if(omit==='parked'||omit==='garage')edit(')parkedInFog.apply(',omit==='parked'?'&&lab.limit)parkedInFog.apply(':'&&false)parkedInFog.apply(');
    if(omit==='reflection')edit('lab.graphics();const extra=inForest()?','lab.graphics();const extra=true?0:inForest()?');
    if(omit==='shadow')edit('renderer.shadowMap.enabled = true;','renderer.shadowMap.enabled = false;');
    if(omit==='car')edit('  lab.graphics();','  selectedCar().group.visible=false;lab.graphics();');
    await route.fulfill({response,body});
  });
  await page.route(/\/offroad\/trail\.js(\?.*)?$/,async route=>{
    const response=await route.fetch();
    let body=(previous?prior('trail'):await response.text()).replace('  function park(){','  lab.trail={view,load,materials,gear,put,run,command,enter,ground,rig:()=>rig,winch,rescues:()=>typeof rescues==="number"?rescues:0};\n  function park(){');
    body=body.replace('    materials.clock.value+=dt;', '    if(lab.freeze!==undefined)materials.clock.value=lab.freeze;else materials.clock.value+=dt;');
    await route.fulfill({response,body});
  });
  if(omit==='grass')await page.route(/\/offroad\/landscape\.js(\?.*)?$/,async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace('  const grassMat=new','  const grassMat=new').replace('  grassMat.onBeforeCompile','  grassMat.visible=false;grassMat.onBeforeCompile')});
  });
}
