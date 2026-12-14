import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {simplify,meshopt,weld,prune} from '@gltf-transform/functions';
import {MeshoptDecoder,MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer';
await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
const count=d=>d.getRoot().listMeshes().flatMap(m=>m.listPrimitives()).reduce((s,p)=>s+(p.getIndices()||p.getAttribute('POSITION')).getCount()/3,0);
for(const name of ['acer','golf','cayman','univ','passat.opt']){
  const tree=name==='acer';
  const d=await io.read((tree?'outputs/after-rain/':'dist/assets/models/')+name+'.glb');
  if(tree)console.log(d.getRoot().listMeshes()[0].listPrimitives()[0].listSemantics());
  const before=count(d);
  if(!tree)await d.transform(weld(),simplify({simplifier:MeshoptSimplifier,ratio:.105,error:.007}),prune({keepAttributes:true}));
  await d.transform(meshopt({encoder:MeshoptEncoder,level:'medium'}));
  const path='dist/assets/rain/'+name+'.glb';
  await io.write(path,d); console.log(name,before,count(await io.read(path)));
}
