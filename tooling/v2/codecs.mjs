import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
const src='tooling/v2/node_modules/',dest='dist/assets/codecs/';
function put(source,name){
  mkdirSync(dirname(dest+name),{recursive:true});copyFileSync(src+source,dest+name);
}
for(const name of ['loaders/KTX2Loader.js','libs/ktx-parse.module.js','libs/zstddec.module.js','math/ColorSpaces.js','utils/WorkerPool.js','libs/basis/basis_transcoder.js','libs/basis/basis_transcoder.wasm'])
  put('three170/examples/jsm/'+name,name.replace('libs/basis/',''));
put('playwright/LICENSE','Apache-2.0.txt');
put('ktx-parse/LICENSE','ktx-parse.LICENSE.txt');
put('zstddec/LICENSE','zstddec.LICENSE.txt');
const notice=readFileSync(src+'ktx2-encoder/THIRD_PARTY_NOTICES.md','utf8').split('### NOTICE (reproduced)')[1].split('### Bundled')[0];
writeFileSync(dest+'NOTICE.txt','Three.js 0.170.0 KTX2Loader and dependencies, MIT (see ../THREE-LICENSE.txt).\nBasis Universal transcoder distributed with Three.js, Apache 2.0.\n'+notice);
