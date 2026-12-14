import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';
import validator from '../../outputs/gltf-validator/index.js';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
await MeshoptDecoder.ready;
const summary = {validatorVersion: validator.version(), supportedExtensions: validator.supportedExtensions(), models: {}};
for (const name of ['swift', 'jimny', 'passat']) {
  const optimizedPath = path.join(project, 'dist/assets/models', `${name}.opt.glb`);
  const decoded = await io.read(optimizedPath);
  decoded.getRoot().listExtensionsUsed().find(extension => extension.extensionName === 'EXT_meshopt_compression').dispose();
  summary.models[name] = {};
  for (const variant of ['original', 'optimized', 'decoded']) {
    const bytes = variant === 'decoded' ? await io.writeBinary(decoded) : await fs.readFile(variant === 'original' ? optimizedPath.replace('.opt.glb', '.glb') : optimizedPath);
    const result = await validator.validateBytes(bytes, {uri: `${name}.${variant}.glb`, maxIssues: 1000});
    const counts = {};
    for (const message of result.issues.messages) {
      const key = `${message.severity}:${message.code}`;
      counts[key] = (counts[key] || 0) + 1;
    }
    summary.models[name][variant] = {
      errors: result.issues.numErrors, warnings: result.issues.numWarnings,
      infos: result.issues.numInfos, hints: result.issues.numHints,
      truncated: result.issues.truncated, issueCodes: counts,
    };
    await fs.writeFile(path.join(project, 'outputs', `${name}-${variant}-gltf-validation.json`), JSON.stringify(result, null, 2));
    console.log(name, variant, JSON.stringify(summary.models[name][variant]));
  }
}
await fs.writeFile(path.join(project, 'outputs/vehicle-gltf-validation-summary.json'), JSON.stringify(summary, null, 2));
