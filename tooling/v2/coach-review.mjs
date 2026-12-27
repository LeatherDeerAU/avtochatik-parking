// Usage: GAME_PORT=4372 node tooling/v2/coach-review.mjs outdir [pass] [models]
import {launch,context,pageFor,ports} from './browser.mjs';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const [folder='outputs/coachwork/review',phase='final',cars='jimny,pajero,swift']=process.argv.slice(2);
const draft=/^[123]$/.test(phase);
mkdirSync(folder,{recursive:true});
const browser=await launch();
try{
 const c=await context(browser,{viewport:phase==='1'?{width:1280,height:800}:{width:1728,height:1080},deviceScaleFactor:1});
 for(const name of cars.split(',')){
  const p=await pageFor(c);
  if(draft&&name!=='swift'){
   const key=name==='jimny'?'jimny-jb74':'pajero-h58a';
   const path=resolve('outputs/coachwork/'+key+(phase==='3'?'':'-p'+phase)+'.glb');
   await p.route('**/__review.html*',route=>{
     let body=readFileSync('dist/__review.html','utf8').replace('await finishMaps(model);','');
     if(phase!=='3')body=body.replace(/model=await .*?;scene.add\(model.group\);/,
       "const {GLTFLoader}=await import('./assets/GLTFLoader.js'); model={group:(await new GLTFLoader().loadAsync('draft.glb')).scene};scene.add(model.group);model.group.traverse(o=>{if(o.isMesh){o.castShadow=!o.material.transparent;o.receiveShadow=true;}});");
     return route.fulfill({contentType:'text/html',body});
   });
   await p.route(phase==='3'?'**/'+key+'.glb*':'**/draft.glb',r=>r.fulfill({path,contentType:'model/gltf-binary'}));
  }
  await p.goto('http://127.0.0.1:'+ports.B+'/__review.html?model='+name+'&studio=1',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.review&&document.querySelector('#stats').textContent!=='Loading',null,{timeout:35000});
  await p.addStyleTag({content:'nav,output{visibility:hidden}'});
  console.log(name,await p.locator('#stats').textContent());
  const views=phase==='1'?['SIDE','FRONT','BACK','TOP','3/4']:phase==='2'?['SIDE','3/4','REAR','MACRO']:['3/4','REAR','SIDE','FRONT','BACK','MACRO'];
  for(const view of views){
   await p.evaluate(v=>{review.view(v);return new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(1))))},view);
   await p.screenshot({path:folder+'/'+name+'-'+view.replace('/','')+'.png'});
  }
  if(!draft){
   await p.evaluate(()=>{
     review.view('3/4');Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='MOTION').click();
   });
   const info=await p.evaluate(async()=>{
     const {model}=review;
     const frames=[],callipers=[];
     model.group.traverse(o=>{if(o.userData.caliperFor)callipers.push(o)});
     const start=performance.now();
     while(performance.now()-start<5550){
       await new Promise(ok=>requestAnimationFrame(ok));
       frames.push(model.wheels.map(w=>{
         const c=callipers.find(o=>o.userData.caliperFor===w.corner);
         return [w.corner,w.front,w.spin.rotation.x,w.pivot.rotation.y,c?.parent===w.pivot,c?.rotation.x];
       }));
     }
     return {frames,lights:[model.headlights.length,model.brakeLights.length],calipers:callipers.length};
   });
   console.log(name,info.frames.length,'frames',info.lights,info.calipers,p.errors);
   writeFileSync(folder+'/'+name+'-motion.json',JSON.stringify({...info,errors:p.errors}));
   if(name!=='swift'){
     assert.equal(info.calipers,4);assert(info.lights.every(n=>n>0));
     for(const [i,w] of info.frames[0].entries()){
       assert(info.frames.at(-1)[i][2]-w[2]>24);
       assert(info.frames.every(f=>f[i][4]&&f[i][5]===w[5]));
       const yaw=info.frames.map(f=>f[i][3]);
       assert(w[1]?Math.max(...yaw)>.44&&Math.min(...yaw)<-.44:yaw.every(v=>v===0));
     }
   }
  }
  assert.deepEqual(p.errors,[]);await p.close();
 }
}finally{await browser.close()}
