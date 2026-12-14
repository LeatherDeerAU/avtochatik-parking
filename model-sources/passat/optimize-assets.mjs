import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {NodeIO, PropertyType} from '@gltf-transform/core';
import {ALL_EXTENSIONS, EXTMeshoptCompression} from '@gltf-transform/extensions';
import {dedup, inspect, prune, reorder, weld} from '@gltf-transform/functions';
import {MeshoptEncoder, MeshoptDecoder} from 'meshoptimizer';

// Lossless delivery optimization only. Do not quantize, flatten, join, simplify,
// or deduplicate materials: runtime vehicle code depends on names, extras and
// exact local origins of wheel nodes.
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const modelDir = path.join(project, 'dist/assets/models');
const outputDir = path.join(project, 'outputs');
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});
const hash = data => createHash('sha256').update(data).digest('hex');
const accessorBytes = accessor => {
  const array = accessor.getArray();
  return Buffer.from(array.buffer, array.byteOffset, array.byteLength);
};

function primitiveSignature(primitive) {
  const semantics = primitive.listSemantics().sort();
  const attributes = semantics.map(name => primitive.getAttribute(name));
  const layouts = attributes.map(accessor => ({
    type: accessor.getType(), componentType: accessor.getComponentType(),
    normalized: accessor.getNormalized(), size: accessor.getElementSize(),
    stride: accessor.getElementSize() * accessor.getArray().BYTES_PER_ELEMENT,
    bytes: accessorBytes(accessor),
  }));
  const count = attributes[0]?.getCount() || 0;
  const vertexHashes = new Array(count);
  const vertex = Buffer.alloc(layouts.reduce((sum, attribute) => sum + attribute.stride, 0));
  for (let index = 0; index < count; index++) {
    let offset = 0;
    for (const attribute of layouts) {
      attribute.bytes.copy(vertex, offset, index * attribute.stride, (index + 1) * attribute.stride);
      offset += attribute.stride;
    }
    vertexHashes[index] = hash(vertex);
  }
  const indices = primitive.getIndices()?.getArray() || Uint32Array.from({length: count}, (_, i) => i);
  const mode = primitive.getMode();
  const records = [];
  if (mode === 4) {
    // Meshopt may reorder triangles or rotate their first vertex. Preserve
    // orientation while comparing every full corner tuple, bit for bit.
    for (let i = 0; i < indices.length; i += 3) {
      const a = vertexHashes[indices[i]], b = vertexHashes[indices[i + 1]], c = vertexHashes[indices[i + 2]];
      records.push([a + b + c, b + c + a, c + a + b].sort()[0]);
    }
    records.sort();
  } else if (mode === 1) {
    for (let i = 0; i < indices.length; i += 2) records.push([vertexHashes[indices[i]], vertexHashes[indices[i + 1]]].sort().join(''));
    records.sort();
  } else {
    for (const index of indices) records.push(vertexHashes[index]);
    if (mode === 0) records.sort();
  }
  const digest = createHash('sha256');
  for (const record of records) digest.update(record);
  return {
    mode, elementCount: indices.length, semantics,
    attributeTypes: layouts.map(({bytes, stride, ...layout}) => layout),
    cornerGeometrySHA256: digest.digest('hex'),
    targets: primitive.listTargets().map(target => target.listSemantics().sort().map(semantic => ({
      semantic, hash: hash(accessorBytes(target.getAttribute(semantic))),
    }))),
  };
}

async function contract(document) {
  const root = document.getRoot();
  const {json} = await io.writeJSON(document);
  return {
    defaultScene: json.scene,
    nodes: json.nodes || [], scenes: json.scenes || [],
    materials: json.materials || [], textures: json.textures || [], samplers: json.samplers || [],
    cameras: json.cameras || [],
    images: root.listTextures().map(texture => ({
      name: texture.getName(), extras: texture.getExtras(), mimeType: texture.getMimeType(),
      imageSHA256: hash(texture.getImage()),
    })),
    meshes: root.listMeshes().map(mesh => ({
      name: mesh.getName(), extras: mesh.getExtras(), weights: mesh.getWeights(),
      primitives: mesh.listPrimitives().map(primitive => ({
        name: primitive.getName(), extras: primitive.getExtras(),
        material: root.listMaterials().indexOf(primitive.getMaterial()),
        ...primitiveSignature(primitive),
      })),
    })),
    animationCount: root.listAnimations().length,
    skinCount: root.listSkins().length,
  };
}

