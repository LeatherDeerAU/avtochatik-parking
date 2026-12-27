import {understory,wind} from './understory.js';
import {bed} from './ruts.js';
import {soilTexture} from '../finish.js';
import {terrain,prepareTile,stand} from './tile-data.js';
import {workerPath} from './worker-path.js';
import {asset} from '../asset-path.js';
import * as T from 'three';
import {seed,clamp} from './ground.js';
import {peatLevel} from './sections.js';
import {fadeFoliage} from '../tree-fade.js';
import {treeAtlas,atlasUV,species,bole} from './grove.js';
import {syncLowPose} from '../net/detail.js';

// Conform contact shadows to the same uneven surface as the wheels, incl.
// reflected light on wet ground. Cull distant cars before shading fragments.
function trailShadows(){
  const cars=Array.from({length:5},()=>new T.Vector4());
  const thrust=new Float32Array(cars.length);
  const uniforms={trailCars:{value:cars},trailThrust:{value:thrust},trailCount:{value:1}};
  const glsl=`
    uniform vec4 trailCars[5];
    uniform float trailThrust[5];
    uniform int trailCount;
    float trailShade(vec2 p){
      float a=1.;
      for(int i=0;i<5;i++){
        if(i>=trailCount)break;
        vec4 car=trailCars[i];
        vec2 d=p-car.xy;
        if(dot(d,d)>10.)continue;
        vec2 local=mat2(car.w,car.z,-car.z,car.w)*d;
        vec2 gap=max(abs(local)-vec2(.56,1.08),0.);
        a=min(a,1.-.86*exp(-4.75*dot(gap,gap)));
      }
      return a;
    }
  `;
  // Analytic bow wave and two widening tyre wakes, including the other
  // members of the convoy. No screen-space history gets dragged on a jump.
  const wake=`
    vec3 wheelWake(vec2 p,float t,float noise){
      vec3 v=vec3(0.);
      for(int i=0;i<5;i++){
        if(i>=trailCount)break;
        vec4 car=trailCars[i];
        vec2 d=p-car.xy;
        float speed=trailThrust[i];
        if(dot(d,d)>86.||abs(speed)<.015)continue;
        mat2 local=mat2(car.w,car.z,-car.z,car.w);
        vec2 q=local*d;
        float dir=sign(speed);
        float behind=1.16-q.y*dir;
        float side=abs(q.x)-.69;
        float phase=side-max(0.,behind)*.32;
        float strength=abs(speed)*(1.-smoothstep(3.,8.,behind))*smoothstep(-.9,.26,behind);
        float bow=length(vec2(side,behind))-.52;
        float body=length(vec2(side,behind-2.2))-.43;
        float froth=exp(-6.*abs(phase+noise*.49))+.86*exp(-5.*abs(bow))+.68*exp(-5.*abs(body));
        float wave=sin(phase*17.-t*5.+noise*3.)*exp(-1.85*abs(phase))+
                   .7*sin(body*14.-t*6.)*exp(-1.65*abs(body));
        v.xy+=vec2(dot(local[0],vec2(sign(q.x),dir*.37)),dot(local[1],vec2(sign(q.x),dir*.37)))*wave*strength;
        v.z+=strength*froth*clamp(.65+noise*4.,.25,1.4);
      }
      return v;
    }
  `;
  function update(p,peers,peerSpin){
    let n=0;
    function write(s){
      const speed=s.speed+(s.rope?.haul||0)*(s.rope?.side||0);
      const slip=s.rearSpin??peerSpin?.get(s.id)??0;
      thrust[n]=clamp((speed+(s.reversing?-1:1)*slip*.64)/4,-1,1);
      cars[n++].set(s.x,s.z,Math.sin(s.yaw),Math.cos(s.yaw));
    }
    write(p);
    for(const s of peers)if(n<cars.length&&(p.x-s.x)**2+(p.z-s.z)**2<45*45)write(s);
    uniforms.trailCount.value=n;
  }
  return {glsl,wake,uniforms,update};
}

