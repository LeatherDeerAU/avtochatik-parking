import {createRequire} from 'node:module';
import {strict as assert} from 'node:assert';
const require=createRequire(new URL('../../model-sources/passat/package.json',import.meta.url));
const {NodeIO}=require('@gltf-transform/core');
const {ALL_EXTENSIONS}=require('@gltf-transform/extensions');
const {simplify,meshopt,weld,prune}=require('@gltf-transform/functions');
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
const validator=require('node:fs').existsSync('outputs/gltf-validator/index.js')
  ? require('../../outputs/gltf-validator') : require('gltf-validator');
const count=d=>d.getRoot().listNodes().reduce((s,n)=>s+(n.getMesh()?.listPrimitives()||[]).reduce((t,p)=>t+p.getIndices().getCount()/3,0),0);
const names=['swift-zc33s','jimny-jb74','golf-gt','cayman-gt','univ-gt','passat-gt','a4-b8'];
for(const name of process.argv.length>2?process.argv.slice(2):names){
  const d=await io.read('dist/assets/models/'+name+'.glb');
  const before=count(d);
  const materials=new Set(d.getRoot().listMaterials().map(m=>m.getName()));
  // The Three.js loader shares the finish and animated emitters of the near car.
  // Keep the UVs but avoid a second copy of the texture payload.
  for(const image of d.getRoot().listTextures())image.dispose();
  await d.transform(weld(),simplify({simplifier:distantSimplifier,ratio:.125,error:.006}),prune({keepAttributes:true}),
    meshopt({encoder:MeshoptEncoder,level:'medium'}));
  const path='dist/assets/rain/'+name+'.glb';
  const bytes=await io.writeBinary(d);
  const low=await io.readBinary(bytes);
  for(const mat of low.getRoot().listMaterials())assert(materials.has(mat.getName()));
  assert(count(low)<before);
  for(const ext of low.getRoot().listExtensionsUsed())if(ext.extensionName==='EXT_meshopt_compression')ext.dispose();
  const report=await validator.validateBytes(await io.writeBinary(low),{maxIssues:100});
  await require('node:fs/promises').writeFile('outputs/coachwork/'+name+'-distance-validation.json',JSON.stringify(report,null,2));
  console.log(name,before,count(low),report.issues.numErrors,report.issues.numWarnings);
  assert.equal(report.issues.numErrors,0);
  await require("node:fs/promises").writeFile(path,bytes);
}
