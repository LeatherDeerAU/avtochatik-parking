import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const require=createRequire(new URL('../../model-sources/passat/package.json',import.meta.url));
const {NodeIO}=require('@gltf-transform/core');
const {ALL_EXTENSIONS}=require('@gltf-transform/extensions');
const {prune,dequantize}=require('@gltf-transform/functions');
const {MeshoptDecoder}=await import(pathToFileURL(require.resolve('meshoptimizer')).href);
await mkdir('outputs/coachwork',{recursive:true});
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
for(const name of ['passat.opt','golf','cayman','univ']){
 const doc=await io.read('dist/assets/models/'+name+'.glb');
 for(const ext of doc.getRoot().listExtensionsUsed())if(ext.extensionName==='EXT_meshopt_compression')ext.dispose();
 for(const mesh of doc.getRoot().listMeshes())for(const p of mesh.listPrimitives())if(p.getMode()!==4)mesh.removePrimitive(p);
 await doc.transform(dequantize(),prune({keepAttributes:true}));
 await writeFile('outputs/coachwork/'+name+'-source.glb',await io.writeBinary(doc));
}
