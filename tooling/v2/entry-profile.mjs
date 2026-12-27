// This separate instrumented pass measures overlapping load stages. Response
// routing prevents normal caching. Do not mix totals with entry.mjs.
import {launch,context,pageFor,go,target,root,save,metadata} from './browser.mjs';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='entry-profile',versions='ABABAB',...paths]=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),log=[];

async function profile(p){
  await p.addInitScript(()=>{
    window.entryLab={loads:[],models:[],tiles:[],shaders:[],phases:[]};
    entryLab.time=(name,fn)=>{
      const start=performance.now(),result=fn();
      entryLab.phases.push({name,start,end:performance.now()});return result;
    };
    const gl=WebGL2RenderingContext.prototype;
    for(const name of ['compileShader','linkProgram','getProgramInfoLog']){
      const original=gl[name];
      gl[name]=function(...args){
        const t=performance.now(),r=original.apply(this,args);
        entryLab.shaders.push({name,start:t,end:performance.now()});
        return r;
      }
    }
  });
  await p.route(/\/(?:world|offroad\/trail|assets\/(?:three\.module|GLTFLoader))\.js(\?.*)?$/,async route=>{
    const response=await route.fetch(),path=new URL(response.url()).pathname;
    let body=await response.text();
    function edit(a,b){
      assert.equal(body.split(a).length,2,'Anchor in '+path+': '+a);
      body=body.replace(a,b);
    }
    if(path.endsWith('/world.js')){
      edit('  renderer.compile(scene,camera);',"  entryLab.time('compile',()=>renderer.compile(scene,camera));");
      edit('  animate();',"  entryLab.time('first-frame',()=>animate());");
    }else if(path.endsWith('/trail.js')){
      edit('    load(s.x,s.z,true);',`
      const t0=performance.now();
      load(s.x,s.z,true);
      entryLab.tileStats=load.stats;
      entryLab.tiles.push({start:t0,end:performance.now(),initial:load.stats?.()});`);
    }else if(path.endsWith('/GLTFLoader.js')){
      edit('scope.parse( data, resourcePath, function ( gltf ) {',`const t0=performance.now();
        scope.parse( data, resourcePath, function ( gltf ) {
        entryLab.models.push({start:t0,end:performance.now(),path:new URL(url,location).pathname,bytes:data.byteLength});`);
    }else{
      edit('scope.load( url, resolve, onProgress, reject );',`const t0=performance.now();
        scope.load( url, result=>{
          entryLab.loads.push({start:t0,end:performance.now(),path:new URL(url,location).pathname});
          resolve(result);
        }, onProgress, reject );`);
    }
    await route.fulfill({response,body});
  });
}
function describe(list){
  if(!list.length)return {n:0};
  let sum=0,busy=0,end=-Infinity;
  for(const t of [...list].sort((a,b)=>a.start-b.start)){
    sum+=t.end-t.start;busy+=Math.max(0,t.end-Math.max(end,t.start));end=Math.max(t.end,end);
  }
  const start=Math.min(...list.map(t=>t.start));
  return {n:list.length,start,end,span:end-start,sum,busy};
}
try{
 for(const [index,v] of [...versions].entries())for(const k of paths.length?paths:['peat','benois']){
  const c=await context(browser),p=await pageFor(c);
  try{
    await profile(p);await go(p,target(v,k));
    const data=await p.evaluate(async()=>{
      if(entryLab.tileStats){
        await new Promise((ok,fail)=>{
          const until=performance.now()+12000;
          function next(){
            const s=entryLab.tileStats();
            if(s.previews+s.pending+s.completed+s.flying===0){ok();return}
            if(performance.now()>until){fail(Error('Terrain did not settle'));return}
            requestAnimationFrame(next);
          }
          next();
        });
        entryLab.settled=performance.now();
        entryLab.after=entryLab.tileStats();
      }
      const {models,loads,tiles,shaders,phases,settled,after}=entryLab;
      return {ready:lab.ready,first:lab.first,models,loads,tiles,shaders,phases,settled,after};
    });
    const main=list=>list.filter(s=>s.end<=data.ready);
    const times={glb:describe(main(data.models)),textures:describe(main(data.loads).filter(l=>/\.(?:png|jpg|hdr|ktx2|webp)$/i.test(l.path))),
      compile:describe(main(data.phases).filter(s=>s.name==='compile')),submit:describe(main(data.phases).filter(s=>s.name==='first-frame')),
      shader:describe(main(data.shaders).filter(s=>s.name==='compileShader')),program:describe(main(data.shaders).filter(s=>s.name==='linkProgram')),
      firstUse:describe(main(data.shaders).filter(s=>s.name==='getProgramInfoLog')),tiles:describe(main(data.tiles))};
    const meta=await metadata(p,browser);
    const row={index,v,k,meta,times,...data,errors:p.errors};
    log.push(row);save(out+'/manifest.json',{type:'instrumented, cold only',log});
    console.log(v,index,k,'glb/textures/terrain/compile/render/firstUse',...['glb','textures','tiles','compile','submit','firstUse'].map(x=>[times[x].n,times[x].busy?.toFixed(1)]));
    assert.deepEqual(p.errors,[]);
    assert(times.glb.n&&times.textures.n&&times.compile.n&&times.program.n);
    if(k==='peat')assert(times.tiles.n);
  }finally{await c.close()}
 }
}finally{await browser.close()}
