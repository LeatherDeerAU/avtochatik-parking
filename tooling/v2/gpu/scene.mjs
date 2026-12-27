import * as T from 'three';
import {GLTFLoader} from 'loader';
import {MeshoptDecoder} from 'decoder';
import {createGround} from '/game/offroad/ground.js';
import {stand,terrain} from '/game/offroad/tile-data.js';
import {treeAtlas} from '/game/offroad/grove.js';
import {fordLine} from '/game/offroad/sections.js';

const params=new URLSearchParams(location.search),mode=params.get('mode')||'r170';
const modern=mode==='gpu'||mode==='forced',result={mode,revision:T.REVISION,webgpu:false,ready:false,rows:[]};
globalThis.result=result;
const begin=performance.now();
const opts={antialias:true,powerPreference:'high-performance'};
const renderer=modern?new T.WebGPURenderer({...opts,forceWebGL:mode==='forced'}):new T.WebGLRenderer(opts);
renderer.setSize(2176,1224,false);
renderer.domElement.style.cssText='width:100vw;height:100vh;display:block';
document.body.append(renderer.domElement);
if(modern)await renderer.init();
result.init=performance.now()-begin;
result.webgpu=!!renderer.backend?.isWebGPUBackend;
result.backend=result.webgpu?'WebGPU':renderer.backend?.isWebGLBackend?'WebGL2Backend':'WebGLRenderer';
result.fallback=mode==='gpu'&&!result.webgpu;
if(result.webgpu){
  const i=renderer.backend.device?.adapterInfo||renderer.backend.adapter?.info;
  result.gpu=i&&[i.vendor,i.architecture,i.device,i.description];
  result.samples=renderer.samples;
}else{
  const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
  result.gpu=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  result.samples=gl.getParameter(gl.SAMPLES);
}
result.canvas=[renderer.domElement.width,renderer.domElement.height];
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;
const scene=new T.Scene(),camera=new T.PerspectiveCamera(51,16/9,.22,300);
scene.background=new T.Color(0xb4cee0);scene.fog=new T.Fog(0xb4cee0,34,132);
const sun=new T.DirectionalLight(0xffebd4,4.15);
sun.position.set(450,38,1474);sun.target.position.set(476,0,1500);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-30,right:30,top:30,bottom:-30,near:.5,far:104});
sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0002;sun.shadow.normalBias=.035;
scene.add(sun,sun.target,new T.HemisphereLight(0xd4e5ff,0xa29991,1.88));
const tex=new T.TextureLoader();
const [rig,pine,groundTex,clay,ripple,nodes]=await Promise.all([
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/game/assets/models/pajero-h58a.glb'),
  ...['pine_bark_Diffuse','forest_ground_04_Diffuse','brown_mud_02_Diffuse'].map(x=>tex.loadAsync('/game/assets/forest/'+x+'.jpg')),
  tex.loadAsync('/game/assets/forest/gravelly_sand_nor_gl.jpg'),
  modern?import('three/tsl'):null
]);
for(const t of [pine,groundTex,clay]){t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4}
pine.repeat.set(1,5);
const ground=createGround(),car=rig.scene;
car.traverse(o=>{if(o.isMesh){o.castShadow=!o.material.transparent;o.receiveShadow=true;}});
scene.add(car);
const canopy=treeAtlas();
canopy.repeat.x=1/3;
const leaf=modern?new T.MeshLambertNodeMaterial():new T.MeshLambertMaterial();
Object.assign(leaf,{map:canopy,side:T.DoubleSide,alphaTest:.31});
leaf.emissive.set(0x152311);leaf.emissiveIntensity=.62;
const bark=new T.MeshStandardMaterial({map:pine,color:0x958276,roughness:.89});
const soil=modern?new T.MeshStandardNodeMaterial():new T.MeshStandardMaterial();
soil.roughness=.91;soil.map=groundTex;
const water=modern?new T.MeshStandardNodeMaterial():new T.MeshStandardMaterial();
water.color.set(0x5d878a);water.metalness=.16;water.roughness=.3;
ripple.wrapS=ripple.wrapT=T.RepeatWrapping;ripple.repeat.set(32,32);water.normalMap=ripple;water.normalScale.set(.24,.18);
let time={value:0};
if(modern){
  const {uniform,vec3,positionLocal,positionView,texture,uv,mix,smoothstep,sin,attribute}=nodes;
  time=uniform(0);
  // Matching TSL and GLSL branches: needles lose saturation in haze, a
  // road mask exposes clay, and shallow waves move along the surface.
  const needles=texture(canopy,uv().mul(nodes.vec2(1/3,1)));
  leaf.colorNode=nodes.vec4(needles.rgb.mul(mix(1,.72,smoothstep(42,112,positionView.length()))),needles.a);
  soil.colorNode=mix(texture(groundTex).rgb,texture(clay).rgb,attribute('roadness','float'));
  water.positionNode=positionLocal.add(vec3(0,sin(positionLocal.x.mul(1.7).add(positionLocal.z.mul(.96)).add(time.mul(2))).mul(.014),0));
}else{
  leaf.onBeforeCompile=s=>s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb*=mix(1.,.72,smoothstep(42.,112.,length(vViewPosition)));');
  soil.onBeforeCompile=s=>{
    s.uniforms.clay={value:clay};
    s.vertexShader='attribute float roadness;varying float road;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nroad=roadness;');
    s.fragmentShader='varying float road;uniform sampler2D clay;\n'+s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,texture2D(clay,vMapUv).rgb,road);');
  };
  water.onBeforeCompile=s=>{
    s.uniforms.lakeTime=time;
    s.vertexShader='uniform float lakeTime;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.y+=.014*sin(position.x*1.7+position.z*.96+lakeTime*2.);');
  };
}
const lake=new T.Mesh(new T.PlaneGeometry(270,270,240,240).rotateX(-Math.PI/2),water);
lake.position.set(476,0,1490);lake.receiveShadow=true;scene.add(lake);
const bole=new T.CylinderGeometry(.19,1,1,8).translate(0,.5,0),branches=new T.PlaneGeometry(1,1,4,1).translate(0,.5,0);
let count=0,triangles=0;
for(let i=11;i<=18;i++)for(let j=43;j<=50;j++){
  const m=terrain(i,j,ground),g=new T.BufferGeometry(),n=m.position.length/3,uv=new Float32Array(n*2),road=new Float32Array(n);
  for(let k=0;k<n;k++){uv[k*2]=m.position[3*k]/6;uv[k*2+1]=m.position[3*k+2]/6;road[k]=m.surface[k*4]}
  g.setIndex(new T.BufferAttribute(m.index,1));
  g.setAttribute('position',new T.BufferAttribute(m.position,3));g.setAttribute('normal',new T.BufferAttribute(m.normal,3));
  g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setAttribute('roadness',new T.BufferAttribute(road,1));
  const patch=new T.Mesh(g,soil);patch.receiveShadow=true;scene.add(patch);triangles+=m.index.length/3;
  const grove=stand(i,j,ground);
  for(const [data,geo,mat] of [[grove.bark,bole,bark],[grove.crowns,branches,leaf]]){
    if(!data.matrix.length)continue;
    const batch=new T.InstancedMesh(geo,mat,data.matrix.length/16);
    batch.instanceMatrix.array.set(data.matrix);batch.castShadow=batch.receiveShadow=true;
    scene.add(batch);count+=batch.count;
  }
}
result.instances=count;result.groundTriangles=triangles;
function pose(ms){
  const t=ms/1000;time.value=t;ripple.offset.set(t*.034,t*.012);
  const z=1504-18*(1-Math.cos(t*.17)),x=fordLine(z),h=ground.sample(x,z).y;
  const yaw=Math.atan2(fordLine(z-.3)-fordLine(z+.3),-.6);
  car.position.set(x,h,z);car.rotation.y=yaw;
  const bearing=.5+.85*Math.sin(t*.48);
  camera.position.set(x+Math.sin(bearing)*6.8,h+2.6+Math.sin(t*.5)*.8,z+Math.cos(bearing)*6.8);
  camera.lookAt(x,h+.92,z);
  camera.updateMatrixWorld();
}
pose(0);
result.prepared=performance.now();
await renderer.compileAsync(scene,camera);
result.compile=performance.now()-result.prepared;
renderer.render(scene,camera);
result.submitted=performance.now();
await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
result.first=performance.now();result.ready=true;
globalThis.run=async duration=>{
  const draw=ms=>{pose(ms);renderer.render(scene,camera)};
  await new Promise(resolve=>{
    let start,prev;
    function frame(t){
      start??=t+2000;
      const elapsed=t-start;
      const before=performance.now();draw(Math.max(0,elapsed));const end=performance.now();
      if(elapsed>=0&&prev!==undefined){const info=renderer.info.render;result.rows.push([t-prev,end-before,info.drawCalls??info.calls,info.triangles])}
      if(elapsed>=0)prev=t;
      if(elapsed>=duration)resolve();else requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  result.heap=performance.memory?.usedJSHeapSize;
  result.memory={...renderer.info.memory};
  draw(0);return result;
};
