// Dumps connected components of a named mesh in a prepared GLB.
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions';
import { Matrix4, Vector3 } from '../../dist/assets/three.module.js';

const [input, nameFilter] = process.argv.slice(2);
const doc = await new NodeIO().registerExtensions([KHRMaterialsClearcoat]).read(fileURLToPath(new URL(input, import.meta.url)));
const p = new Vector3();
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh || !node.getName().includes(nameFilter)) continue;
  const world = new Matrix4().fromArray(node.getWorldMatrix());
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    const points = [], keys = new Map(), ids = [], parent = [];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, []); const el = []; pos.getElement(i, el);
      p.fromArray(el, 0).applyMatrix4(world);
      const v = [p.x, p.y, p.z], key = v.map(x => x.toFixed(5)).join();
      if (!keys.has(key)) { keys.set(key, points.length); points.push(v); parent.push(parent.length); }
      ids.push(keys.get(key));
    }
    const root = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const idx = prim.getIndices().getArray();
    for (let t = 0; t < idx.length; t += 3) { const a = root(ids[idx[t]]); parent[root(ids[idx[t + 1]])] = a; parent[root(ids[idx[t + 2]])] = a; }
    const groups = new Map();
    for (let t = 0; t < idx.length; t += 3) {
      const id = root(ids[idx[t]]);
      if (!groups.has(id)) groups.set(id, { triangles: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
      const g = groups.get(id); g.triangles++;
      for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) { const v = points[ids[idx[t + j]]][c]; g.min[c] = Math.min(g.min[c], v); g.max[c] = Math.max(g.max[c], v); }
    }
    console.log(node.getName(), '|', prim.getMaterial()?.getName(), '| components', groups.size);
    [...groups.values()].sort((a, b) => b.triangles - a.triangles).slice(0, 30)
      .forEach(g => console.log('  tris', g.triangles, 'box', g.min.map(v => +v.toFixed(2)).join(','), '→', g.max.map(v => +v.toFixed(2)).join(',')));
  }
}
