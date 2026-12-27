// Run AFTER the distance tiers have been built from Blender's source, never
// simplify a quantized hero car. --uniform-test is a diagnostic control.
// Shipping applies a seam-aware position grid with unchanged pivots.
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {strict as assert} from 'node:assert';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const require=createRequire(new URL('../../model-sources/passat/package.json',import.meta.url));
const {NodeIO}=require('@gltf-transform/core');
const {ALL_EXTENSIONS,EXTMeshoptCompression,KHRMeshQuantization}=require('@gltf-transform/extensions');
const {quantize}=require('@gltf-transform/functions');
const {MeshoptDecoder,MeshoptEncoder}=await import(pathToFileURL(require.resolve('meshoptimizer')).href);
const validator=require('../../tooling/fixtures/gltf-validator');
await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const args=process.argv.slice(2),apply=args.includes('--apply');
const uniform=args.includes('--uniform-test');
assert(!(apply&&uniform),'Uniform quantization is only for comparison');
const output=uniform?'outputs/uniform-grid':'outputs/precision',source='dist/assets/models';
const fleet=['pajero-h58a','jimny-jb74','passat-gt','swift-zc33s','cayman-gt','golf-gt','univ-gt'];
assert(args.every(s=>!s.startsWith('--')||['--apply','--uniform-test'].includes(s)));
const todo=args.filter(s=>!s.startsWith('--'));
assert(todo.every(t=>fleet.includes(t)));
for(const name of ['original','packed','checks'])mkdirSync(output+'/'+name,{recursive:true});
const hash=b=>createHash('sha256').update(b).digest('hex');
const report=[];
const transfer=x=>x.listNodes().filter(n=>n.getExtras().wheel||n.getExtras().caliperFor)
  .map(n=>({name:n.getName(),extras:n.getExtras(),pose:n.getWorldMatrix().map(q=>Math.round(q*1e7))}));
