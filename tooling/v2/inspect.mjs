import {createRequire} from 'node:module';
import {statSync,writeFileSync,mkdirSync} from 'node:fs';
const require=createRequire(new URL('../../model-sources/passat/package.json',import.meta.url));
const {NodeIO}=require('@gltf-transform/core'),{ALL_EXTENSIONS}=require('@gltf-transform/extensions');
const {MeshoptDecoder}=await import(require.resolve('meshoptimizer'));
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const result=[];
for(const name of ['pajero-h58a','jimny-jb74','swift-zc33s','passat-gt','golf-gt','cayman-gt','univ-gt']){
  for(const [level,file] of [['L0','models/'+name],['L1','lod/'+name+'-l1'],['L2','rain/'+name],['L3','lod/'+name+'-l3']]){
    const path='dist/assets/'+file+'.glb',stat=statSync(path,{throwIfNoEntry:false});
    if(!stat)continue;
    const start=performance.now(),d=await io.read(path),r=d.getRoot(),decode=performance.now()-start;
    const nodes=r.listNodes().filter(n=>n.getMesh()).map(n=>{
      const primitives=n.getMesh().listPrimitives().map(p=>({material:p.getMaterial()?.getName(),count:(p.getIndices()||p.getAttribute('POSITION')).getCount()/3,uv:!!p.getAttribute('TEXCOORD_0')}));
      let ancestor=n;
      while(ancestor.getParentNode()&&!ancestor.getExtras().wheel)ancestor=ancestor.getParentNode();
      return {name:n.getName(),extras:ancestor.getExtras(),position:n.getTranslation(),triangles:primitives.reduce((t,p)=>t+p.count,0),primitives};
    });
    const row={name,level,file,bytes:stat.size,decode,triangles:nodes.reduce((t,n)=>t+n.triangles,0),wheels:nodes.filter(n=>n.extras.wheel).reduce((t,n)=>t+n.triangles,0),calls:nodes.reduce((t,n)=>t+n.primitives.length,0),materials:r.listMaterials().length,textureBytes:r.listTextures().reduce((s,t)=>s+t.getImage().length,0),uv:nodes.flatMap(n=>n.primitives).filter(p=>p.uv).length,nodes};
    result.push(row);
    const {nodes:_,...info}=row;
    if(name.startsWith('pajero')||name.startsWith('jimny'))console.log(info);
  }
}
mkdirSync('outputs/v2/runs/models',{recursive:true});writeFileSync('outputs/v2/runs/models/'+(process.argv[2]||'inspect')+'.json',JSON.stringify(result,null,2));