const results = [];
for (const name of ['swift', 'jimny', 'passat']) {
  const input = path.join(modelDir, `${name}.glb`);
  const output = path.join(modelDir, `${name}.opt.glb`);
  const inputData = await fs.readFile(input);
  const document = await io.read(input);
  const beforeInspect = inspect(document);
  const before = await contract(document);
  assert.equal(before.animationCount, 0, 'Animated sources need a channel-specific comparison before this pipeline can be used.');
  assert.equal(before.skinCount, 0, 'Skinned sources need joint/accessor comparison before this pipeline can be used.');
  assert(before.meshes.every(mesh => mesh.primitives.every(primitive => primitive.targets.length === 0)), 'Morph targets need an order-independent target comparison.');
  await document.transform(
    dedup({propertyTypes: [PropertyType.ACCESSOR]}),
    weld(),
    reorder({encoder: MeshoptEncoder, target: 'size'}),
    prune({propertyTypes: [PropertyType.ACCESSOR], keepAttributes: true, keepIndices: true, keepExtras: true}),
  );
  // QUANTIZE is the extension encoder's raw buffer mode. Geometry quantize()
  // is deliberately not called, so positions/normals stay original float32.
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({
    method: EXTMeshoptCompression.EncoderMethod.QUANTIZE,
  });
  await io.write(output, document);
  const outputData = await fs.readFile(output);
  const decoded = await io.read(output);
  const afterInspect = inspect(decoded);
  const requiredExtensions = decoded.getRoot().listExtensionsRequired().map(extension => extension.extensionName);
  assert(requiredExtensions.includes('EXT_meshopt_compression'));
  // Remove only the decoded compression declaration to serialize contracts in
  // the same form as the original. This does not change decoded geometry.
  decoded.getRoot().listExtensionsUsed().find(extension => extension.extensionName === 'EXT_meshopt_compression').dispose();
  const after = await contract(decoded);
  try {
    assert.deepEqual(after, before);
  } catch (error) {
    await fs.mkdir(outputDir, {recursive: true});
    await fs.writeFile(path.join(outputDir, `${name}-optimization-contract-before.json`), JSON.stringify(before, null, 2));
    await fs.writeFile(path.join(outputDir, `${name}-optimization-contract-after.json`), JSON.stringify(after, null, 2));
    throw error;
  }
  assert.equal(hash(await fs.readFile(input)), hash(inputData), 'Original source changed.');
  const result = {
    name, input: path.relative(project, input), output: path.relative(project, output),
    inputBytes: inputData.length, outputBytes: outputData.length,
    savedPercent: Number((100 * (1 - outputData.length / inputData.length)).toFixed(2)),
    inputSHA256: hash(inputData), outputSHA256: hash(outputData), requiredExtensions,
    exactContractMatch: true,
    verified: ['triangle corner attributes and orientation', 'line/point geometry', 'node transforms and hierarchy', 'names and extras', 'material properties', 'texture bytes', 'original file unchanged'],
    beforeInspect, afterInspect,
  };
  results.push(result);
  console.log(`${name}: ${inputData.length} -> ${outputData.length} bytes (-${result.savedPercent}%), exact geometry/contracts preserved`);
}
await fs.mkdir(outputDir, {recursive: true});
await fs.writeFile(path.join(outputDir, 'vehicle-asset-optimization.json'), JSON.stringify({
  pipeline: 'dedup(accessors) -> weld -> reorder(size) -> prune(accessors) -> lossless EXT_meshopt_compression',
  versions: {gltfTransform: '4.5.1', meshoptimizer: '1.3.0', runtimeThree: '0.170.0'},
  quantized: false, simplified: false, models: results,
}, null, 2));
