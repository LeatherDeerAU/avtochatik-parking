import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from '../../dist/assets/three.module.js';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const input = path.resolve(process.argv[2]);
const document = await io.read(input), root = document.getRoot();
const point = new Vector3(), values = [];
const rows = [];
for (const [index, node] of root.listNodes().entries()) {
  if (!node.getMesh()) continue;
  const matrix = new Matrix4().fromArray(node.getWorldMatrix());
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  let triangles = 0;
  for (const primitive of node.getMesh().listPrimitives()) {
    const positions = primitive.getAttribute('POSITION');
    if (!positions) continue;
    for (let i=0;i<positions.getCount();i++) {
      positions.getElement(i,values); point.fromArray(values).applyMatrix4(matrix);
      for (let c=0;c<3;c++) { min[c]=Math.min(min[c],point.getComponent(c)); max[c]=Math.max(max[c],point.getComponent(c)); }
    }
    triangles += (primitive.getIndices()?.getCount() || positions.getCount())/3;
  }
  rows.push({index,name:node.getName(),parent:node.getParentNode()?.getName(),min,max,triangles,
    materials:node.getMesh().listPrimitives().map(p=>root.listMaterials().indexOf(p.getMaterial()))});
}
const report = {input,bytes:fs.statSync(input).size,meshes:rows,
  materials:root.listMaterials().map((m,index)=>({index,name:m.getName(),color:m.getBaseColorFactor(),metalness:m.getMetallicFactor(),roughness:m.getRoughnessFactor(),alpha:m.getAlphaMode(),texture:!!m.getBaseColorTexture()})),
  textures:root.listTextures().map(t=>({name:t.getName(),mime:t.getMimeType(),size:t.getSize(),bytes:t.getImage()?.byteLength})),
  extensions:root.listExtensionsRequired().map(e=>e.extensionName)};
if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
