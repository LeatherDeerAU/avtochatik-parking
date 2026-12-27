import {cleanJimnyShell} from './jimny-detail.js';
import {asset} from './asset-path.js';
import {wetCamera,reflectionStrength} from './rain.js';
import {rigWheels} from './fleet-cars.js?v=meet1';
import {detailLevel,tier} from './net/detail.js';
import {carDescriptions} from './vehicles.js?v=drive1';
import * as T from 'three';
import {GLTFLoader} from './assets/GLTFLoader.js';
import {MeshoptDecoder} from './assets/meshopt_decoder.module.js';

const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const scale={'pajero-h58a':7,'swift-zc33s':0,'jimny-jb74':1,'passat-gt':2,'golf-gt':4,'cayman-gt':5,'univ-gt':6};
async function wireLevels(car){
  if(car.levels)return;
  const name=car.assetName,surfaces=new Map(),jobs=new Map(),backoff=new Map();
  car.size=carDescriptions[scale[name]].length;
  if(name==='jimny-jb74')cleanJimnyShell(car.modelParts[0],car.wheels,true);
  car.group.traverse(o=>{if(o.isMesh&&o.material.name)surfaces.set(o.material.name,o.material)});
  car.levels=[tier(car.modelParts,car.modelParts[0],car.wheels)];
  async function attach(i){
    const file=i===2?'rain/'+name+'.glb':'lod/'+name+'-l'+i+'.glb';
    const {scene}=await loader.loadAsync(asset(file));
    const parts=[],calipers=[];
    scene.traverse(o=>{
      if(o.userData.wheel)parts.push(o);
      if(o.userData.caliperFor)calipers.push(o);
      if(!o.isMesh)return;
      const source=surfaces.get(o.material.name);
      if(!source)throw new Error('Missing finish '+o.material.name+' for '+name);
      o.material=source;o.castShadow=!source.transparent;o.receiveShadow=true;
    });
    const group=new T.Group();
    group.name=name+' LOD'+i;group.add(scene);
    const rig=rigWheels(group,scene,parts,calipers);
    if(name==='jimny-jb74')cleanJimnyShell(scene,rig);
    const wheels=car.wheels.map(w=>rig.find(v=>v.corner===w.corner));
    if(wheels.some(w=>!w))throw new Error('Missing wheel in '+file);
    group.visible=false;
    const level=tier([group],scene,wheels);
    if(i===2)Object.assign(car,{lowDetail:group,lowWheels:wheels,lowBody:scene});
    car.group.add(group);car.levels[i]=level;
    car.onLevel?.(level);
    return level;
  }
  // The reflection tier is available on entry. The two optional tiers are
  // requested only once a camera actually needs them, including remote views.
  await attach(2);
  car.requestLevel=i=>{
    if(car.levels[i])return Promise.resolve(car.levels[i]);
    if(backoff.get(i)>performance.now())return null;
    if(!jobs.has(i))jobs.set(i,attach(i).catch(e=>{
      backoff.set(i,performance.now()+8000);
      console.warn('Using available vehicle detail',name,i,String(e));
      return null;
    }).finally(()=>jobs.delete(i)));
    return jobs.get(i);
  };
}
export async function vehicleLevels(cars){
  const models=[];
  await Promise.all(cars.map(async(car,i)=>{
    if(!car.assetName)return;
    await wireLevels(car);
    models.push({i,car});
  }));
  return (camera,driver,rival)=>{
    let changed=false;
    for(const {car,i} of models){
      if(!car.group.visible)continue;
      if(detailLevel(car,camera.position.distanceTo(car.group.position),i===driver,i===rival,camera))changed=true;
    }
    return changed;
  };
}

