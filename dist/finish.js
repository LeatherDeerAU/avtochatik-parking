import * as T from 'three';
import {asset} from './asset-path.js';

// Single pool per WebGL context. PNG and JPEG support older/locked-down
// browsers without worker, GPU compression or WASM support.
let pipeline;
const maps=new Map(),plain=new T.TextureLoader();
export function prepareFinishes(renderer){
  if(typeof Worker==='undefined'||typeof WebAssembly==='undefined'||new URLSearchParams(location.search).get('textures')==='plain')return;
  const gl=renderer.getContext();
  if(!['WEBGL_compressed_texture_astc','WEBGL_compressed_texture_etc','WEBGL_compressed_texture_s3tc','EXT_texture_compression_bptc'].some(x=>gl.getExtension(x)))return;
  pipeline=import('./assets/codecs/loaders/KTX2Loader.js').then(({KTX2Loader})=>{
    const manager=new T.LoadingManager();
    manager.setURLModifier(url=>url.endsWith('basis_transcoder.wasm')?asset('codecs/basis_transcoder.wasm'):url);
    return new KTX2Loader(manager).setTranscoderPath(new URL('./assets/codecs/',import.meta.url).href)
      .setWorkerLimit(2).detectSupport(renderer);
  }).catch(()=>null);
}
async function load(name,source){
  const ktx=await pipeline;
  let t;
  if(ktx){
    let timeout;
    try{
      t=await Promise.race([ktx.loadAsync(asset('surface/'+name+'.ktx2')),
        new Promise((_,reject)=>{timeout=setTimeout(reject,4600)})]);
    }catch{ /* decoding may be blocked by browser policy */ }
    finally{clearTimeout(timeout)}
  }
  if(!t)t=await plain.loadAsync(asset(source||'surface/'+name+'.png'));
  t.colorSpace=source?T.SRGBColorSpace:T.NoColorSpace;
  if(!t.isCompressedTexture)t.flipY=!!source;
  if(name==='paint-normal'){
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.repeat.set(8,8);
  }
  t.name=name;
  t.anisotropy=4;
  return t;
}
function texture(name,source){
  if(!maps.has(name))maps.set(name,load(name,source).catch(err=>{maps.delete(name);throw err}));
  return maps.get(name);
}
export const soilTexture=()=>texture('brown-mud','forest/brown_mud_02_Diffuse.jpg');
export async function finishMaps(car){
  const name=car.assetName;
  if(name!=='pajero-h58a'&&name!=='jimny-jb74')return;
  const [orm,normal]=await Promise.all([texture(name+'-orm'),texture('paint-normal')]);
  car.modelParts[0].traverse(mesh=>{
    if(!mesh.isMesh||!['H58A White Pearl','H58A pearl cladding','Color_F03','Grained polymer','Obsidian roof'].includes(mesh.material.name))return;
    if(!mesh.geometry.attributes.uv)throw Error('Missing coat UVs '+name);
    const m=mesh.material;
    m.aoMap=m.roughnessMap=m.metalnessMap=orm;
    m.aoMapIntensity=.66;
    m.normalMap=normal;
    m.normalScale.setScalar(m.name==='Grained polymer'?.095:.043);
    if(m.name==='Grained polymer')m.roughness=name==='jimny-jb74'?.72:.66;
    else if(m.name!=='Obsidian roof')m.metalness=m.name==='H58A pearl cladding'?.27:name==='pajero-h58a'?.46:.19;
    m.needsUpdate=true;
  });
}
