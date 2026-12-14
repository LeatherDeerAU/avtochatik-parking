// Close-up geometry preview. Usage: node zoom-preview.mjs <input.glb> <output.png> <eye x,y,z> <target x,y,z> <scale>
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions';
import { Matrix3, Matrix4, Vector3 } from '../../dist/assets/three.module.js';

const [input, output, eyeArg, targetArg, scaleArg] = process.argv.slice(2);
const eye = new Vector3(...eyeArg.split(',').map(Number));
const target = new Vector3(...targetArg.split(',').map(Number));
const scale = Number(scaleArg);
const doc = await new NodeIO().registerExtensions([KHRMaterialsClearcoat]).read(fileURLToPath(new URL(input, import.meta.url)));
const WIDTH = 1200, HEIGHT = 900;
const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
for (let i = 0; i < pixels.length; i += 4) pixels.set([220, 227, 231, 255], i);
const depth = new Float32Array(WIDTH * HEIGHT).fill(Infinity);
const up = new Vector3(0, 1, 0);
const light = new Vector3(-.55, 1, .65).normalize();
const vector = new Vector3(), normal = new Vector3();
let nodes = [];
doc.getRoot().getDefaultScene().traverse(node => { if (node.getMesh()) nodes.push(node); });
let primitives = [];
for (const node of nodes) for (const primitive of node.getMesh().listPrimitives()) primitives.push({ primitive, node });
primitives.sort((a, b) => a.primitive.getMaterial().getBaseColorFactor()[3] - b.primitive.getMaterial().getBaseColorFactor()[3]).reverse();
function srgb(x) { return Math.round(255 * (x <= .0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - .055)); }

const camera = new Matrix4().lookAt(eye, target, up).setPosition(eye).invert();
for (const { primitive, node } of primitives) {
  if (primitive.getMode() !== 4) continue;
  const material = primitive.getMaterial(), color = material.getBaseColorFactor(), transparent = color[3] < .99;
  const positions = primitive.getAttribute('POSITION').getArray(), normals = primitive.getAttribute('NORMAL')?.getArray(), indices = primitive.getIndices().getArray();
  const world = new Matrix4().fromArray(node.getWorldMatrix()), project = camera.clone().multiply(world), normalMatrix = new Matrix3().getNormalMatrix(world);
  const transformed = new Float32Array(positions.length), shades = new Float32Array(positions.length / 3);
  for (let i = 0; i < positions.length; i += 3) {
    vector.fromArray(positions, i).applyMatrix4(project);
    transformed[i] = WIDTH / 2 + vector.x * scale;
    transformed[i + 1] = HEIGHT / 2 - vector.y * scale;
    transformed[i + 2] = -vector.z;
    if (normals) { normal.fromArray(normals, i).applyMatrix3(normalMatrix).normalize(); shades[i / 3] = .49 + .48 * Math.max(0, normal.dot(light)) + .06 * Math.abs(normal.x); }
    else shades[i / 3] = .8;
  }
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2], ai = a * 3, bi = b * 3, ci = c * 3;
    const ax = transformed[ai], ay = transformed[ai + 1], bx = transformed[bi], by = transformed[bi + 1], cx = transformed[ci], cy = transformed[ci + 1];
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(area) < .0001) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(WIDTH - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(HEIGHT - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((by - cy) * (x + .5 - cx) + (cx - bx) * (y + .5 - cy)) / area, v = ((cy - ay) * (x + .5 - cx) + (ax - cx) * (y + .5 - cy)) / area, w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const z = u * transformed[ai + 2] + v * transformed[bi + 2] + w * transformed[ci + 2], index = y * WIDTH + x;
      if (z > depth[index] + .00002) continue;
      const shade = u * shades[a] + v * shades[b] + w * shades[c], pi = index * 4;
      for (let cc = 0; cc < 3; cc++) {
        const lit = srgb(Math.min(1, color[cc] * shade + (material.getEmissiveFactor()[cc] || 0)));
        pixels[pi + cc] = transparent ? lit * color[3] + pixels[pi + cc] * (1 - color[3]) : lit;
      }
      if (!transparent) depth[index] = z;
    }
  }
}
let crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function chunk(type, data) { const t = Buffer.from(type), all = Buffer.concat([t, data]); let c = 0xffffffff; for (const byte of all) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8); const result = Buffer.alloc(data.length + 12); result.writeUInt32BE(data.length, 0); all.copy(result, 4); result.writeUInt32BE((c ^ 0xffffffff) >>> 0, result.length - 4); return result; }
const raw = Buffer.alloc(HEIGHT * (1 + WIDTH * 4)); for (let y = 0; y < HEIGHT; y++) Buffer.from(pixels.buffer, y * WIDTH * 4, WIDTH * 4).copy(raw, y * (1 + WIDTH * 4) + 1);
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(WIDTH); ihdr.writeUInt32BE(HEIGHT, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(new URL(output, import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(output);