// Coarse clusters stay on the original branch ends in world space. As
// leaves retract into their own cluster, that cluster fills out. Apply the
// identical displacement to shadows and reflections. No transparent sort,
// camera-facing sprites or grain from per-pixel LOD dithering.
function branchMaterial(material){
  material.customProgramCacheKey=()=>'maple-branches-v2';
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec4 _inset; attribute float treeFade; attribute float horizonBlend; attribute vec3 _fold; attribute vec3 _axis; attribute vec3 _tint;\n'+
      shader.vertexShader.replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        objectNormal=mix(objectNormal,_axis,horizonBlend);
      `).replace('#include <color_vertex>',`
        #include <color_vertex>
        #if defined(USE_INSTANCING_COLOR) && defined(USE_COLOR)
          vColor.rgb=mix(vColor.rgb,_tint*instanceColor.rgb,horizonBlend);
        #endif
      `).replace('#include <begin_vertex>',`
        #include <begin_vertex>
        transformed-=_inset.xyz*(1.-treeFade);
        transformed=mix(transformed,_fold*(1./2048.),horizonBlend);
      `);
  };
  return material;
}

// A single instanced, feathered contact shadow remains under both levels.
// Paving and the road sit higher and occlude the lawn decal with depth testing.
function treeContacts(campus){
  const n=64,rgba=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const d=((2*i+1)/n-1)**2+((2*j+1)/n-1)**2,k=4*(i+n*j);
    rgba[k]=rgba[k+1]=rgba[k+2]=255;
    rgba[k+3]=Math.round(255*Math.max(0,1-d)**2*(.22+.46*Math.exp(-32*d)));
  }
  const shade=new T.DataTexture(rgba,n,n);
  shade.magFilter=T.LinearFilter;shade.minFilter=T.LinearMipMapLinearFilter;
  shade.generateMipmaps=true;shade.needsUpdate=true;
  const mat=new T.MeshBasicMaterial({map:shade,color:0x151f22,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-1});
  const group=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),mat,campus.treePositions.length);
  group.name='Тени у корней';group.layers.set(2);group.frustumCulled=false;
  group.instanceMatrix.setUsage(T.DynamicDrawUsage);
  campus.group.add(group);
  return group;
}

// Share every attribute with the middle-distance geometry. When the fold
// is complete every omitted triangle has two identical positions. No second
// tree asset, draw overlap or camera-relative billboard is necessary.
function horizonGeometry(core){
  const fold=core.getAttribute('_fold');
  if(!fold)return null;
  const geometry=new T.BufferGeometry(),indices=[],src=core.index.array;
  for(const key of ['position','normal','color','_inset','_fold','_axis','_tint']){
    geometry.setAttribute(key,core.getAttribute(key));
  }
  for(let n=0;n<src.length;n+=3){
    const i=src[n],j=src[n+1],k=src[n+2];
    const a=fold.getW(i),b=fold.getW(j),c=fold.getW(k);
    if(a!==b&&b!==c&&a!==c)indices.push(i,j,k);
  }
  geometry.setIndex(indices);return geometry;
}

export const loadMaple=()=>loader.loadAsync(asset('rain/acer.glb'));
export async function avenue(campus,renderer,outdoor,model){
  const {scene}=model??await loadMaple();
  // Single-mesh input is also accepted by the placement-only headless tests.
  const leaves=scene.getObjectByName('Leaves')||scene;
  const core=scene.getObjectByName('Skeleton')||scene;
  const bark=branchMaterial(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.89}));
  const depth=branchMaterial(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}));
  const palettes=['#e59b37','#bda844','#ce501f','#ec842f','#809346'];
  const roots=treeContacts(campus);
  const distant=new T.InstancedMesh(core===leaves?core.geometry.clone():core.geometry,bark,campus.treePositions.length);
  const budget=36,range=92;
  const mesh=new T.InstancedMesh(leaves.geometry,bark,budget);
  const horizonCore=horizonGeometry(distant.geometry);
  const backdrop=horizonCore?new T.InstancedMesh(horizonCore,bark,campus.treePositions.length):null;
  const groups=backdrop?[mesh,distant,backdrop]:[mesh,distant];
  // The orthographic sunlight frustum is inside a 70 m sphere around the
  // light target. With the tallest crown included 80 m is conservative.
  // Emit those trees first. The ordinary and wet passes use all instances.
  const outskirts=[];
  for(const batch of groups){
    let restore;
    batch.onBeforeShadow=()=>{restore=batch.count;batch.count=batch.userData.shaded};
    batch.onAfterShadow=()=>{batch.count=restore};
  }
  if(backdrop){backdrop.frustumCulled=false;backdrop.name='Клёны у горизонта';campus.group.add(backdrop)}
  for(const batch of groups){
    const g=batch.geometry;
    // The small leaves only move inward. Provide neutral vertex inputs
    // without another attribute buffer or a second shader program.
    if(!g.getAttribute('_fold')){
      g.setAttribute('_fold',g.getAttribute('position'));
      g.setAttribute('_axis',g.getAttribute('normal'));
      g.setAttribute('_tint',g.getAttribute('color')||g.getAttribute('normal'));
    }
    g.setAttribute('horizonBlend',new T.InstancedBufferAttribute(new Float32Array(batch.count),1).setUsage(T.DynamicDrawUsage));
    batch.customDepthMaterial=depth;
    batch.castShadow=batch.receiveShadow=true;
    batch.geometry.setAttribute('treeFade',new T.InstancedBufferAttribute(new Float32Array(batch.count),1).setUsage(T.DynamicDrawUsage));
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  function put(batch,pose,color,fade,fold=0){
    const i=batch.count++;
    batch.setMatrixAt(i,pose);
    batch.setColorAt(i,color);
    batch.geometry.attributes.treeFade.setX(i,fade);
    batch.geometry.attributes.horizonBlend.setX(i,fold);
  }
  mesh.name='Клёны ближнего плана';distant.name='Дальние кроны';
  mesh.frustumCulled=distant.frustumCulled=false;
  campus.group.add(mesh,distant);
  const clip=new T.Frustum(),vp=new T.Matrix4(),prev=new T.Matrix4();
  const mirror=new T.PerspectiveCamera(),wet=new T.Frustum(),axis=new T.Vector3();
  const lastSun=new T.Vector3(Infinity,0,0),distances=[];
  const trees=campus.treePositions.map(([x,z],i)=>{
    const s=.68+(i*31%19)*.024;
    const pose=new T.Matrix4().makeRotationY(i*2.39).scale(new T.Vector3(s,s,s)).setPosition(x,-.098,z);
    const shade=new T.Matrix4().makeScale(5.3*s,1,5.3*s).setPosition(x,.079,z);
    // At either end of the displacement all branches, folded clusters
    // and leaves are at most 6.351 m from the local centre.
    return {s,bounds:new T.Sphere(new T.Vector3(x,5*s-.098,z),6.4*s),color:new T.Color(palettes[i%5]),
      shade,pose};
  });
  let lastNight,lastFar;
  const caster=new T.Sphere(new T.Vector3(),1);
  function visibleTo(eye,frustum,bounds,horizon){
    const m=eye.matrixWorldInverse.elements,{x,y,z}=bounds.center;
    const depth=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
    return depth<=horizon+bounds.radius+2&&frustum.intersectsSphere(bounds);
  }
  return (camera,night=false,sunTarget=camera.position)=>{
    if(!campus.group.visible)return;
    camera.updateMatrixWorld();
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const horizon=outdoor?.fog?.far??camera.far;
    if(prev.equals(vp)&&lastNight===night&&lastFar===horizon&&lastSun.equals(sunTarget))return;
    lastNight=night;lastFar=horizon;lastSun.copy(sunTarget);
    prev.copy(vp);
    clip.setFromProjectionMatrix(vp);
    const reflect=reflectionStrength(camera)>0;
    if(reflect){
      wetCamera(mirror,camera,axis);
      wet.setFromProjectionMatrix(vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse));
    }
    campus.parking?.cull(sphere=>visibleTo(camera,clip,sphere,horizon)||reflect&&visibleTo(mirror,wet,sphere,horizon),sunTarget,clip,night);
    distances.length=0;
    for(const t of trees){
      t.distance=t.bounds.center.distanceTo(camera.position);
      t.lit=t.bounds.center.distanceToSquared(sunTarget)<=80*80;
      if(t.distance<range)distances.push(t.distance);
    }
    // The (budget+1)th distance varies continuously, even when two trees
    // exchange ranks. The last detailed tree fades to zero before it leaves.
    const end=distances.length>budget?distances.sort((a,b)=>a-b)[budget]:range;
    for(const batch of groups)batch.count=0;
    roots.count=outskirts.length=0;
    function emit(t){
      const far=T.MathUtils.smoothstep(t.distance,end*.56,end);
      if(far<1)put(mesh,t.pose,t.color,1-far);
      const fold=backdrop?T.MathUtils.smoothstep(t.distance,104,174):0;
      put(fold===1?backdrop:distant,t.pose,t.color,far,fold);
    }
    for(const t of trees){
      // Three's fog uses eye depth. A radial cutoff would drop the tree
      // part-way through the mist at an oblique angle or in a wide window.
      const visible=visibleTo(camera,clip,t.bounds,horizon);
      if(!visible&&!(reflect&&visibleTo(mirror,wet,t.bounds,horizon))){
        // The entire orthographic shadow volume around the light target
        // fits inside 80 m. Bound the cast footprint at the current sun
        // angle, including large trees at the edge of the screen.
        if(!t.lit)continue;
        const x=night?16:4,z=night?10.4:4;
        caster.copy(t.bounds);caster.radius+=t.s*(night?19.1:5.7);
        caster.center.set(caster.center.x+x*t.s,.1,caster.center.z+z*t.s);
        if(!clip.intersectsSphere(caster))continue;
      }
      if(t.lit)emit(t);else outskirts.push(t);
      if(!visible)continue;
      roots.setMatrixAt(roots.count++,t.shade);
    }
    for(const batch of groups){
      batch.userData.shaded=batch.count;
      batch.castShadow=batch.count>0;
    }
    for(const t of outskirts)emit(t);
    roots.instanceMatrix.needsUpdate=true;
    for(const batch of groups){
      batch.geometry.attributes.horizonBlend.needsUpdate=true;
      batch.geometry.attributes.treeFade.needsUpdate=true;
      batch.instanceMatrix.needsUpdate=true;
      if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
    }
  };
}

export function swiftDetails(car){
  const place=(geo,mat,x,y,z)=>{
    const part=new T.Mesh(geo,mat);part.position.set(x,y,z);car.modelParts[0].add(part);return part;
  };
  // The source has blank Japanese-size plates. Cover the existing surface
  // with the chassis code on a show plate, leaving the emblem unobstructed.
  const plate=document.createElement('canvas');
  plate.width=384;plate.height=200;
  const ctx=plate.getContext('2d');
  ctx.fillStyle='#141820';ctx.fillRect(0,0,384,200);
  ctx.strokeStyle='#757a82';ctx.lineWidth=6;ctx.strokeRect(6,6,372,188);
  ctx.fillStyle='#ffcd12';ctx.fillRect(28,32,55,12);ctx.fillRect(301,32,55,12);
  ctx.textAlign='center';ctx.fillStyle='#fed329';
  ctx.font='bold 31px Arial';ctx.fillText('SWIFT SPORT',192,50);
  ctx.fillStyle='#ffffff';ctx.font='italic bold 102px Arial';ctx.fillText('ZC33S',192,154);
  const map=new T.CanvasTexture(plate);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const tag=new T.MeshStandardMaterial({map,roughness:.36,emissiveMap:map,emissive:0x888888});
  const plaque=new T.PlaneGeometry(.315,.167);
  place(plaque,tag,0,.413,1.929);
  place(plaque,tag,0,.456,-1.884).rotation.set(-.15,Math.PI,0,'YXZ');
  return car.runningLight;
}

export function thumbnails(renderer,scene,cars){
  const studio=new T.Scene(),lens=new T.OrthographicCamera(-2.87,2.87,1.34,-1.34,.1,30);
  studio.environment=scene.environment;
  studio.environmentIntensity=1.1;
  studio.add(new T.HemisphereLight(0xf4f7ff,0x848494,1.6));
  const key=new T.DirectionalLight(0xfff0de,2.4);key.position.set(6,7,3);studio.add(key);
  lens.position.set(8,2.7,5);lens.lookAt(0,.78,0);
  const canvas=renderer.domElement,old=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha();
  renderer.setClearColor(0,0);renderer.setSize(236,110,false);
  cars.forEach((car,i)=>{
    const img=document.querySelector('[data-person="'+i+'"] img');
    const g=car.group,pos=g.position.clone(),rot=g.rotation.clone();
    studio.add(g);g.position.set(0,0,0);g.rotation.set(0,0,0);car.label.visible=false;
    lens.zoom=i===3?1.46:1;lens.updateProjectionMatrix();
    renderer.render(studio,lens);
    img.src=canvas.toDataURL();img.alt='';
    g.position.copy(pos);g.rotation.copy(rot);scene.add(g);
  });
  renderer.setClearColor(old,alpha);renderer.setSize(innerWidth,innerHeight);
}

// A screen edge can be well outside a distance sphere yet still be in focus.
// Three's linear fog is defined by camera-space depth. Leave ample room for
// the body, suspension and the virtual eye below the plane of the wet road.
// This mask only spans the reflection and colour passes so it cannot change
// parking collisions, map markers, network visibility or vehicle selection.
export function parkedMask(){
  const masked=[];
  return {
    apply(cars,driver,rival,camera,far){
      const m=camera.matrixWorldInverse.elements;
      for(let i=0;i<cars.length;i++){
        const group=cars[i].group;
        if(!group.visible||i===driver||i===rival)continue;
        const {x,y,z}=group.position;
        const depth=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
        if(depth>far+14){
          masked.push(group);group.visible=false;
        }
      }
    },
    restore(){
      for(const group of masked)group.visible=true;
      masked.length=0;
    }
  };
}
