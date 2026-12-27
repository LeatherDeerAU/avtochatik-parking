import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
const require=createRequire(new URL('../../model-sources/passat/package.json',import.meta.url));
const {NodeIO}=require('@gltf-transform/core');
const {ALL_EXTENSIONS,EXTMeshoptCompression}=require('@gltf-transform/extensions');
const {weld,prune,joinPrimitives,reorder}=require('@gltf-transform/functions');
const {MeshoptDecoder,MeshoptEncoder}=await import(pathToFileURL(require.resolve('meshoptimizer')).href);
await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const name=process.argv[2]||'swift-zc33s';
const d=await io.read('outputs/coachwork/'+name+'.glb');
const root=d.getRoot();
const groups=new Map();
for(const node of root.listNodes()){
  if(node.getParentNode()||!node.getMesh()||node.getExtras().wheel||node.getExtras().caliperFor||node.getExtras().suspension)continue;
  if(node.getName().startsWith('PassatGlass'))continue;
  const offset=node.getTranslation();
  assert(offset.every(x=>Math.abs(x)<.00001),'Expect zero body origins');
  for(const p of node.getMesh().listPrimitives()){
    const k=p.getMaterial().getName()+'|'+p.listSemantics().sort().join();
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(p);
  }
  node.dispose();
}
const body=d.createMesh('Static coachwork');
for(const ps of groups.values())body.addPrimitive(ps.length>1?joinPrimitives(ps):ps[0]);
root.listScenes()[0].addChild(d.createNode('Body').setMesh(body));
await d.transform(prune({keepAttributes:true}),weld(),reorder({encoder:MeshoptEncoder}));
d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
const file='dist/assets/models/'+name+'.glb';
const bytes=await io.writeBinary(d);
const check=await io.readBinary(bytes);
const nodes=check.getRoot().listNodes();
const wheels=nodes.filter(n=>n.getExtras().wheel);
assert.equal(wheels.length,4);
assert.equal(wheels.filter(w=>w.getExtras().front).length,2);
assert.equal(new Set(wheels.map(w=>w.getExtras().corner)).size,4);
for(const n of nodes.filter(n=>n.getExtras().caliperFor)){
  const w=wheels.find(w=>w.getExtras().corner===n.getExtras().caliperFor);
  assert.deepEqual(w.getWorldTranslation(),n.getWorldTranslation());
}
let triangles=0,calls=0;
for(const n of nodes)for(const p of n.getMesh()?.listPrimitives()||[]){
  calls++;triangles+=(p.getIndices()||p.getAttribute('POSITION')).getCount()/3;
  for(const a of p.listAttributes())assert(a.getArray().every(Number.isFinite));
}
console.log({file,bytes:bytes.length,triangles,calls,axles:wheels.map(w=>w.getTranslation())});
for(const e of check.getRoot().listExtensionsUsed())if(e.extensionName==='EXT_meshopt_compression')e.dispose();
const validator=require('node:fs').existsSync('tooling/fixtures/gltf-validator/index.js')
  ? require('../../tooling/fixtures/gltf-validator') : require('gltf-validator');
const report=await validator.validateBytes(await io.writeBinary(check),{maxIssues:20});
await writeFile('outputs/coachwork/'+name+'-validation.json',JSON.stringify(report,null,2));
console.log('validator',report.issues.numErrors,report.issues.numWarnings);
assert.equal(report.issues.numErrors,0);
await writeFile(file,bytes);
