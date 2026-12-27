// Area-weighted changes of the vertex normals on painted facets. Large
// triangles that have acquired the normal of a panel return are most visible.
// Diagnostic, not a geometric error bound. Compare to the same L0 material.
import {createRequire} from 'node:module';
import {writeFileSync,mkdirSync} from 'node:fs';
const r=createRequire(new URL('../../model-sources/passat/package.json',import.meta.url));
const {NodeIO}=r('@gltf-transform/core'),{ALL_EXTENSIONS}=r('@gltf-transform/extensions'),{MeshoptDecoder}=await import(r.resolve('meshoptimizer'));
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const paints={'passat-gt':'midsize_body','cayman-gt':'Cayman red paint','golf-gt':'Golf white paint','univ-gt':'UNI-V dark grey paint','pajero-h58a':'H58A White Pearl','jimny-jb74':'Color_F03','swift-zc33s':'New_Material'};
const [stem='shell',...models]=process.argv.slice(2);
const rows=[];
for(const model of models.length?models:Object.keys(paints))for(const [level,file] of ['models/'+model,'lod/'+model+'-l1','rain/'+model,'lod/'+model+'-l3'].entries()){
  const d=await io.read('dist/assets/'+file+'.glb');
  let all=0,large=0,peak=0,total=0,kink=0,extreme=0;
  for(const n of d.getRoot().listNodes())for(const p of n.getMesh()?.listPrimitives()||[]){
    if(p.getMaterial().getName()!==paints[model])continue;
    const P=p.getAttribute('POSITION'),N=p.getAttribute('NORMAL'),I=p.getIndices().getArray();
    const a=[],b=[],c=[],u=[],v=[],w=[];
    for(let i=0;i<I.length;i+=3){
      P.getElement(I[i],a);P.getElement(I[i+1],b);P.getElement(I[i+2],c);
      N.getElement(I[i],u);N.getElement(I[i+1],v);N.getElement(I[i+2],w);
      const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],X=c[0]-a[0],Y=c[1]-a[1],Z=c[2]-a[2];
      const area=Math.hypot(y*Z-z*Y,z*X-x*Z,x*Y-y*X)/2;
      const dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
      const min=Math.min(dot(u,v),dot(v,w),dot(w,u));
      all++;total+=area;
      if(min<.7071){large++;kink+=area;peak=Math.max(peak,area)}
      if(min<.24)extreme+=area;
    }
  }
  if(!total)throw Error('Missing paint '+model);
  const fractions=[kink,extreme,peak].map(v=>+(100*v/total).toFixed(4));
  console.log(model,level,all,...fractions);
  rows.push({model,level,triangles:all,over45:large,over45AreaPercent:fractions[0],over76AreaPercent:fractions[1],largestAreaPercent:fractions[2]});
}
mkdirSync('outputs/v2/runs/models',{recursive:true});writeFileSync('outputs/v2/runs/models/'+stem+'.json',JSON.stringify(rows,null,2));
