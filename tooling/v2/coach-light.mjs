// Run from the repository root with a local practice server on GAME_PORT.
// Capture one fixed pose per car. No debug hooks are shipped in dist.
import {mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {launch,context,pageFor,go,target,save} from './browser.mjs';
import {instrument} from './bridge.mjs';

const [out,choice='both']=process.argv.slice(2);
if(!out||!['both','jimny','pajero'].includes(choice))
  throw Error('Usage: node tooling/v2/coach-light.mjs <phase>/engine [jimny|pajero|both]');
const cars=[['jimny','jimny-jb74','ridge'],['pajero','pajero-h58a','mini']]
  .filter(([name])=>choice==='both'||name===choice);
for(const [,,key] of cars)if(existsSync(join(out,key+'.json')))
  throw Error('Capture already exists: '+join(out,key+'.json')+'. Choose a new output directory.');
mkdirSync(out,{recursive:true});

function capture(){
  const {THREE:T,scene,renderer,camera}=lab;
  const car=lab.selectedCar(),body=car.modelParts[0];
  car.group.updateMatrixWorld(true);
  // Positions relative to the sprung body, not the level ground plane.
  const local=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(body.matrixWorld);
  camera.position.copy(local(-3.4,1.28,-2.61));
  camera.lookAt(local(-.682,.91,-.77));
  camera.fov=29;camera.near=.24;camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const env=scene.environment,shadows=renderer.shadowMap.enabled;
  const originals=new Map(),meshes=[];
  car.group.traverseVisible(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    meshes.push([o,m]);
    for(const mat of [m].flat())originals.set(mat,{ao:mat.aoMapIntensity,env:mat.envMapIntensity});
  });
  const canvas=renderer.domElement;
  const settings={model:car.assetName,level:car.detail,viewport:[canvas.width,canvas.height],
    exposure:renderer.toneMappingExposure,toneMapping:renderer.toneMapping,
    colorSpace:renderer.outputColorSpace,near:camera.near};
  const maps=[...originals.keys()].filter(m=>m.aoMap).map(m=>m.aoMap.name);
  if(!env||!shadows||!maps.length)throw Error('Missing environment, dynamic shadows or baked AO');
  const gray=new T.MeshBasicMaterial({color:0x44484c});
  const variants=new Map();
  function diagnostic(m,mode){
    if(mode!=='ao'&&mode!=='normals')return m;
    if(!variants.has(m))variants.set(m,{
      normals:new T.MeshNormalMaterial({side:m.side}),
      ao:m.aoMap?new T.ShaderMaterial({
        side:m.side,uniforms:{tex:{value:m.aoMap}},
        vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'varying vec2 v;uniform sampler2D tex;void main(){gl_FragColor=vec4(vec3(texture2D(tex,v).r),1.);}'
      }):gray
    });
    return variants.get(m)[mode];
  }
  // Synchronous draws in one browser task keep physics, water and sunlight fixed.
  const frames={};
  for(const mode of ['base','ao','noao','noshadow','normals','noenv']){
    scene.environment=mode==='noenv'?null:env;
    renderer.shadowMap.enabled=mode!=='noshadow';
    renderer.shadowMap.needsUpdate=true;
    for(const [m,values] of originals){
      if(values.ao!=null)m.aoMapIntensity=mode==='noao'?0:values.ao;
      if(values.env!=null)m.envMapIntensity=mode==='noenv'?0:values.env;
      m.needsUpdate=true;
    }
    for(const [o,m] of meshes)
      o.material=Array.isArray(m)?m.map(a=>diagnostic(a,mode)):diagnostic(m,mode);
    renderer.render(scene,camera);
    frames[mode]={eye:camera.position.toArray(),rot:camera.quaternion.toArray(),fov:camera.fov,
      calls:renderer.info.render.calls,tris:renderer.info.render.triangles,
      image:canvas.toDataURL('image/png').split(',')[1]};
  }
  return {settings,env:[env.image.width,env.image.height],shadows,maps,frames};
}

const browser=await launch();
try{
  for(const [name,model,key] of cars){
    const c=await context(browser,{viewport:{width:1680,height:1000},deviceScaleFactor:1});
    try{
      const p=await pageFor(c);
      await instrument(p);
      const glb=p.waitForResponse(r=>new URL(r.url()).pathname==='/assets/models/'+model+'.glb');
      const [response]=await Promise.all([glb,go(p,target('B','place=shapki&stop=ridge&car='+name))]);
      await p.waitForFunction(()=>document.getElementById('loading').hidden);
      await p.evaluate(()=>{
        lab.freeze=10;lab.setEvening(false);lab.state.photo=true;
        const {x,y,z}=lab.selectedCar().group.position;
        lab.aim([x+4.83,y+1.5,z-4.27],[x,y+.84,z],27);
      });
      await p.waitForFunction(()=>lab.selectedCar().detail===0&&!lab.selectedCar().transition);
      await p.waitForTimeout(1000);
      const {frames,...report}=await p.evaluate(capture);
      assert.equal(report.settings.model,model);
      assert.equal(report.settings.level,0);
      report.glb=createHash('sha256').update(await response.body()).digest('hex');
      report.frames={};
      for(const [mode,{image,...frame}] of Object.entries(frames)){
        const id=key+'-close-'+mode;
        writeFileSync(join(out,id+'.png'),Buffer.from(image,'base64'));
        report.frames[id]=frame;
      }
      assert.deepEqual(p.errors,[]);
      save(join(out,key+'.json'),{...report,errors:p.errors});
      console.log(model,report.settings.viewport,report.glb,report.maps);
    }finally{await c.close()}
  }
}finally{await browser.close()}
