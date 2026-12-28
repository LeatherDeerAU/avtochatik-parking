import * as T from 'three';
import {RGBELoader} from './assets/RGBELoader.js';
import {CAMPUS_GRADE} from './building-plan.js';

import {asset} from './asset-path.js';
const rain=name=>asset('rain/'+name);
function paving(t){
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.repeat.setScalar(3.2);
  t.anisotropy=4;
  return t;
}
// A compact sky, canopy and ground probe for the forest. The city's street
// panorama must never appear in the glazing or clearcoat at the quarries.
function woodlandProbe(renderer){
  const w=256,h=128,texels=new Float32Array(w*h*4);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=i/w*Math.PI*2,v=(j/h-.5)*Math.PI;
    // The tiny forest probe represents distant canopy, not individual
    // needles. A binary skyline aliases on clearcoat at grazing angles.
    const y=Math.sin(v),a=.22+.058*Math.sin(4*u)+.024*Math.cos(7*u)+.012*Math.sin(11*u);
    const sky=T.MathUtils.smoothstep(y,a-.172,a+.172);
    const tree=T.MathUtils.smoothstep(y,-.235,-.125);
    const glint=4*Math.exp(-32*((Math.cos(u)-.32)**2+(y-.59)**2))*Math.max(0,Math.sin(u));
    const light=(ground,leaf,blue)=>T.MathUtils.lerp(T.MathUtils.lerp(ground,leaf,tree),blue+glint,sky);
    texels.set([light(.135,.052,.85),light(.112,.085,1.08),light(.081,.043,1.38),1],(j*w+i)*4);
  }
  const hdr=new T.DataTexture(texels,w,h,T.RGBAFormat,T.FloatType);
  hdr.needsUpdate=true;
  const gen=new T.PMREMGenerator(renderer),probe=gen.fromEquirectangular(hdr);
  gen.dispose();hdr.dispose();
  return probe.texture;
}
export async function atmosphere(renderer,scene){
  const loader=new RGBELoader(), jpg=new T.TextureLoader();
  const [clouds,albedo]=await Promise.all([
    loader.loadAsync(rain('industrial_sunset_02_puresky_2k.hdr')),
    jpg.loadAsync(rain('asphalt_02_diff_1k.jpg'))
  ]);
  clouds.wrapS=T.RepeatWrapping;
  albedo.colorSpace=T.SRGBColorSpace;paving(albedo);
  let forest,urban,city;
  function cityAssets(){
    return city??=Promise.all([
      loader.loadAsync(rain('modern_evening_street_1k.hdr')),
      jpg.loadAsync(rain('asphalt_02_nor_gl_1k.jpg')),
      jpg.loadAsync(rain('asphalt_02_rough_1k.jpg'))
    ]).then(([street,normal,rough])=>{
      const pmrem=new T.PMREMGenerator(renderer);
      urban=pmrem.fromEquirectangular(street).texture;
      street.dispose();pmrem.dispose();
      return {albedo,normal:paving(normal),rough:paving(rough),dusk};
    }).catch(e=>{city=null;throw e});
  }
  function environment(woods){
    scene.environment=woods?(forest??=woodlandProbe(renderer)):urban;
    scene.environmentRotation.y=woods?0:1.86;
  }
  const dusk={value:1};
  const sky=new T.Mesh(new T.SphereGeometry(680,32,20),new T.ShaderMaterial({
    uniforms:{clouds:{value:clouds},dusk},side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 dir;uniform sampler2D clouds;uniform float dusk;
      void main(){
        vec3 d=normalize(dir);
        vec2 uv=vec2(atan(d.z,d.x)*.15915494+.18,asin(clamp(d.y,0.,1.))*.31831+.5);
        vec3 sky=texture2D(clouds,uv).rgb;
        float lum=dot(sky,vec3(.2126,.7152,.0722));
        vec3 blue=mix(vec3(.94,1.18,1.48),vec3(.25,.55,1.),smoothstep(0.,.48,d.y))*lum;
        float horizon=exp(-max(d.y,0.)*6.4);
        vec3 duskSky=mix(sky*vec3(.15,.295,.58),sky*vec3(1.,.43,.22),horizon);
        duskSky+=vec3(.96,.27,.078)*pow(horizon,1.22)*smoothstep(.07,.55,lum);
        vec3 haze=mix(vec3(.425,.61,.8),vec3(.18,.22,.295),dusk);
        gl_FragColor=vec4(mix(haze,mix(blue*1.72,duskSky*1.35,dusk),smoothstep(-.01,.082,d.y)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 mist=mix(vec3(.682,.776,.851),vec3(.404,.467,.565),dusk);
        gl_FragColor.rgb=mix(mist,gl_FragColor.rgb,smoothstep(-.01,.065,d.y));
      }`
  }));
  sky.renderOrder=-10;scene.add(sky);
  return {sky,dusk,albedo,cityAssets,environment};
}

// Use the very same lens shift, reflected eye and frustum for visibility
// decisions and the wet-road renderer, including portrait screens.
export const reflectionStrength=camera=>1-T.MathUtils.smoothstep(camera.position.y,7,23);
export function wetCamera(mirror,camera,forward){
  mirror.position.copy(camera.position);
  mirror.position.y=2*CAMPUS_GRADE-camera.position.y;
  camera.getWorldDirection(forward);forward.y*=-1;
  mirror.up.set(0,-1,0);
  mirror.lookAt(forward.add(mirror.position));
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  mirror.updateMatrixWorld();
}

// One reflected scene for the entire lot. Exclude ground, graphics and
// sprites from this camera. Screen-space UVs must also follow lens shift.
export function rainMirror(renderer,scene,camera,materials,weather){
  const target=new T.WebGLRenderTarget(768,432,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const mirror=new T.PerspectiveCamera(),vp=new T.Matrix4(),forward=new T.Vector3();
  const uniforms={wetScene:{value:target.texture},mirrorVP:{value:vp},wetAmount:{value:1},dusk:weather.dusk};
  camera.layers.enable(2);
  scene.traverse(m=>{
    if(!m.isMesh)return;
    if(materials.includes(m.material)||m.material.transparent&&m.geometry.type==='PlaneGeometry'&&m.isInstancedMesh)m.layers.set(2);
  });
  for(const [i,mat] of materials.entries()){
    if(!mat)continue;
    mat.map=weather.albedo;mat.normalMap=weather.normal;mat.roughnessMap=weather.rough;
    mat.normalScale.set(.27,.27);mat.color.setScalar(i===1?8.1:.54);
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.uniforms.isPaint={value:i===1?1:0};
      shader.vertexShader='varying vec3 lotPos;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        lotPos=(modelMatrix*vec4(transformed,1.)).xyz;
        #include <project_vertex>`);
      shader.fragmentShader=`
        uniform sampler2D wetScene;
        uniform mat4 mirrorVP;
        uniform float wetAmount,dusk,isPaint;
        varying vec3 lotPos;
        float hash21(vec2 p){
          vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float field(vec2 p){
          vec2 b=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(hash21(b),hash21(b+vec2(1,0)),f.x),
                     mix(hash21(b+vec2(0,1)),hash21(b+vec2(1)),f.x),f.y);
        }
      `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec2 road=lotPos.xz;
        float wet=field(road*.43)*.49+field(road*1.54)*.28+field(road*5.7)*.15+field(road*29.)*.08;
        float pool=smoothstep(.592,.742,wet);
        float rain=wetAmount*(.23+.57*dusk);
        roughnessFactor=mix(.78,mix(.57,.215,pool),rain);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.46,.51,.59),rain);
      `).replace('#include <opaque_fragment>',`
        vec4 coord=mirrorVP*vec4(lotPos,1.);
        vec2 sampleUV=coord.xy/coord.w*.5+.5;
        vec2 n=texture2D(normalMap,vNormalMapUv).xy-.5;
        float edge=smoothstep(0.,.032,min(min(sampleUV.x,sampleUV.y),min(1.-sampleUV.x,1.-sampleUV.y)));
        float fresnel=pow(1.-abs(normalize(cameraPosition-lotPos).y),3.);
        vec2 offset=n*vec2(.031,.094)*mix(1.,.16,pool);
        vec3 reflection=textureLod(wetScene,clamp(sampleUV+offset,.002,.998),mix(3.1,.94,pool)).rgb;
        float coverage=rain*edge*(.056+.66*pool)*(.09+.65*fresnel);
        coverage*=1.-.81*isPaint;
        outgoingLight+=isPaint*vec3(.048,.05,.052);
        outgoingLight=mix(outgoingLight,reflection,coverage);
        #include <opaque_fragment>`);
    };
    mat.needsUpdate=true;
  }
  const previous=new T.Matrix4(),lens=new T.Matrix4();
  let last=false,prepared=false,pending=false,lastTime=-Infinity,lastDusk=-1;
  return (active,dirty,now=performance.now(),rolling=false)=>{
    const strength=active?reflectionStrength(camera):0;
    uniforms.wetAmount.value=strength;
    if(!strength){lastTime=-Infinity;pending=true;return 0}
    camera.updateMatrixWorld();
    const m=camera.matrixWorld.elements,p=previous.elements;
    const dusk=weather.dusk.value;
    if(last&&!dirty&&!pending&&lastDusk===dusk&&previous.equals(camera.matrixWorld)&&lens.equals(camera.projectionMatrix))return 0;
    // Keep the *old* projector with the old texture until the next sample.
    // Reproject stationary surfaces in world space. A fast pan, teleport,
    // resize, lighting change or stop must bypass the rolling frame budget.
    if(rolling&&now>=lastTime&&now-lastTime<32.8&&lastDusk===dusk&&
       Math.abs(camera.projectionMatrix.elements[5]-lens.elements[5])<.045&&
       Math.abs(camera.projectionMatrix.elements[0]-lens.elements[0])<.045&&
       m[8]*p[8]+m[9]*p[9]+m[10]*p[10]>.997&&
       (m[12]-p[12])**2+(m[13]-p[13])**2+(m[14]-p[14])**2<1.6){
      pending=true;return 0;
    }
    wetCamera(mirror,camera,forward);
    vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    const shadows=renderer.shadowMap.autoUpdate;
    const update=renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate=false;
    renderer.shadowMap.autoUpdate=false;
    const bg=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(target);
      // The wet pass uses a linear output and different shaders from the
      // canvas. Queue those links together before the first reflection,
      // including paint visible only when the driver looks down the road.
      if(!prepared){
        renderer.compile(scene,mirror);
        prepared=true;
      }
      renderer.render(scene,mirror);
      if(!last){
        // Three r170 defers validation and uniform discovery to first use.
        // Warm both views once, after submitting the mirror. With a different
        // program API, leave discovery to the renderer. Keep diagnostics on.
        for(const program of renderer.info.programs??[])program.getUniforms?.();
      }
      previous.copy(camera.matrixWorld);lens.copy(camera.projectionMatrix);
      last=true;pending=false;lastDusk=dusk;lastTime=now;
      return renderer.info.render.triangles;
    }finally{
      renderer.setRenderTarget(bg);
      renderer.shadowMap.autoUpdate=shadows;
      renderer.shadowMap.needsUpdate=update;
    }
  };
}
