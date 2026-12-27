import {createRequire} from 'node:module';
import {strict as assert} from 'node:assert';
const require=createRequire(new URL('../../model-sources/passat/package.json',import.meta.url));
const {NodeIO}=require('@gltf-transform/core');
const {ALL_EXTENSIONS}=require('@gltf-transform/extensions');
const {simplifyPrimitive,meshopt,weld,prune,joinPrimitives}=require('@gltf-transform/functions');
const {MeshoptDecoder,MeshoptEncoder,MeshoptSimplifier}=await import(require.resolve('meshoptimizer'));
await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
// Collapse duplicated vertices across UV / sharp-edge seams on distant cars.
const distantSimplifier={
  ...MeshoptSimplifier,
  simplify(indices,positions,stride,count,error,flags){
    return MeshoptSimplifier.simplify(indices,positions,stride,count,error,[...flags,'Permissive','Prune']);
  }
};
// Painted panel lips and outer skins often share a material. A
// position-only collapse can copy an inward-facing normal across a whole
// door without moving the surface by a millimetre. Minimise shading error
// on the shell as well, preserving the original corner normals.
function simplifyFinish(p,weight,[indices,pos,stride,target,error,flags]){
  const normals=p.getAttribute('NORMAL'),uv=p.getAttribute('TEXCOORD_0');
  const weights=[weight,weight,weight];
  if(uv)weights.push(.04,.04);
  const fields=weights.length,a=new Float32Array(normals.getCount()*fields),v=[],st=[];
  for(let i=0;i<normals.getCount();i++){
    normals.getElement(i,v);a.set(v,i*fields);
    if(uv){uv.getElement(i,st);a.set(st,i*fields+3)}
  }
  assert.equal(pos.length/stride,a.length/fields);
  return MeshoptSimplifier.simplifyWithAttributes(indices,pos,stride,a,fields,weights,null,
    target,error,[...flags,'Permissive','Prune','RegularizeLight']);
}
const validator=require('node:fs').existsSync('tooling/fixtures/gltf-validator/index.js')
  ? require('../../tooling/fixtures/gltf-validator') : require('gltf-validator');
