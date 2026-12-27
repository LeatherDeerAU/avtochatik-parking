import {build} from 'vite';
import {copyFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=fileURLToPath(new URL('.',import.meta.url));
const outDir=resolve(here,'../../outputs/v2/build/worker'),dist=resolve(here,'../../dist/offroad');
const result=await build({configFile:false,root:here,publicDir:false,build:{outDir,emptyOutDir:false,
  target:'es2022',minify:true,lib:{entry:resolve(here,'terrain-worker.ts'),formats:['es']},
  rolldownOptions:{output:{entryFileNames:'terrain-[hash].js'}}}});
const entry=[result].flat().flatMap(r=>r.output).find(e=>e.isEntry);
if(!entry||!/^terrain-[\w-]+\.js$/.test(entry.fileName))throw Error('Expect one hashed ES worker');
mkdirSync(resolve(dist,'workers'),{recursive:true});
copyFileSync(resolve(outDir,entry.fileName),resolve(dist,'workers',entry.fileName));
writeFileSync(resolve(dist,'worker-path.js'),"export const workerPath=new URL('./workers/"+entry.fileName+"',import.meta.url);\n");
