// In-game sweep through the actual instanced grove. Only the diagnostic
// camera and the earlier tree visibility routine are overridden in the lab.
// Probe points are independent of the runtime culling spheres.
import {launch,context,pageFor,go,target,root,save,metadata} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {readFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const [name='maple-review',versions='12']=process.argv.slice(2);
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={};
async function prepare(){
  const {THREE:T,camera,scene}=lab;
  const campus=lab.resources().benois;
  const near=scene.getObjectByName('Клёны ближнего плана');
  const far=scene.getObjectByName('Дальние кроны');
  const roots=scene.getObjectByName('Тени у корней');
  const horizon=scene.getObjectByName('Клёны у горизонта');
  const mirror=new T.PerspectiveCamera(),forward=new T.Vector3(),probe=new T.Vector3();
  const ids=new Map(),key=(x,z)=>Math.fround(x)+','+Math.fround(z);
  const known=campus.treePositions.map(([x,z],i)=>{
    const k=key(x,z),s=.68+(i*31%19)*.024;
    const t={k,x,z,y:5*s-.098,s};
    if(!ids.has(k))ids.set(k,[]);
    ids.get(k).push(i);
    return t;
  });
  const result={trees:known.length,unique:ids.size,n:0,visible:0,mirrored:0,mirrorOnly:0,
    beyondRadius:0,missed:0,missedWet:0,missedRoots:0,peakNear:0,peakFar:0,maxStep:0,
    maxBalance:0,maxPan:0,pans:0,approach:0,both:0,misses:[],frames:[],foldSeen:0,foldPeak:0,foldMaxStep:0,foldMaxPan:0,duplicates:0};
  const scan=(m,found=new Map(),horizonState)=>{
    const a=m.instanceMatrix.array,fade=m.geometry.attributes.treeFade,fold=m.geometry.attributes.horizonBlend;
    for(let i=0;i<m.count;i++){
      const k=key(a[i*16+12],a[i*16+14]);
      if(!ids.has(k))throw Error('unknown instance '+k);
      if(found.has(k))result.duplicates++;
      found.set(k,fade?fade.getX(i):1);
      if(horizonState&&fold){
        const w=fold.getX(i);horizonState.set(k,w);
        if(w>0&&w<1)result.foldSeen++;
        if(m===horizon&&w!==1)throw Error('Incomplete replacement');
      }
    }
    return found;
  };
  const onscreen=(eye,x,y,z)=>{
    probe.set(x,y,z).applyMatrix4(eye.matrixWorldInverse);
    if(probe.z>-eye.near||-probe.z>scene.fog.far-1)return false;
    probe.applyMatrix4(eye.projectionMatrix);
    return Math.max(Math.abs(probe.x),Math.abs(probe.y))<.998;
  };
  const prior=new Map();
  lab.measureTrees=(label,i)=>{
    const eye=camera.position;
    mirror.position.set(eye.x,.21-eye.y,eye.z);
    camera.getWorldDirection(forward);forward.y=-forward.y;
    mirror.up.set(0,-1,0);mirror.lookAt(forward.add(mirror.position));
    mirror.projectionMatrix.copy(camera.projectionMatrix);mirror.updateMatrixWorld();
    const folds=new Map(),a=scan(near),b=scan(far,new Map(),folds),r=scan(roots);
    if(horizon){
      scan(horizon,b,folds);
      result.foldPeak=Math.max(result.foldPeak,horizon.count);
    }
    const record=[label,i,...eye.toArray(),near.count,b.size,roots.count];
    result.peakNear=Math.max(result.peakNear,near.count);result.peakFar=Math.max(result.peakFar,b.size);
    const n=result.n++;
    const bad=(kind,t)=>{
      result[kind]++;
      if(result.misses.length<10)result.misses.push({kind,label,i,k:t.k});
    };
    let normal=0,wet=0,absent=0;
    for(const t of known){
      const {x,y,z,k}=t;
      const main=onscreen(camera,x,y,z);
      const reflection=eye.y<23&&onscreen(mirror,x,y,z);
      if(main){
        normal++;result.visible++;
        if(Math.hypot(x-eye.x,y-eye.y,z-eye.z)>scene.fog.far+18)result.beyondRadius++;
        if(!b.has(k)){bad('missed',t);absent++}
        if(!r.has(k))bad('missedRoots',t);
      }
      if(reflection){
        wet++;result.mirrored++;
        if(!main)result.mirrorOnly++;
        if(!b.has(k))bad('missedWet',t);
      }
      if(!b.has(k)&&!a.has(k))continue;
      const weight=a.get(k)??0,fold=folds.get(k)??0;
      if(weight>0&&weight<1)result.both++;
      result.maxBalance=Math.max(result.maxBalance,Math.abs(weight+(b.get(k)??0)-1));
      const prev=prior.get(k);
      if(prev?.label===label&&prev.n===n-1){
        const d=Math.abs(prev.weight-weight),f=Math.abs(prev.fold-fold);
        if(label==='pan'){
          result.pans++;result.maxPan=Math.max(result.maxPan,d);result.foldMaxPan=Math.max(result.foldMaxPan,f);
        }else if(label==='avenue'||label==='return'){
          result.approach++;result.maxStep=Math.max(result.maxStep,d);result.foldMaxStep=Math.max(result.foldMaxStep,f);
        }
      }
      prior.set(k,{n,weight,fold,label});
    }
    result.frames.push(record.concat(normal,wet,absent));
    return record;
  };
  lab.maple=result;lab.state.photo=true;
  lab.cars.forEach(c=>c.label.visible=false);
  document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
}
async function sweep({label,n}){
  const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  let last;
  for(let i=0;i<=n;i++){
    const u=i/n,pan=label==='pan',reverse=label==='return',wide=label==='wide';
    const a=pan?u*Math.PI*2:wide?-2.8+u*1.6:reverse?Math.PI+.184:.184;
    const d=pan?79:wide?0:105*(reverse?1-u:u);
    const h=pan?6.2:wide?3.2:2.48;
    const x=wide?528:579+d,z=wide?231:293+d*.186;
    const pitch=pan?-.61:wide?-.01:.019;
    lab.aim([x,h,z],[x+38*Math.cos(a),h+38*Math.tan(pitch),z+38*Math.sin(a)],wide?68:pan?56:57);
    await raf();
    last=lab.measureTrees(label,i);
    if(Math.abs(x-last[2])+Math.abs(z-last[4])>1e-5)throw Error('camera out of sync');
  }
  return last;
}
try{
  for(const version of versions){
    const c=await context(browser,{viewport:{width:1480,height:650},deviceScaleFactor:1.55});
    const p=await pageFor(c);await instrument(p);
    if(version==='1'){
      // Exercise the historical culling code in today's page. Keep the
      // loader ABI, rainy street and the current fleet identical.
      const source=file=>readFileSync(new URL('../../'+file+'/street-detail.js',import.meta.url),'utf8');
      const old=source('tooling/fixtures/maple-r2'),live=source('dist');
      const trees=s=>s.slice(s.indexOf('function branchMaterial('),s.indexOf('export function swiftDetails('));
      const preload=live.split('\n').find(t=>t.startsWith('export const loadMaple='));
      const original=trees(old)
        .replace('export async function avenue(campus,renderer,outdoor){',preload+'\nexport async function avenue(campus,renderer,outdoor,model){')
        .replace("  const {scene}=await loader.loadAsync(asset('rain/acer.glb'));","  const {scene}=model??await loadMaple();")
        .replace('    const distances=[];','    campus.parking?.cull(()=>true,camera.position,clip,night);\n    const distances=[];');
      assert(preload&&original.includes('model??await loadMaple()')&&original.includes('t.distance>horizon+18'));
      const body=live.replace(trees(live),()=>original);
      await p.route(u=>u.pathname==='/street-detail.js',route=>route.fulfill({contentType:'application/javascript',body}));
    }
    if(version==='2'&&process.env.MAPLE_TEST)await (await import('./canopy.mjs')).canopy(p,process.env.MAPLE_TEST);
    await go(p,target('B','benois'));
    await p.waitForFunction(()=>document.querySelector('#loading').hidden);
    const meta=await metadata(p,browser);
    await p.evaluate(prepare);
    for(const [label,n] of [['avenue',350],['pan',144],['return',350],['wide',120]]){
      const last=await p.evaluate(sweep,{label,n});
      await p.waitForTimeout(375);
      await p.screenshot({path:out+'/'+version+'-'+label+'.jpg',quality:96,scale:'css'});
      console.log(version,label,last);
    }
    const {frames,...result}=await p.evaluate(()=>lab.maple);
    report[version]={meta,...result,errors:p.errors};
    save(out+'/'+version+'-frames.json',frames);save(out+'/manifest.json',report);
    console.log(version,{...result,misses:undefined});
    assert.deepEqual(p.errors,[]);await c.close();
    if(version==='2'){
      assert(result.beyondRadius>0&&result.mirrorOnly>0&&result.both>0&&result.pans>0);
      assert.equal(result.missed,0);assert.equal(result.missedWet,0);assert.equal(result.missedRoots,0);
      assert(result.peakNear<=36&&result.maxBalance<.00001);
      assert(result.maxPan===0&&result.maxStep<.085);
      assert.equal(result.duplicates,0);
      if(result.foldPeak||process.env.MAPLE_TEST)assert(result.foldSeen>0&&result.foldPeak>0&&result.foldMaxPan===0&&result.foldMaxStep<.025);
    }
  }
}finally{await browser.close()}
