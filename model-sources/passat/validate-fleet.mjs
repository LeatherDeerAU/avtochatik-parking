import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import validator from '../../outputs/gltf-validator/index.js';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
for (const name of ['golf', 'cayman', 'univ']) {
  const bytes = await fs.readFile(path.join(project, 'dist/assets/models', `${name}.glb`));
  const result = await validator.validateBytes(bytes, {uri: `${name}.glb`, maxIssues: 1000});
  const out = {errors: result.issues.numErrors, warnings: result.issues.numWarnings, infos: result.issues.numInfos,
    codes: result.issues.messages.slice(0, 20).map(m => `${m.severity}:${m.code} ${m.pointer || ''}`)};
  await fs.writeFile(path.join(project, 'outputs', `${name}-gltf-validation.json`), JSON.stringify(out, null, 2));
  console.log(name, JSON.stringify(out));
}