// One byte per 25 cm sample. The sand bar showing through the water is the
// same one the depth probe and wheel contacts see. Fade out at the border.
function soundingMap(ground){
  const data=new Uint8Array(128*256),g={};
  for(let i=0;i<data.length;i++){
    const x=(i%128+.5)*.25,z=((i>>7)+.5)*.25;
    ground.sample(456+x,1445+z,g);
    data[i]=Math.round(255*clamp(1+g.y/.43)*clamp(Math.min(x,z,32-x,64-z)*.33));
  }
  const map=new T.DataTexture(data,128,256,T.RedFormat);
  map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

export async function landscape(weather,ground){
  const loader=new T.TextureLoader();
  const [pine,duff,sand,clay,gravel,mud,stone,stoneN]=await Promise.all(
    ['pine_bark_Diffuse','forest_ground_04_Diffuse','gravelly_sand_Diffuse',
      'brown_mud_02_Diffuse','gravelly_sand_nor_gl','brown_mud_02_nor_gl','outcrop','outcrop-n'].map(async name=>{
      const tex=name==='brown_mud_02_Diffuse'?await soilTexture():await loader.loadAsync(asset((name.startsWith('outcrop')?'surface/':'forest/')+name+'.jpg'));
      if(!name.endsWith('gl')&&!name.endsWith('-n'))tex.colorSpace=T.SRGBColorSpace;
      tex.wrapS=tex.wrapT=T.RepeatWrapping;
      tex.anisotropy=4;
      return tex;
    }));
  pine.repeat.set(1,5);
  const wet={value:1},clock={value:0},car={value:new T.Vector3()};
  const deformation=new T.DataTexture(ground.live?.ruts.data||new Uint8Array(bed.width*bed.height),bed.width,bed.height,T.RedFormat);
  deformation.magFilter=deformation.minFilter=T.LinearFilter;
  deformation.needsUpdate=true;
  let revision=-1;
  function refreshSoil(){
    if(!ground.live||revision===ground.live.ruts.visual)return;
    revision=ground.live.ruts.visual;
    deformation.needsUpdate=true;
  }
  const trackHeight=`
    uniform sampler2D cutMap;
    float depthAt(vec2 xz){
      vec2 uv=((xz-vec2(508.,866.))*8.+.5)/vec2(64.,352.);
      if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return 0.;
      return .255*texture2D(cutMap,uv).r;
    }
  `;
  const soil=new T.MeshStandardMaterial({roughness:.89});
  const shadows=trailShadows();
  soil.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,shadows.uniforms,{cutMap:{value:deformation},duff:{value:duff},sand:{value:sand},clay:{value:clay},
      rockFace:{value:stone},rockNormal:{value:stoneN},gravel:{value:gravel},mud:{value:mud},tarmac:{value:weather.albedo},car,wet});
    shader.vertexShader=trackHeight+`
      attribute vec4 surface;
      attribute vec4 tracks;
      varying vec4 mixSoil;
      varying vec4 pathData;
      varying vec3 here;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.y-=depthAt(position.xz);here=transformed;mixSoil=surface;pathData=tracks;`);
    shader.fragmentShader=shadows.glsl+trackHeight+`
      varying vec4 mixSoil;
      varying vec4 pathData;
      varying vec3 here;
      uniform sampler2D duff,sand,clay,gravel,mud,tarmac,rockFace,rockNormal;
      uniform float wet;
      uniform vec3 car;
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 uv0=here.xz*.305;
      vec2 uv1=mat2(.8,.6,-.6,.8)*uv0;
      vec3 forest=texture2D(duff,uv1*.87).rgb;
      vec3 sandy=texture2D(sand,uv0).rgb;
      vec3 earth=texture2D(clay,uv1).rgb;
      vec2 broad=texture2D(duff,uv0*.17).rg;
      float grain=broad.r;
      float coast=mixSoil.y;
      float track=clamp(mixSoil.x+2.55*(grain-.10)*mixSoil.x*(1.-mixSoil.x),0.,1.);
      float groove=abs(pathData.x-.71-.06*sin(here.x*.63+here.z*.27));
      float lane=mix(pathData.y,(1.-smoothstep(.06,.38,groove))*track*(1.-mixSoil.w),.78);
      float mudWeight=smoothstep(.03,.94,mixSoil.z+.22*grain+.13*lane);
      float shade=.7+clamp(grain*2.15,0.,.57);
      float moss=smoothstep(.03,.26,grain+sin(dot(here.xz,vec2(.63,.39)))*.082);
      vec3 humus=forest*mix(vec3(.33,.246,.156),vec3(.26,.41,.157),moss);
      vec3 bed=mix(humus,sandy*vec3(.93,.73,.53),coast);
      vec3 dust=mix(sandy*vec3(.57,.434,.33),sandy*vec3(.97,.78,.61),coast);
      vec3 trail=mix(dust,earth*1.18,.29+.49*lane);
      bed=mix(bed,trail,track);
      bed=mix(bed,earth*vec3(.85,.65,.52)*(1.-.49*wet),mudWeight);
      bed=mix(bed,texture2D(tarmac,uv0*.67).rgb*.47,mixSoil.w);
      float w=wet*clamp(mudWeight*.96+lane*.25+mixSoil.w*.26,0.,1.);
      float puddle=wet*smoothstep(.67,.92,mudWeight*(.52+lane*.73)+.25*grain);
      bed=mix(bed,vec3(.037,.029,.017),puddle*.74);
      bed*=1.-lane*.16;
      // Fractured, lichen-stained granite follows the tyre contact field.
      // Avoid sampling an extra layer of detail on the rest of the map.
      vec2 bevel=vec2(0.),graniteSlope=vec2(0.);
      float stone=0.;
      if(pathData.z>.005){
        // Keep colour and grain continuous across bedding planes. Only the
        // narrow cracks use a periodic distance field, fading at grazing angles.
        mat2 turn=mat2(.92,.39,-.39,.92);
        vec2 fault=turn*here.xz;
        vec2 uvRock=fault*.58+broad*.08;
        fault+=sin(fault.yx*1.7)*.069+sin(fault.yx*6.8+fault)*.021+vec2(forest.r,earth.r)*.088;
        float layer=fault.y*.69+.082*sin(fault.x*1.7);
        float seam=fault.x*.44+.23*sin(layer*2.7)+.14*layer;
        vec2 planes=vec2(seam,layer),frac=fract(planes)-.5;
        vec2 line=(.5-abs(frac))*vec2(1.6,1.);
        vec2 aa=min(vec2(.08),fwidth(planes));
        vec2 crack=1.-smoothstep(vec2(.001),vec2(.014+.018*grain)+aa,line);
        crack*=1.-smoothstep(vec2(.012),vec2(.075),aa);
        crack.x*=smoothstep(.15,.83,.48+.41*sin(fault.y*2.3)+grain*.63);
        float shadeRock=.5+.24*sin(fault.x*1.43+layer)+.22*cos(layer*2.5-seam);
        vec3 granite=texture2D(rockFace,uvRock).rgb;
        granite=mix(granite,texture2D(rockFace,uv1*1.11).rgb,.29);
        granite*=vec3(.62,.65,.68)*(.79+.32*shadeRock);
        vec3 lichen=mix(vec3(.067,.086,.041),vec3(.186,.155,.078),shadeRock);
        float stain=smoothstep(.15,.34,grain+.65*forest.g)*(.34+.36*moss)*(1.-.73*lane);
        vec3 mineral=mix(granite,lichen,stain);
        stone=smoothstep(.02,.84,pathData.z*(.85+grain)+.27*(forest.g-.09));
        float fissure=max(crack.x,crack.y);
        bed=mix(bed,mix(mineral,earth*vec3(.39,.27,.189),.59*fissure),stone);
        bevel=transpose(turn)*(sign(frac)*crack)*stone*.15;
        graniteSlope=transpose(turn)*(texture2D(rockNormal,uvRock).rg-.5);
        puddle*=1.-stone;w=mix(w,wet*(.21+.53*lane+.19*shadeRock),stone);
      }
      bed=mix(bed,earth*vec3(.52,.38,.28),pathData.w*(.55+.28*wet));
      if(abs(here.x-512.)<4.2&&abs(here.z-888.)<22.3){
        float cut=depthAt(here.xz);
        vec2 tx=vec2(.093,0.);
        vec2 slopeCut=vec2(depthAt(here.xz+tx)-depthAt(here.xz-tx),
                           depthAt(here.xz+tx.yx)-depthAt(here.xz-tx.yx));
        bevel+=slopeCut*4.85;
        float packed=smoothstep(.001,.027,cut);
        bed*=1.-packed*(.24+.19*wet);
        bed+=vec3(.063,.039,.019)*smoothstep(.006,.026,length(slopeCut))*(1.-packed*.43);
        w=max(w,packed*.82);
        puddle=max(puddle,wet*packed*(.45+.4*smoothstep(.02,.07,cut)));
      }
      float margin=1.-smoothstep(.0,.32,here.y+grain*.39);
      bed*=1.-margin*.48;
      w=max(w,margin*.94);
      float line=1.-smoothstep(.047,.1,abs(pathData.x-3.13));
      line+=step(.55,fract(here.x*.13+here.z*.07))*(1.-smoothstep(.048,.1,pathData.x));
      bed=mix(bed,vec3(.56,.55,.44),mixSoil.w*line);
      diffuseColor.rgb=bed*shade;
    `).replace('#include <opaque_fragment>',`
      outgoingLight*=trailShade(here.xz);
      #include <opaque_fragment>
    `).replace('#include <roughnessmap_fragment>',`
      float roughnessFactor=mix(.95,.54,w);
      roughnessFactor=mix(roughnessFactor,.093,puddle);
    `).replace('#include <normal_fragment_maps>',`
      vec2 slope=mix(texture2D(gravel,uv0).rg,texture2D(mud,uv1).rg,mudWeight)-.5;
      slope=mix(slope,graniteSlope*.88,stone)+bevel;
      vec3 micro=mat3(viewMatrix)*vec3(slope.x,0.,-slope.y);
      normal=normalize(normal+micro*(1.-.87*puddle)*.92);
      normal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,0.),puddle*.79));
    `);
  };
  // A shared planar reflection of the treeline and the two closest rigs.
  // Keep the ground and the water itself out of the pass.
  const buffer=new T.WebGLRenderTarget(640,360,{type:T.HalfFloatType});
  const mirror=new T.PerspectiveCamera(),vp=new T.Matrix4(),look=new T.Vector3();
  mirror.layers.set(5);
  const waterMat=new T.ShaderMaterial({
    uniforms:{...shadows.uniforms,clock,dusk:weather.dusk,ripples:{value:gravel},shoal:{value:soundingMap(ground)},
      bed:{value:sand},clouds:weather.sky.material.uniforms.clouds,grove:{value:buffer.texture},mirrorVP:{value:vp}},
    vertexShader:`varying vec3 worldPos;
      void main(){worldPos=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);}`,
    fragmentShader:shadows.glsl+shadows.wake+`varying vec3 worldPos;
      uniform float clock,dusk;
      uniform sampler2D clouds,grove,ripples,bed,shoal;
      uniform mat4 mirrorVP;
      void main(){
        vec2 p=worldPos.xz;
        float dist=length(worldPos-cameraPosition);
        vec2 drift=vec2(.014,.028)*clock;
        vec2 small=texture2D(ripples,p*vec2(.073,.14)+drift).rg-.5;
        vec2 broad=texture2D(ripples,mat2(.019,.011,-.014,.012)*p-drift*.36).rg-.5;
        vec2 shift=vec2(sin(p.x*.62+sin(p.y*.93)+clock*.52),cos(p.y*.47+p.x*.72+clock*.91));
        vec2 d=small*2.7+broad*3.4+shift*.19;
        d.x+=.39*sin(dot(p,vec2(2.2,6.8))+shift.y*2.4+clock*1.92);
        d.y+=.36*cos(dot(p,vec2(-1.64,4.35))+shift.x*1.75+clock*1.68);
        d*=mix(1.,.32,smoothstep(12.,97.,dist));
        float chop=texture2D(ripples,p*1.36-drift*2.).r-.5;
        vec3 wake=wheelWake(p,clock,chop);
        d+=wake.xy*6.;
        vec3 n=normalize(vec3(d.x*.034,1.,d.y*.045));
        vec3 dir=normalize(worldPos-cameraPosition);
        vec3 r=reflect(dir,n);
        vec2 uv=vec2(atan(r.z,r.x)*.15915494+.18,asin(clamp(r.y,0.,1.))*.31831+.5);
        vec3 sky=texture2D(clouds,uv).rgb;
        float fres=.088+.71*pow(1.-clamp(-dot(dir,n),0.,1.),4.);
        vec3 lake=mix(vec3(.024,.075,.076),vec3(.019,.046,.069),dusk);
        vec2 stBed=(p-vec2(456.,1445.))/vec2(32.,64.);
        float shallow=texture2D(shoal,stBed+d*.0012).r;
        vec3 sand=texture2D(bed,p*.305+d*.012).rgb;
        vec3 bottom=sand*vec3(.46,.395,.243)+vec3(.012,.036,.025);
        float wrack=shallow+chop*.073+.013*shift.y;
        bottom*=.92+.19*smoothstep(.51,.89,wrack)+.06*shift.x*shift.y;
        lake=mix(lake,bottom*(1.-dusk*.56),shallow*.97);
        vec3 haze=mix(vec3(.41,.57,.72),vec3(.18,.22,.295),dusk);
        vec3 reflected=mix(haze,sky*mix(vec3(.61,.86,1.07),vec3(.94,.49,.33),dusk),smoothstep(.01,.22,r.y));
        vec4 q=mirrorVP*vec4(worldPos,1.);
        vec2 st=q.xy/q.w*.5+.5+d*vec2(.003,.011);
        vec4 trees=texture2D(grove,clamp(st,.002,.998));
        reflected=mix(reflected,trees.rgb,trees.a*(1.-smoothstep(80.,160.,dist))*.89);
        vec3 c=mix(lake,reflected,fres)+pow(max(0.,dot(r,normalize(vec3(-.69,.31,-.64)))),330.)*vec3(4.,2.,.84);
        float lip=smoothstep(.90,.99,wrack)*(1.-smoothstep(.993,1.027,wrack));
        c=mix(c,vec3(.68,.81,.77)*(1.-dusk*.55),clamp(wake.z*.86+lip*(.13+.12*shift.x),0.,.89));
        c*=trailShade(p);
        gl_FragColor=vec4(mix(c,haze,smoothstep(82.,235.,dist)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const water=new T.Mesh(new T.PlaneGeometry(3400,3400).rotateX(-Math.PI/2),waterMat);
  water.position.set(550,0,940);
  const reflectionEye=new T.Vector3(),reflectionRotation=new T.Quaternion(),projection=new T.Matrix4();
  let planeY=-Infinity,skyDusk=-1,lastPass=-1,groveDirty=true;
  const plane=new T.Plane(),clip=new T.Vector4(),q=new T.Vector4();
  const reflected=[],mirrorMeshes=new WeakMap(),lastCars=[{},{}];
  // A horizontal near plane prevents a submerged wheel / roots below the
  // pool from appearing in front of the reflection.
  function clipAt(level){
    plane.normal.set(0,1,0);plane.constant=-level;
    plane.applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    q.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(mirror.projectionMatrixInverse);
    const scale=clip.dot(q);
    if(scale<.001)return;
    clip.multiplyScalar(2/scale);
    const e=mirror.projectionMatrix.elements;
    e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+1;e[14]=clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  }
  function reflect(renderer,scene,camera,coast,car,bodies){
    const peat=ground.zone===1&&wet.value&&Math.hypot(camera.position.x-512,camera.position.z-884)<48;
    // The peat pool and lakes are far apart. Reuse the same planar pass and
    // skip the high forest interior where the quarry is hidden by the banks.
    const level=peat?peatLevel:0;
    if(!peat&&coast>=47&&planeY===0&&camera.position.y<19)return 0;
    // Both texture and VP come from the same reflection camera. Reproject a
    // small pan or translation into the last capture instead of drawing the
    // entire grove again for every 1/120 s change of the suspension.
    const distance=reflectionEye.distanceToSquared(camera.position);
    const cosine=Math.abs(reflectionRotation.dot(camera.quaternion));
    reflected.length=0;
    if(car.lowDetail)reflected.push(car);
    let nearest=null,best=24*24;
    for(const remote of bodies.values()){
      if(!remote?.lowDetail||!remote.group.visible)continue;
      const d=camera.position.distanceToSquared(remote.group.position);
      if(d<best){best=d;nearest=remote;}
    }
    if(nearest)reflected.push(nearest);
    for(let i=reflected.length-1;i>=0;i--){
      const p=reflected[i].group.position;
      if(Math.abs(p.y-level)>1.65||camera.position.distanceToSquared(p)>32*32)reflected.splice(i,1);
    }
    const stable=distance<.000001&&cosine>.99999999&&lastCars.every((seen,i)=>{
      const c=reflected[i];
      if(!c||seen.car!==c)return !c&&!seen.car;
      const p=c.group.position;
      return Math.abs(p.x-seen.x)+Math.abs(p.z-seen.z)+Math.abs(c.group.rotation.y-seen.yaw)<.025;
    });
    if(level===planeY&&skyDusk===weather.dusk.value&&
       Math.abs(projection.elements[0]-camera.projectionMatrix.elements[0])<.015&&
       Math.abs(projection.elements[5]-camera.projectionMatrix.elements[5])<.015&&
       ((stable&&!groveDirty)||clock.value-lastPass<.047&&distance<.32&&cosine>.99955))return 0;
    planeY=level;groveDirty=false;
    skyDusk=weather.dusk.value;lastPass=clock.value;
    camera.updateMatrixWorld();
    projection.copy(camera.projectionMatrix);
    reflectionEye.copy(camera.position);reflectionRotation.copy(camera.quaternion);
    mirror.position.copy(camera.position);mirror.position.y=2*level-camera.position.y;
    camera.getWorldDirection(look);look.y*=-1;
    mirror.up.set(0,-1,0);mirror.lookAt(look.add(mirror.position));
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirror.updateMatrixWorld();clipAt(level);
    vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    const bg=scene.background,old=renderer.getRenderTarget(),shadow=renderer.shadowMap.needsUpdate;
    const alpha=renderer.getClearAlpha(),rgb=renderer.getClearColor(new T.Color());
    try{
      for(const [i,seen] of lastCars.entries()){
        const c=seen.car=reflected[i];
        if(!c)continue;
        const low=c.lowDetail;
        if(!mirrorMeshes.has(low)){
          const parts=[];
          low.traverse(o=>{if(o.isMesh)parts.push(o);});
          mirrorMeshes.set(low,parts);
        }
        for(const mesh of mirrorMeshes.get(low))mesh.layers.enable(5);
        seen.visible=low.visible;seen.x=c.group.position.x;seen.z=c.group.position.z;seen.yaw=c.group.rotation.y;
        syncLowPose(c);
        low.visible=true;
      }
      scene.background=null;renderer.shadowMap.needsUpdate=false;
      renderer.setRenderTarget(buffer);renderer.setClearColor(0,0);
      renderer.render(scene,mirror);
      return renderer.info.render.triangles;
    }finally{
      for(const seen of lastCars)if(seen.car){
        const low=seen.car.lowDetail;
        low.visible=seen.visible;
        for(const mesh of mirrorMeshes.get(low))mesh.layers.disable(5);
      }
      renderer.setRenderTarget(old);scene.background=bg;
      renderer.setClearColor(rgb,alpha);renderer.shadowMap.needsUpdate=shadow;
    }
  }
  return {soil,pine,water,wet,clock,car,refreshSoil,stone:sand,clay,shadows,reflect,invalidate(){groveDirty=true;}};
}

// Lock the mesh to features rather than a moving tile ring. Metre cells are
// split into thirds over ruts and shore edges. Both neighbours decide whether
// to split their common edge from its endpoints alone, even across tiles.
function tileMesh(data,soil){
  const geo=new T.BufferGeometry();
  for(const [name,n] of [['position',3],['normal',3],['surface',4],['tracks',4]])
    geo.setAttribute(name,new T.BufferAttribute(data[name],n));
  geo.setIndex(new T.BufferAttribute(data.index,1));
  const mesh=new T.Mesh(geo,soil);
  mesh.receiveShadow=true;
  return mesh;
}
export function patch(i,j,ground,soil){return tileMesh(terrain(i,j,ground),soil);}

function grassAtlas(){
  const c=document.createElement('canvas');c.width=256;c.height=192;
  const g=c.getContext('2d');
  for(let i=0;i<94;i++){
    const x=56+seed(i,12)*143,h=(18+seed(i,53)*154)*(1.12-Math.abs(x-127)/138),d=seed(i,66)*87-43+(x-127)*.46;
    const gradient=g.createLinearGradient(x,191,x+d,191-h);
    gradient.addColorStop(0,'#444221');gradient.addColorStop(1,i%3?'#b8c662':'#e2cb87');
    g.fillStyle=gradient;
    g.beginPath();g.moveTo(x-3,192);g.quadraticCurveTo(x,192-h*.65,x+d,192-h);
    g.quadraticCurveTo(x+4,192-h*.58,x+3,192);g.fill();
  }
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  return tex;
}
export function nursery(pine,gravel,focus,clock={value:0},arrival={value:0}){
  const crownMat=new T.MeshLambertMaterial({map:treeAtlas(),alphaTest:.31,side:T.DoubleSide,emissive:0x152311,emissiveIntensity:.62});
  // Two-sided needles and blades receive soft skylight from above even when
  // the camera looks through the back face of a crossed card.
  function upward(shader){
    shader.vertexShader=shader.vertexShader.replace('#include <defaultnormal_vertex>',
      '#include <defaultnormal_vertex>\ntransformedNormal=mat3(viewMatrix)*vec3(0.,1.,0.);');
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
  }
  crownMat.onBeforeCompile=upward;
  const barkMat=new T.MeshStandardMaterial({map:pine,color:0x958276});
  bole(barkMat);
  const grassMat=new T.MeshLambertMaterial({color:0xb6cb98,map:grassAtlas(),alphaTest:.38,side:T.DoubleSide});
  grassMat.onBeforeCompile=upward;wind(grassMat,clock,.155);
  const stoneMat=new T.MeshStandardMaterial({map:gravel,color:0x747369,roughness:.96});
  const shrubMat=crownMat.clone(),pebbleMat=stoneMat.clone();
  shrubMat.onBeforeCompile=upward;
  // Only the small plants and pebbles stream in. All passes measure their
  // distance from the same point, including the mirror and sun cameras.
  const shrubDepth=fadeFoliage(shrubMat,{focus,shadow:true});
  // The closest possible corner of a retiring 32 m stand is > 190 m
  // away. Zero its coverage before the renderer can release the stand.
  const large={focus,shadow:true,start:145,end:184,arrival};
  const crownDepth=fadeFoliage(crownMat,large),barkDepth=fadeFoliage(barkMat,large);
  const stoneDepth=fadeFoliage(stoneMat,large);
  for(const mat of [crownMat,crownDepth,shrubMat,shrubDepth])atlasUV(mat);
  fadeFoliage(grassMat,{focus});
  fadeFoliage(pebbleMat,{focus});
  const plane=new T.PlaneGeometry(1,1).translate(0,.5,0);
  const canopy=new T.PlaneGeometry(1,1,4,1).translate(0,.5,0);
  // A shallow bow in each bough lets needles cover part of the central trunk.
  for(let i=0;i<canopy.attributes.position.count;i++){
    const p=canopy.attributes.position;
    p.setZ(i,.065*(1.-Math.abs(2*p.getX(i))));
  }
  const bark=new T.CylinderGeometry(.19,1,1,8).translate(0,.5,0);
  const stone=new T.IcosahedronGeometry(1,1);
  const chip=new T.IcosahedronGeometry(1,0);
  const pos=stone.attributes.position;
  for(let i=0;i<pos.count;i++){
    const r=1+.101*Math.sin(pos.getX(i)*8+pos.getY(i)*5+pos.getZ(i)*3);
    pos.setXYZ(i,pos.getX(i)*r,pos.getY(i)*r,pos.getZ(i)*r);
  }
  stone.computeVertexNormals();
  const normals=stone.attributes.normal,face=new T.Vector3(),radial=new T.Vector3();
  for(let i=0;i<pos.count;i++){
    radial.fromBufferAttribute(pos,i).normalize();
    face.fromBufferAttribute(normals,i).lerp(radial,.46).normalize();
    normals.setXYZ(i,face.x,face.y,face.z);
  }
  const close=understory(focus,clock);
  const batches={...close,bark:[bark,barkMat,true],crowns:[canopy,crownMat,true],stone:[stone,stoneMat,true],
    shrub:[plane,shrubMat,true],pebble:[chip,pebbleMat,false],grass:[plane,grassMat,false]};
  return (data,stamp=-1)=>{
    const group=new T.Group();
    for(const [kind,{matrix,color}] of Object.entries(data)){
      if(!matrix.length)continue;
      const [geometry,mat,shadow]=batches[kind];
      const mesh=new T.InstancedMesh(geometry,mat,matrix.length/16);
      mesh.name='forest.'+kind;
      if(close[kind]){mesh.userData.foreground=true;mesh.layers.enable(5)}
      mesh.instanceMatrix=new T.InstancedBufferAttribute(matrix,16);
      if(['bark','crowns','stone'].includes(kind))for(let j=1;j<color.length;j+=3)color[j]=stamp;
      mesh.instanceColor=new T.InstancedBufferAttribute(color,3);
      if(mat===barkMat)mesh.customDepthMaterial=barkDepth;
      if(mat===stoneMat)mesh.customDepthMaterial=stoneDepth;
      if(mat===crownMat||mat===barkMat||mat===shrubMat)mesh.layers.enable(5);
      if(mat===crownMat||mat===shrubMat||mat===grassMat)mesh.renderOrder=3;
      if(mat===shrubMat)mesh.customDepthMaterial=shrubDepth;
      if(mat===crownMat)mesh.customDepthMaterial=crownDepth;
      mesh.receiveShadow=mesh.castShadow=shadow;
      group.add(mesh);
    }
    return group;
  };
}

// Three.js stays on the main thread. A 3x3 safety square is always ready
// before control returns to the player. A lightweight surface fills the rest
// until its final tile arrives. Generation IDs invalidate transfers on jumps.
export function stream(root,ground,materials){
  const focus={value:new T.Vector2()},arrival={value:0},populate=nursery(materials.pine,materials.stone,focus,materials.clock,arrival);
  const early=new Map();
  let blending=0,nearestAdded=Infinity,approachInserts=0,peakStep=0,around=0;
  function plant(i,j,data,immediate=false){
    const d=Math.hypot(Math.max(0,Math.abs(i*32+16-focus.value.x)-16),Math.max(0,Math.abs(j*32+16-focus.value.y)-16));
    if(!around){nearestAdded=Math.min(nearestAdded,d);approachInserts++}
    const animate=!immediate&&d>45;
    if(animate&&d<186)blending=arrival.value+.44;
    return populate(data,animate?arrival.value:-1);
  }
  function stock(job,immediate){
    if(early.has(job.k))return;
    const trees=plant(job.i,job.j,stand(job.i,job.j,ground),immediate);
    early.set(job.k,trees);root.add(trees);
    changed=true;
  }
  const loaded=new Map(),previews=new Map(),completed=[],flying=new Map();
  let ix,iz,generation=0,pending=[],worker,stale=0,workMs=0,buildMs=0,changed=false;
  function retire(group){
    if(!group)return;
    for(const child of group.children)child.dispose();
    group.removeFromParent();
  }
  function release(mesh){mesh.removeFromParent();mesh.geometry.dispose()}
  function dropPreview(k){
    if(previews.has(k)){release(previews.get(k));previews.delete(k)}
  }
  function commit({i,j,k,near},data){
    let tile=loaded.get(k);
    if(!tile){
      dropPreview(k);
      let fixed=early.get(k);
      if(fixed)early.delete(k);
      else fixed=plant(i,j,data.stand);
      tile={stand:fixed,mesh:tileMesh(data.mesh,materials.soil)};
      if(!tile.stand.parent)root.add(tile.stand);
      root.add(tile.mesh);loaded.set(k,tile);changed=true;
    }
    if(near&&!tile.floor){
      tile.floor=populate(data.floor);
      tile.x=tile.mesh.geometry.attributes.position.getX(0)+16;
      tile.z=tile.mesh.geometry.attributes.position.getZ(0)+16;
      root.add(tile.floor);changed=true;
    }else if(!near&&tile.floor){
      retire(tile.floor);tile.floor=null;changed=true;
    }
  }
  let lastAnswer=0,timeouts=0;
  function pump(){
    while(worker&&pending.length&&flying.size<4&&completed.length<12){
      if(!lastAnswer)lastAnswer=performance.now();
      const job=pending.shift();
      flying.set(job.k,job);worker.postMessage(job);
    }
  }
  function fallback(){
    worker?.terminate();worker=null;lastAnswer=0;
    pending.push(...flying.values());flying.clear();
    pending.sort((a,b)=>a.priority-b.priority);
  }
  if(typeof Worker==='function'){
    try{
      worker=new Worker(workerPath,{type:'module',name:'Рельеф Шапок'});
      worker.onmessage=({data:{request,data,elapsed}})=>{
        if(request.generation!==generation||!flying.has(request.k)){stale++;return;}
        lastAnswer=performance.now();
        flying.delete(request.k);workMs+=elapsed;completed.push({request,data});pump();
        if(!flying.size)lastAnswer=0;
      };
      worker.onerror=e=>{e.preventDefault();fallback()};
      worker.onmessageerror=fallback;
    }catch{fallback()}
  }
  function load(x,z,now=false,vx=0,vz=0){
    const start=performance.now();
    arrival.value=start*.001;
    // Crossing a tile invalidates old requests. Do not let each crossing
    // restart the timeout for a worker which has never produced a usable tile.
    if(worker&&lastAnswer&&start-lastAnswer>6500){timeouts++;fallback()}
    if(now){around=start+1300;nearestAdded=Infinity;approachInserts=peakStep=0}
    else if(start>around)around=0;
    changed=false;focus.value.set(x,z);
    const u=Math.floor(x/32),v=Math.floor(z/32);
    if(u!==ix||v!==iz){
      ix=u;iz=v;generation++;
      const keep=new Set();
      pending=[];flying.clear();completed.length=0;
      const lead=Math.min(1.4,1.4/Math.max(1,Math.hypot(vx,vz)));
      for(let i=u-7;i<=u+7;i++)for(let j=v-7;j<=v+7;j++){
        const d=Math.hypot(i-u,j-v);
        if(d>7.5)continue;
        const k=i+j*4096,near=d<=2.9;
        keep.add(k);
        const tile=loaded.get(k);
        if(tile&&!!tile.floor===near)continue;
        const job={zone:ground.zone,generation,i,j,k,near,base:!tile,priority:d-((i-u)*vx+(j-v)*vz)*lead/Math.max(1,d)};
        // Cover a 90 m circle even if the worker has never replied. The
        // nearest uncovered corner is (2,2) cells away. At 18 m/s there
        // is ample room for the same .42 s fade as an asynchronous stand,
        // before any solid trunk can reach the 64 m inspection radius.
        if(!tile&&d<=4.2)stock(job,now);
        job.stocked=early.has(k);
        if(d<1.6||(!worker&&now&&d<=3.1)){
          commit(job,prepareTile(job,ground));
        }else if(tile&&!near){
          commit(job,{});
        }else{
          if(!tile&&!previews.has(k)){
            const preview=tileMesh(terrain(i,j,ground,true),materials.soil);
            root.add(preview);previews.set(k,preview);
          }
          pending.push(job);
        }
      }
      pending.sort((a,b)=>a.priority-b.priority);
      for(const [k,tile] of loaded)if(!keep.has(k)){
        release(tile.mesh);retire(tile.stand);retire(tile.floor);
        loaded.delete(k);
      }
      for(const k of previews.keys())if(!keep.has(k))dropPreview(k);
      for(const [k,g] of early)if(!keep.has(k)){retire(g);early.delete(k)}
    }
    let allowance=around?8:3;
    while(completed.length&&allowance-->0&&performance.now()-start<(around?2.1:1.55)){
      const {request,data}=completed.shift();
      commit(request,data);
    }
    if(worker){pump();if(!flying.size)lastAnswer=0}
    else while(pending.length&&performance.now()-start<3.6){
      const job=pending.shift();
      commit(job,prepareTile(job,ground));
    }
    for(const tile of loaded.values())if(tile.floor){
      const d=Math.max(0,Math.abs(tile.x-x)-16)**2+Math.max(0,Math.abs(tile.z-z)-16)**2;
      for(const child of tile.floor.children)if(child.userData.foreground)child.visible=d<36*36;
    }
    if(arrival.value<blending)changed=true;
    if(changed)materials.invalidate?.();
    const cost=performance.now()-start;
    buildMs+=cost;if(!around)peakStep=Math.max(peakStep,cost);
    return changed;
  }
  load.stats=()=>({loaded:loaded.size,previews:previews.size,pending:pending.length,completed:completed.length,
    worker:!!worker,timeouts,flying:flying.size,generation,stale,workMs,buildMs,early:early.size,nearestAdded,approachInserts,peakStep});
  load.discard=()=>{
    generation++;ix=iz=undefined;pending=[];flying.clear();completed.length=0;lastAnswer=0;
    for(const {mesh,stand,floor} of loaded.values()){release(mesh);retire(stand);retire(floor)}
    loaded.clear();for(const k of previews.keys())dropPreview(k);
    for(const g of early.values())retire(g);early.clear();
  };
  return load;
}