const attr=(p,s)=>p.getAttribute(s);
// Snap to a shared 1/16384 m lattice. Preserve the float positions of
// narrow bevels and any face whose geometric normal or area would change
// materially. All duplicates of the same point must agree, including both
// sides of a UV seam. Recheck adjacent faces after each restoration.
function preserveGrid(root){
  const step=16384,shapes=[],byPosition=new Map(),vertices=new Map();
  let total=0;
  for(const mesh of root.listMeshes())for(const p of mesh.listPrimitives()){
    const a=attr(p,'POSITION');
    let shape=vertices.get(a);
    if(!shape){
      const values=a.getArray(),source=values.slice(),group=new Uint32Array(a.getCount());
      assert(values instanceof Float32Array);
      for(let i=0;i<values.length;i+=3){
        const id=source[i]+','+source[i+1]+','+source[i+2];
        if(!byPosition.has(id))byPosition.set(id,byPosition.size);
        group[i/3]=byPosition.get(id);
        for(let k=i;k<i+3;k++)values[k]=Math.round(step*source[k])/step;
        total++;
      }
      shape={source,values,group};vertices.set(a,shape);
    }
    // The Jimny also has two coplanar interior surfaces just behind
    // the side windows. Rounding just one changes the first surface hit.
    shapes.push({...shape,indices:p.getIndices().getArray(),locked:p.getMaterial().getAlphaMode()!=='OPAQUE'||
      /glass|glazing|lens|^Color_M04$|^Sierra bumpers$/i.test(p.getMaterial().getName())});
  }
  const exact=new Uint8Array(byPosition.size);
  // Overlaid glazing must not cross its neighbouring panel at a grazing
  // angle. Keep such vertices, including any seam duplicates, exact.
  for(const s of shapes)if(s.locked)for(const id of s.group)exact[id]=1;
  const restore=()=>{
    let n=0;
    for(const {source,values,group} of vertices.values()){
      for(let j=0;j<group.length;j++)if(exact[group[j]]){
        const i=j*3;n++;
        values[i]=source[i];values[i+1]=source[i+1];values[i+2]=source[i+2];
      }
    }
    return n;
  };
  const cross=(v,a,b,c,o)=>{
    const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
    const u=v[c]-v[a],w=v[c+1]-v[a+1],h=v[c+2]-v[a+2];
    o[0]=y*h-z*w;o[1]=z*u-x*h;o[2]=x*w-y*u;
  };
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const before=[],after=[];
  let kept=restore(),passes=0;
  for(;;){
    let marked=0;
    for(const {source,values,group,indices} of shapes){
      for(let i=0;i<indices.length;i+=3){
        const a=indices[i],b=indices[i+1],c=indices[i+2];
        const x=group[a],y=group[b],z=group[c];
        if(exact[x]&&exact[y]&&exact[z])continue;
        cross(source,3*a,3*b,3*c,before);
        cross(values,3*a,3*b,3*c,after);
        const u=dot(before,before),v=dot(after,after),d=dot(before,after);
        // Keep the relative area within +/-10% and the normal within 8°.
        if(v>=.81*u&&v<=1.21*u&&d>=0&&d*d>=.981*u*v)continue;
        marked+=3-exact[x]-exact[y]-exact[z];
        exact[x]=exact[y]=exact[z]=1;
      }
    }
    passes++;
    if(!marked)break;
    kept=restore();
    assert(passes<100);
  }
  return {step,total,kept,passes};
}
function nodes(d){
  const list=[];
  d.getRoot().listScenes()[0].traverse(n=>{
    if(n.getMesh())for(const p of n.getMesh().listPrimitives())list.push({p,m:n.getWorldMatrix()});
  });
  return list;
}
function position(a,i,m,out){
  a.getElement(i,out);
  const [x,y,z]=out;
  for(let k=0;k<3;k++)out[k]=m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12];
}
function compare(x,y){
  const a=nodes(x),b=nodes(y);
  assert.equal(a.length,b.length);
  assert.deepEqual(transfer(x.getRoot()),transfer(y.getRoot()));
  assert.deepEqual(x.getRoot().listTextures().map(t=>hash(t.getImage())),y.getRoot().listTextures().map(t=>hash(t.getImage())));
  let peak=0,l2=0,norm=0,count=0,tris=0,flatBefore=0,flatAfter=0,collapsed=0,changedArea=0,totalArea=0;
  let flipped=0;
  const left=[],right=[];
  const area=(data,i,j,k,normal)=>{
    const x=data[i]-data[k],y=data[i+1]-data[k+1],z=data[i+2]-data[k+2];
    const u=data[j]-data[k],v=data[j+1]-data[k+1],w=data[j+2]-data[k+2];
    normal[0]=y*w-z*v;normal[1]=z*u-x*w;normal[2]=x*v-y*u;
    return Math.hypot(normal[0],normal[1],normal[2])*.5;
  };
  for(let index=0;index<a.length;index++){
    const {p,m}=a[index],{p:q,m:r}=b[index];
    const pos=attr(p,'POSITION'),dst=attr(q,'POSITION'),size=pos.getCount();
    assert.equal(size,dst.getCount());
    assert.equal(p.getMaterial().getName(),q.getMaterial().getName());
    assert.deepEqual(p.getMaterial().getExtras(),q.getMaterial().getExtras());
    assert.deepEqual(p.listSemantics().sort(),q.listSemantics().sort());
    for(const k of p.listSemantics()){
      if(!['POSITION','NORMAL','TANGENT'].includes(k))assert.deepEqual(attr(p,k).getArray(),attr(q,k).getArray());
    }
    const before=new Float64Array(size*3),after=new Float64Array(size*3);
    const n0=attr(p,'NORMAL'),n1=attr(q,'NORMAL'),u=[],v=[];
    for(let i=0;i<size;i++){
      position(pos,i,m,u);position(dst,i,r,v);before.set(u,i*3);after.set(v,i*3);
      const error=Math.hypot(u[0]-v[0],u[1]-v[1],u[2]-v[2]);
      peak=Math.max(peak,error);count++;l2+=error*error;
      if(n0){
        n0.getElement(i,u);n1.getElement(i,v);
        norm=Math.max(norm,Math.hypot(u[0]-v[0],u[1]-v[1],u[2]-v[2]));
      }
    }
    const ia=p.getIndices().getArray(),ib=q.getIndices().getArray();
    assert.equal(ia.length,ib.length);
    for(let n=0;n<ia.length;n+=3){
      const x=ia[n],y=ia[n+1],z=ia[n+2];
      assert((ib[n]===x&&ib[n+1]===y&&ib[n+2]===z)||(ib[n]===y&&ib[n+1]===z&&ib[n+2]===x)||(ib[n]===z&&ib[n+1]===x&&ib[n+2]===y));
      const l=area(before,x*3,y*3,z*3,left),r=area(after,x*3,y*3,z*3,right);
      if(left[0]*right[0]+left[1]*right[1]+left[2]*right[2]<0)flipped++;
      if(!l)flatBefore++;
      if(!r)flatAfter++;
      if(l&&!r){collapsed++;changedArea+=l}
      totalArea+=l;tris++;
    }
  }
  return {calls:a.length,tris,count,mm:peak*1000,rmsMM:Math.sqrt(l2/count)*1000,norm,
    flatBefore,flatAfter,collapsed,flipped,collapsedMM2:changedArea*1e6,area:totalArea};
}
for(const key of todo.length?todo:fleet){
  const name=key+'.glb',runtime=source+'/'+name,original=output+'/original/'+name;
  const raw=readFileSync(runtime),d=await io.readBinary(raw),r=d.getRoot();
  assert(!r.listExtensionsUsed().some(e=>e.extensionName==='KHR_mesh_quantization'),
    'Regenerate the unquantized models before running this pass');
  const sourceDoc=await io.readBinary(raw);
  let grid;
  if(uniform){
    for(const n of r.listNodes())if(n.getMesh()&&(n.getExtras().wheel||n.getExtras().caliperFor)){
      n.addChild(d.createNode(n.getName()+' geometry').setMesh(n.getMesh()));
      n.setMesh(null);
    }
    await d.transform(quantize({pattern:/^(POSITION|NORMAL|TANGENT)$/,quantizePosition:16,quantizeNormal:16}));
  }else{
    grid=preserveGrid(r);
    await d.transform(quantize({pattern:/^(NORMAL|TANGENT)$/,quantizeNormal:16}));
  }
  // Required for the SNORM16 normals with Float32 positions too.
  d.createExtension(KHRMeshQuantization).setRequired(true);
  d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
  const result=await io.writeBinary(d),restored=await io.readBinary(result);
  const score=compare(sourceDoc,restored);
  for(const ext of restored.getRoot().listExtensionsUsed())if(ext.extensionName==='EXT_meshopt_compression')ext.dispose();
  const validation=await validator.validateBytes(await io.writeBinary(restored),{maxIssues:25});
  writeFileSync(output+'/checks/'+key+'.json',JSON.stringify(validation,null,2));
  assert.equal(validation.issues.numErrors,0,key);
  const item={key,grid,input:raw.length,bytes:result.length,source:hash(raw),target:hash(result),warnings:validation.issues.numWarnings,...score};
  console.log(key,raw.length,result.length,'removed',score.collapsed,'area mm2',score.collapsedMM2.toFixed(5),'max error mm',score.mm.toFixed(6),score.norm.toFixed(7));
  report.push(item);
  if(!uniform){
    assert.equal(score.collapsed,0);
    assert.equal(score.flatAfter,score.flatBefore);
    assert.equal(score.flipped,0);
    assert(score.mm<.054&&result.length<raw.length);
  }
  assert(score.mm<.09&&score.norm<.00006);
  writeFileSync(original,raw);writeFileSync(output+'/packed/'+name,result);
}
writeFileSync(output+'/measurements.json',JSON.stringify(report,null,2)+'\n');
if(apply)for(const item of report){
  const bytes=readFileSync(output+'/packed/'+item.key+'.glb');
  assert(hash(bytes)===item.target);
  writeFileSync(source+'/'+item.key+'.glb',bytes);
}
