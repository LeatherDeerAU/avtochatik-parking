// A separate loopback comparison page. No module from this directory is
// shipped, patched into the game, or downloaded from a CDN at runtime.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep,extname} from 'node:path';
const here=fileURLToPath(new URL('.',import.meta.url));
const dir={modern:resolve(here,'../node_modules/three'),game:resolve(here,'../../../dist')};
const types={'.js':'text/javascript','.mjs':'text/javascript','.glb':'model/gltf-binary','.jpg':'image/jpeg','.wasm':'application/wasm'};
export function serve(){
 return createServer(async(req,res)=>{
  try{
    if(req.method!=='GET'||!/^127\.0\.0\.1:\d+$/.test(req.headers.host))throw Error();
    const url=new URL(req.url,'http://127.0.0.1');
    const mode=url.searchParams.get('mode')||'r170';
    if(url.pathname==='/'){
      if(!['r170','r188','forced','gpu'].includes(mode))throw Error();
      const old=mode==='r170',unified=mode==='forced'||mode==='gpu';
      const imports={three:old?'/game/assets/three.module.js':unified?'/modern/build/three.webgpu.js':'/modern/build/three.module.js',
        'three/webgpu':'/modern/build/three.webgpu.js','three/tsl':'/modern/build/three.tsl.js',
        'loader':old?'/game/assets/GLTFLoader.js':'/modern/examples/jsm/loaders/GLTFLoader.js',
        'decoder':old?'/game/assets/meshopt_decoder.module.js':'/modern/examples/jsm/libs/meshopt_decoder.module.js'};
      res.setHeader('content-type','text/html;charset=utf-8');
      return res.end('<!doctype html><meta charset="utf-8"><title>Шапки · '+mode+'</title><style>body{margin:0;overflow:hidden;background:#abc}</style><link rel="icon" href="data:,"><script type="importmap">'+JSON.stringify({imports})+'</script><script type="module" src="/scene.mjs"></script>');
    }
    const [_,prefix,...tail]=url.pathname.split('/');
    const base=dir[prefix],f=url.pathname==='/scene.mjs'?resolve(here,'scene.mjs'):resolve(base,tail.join('/'));
    if(!types[extname(f)]||base&&!f.startsWith(base+sep))throw Error();
    const data=await readFile(url.pathname==='/game/assets/models/pajero-h58a.glb'?
      resolve(here,'./pajero-baseline.glb'):f);
    res.writeHead(200,{'Content-Type':types[extname(f)],'Content-Length':data.length,'Cache-Control':'no-store'});res.end(data);
  }catch{res.writeHead(404).end()}
 });
}
if(process.argv[1]===fileURLToPath(import.meta.url))serve().listen(4364,'127.0.0.1',()=>console.log('http://127.0.0.1:4364/?mode=gpu'));
