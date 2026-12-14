import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions';
import { Matrix4, Vector3 } from '../../dist/assets/three.module.js';
const doc = await new NodeIO().registerExtensions([KHRMaterialsClearcoat]).read(fileURLToPath(new URL(process.argv[2], import.meta.url)));
const p = new Vector3();
const stats = new Map();
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const world = new Matrix4().fromArray(node.getWorldMatrix());
  for (const prim of mesh.listPrimitives()) {
    const name = prim.getMaterial()?.getName();
    const pos = prim.getAttribute('POSITION');
    const bmin = [Infinity,Infinity,Infinity], bmax = [-Infinity,-Infinity,-Infinity];
    for (let i = 0; i < pos.getCount(); i++) { const el=[]; pos.getElement(i, el); p.fromArray(el,0).applyMatrix4(world); for (let c=0;c<3;c++){bmin[c]=Math.min(bmin[c],p.getComponent(c));bmax[c]=Math.max(bmax[c],p.getComponent(c));} }
    const tris = (prim.getIndices()?.getCount() || pos.getCount())/3;
    const s = stats.get(name) || {tris:0, prims:0, min:[Infinity,Infinity,Infinity], max:[-Infinity,-Infinity,-Infinity]};
    s.tris += tris; s.prims++;
    for (let c=0;c<3;c++){s.min[c]=Math.min(s.min[c],bmin[c]);s.max[c]=Math.max(s.max[c],bmax[c]);}
    stats.set(name, s);
  }
}
for (const [name, s] of [...stats].sort((a,b)=>b[1].tris-a[1].tris))
  console.log(name, '| tris', s.tris, '| prims', s.prims, '| box', s.min.map(v=>+v.toFixed(2)).join(','), '→', s.max.map(v=>+v.toFixed(2)).join(','));
