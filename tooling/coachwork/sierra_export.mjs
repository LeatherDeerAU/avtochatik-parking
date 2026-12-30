// Portable non-Meshopt copy. Keep the 1:1 object graph and the same material
// factors as the game. Keep UVs and tangents on all mapped primitives.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const require=createRequire(resolve('model-sources/passat/package.json'));
const {NodeIO}=require('@gltf-transform/core');
const {ALL_EXTENSIONS,KHRTextureTransform}=require('@gltf-transform/extensions');
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
const mini=process.argv.includes('pajero-h58a');
const key=mini?'pajero-h58a':'jimny-jb74';
const doc=await io.read('outputs/coachwork/'+key+'-tangents.glb'),root=doc.getRoot();
const make=name=>doc.createTexture(name).setImage(readFileSync('dist/assets/surface/'+name+'.png')).setMimeType('image/png');
const orm=make(key+'-orm'),normal=make('paint-normal');
const ext=doc.createExtension(KHRTextureTransform);
const tread=make('sidewall-normal'),grain=make('tyre-roughness'),optic=make('optic-normal');
const details=['Optical polycarbonate','Ruby cover','Tyre','Rear spare'];
const materials=mini?['H58A White Pearl','H58A pearl cladding','Grained polymer']:['Color_F03','Obsidian roof','Grained polymer'];
for(const p of root.listMeshes().flatMap(m=>m.listPrimitives())){
 if(![...materials,...details].includes(p.getMaterial().getName())){p.setAttribute('TANGENT',null);p.setAttribute('TEXCOORD_0',null);continue}
 const tangents=p.getAttribute('TANGENT'), normals=p.getAttribute('NORMAL');
 assert(tangents && normals);
 // At a folded UV seam MikkTSpace can return a zero tangent. Keep the
 // original winding and build a unit tangent perpendicular to the normal.
 const t=[],n=[];
 for(let i=0;i<tangents.getCount();i++){
   tangents.getElement(i,t);
   if(Math.hypot(t[0],t[1],t[2])>1e-8)continue;
   const [x,y,z]=normals.getElement(i,n);
   const v=Math.abs(z)<.9?[-y,x,0]:[z,0,-x],r=Math.hypot(...v);
   assert(r>0);
   tangents.setElement(i,[v[0]/r,v[1]/r,v[2]/r,t[3]<0?-1:1]);
 }
}
for(const a of root.listAccessors())if(a.listParents().length===1)a.dispose();
for(const m of root.listMaterials()){
 if(details.includes(m.getName())){
   const tyre=['Tyre','Rear spare'].includes(m.getName());
   m.setNormalTexture(tyre?tread:optic).setNormalScale(tyre?.82:.24);
   if(tyre)m.setRoughnessFactor(.85).setMetallicRoughnessTexture(grain);
   continue;
 }
 if(!materials.includes(m.getName()))continue;
 m.setOcclusionTexture(orm).setOcclusionStrength(.66).setMetallicRoughnessTexture(orm);
 m.setNormalTexture(normal).setNormalScale(m.getName()==='Grained polymer'?.095:.043);
 m.getNormalTextureInfo().setExtension('KHR_texture_transform',ext.createTransform().setScale([8,8]));
}
const glb=await io.writeBinary(doc);
const valid=require(resolve('tooling/fixtures/gltf-validator'));
const report=await valid.validateBytes(glb,{maxIssues:1000});
console.log(report.issues.numErrors,report.issues.numWarnings,report.issues.messages.slice(0,4),report.info?.totalTriangleCount);
assert.equal(report.issues.numErrors,0);
assert.equal(report.issues.numWarnings,0);
assert(report.info.hasTextures && report.info.totalTriangleCount < 120000);
writeFileSync('outputs/coachwork/'+key+'-portable.json',JSON.stringify(report,null,2));
writeFileSync('outputs/coachwork/'+key+'-portable.glb',glb);
