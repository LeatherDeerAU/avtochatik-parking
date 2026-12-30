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
  }else if(name==='optic-normal'){
    t.wrapS=t.wrapT=T.RepeatWrapping;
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
// Both the game and __review load the original GLB. Keep its lighting roles,
// UVs, opacity modes and material sharing when a loader omits clearcoat.
function finishOffroad(root){
  const finishes=new Map();
  function finish(source){
    if(finishes.has(source))return finishes.get(source);
    const name=source.name;
    const pearl=name==='H58A White Pearl',cladding=name==='H58A pearl cladding';
    const pane=name==='Solar glass'||name==='Privacy glass';
    const lens=name==='Optical polycarbonate'||name==='Ruby cover';
    if(!(pearl||cladding||pane||lens))return source;
    let m=source;
    if(!m.isMeshPhysicalMaterial){
      m=new T.MeshPhysicalMaterial();
      T.MeshStandardMaterial.prototype.copy.call(m,source);
      m.defines={STANDARD:'',PHYSICAL:''};
    }
    if(pearl||cladding){
      m.metalness=pearl?.125:.105;
      m.roughness=pearl?.235:.258;
      m.clearcoat=1;
      m.clearcoatRoughness=.05;
    }else{
      // One outward face. A second coat would duplicate the air/glass interface.
      m.ior=pane?1.45:1.586;
      m.specularIntensity=1;
      m.metalness=0;
      m.roughness=pane?(name==='Solar glass'?.034:.041):.036;
      m.clearcoat=0;
      m.envMapIntensity=pane?1.7:1.14;
      m.side=T.FrontSide;
      m.depthWrite=false;
    }
    finishes.set(source,m);
    return m;
  }
  root.traverse(o=>{
    if(o.isMesh)o.material=Array.isArray(o.material)?o.material.map(finish):finish(o.material);
  });
}

export async function finishMaps(car){
  const name=car.assetName;
  if(name!=='pajero-h58a'&&name!=='jimny-jb74')return;
  // Convert the shared materials before vehicleLevels captures them.
  finishOffroad(car.group);
  const [orm,normal,prism,sidewall,grain]=await Promise.all([
    texture(name+'-orm'),texture('paint-normal'),texture('optic-normal'),
    texture('sidewall-normal'),texture('tyre-roughness')]);
  // rigWheels has reparented all four spinners out of the paint hierarchy.
  car.group.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const m=mesh.material;
    const tyre=m.name==='Tyre'||m.name==='Rear spare';
    if(!tyre&&m.name!=='Optical polycarbonate'&&m.name!=='Ruby cover')return;
    if(!mesh.geometry.attributes.uv)throw Error('Missing detail UVs '+name+' '+m.name);
    m.normalMap=tyre?sidewall:prism;
    m.normalScale.setScalar(tyre?.82:.24);
    if(tyre){
      m.roughness=.85;
      m.roughnessMap=m.map=grain;
      m.color.setHex(0x191c1e);
    }
    m.needsUpdate=true;
  });
  car.modelParts[0].traverse(mesh=>{
    if(!mesh.isMesh||!['H58A White Pearl','H58A pearl cladding','Color_F03','Grained polymer','Obsidian roof'].includes(mesh.material.name))return;
    if(!mesh.geometry.attributes.uv)throw Error('Missing coat UVs '+name);
    const m=mesh.material;
    m.aoMap=m.roughnessMap=m.metalnessMap=orm;
    m.aoMapIntensity=.66;
    m.normalMap=normal;
    m.normalScale.setScalar(m.name==='Grained polymer'?.095:.043);
    if(m.name==='Grained polymer')m.roughness=name==='jimny-jb74'?.72:.66;
    else if(m.name==='Color_F03')m.metalness=.19;
    m.needsUpdate=true;
  });
}
