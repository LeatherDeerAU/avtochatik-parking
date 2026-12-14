import fs from 'node:fs';
import { Matrix4, Vector3 } from '../../dist/assets/three.module.js';

const bytes = fs.readFileSync(new URL('./source.glb', import.meta.url));
const jsonSize = bytes.readUInt32LE(12);
const gltf = JSON.parse(bytes.subarray(20, 20 + jsonSize).toString());
const binary = bytes.subarray(28 + jsonSize);
const typeSizes = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const componentSizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const read = { 5120: 'readInt8', 5121: 'readUInt8', 5122: 'readInt16LE', 5123: 'readUInt16LE', 5125: 'readUInt32LE', 5126: 'readFloatLE' };
function accessor(index) {
  const a = gltf.accessors[index], b = gltf.bufferViews[a.bufferView];
  const itemSize = typeSizes[a.type], componentSize = componentSizes[a.componentType];
  const stride = b.byteStride || itemSize * componentSize;
  const start = (b.byteOffset || 0) + (a.byteOffset || 0);
  const array = new Float64Array(a.count * itemSize);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < itemSize; c++) array[i * itemSize + c] = binary[read[a.componentType]](start + i * stride + c * componentSize);
  return array;
}

const point = new Vector3();
const rows = [];
function visit(index, parent, owner) {
  const node = gltf.nodes[index];
  const local = node.matrix ? new Matrix4().fromArray(node.matrix) : new Matrix4();
  const world = parent.clone().multiply(local);
  if (index > 1 && gltf.nodes[1].children.includes(index)) owner = index;
  if (node.mesh !== undefined) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    let triangles = 0;
    for (const p of gltf.meshes[node.mesh].primitives) {
      const positions = accessor(p.attributes.POSITION);
      for (let i = 0; i < positions.length; i += 3) {
        point.fromArray(positions, i).applyMatrix4(world);
        for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], point.getComponent(c)); max[c] = Math.max(max[c], point.getComponent(c)); }
      }
      if ((p.mode ?? 4) === 4) triangles += gltf.accessors[p.indices ?? p.attributes.POSITION].count / 3;
    }
    rows.push({ index, name: node.name, mesh: node.mesh, owner, ownerName: gltf.nodes[owner]?.name, min, max, triangles, matrix: world.toArray() });
  }
  for (const child of node.children || []) visit(child, world, owner);
}
visit(0, new Matrix4(), 0);
fs.writeFileSync(new URL('./bounds.json', import.meta.url), JSON.stringify(rows, null, 2));
const summaries = [];
for (const id of gltf.nodes[1].children) {
  const rs = rows.filter(r => r.owner === id), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const r of rs) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], r.min[i]); max[i] = Math.max(max[i], r.max[i]); }
  summaries.push({ id, name: gltf.nodes[id].name, triangles: rs.reduce((n,r) => n+r.triangles, 0), min, max });
}
fs.writeFileSync(new URL('./groups.json', import.meta.url), JSON.stringify(summaries,null,2));
for (const g of summaries) console.log(g.id, g.name.padEnd(38), String(g.triangles).padStart(7), g.min.map(x=>x.toFixed(3)).join(','), g.max.map(x=>x.toFixed(3)).join(','));