const count=d=>d.getRoot().listNodes().reduce((s,n)=>s+(n.getMesh()?.listPrimitives()||[]).reduce((t,p)=>t+p.getIndices().getCount()/3,0),0);
const fleet=['swift-zc33s','jimny-jb74','golf-gt','cayman-gt','univ-gt','passat-gt','pajero-h58a'];
const fs=require('node:fs/promises');
await fs.mkdir('dist/assets/lod',{recursive:true});
await fs.mkdir('outputs/coachwork',{recursive:true});
const levels=[null,{ratio:.42,error:.0016,steps:48},{ratio:.135,error:.006,steps:28},{ratio:.038,error:.022,steps:14}];
// Revolve a shoulder / sidewall profile around the actual axle. The original
// tyre centres and the outer rolling radius are unchanged at every distance.
function tyre(d,p,n,name,level,spare=false){
  const r=spare?.362:n.getExtras().radius,steps=levels[level].steps;
  const pos=p.getAttribute('POSITION');
  const w=spare?.09278:Math.max(-pos.getMin([])[0],pos.getMax([])[0]);
  const lugged=level===1&&name.startsWith('jimny');
  const hub=name.startsWith('swift')?.70:.575;
  const profile=level===1?[[-.87,hub],[-1,.76],[-.98,.89],[-.81,.985],[-.65,1],[-.45,.99],[-.31,1],[.31,1],[.45,.99],[.65,1],[.81,.985],[.98,.89],[1,.76],[.87,hub]]:
    level===2?[[-.92,hub],[-1,.86],[-.81,1],[.81,1],[1,.86],[.92,hub]]:
    [[-.98,hub],[-.87,1],[.87,1],[.98,hub]];
  if(lugged)for(const row of profile)if(row[1]>.95)row[1]-=.033;
  const xyz=[],normal=[],indices=[];
  for(let i=0;i<profile.length;i++){
    const [x,y]=profile[i],a=profile[Math.max(0,i-1)],b=profile[Math.min(profile.length-1,i+1)];
    const nx=(a[1]-b[1])*r,ny=(b[0]-a[0])*w,l=Math.hypot(nx,ny);
    for(let j=0;j<steps;j++){
      const c=Math.cos(2*Math.PI*j/steps),s=Math.sin(2*Math.PI*j/steps);
      xyz.push(x*w,y*r*c,y*r*s);normal.push(nx/l,c*ny/l,s*ny/l);
      if(i+1<profile.length){
        const k=i*steps+j,m=i*steps+(j+1)%steps;
        indices.push(k,m,k+steps,m,m+steps,k+steps);
      }
    }
  }
  // Keep the Sierra tread continuous without decimating through the
  // sidewall. Three staggered rows share one draw with the carcass.
  if(lugged){
    const face=(a,b,c,h)=>{
      const sub=(u,v)=>u.map((e,i)=>e-v[i]);
      const [x,y,z]=sub(b,a),[u,v,t]=sub(c,a);
      const n=[y*t-z*v,z*u-x*t,x*v-y*u],len=Math.hypot(...n),i=xyz.length/3;
      for(const row of [a,b,c,h]){xyz.push(...row);normal.push(...n.map(k=>k/len))}
      indices.push(i,i+1,i+2,i,i+2,i+3);
    };
    const bands=32,period=2*Math.PI/bands;
    for(let i=0;i<bands;i++)for(let row=-1;row<=1;row++){
      const centre=i+(row===0?.45:0);
      const at=(edge,along,outer)=>{
        const x=(row*.57+edge*.253)*w;
        const a=period*(centre+along*.34+edge*row*.085);
        const radial=r*(outer?1:.924);
        return [x,radial*Math.cos(a),radial*Math.sin(a)];
      };
      const side=h=>[at(-1,-1,h),at(-1,1,h),at(1,1,h),at(1,-1,h)];
      const a=side(true),b=side(false);
      face(...a);
      for(let j=0;j<4;j++){const k=(j+1)%4;face(a[j],b[j],b[k],a[k])}
    }
  }
  if(spare){
    // L0 spare bounds measured after import in body coordinates. The black
    // wheelhouse liners use this primitive too, so retain them byte-for-byte
    // before compression instead of replacing all rubber behind the car.
    const centre=[-.073198,.993798,-1.682222];
    for(let i=0;i<xyz.length;i+=3){
      const x=xyz[i],nx=normal[i];
      xyz[i]=centre[0]+xyz[i+1];xyz[i+1]=centre[1]+xyz[i+2];xyz[i+2]=centre[2]+x;
      normal[i]=normal[i+1];normal[i+1]=normal[i+2];normal[i+2]=nx;
    }
    const original=p.getIndices().getArray(),N=p.getAttribute('NORMAL'),ids=new Map(),tmp=[];
    const near=i=>{
      const [x,y,z]=pos.getElement(i,tmp);
      return z<-1.49&&Math.hypot(x-centre[0],y-centre[1])<.38;
    };
    let kept=0;
    for(let i=0;i<original.length;i+=3){
      const tri=original.subarray(i,i+3);
      if(near(tri[0])){assert(tri.every(near));continue}
      assert(!tri.some(near));kept++;
      for(const j of tri){
        if(!ids.has(j)){
          ids.set(j,xyz.length/3);xyz.push(...pos.getElement(j,tmp));normal.push(...N.getElement(j,tmp));
        }
        indices.push(ids.get(j));
      }
    }
    assert.equal(kept,56,'Check the wheelhouse / spare split');
  }
  const accessor=(type,array)=>d.createAccessor().setBuffer(d.getRoot().listBuffers()[0]).setType(type).setArray(array);
  p.setAttribute('POSITION',accessor('VEC3',new Float32Array(xyz)));
  p.setAttribute('NORMAL',accessor('VEC3',new Float32Array(normal)));
  p.setIndices(accessor('SCALAR',new Uint16Array(indices)));
}
// Coalesce optically similar untextured finishes on the static Jimny shell.
// Never fold paint, glass, maps or either independently switched circuit.
function consolidate(d,level){
  const r=d.getRoot(),mats=r.listMaterials();
  const body=r.listNodes().find(n=>n.getName()==='Body').getMesh(),buckets=new Map();
  for(const p of body.listPrimitives()){
    const m=p.getMaterial(),name=m.getName(),[x,y,z]=m.getBaseColorFactor();
    if(m.getAlphaMode()==='OPAQUE'&&!m.getBaseColorTexture()&&!m.getNormalTexture()&&
      !m.getExtras().lightRole&&!m.getEmissiveFactor().some(x=>x>0)&&Math.max(x,y,z)-Math.min(x,y,z)<.045&&
      !/ZC|stop|head|glass|Color_F03|Color_A05|lens|tyre|bumpers|specchio|reflector/i.test(name)){
      const group=x<.016?'Panel gap':x<.058?'Satin graphite':x<.155?'Plastica':
        x<.3?'Honed steel':x<.54?'Alluminio':x<.86?'Diamond cut':'Color_000';
      const target=mats.find(t=>t.getName()===group);
      if(target&&(level>1||Math.abs(m.getMetallicFactor()-target.getMetallicFactor())<=.32))p.setMaterial(target);
    }
    const key=p.getMaterial().getName()+'|'+p.listSemantics().sort().join();
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(p);
  }
  for(const ps of buckets.values())if(ps.length>1){
    const combined=joinPrimitives(ps);body.addPrimitive(combined);
    for(const p of ps)body.removePrimitive(p);
  }
}
function signature(d){
  return d.getRoot().listNodes().filter(n=>n.getExtras().wheel||n.getExtras().caliperFor)
    .map(n=>({corner:n.getExtras().corner||n.getExtras().caliperFor,front:n.getExtras().front,
      wheel:!!n.getExtras().wheel,xyz:n.getWorldTranslation().map(x=>Math.round(x*1000))}));
}
async function check(d,file,name,level){
  for(const n of d.getRoot().listNodes())for(const p of n.getMesh()?.listPrimitives()||[]){
    assert(p.getIndices().getCount()>=3);
    if(['Color_F03','H58A White Pearl','H58A pearl cladding'].includes(p.getMaterial().getName()))assert(p.getAttribute('TEXCOORD_0'));
    for(const attr of p.listAttributes())assert(attr.getArray().every(Number.isFinite));
  }
  for(const ext of d.getRoot().listExtensionsUsed())if(ext.extensionName==='EXT_meshopt_compression')ext.dispose();
  const report=await validator.validateBytes(await io.writeBinary(d),{maxIssues:100});
  await fs.writeFile('outputs/coachwork/'+name+'-l'+level+'-validation.json',JSON.stringify(report,null,2));
  console.log(file,count(d),'tri',d.getRoot().listNodes().reduce((s,n)=>s+(n.getMesh()?.listPrimitives().length||0),0),'calls',report.issues.numErrors,'errors',report.issues.numWarnings,'warnings');
  assert.equal(report.issues.numErrors,0);
}
for(const name of process.argv.length>2?process.argv.slice(2):fleet){
  assert(fleet.includes(name));
  const file='dist/assets/models/'+name+'.glb',src=await io.read(file);
  const axles=signature(src),materials=new Set(src.getRoot().listMaterials().map(m=>m.getName()));
  const emitters=d=>d.getRoot().listMaterials().filter(m=>m.getExtras().lightRole||/^ZC (LED|stop|rear lens)$|^Color_A05$/.test(m.getName())).map(m=>m.getName()).sort();
  const lights=emitters(src);
  await check(src,file,name,0);
  let before=count(src);
  for(const level of [1,2,3]){
    const d=await io.read(file);
    if(name==='jimny-jb74')consolidate(d,level);
    for(const image of d.getRoot().listTextures())image.dispose();
    await d.transform(weld());
    const seen=new Set();
    for(const n of d.getRoot().listNodes())for(const p of n.getMesh()?.listPrimitives()||[]){
      if(seen.has(p))continue;
      seen.add(p);
      const mat=p.getMaterial().getName(),count=p.getIndices().getCount()/3;
      if(mat==='Tyre'&&n.getExtras().wheel&&/^(pajero|swift|jimny)/.test(name)){
        tyre(d,p,n,name,level);continue;
      }
      if(mat==='Tyre'&&name==='jimny-jb74'&&n.getName()==='Body'){
        tyre(d,p,n,name,level,true);continue;
      }
      if(count<=20)continue;
      const paint=/Color_F03|H58A (White Pearl|pearl cladding)/.test(mat);
      const trim=/Tyre|Pelle|Interior|Plastica|Rims|Rivestimento/.test(mat);
      let {ratio,error}=levels[level];
      if(paint){ratio*=1.28;error*=.58;}
      if(trim){ratio*=.58;error*=2.6;}
      // Preserve tiny disconnected light inserts in the last tier as well.
      const protect=paint||/midsize_body| paint$/.test(mat);
      const opts={...distantSimplifier,simplify(...args){
        const reduced=protect?simplifyFinish(p,[0,.64,.57,.45][level],args):distantSimplifier.simplify(...args);
        return reduced[0].length>=3?reduced:[args[0],0];
      }};
      simplifyPrimitive(p,{simplifier:opts,ratio:Math.max(ratio,10/count),error});
    }
    // Meshopt bakes AABB offsets into a leaf transform. Keep moving origins
    // above that leaf, even when the mesh is a single caliper.
    for(const n of d.getRoot().listNodes())if(n.getMesh()&&(n.getExtras().wheel||n.getExtras().caliperFor)){
      n.addChild(d.createNode(n.getName()+' geometry').setMesh(n.getMesh()));
      n.setMesh(null);
    }
    await d.transform(prune({keepAttributes:true}),meshopt({encoder:MeshoptEncoder,level:'medium'}));
    const path='dist/assets/'+(level===2?'rain/'+name:'lod/'+name+'-l'+level)+'.glb';
    const bytes=await io.writeBinary(d),low=await io.readBinary(bytes);
    for(const mat of low.getRoot().listMaterials())assert(materials.has(mat.getName()));
    assert.deepEqual(signature(low),axles);assert.deepEqual(emitters(low),lights);
    assert(count(low)<before);before=count(low);
    await check(low,path,name,level);
    await fs.writeFile(path,bytes);
  }
}
