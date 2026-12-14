// Lists primitives intersecting a target box: name, material, bbox, triangles.
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions';
import { Matrix4, Vector3 } from '../../dist/assets/three.module.js';

const [input, minArg, maxArg] = process.argv.slice(2);
const lo = minArg.split(',').map(Number), hi = maxArg.split(',').map(Number);
const doc = await new NodeIO().registerExtensions([KHRMaterialsClearcoat]).read(fileURLToPath(new URL(input, import.meta.url)));
const p = new Vector3();
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const world = new Matrix4().fromArray(node.getWorldMatrix());
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.getCount(); i++) {
      p.fromArray(pos.getElement(i, []), 0).applyMatrix4(world);
      for (let c = 0; c < 3; c++) { bmin[c] = Math.min(bmin[c], p.getComponent(c)); bmax[c] = Math.max(bmax[c], p.getComponent(c)); }
    }
    const hit = bmin[0] <= hi[0] && bmax[0] >= lo[0] && bmin[1] <= hi[1] && bmax[1] >= lo[1] && bmin[2] <= hi[2] && bmax[2] >= lo[2];
    if (!hit) continue;
    const tris = (prim.getIndices()?.getCount() || pos.getCount()) / 3;
    console.log(node.getName(), '|', prim.getMaterial()?.getName(), '| tris', tris, '| box', bmin.map(v => +v.toFixed(2)).join(','), '→', bmax.map(v => +v.toFixed(2)).join(','));
  }
}
