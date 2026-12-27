import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(id,context,next){
  if(id!=='three')return next(id,context);
  return {url:new URL('../dist/assets/three.module.js',import.meta.url).href,shortCircuit:true};
}});
const T=await import('three');
const {stream}=await import('../dist/offroad/landscape.js');
const {avenue}=await import('../dist/street-detail.js');
const {trailShadowChanged,syncLowPose}=await import('../dist/net/detail.js');
const {GLTFLoader}=await import('../dist/assets/GLTFLoader.js');

test('a remote branch of the trail does not invalidate local stationary shadows',()=>{
  const eye={x:512,z:890},rig={x:512,z:899,id:2,epoch:1,model:7,yaw:3};
  assert.equal(trailShadowChanged([rig],[{...rig}],eye),false);
  assert.equal(trailShadowChanged([rig],[{...rig,z:899.1}],eye),true);
  assert.equal(trailShadowChanged([rig],[{...rig,epoch:2,model:1}],eye),true);
  assert.equal(trailShadowChanged([rig],[],eye),true);
  assert.equal(trailShadowChanged([{...rig,x:390}],[{...rig,x:395}],eye),false);
});

test('the planar mirror copies wheel articulation without switching the main model',()=>{
  const rig=()=>({pivot:new T.Group(),spin:new T.Group()});
  const car={lowBody:new T.Group(),modelParts:[new T.Group()],wheels:[rig()],lowWheels:[rig()]};
  car.lowBody.visible=false;car.modelParts[0].rotation.x=.1;
  const {pivot,spin}=car.wheels[0];
  pivot.userData.restY=.3;pivot.position.y=.35;pivot.rotation.set(0,.15,-.1);spin.rotation.x=63;
  syncLowPose(car);
  assert(car.modelParts[0].visible&&!car.lowBody.visible);
  assert(car.modelParts[0].quaternion.equals(car.lowBody.quaternion));
  assert.equal(car.lowWheels[0].pivot.position.y,.35);
  assert.equal(car.lowWheels[0].pivot.rotation.z,-.1);
  assert.equal(car.lowWheels[0].spin.rotation.x,63);
});

// The same geometry, streaming and instance updates run without a GL context.
const noop=()=>{};
const ctx=new Proxy({createRadialGradient:()=>({addColorStop:noop}),createLinearGradient:()=>({addColorStop:noop})},{get:(target,key)=>target[key]??noop});
globalThis.document={createElement:()=>({getContext:()=>ctx})};

function grove(){
  const root=new T.Group();
  // One tree on the z=-80 m centreline, in the tile that changed LOD at z=0.
  const pine={x:16,y:2,z:-80,h:13,s:.76,r:.15};
  const ground={
    sample(x,z,out){return Object.assign(out,{y:2,road:0,edge:2,sand:0,bog:0,asphalt:0,d:6,rut:0});},
    obstacles(i,j){return i===0&&j===-3?[pine]:[];},
  };
  const load=stream(root,ground,{pine:new T.Texture(),stone:new T.Texture(),soil:new T.MeshStandardMaterial()});
  return z=>{
    load(16,z,true);
    const cards=[];
    root.traverse(o=>{
      if(!o.isInstancedMesh||o.geometry.type!=='PlaneGeometry')return;
      for(let i=0;i<o.count;i++){
        const m=new T.Matrix4();o.getMatrixAt(i,m);
        if(m.elements[12]===pine.x&&m.elements[14]===pine.z)cards.push({batch:o,matrix:m.elements});
      }
    });
    cards.terrain=root.children.find(c=>c.geometry?.getAttribute('tracks')&&c.geometry.attributes.position.getZ(0)===-96&&c.geometry.attributes.position.getX(0)===0);
    return cards;
  };
}

test('a 2 mm tile crossing leaves the same pine in the scene and in the lake',()=>{
  const move=grove(),a=move(.001),b=move(-.001);
  assert.ok(a.length>=2);
  assert.ok(a.terrain&&a.terrain===b.terrain,'ground under the same tree was tessellated again');
  assert.equal(a.length,b.length,'crown card count changed');
  for(const [i,card] of a.entries()){
    assert.deepEqual(card.matrix,b[i].matrix);
    assert.ok(card.batch===b[i].batch,'mature trees were rebuilt at the undergrowth boundary');
    assert.ok(card.batch.layers.isEnabled(5));
    assert.ok(card.batch.castShadow&&card.batch.receiveShadow);
  }
  assert.ok(move(.001)[0].batch===a[0].batch);
  assert.equal(move(400).length,0);
  assert.deepEqual(move(.001).map(c=>c.matrix),a.map(c=>c.matrix));
});

async function street(treePositions,{fog,aspect=1.4}={}){
  const campus={treePositions,group:new T.Group()};
  const original=GLTFLoader.prototype.loadAsync;
  // The actual frame compositor is checked in WebGL. Only placement matters here.
  GLTFLoader.prototype.loadAsync=async()=>({scene:new T.Mesh(new T.BoxGeometry(4,10,4))});
  const renderer=new Proxy({getClearColor:c=>c},{get:(t,k)=>t[k]??noop});
  let update;
  try{update=await avenue(campus,renderer,fog&&{fog});}
  finally{GLTFLoader.prototype.loadAsync=original;}
  const camera=new T.PerspectiveCamera(54,aspect,.1,800);
  return (z,yaw=0,pitch=0)=>{
    camera.position.set(0,3.4,z);camera.rotation.set(pitch,yaw,0,'YXZ');update(camera);
    const near=campus.group.getObjectByName('Клёны ближнего плана');
    const far=campus.group.getObjectByName('Дальние кроны');
    const weight=batch=>{
      for(let i=0;i<batch.count;i++){
        const m=new T.Matrix4();batch.getMatrixAt(i,m);
        if(m.elements[12]===0&&m.elements[14]===0)return batch.geometry.getAttribute('treeFade')?.getX(i)??1;
      }
      return 0;
    };
    return {near:weight(near),far:weight(far),count:near.count,stems:far.count,
      contacts:campus.group.getObjectByName('Тени у корней').count};
  };
}

test('a wide screen keeps trees before the fog plane and responds when the weather changes',async()=>{
  const fog={far:402},move=await street([[0,0]],{fog,aspect:2.7});
  for(let z=430;z<=492;z++){
    const tree=move(z,.7);
    assert.equal(tree.stems,1);assert.equal(tree.contacts,1);
  }
  assert.equal(move(480).stems,0);
  fog.far=540;
  assert.equal(move(480).stems,1);
});
test('a maple visible only in wet asphalt keeps its branches when viewed from above',async()=>{
  const move=await street([[0,0]]);
  const forward=move(89),down=move(89,0,-.565);
  assert.equal(forward.contacts,1);assert.equal(down.contacts,0);
  assert.equal(down.stems,1);
  assert.equal(forward.near,down.near);
  assert.equal(forward.far,down.far);
  assert.equal(move(89,0,-1).stems,0);
});
test('a single maple crossfades smoothly with complementary coverage',async()=>{
  const move=await street([[0,0]]);
  assert.ok(Math.abs(move(91.999).near-move(92.001).near)<.001,'hard switch at 92 m');
  assert.equal(move(10).near,1);
  assert.equal(move(120).near,0);
  let prev=1,mixed=0;
  for(let z=10;z<=120;z+=.25){
    const {near,far}=move(z);
    assert.ok(Math.abs(near+far-1)<1e-5,'missing or doubled silhouette at '+z);
    assert.ok(near<=prev&&prev-near<.04,'non-continuous fade at '+z);
    if(near>0&&near<1)mixed++;
    prev=near;
  }
  assert.ok(mixed>32);
});

test('panning across a dense grove cannot evict other visible maples',async()=>{
  const trees=[[0,0],...Array.from({length:18},(_,i)=>[-10-i*.1,27-i*.22])];
  const move=await street(trees);
  const a=move(45,.36),b=move(45,-.36);
  assert.equal(a.near,b.near,'turning the camera changed LOD');
  assert.equal(a.far,b.far);
});

test('adaptive terrain shares heights and normals across the bank and has no folded faces',async()=>{
  const {createGround}=await import('../dist/offroad/ground.js');
  const {patch}=await import('../dist/offroad/landscape.js');
  const g=createGround();
  function border(i,j,x){
    const geometry=patch(i,j,g,new T.MeshStandardMaterial()).geometry;
    const {position:p,normal:n}=geometry.attributes;
    const a=geometry.index.array,at=[];
    let area=0;
    for(let k=0;k<a.length;k+=3){
      const u=a[k],v=a[k+1],w=a[k+2];
      const twice=(p.getZ(v)-p.getZ(u))*(p.getX(w)-p.getX(u))-(p.getX(v)-p.getX(u))*(p.getZ(w)-p.getZ(u));
      assert.ok(twice>0);
      area+=twice*.5;
    }
    assert.ok(Math.abs(area-1024)<.001);
    for(let k=0;k<p.count;k++)if(p.getX(k)===x)at.push([p.getZ(k),p.getY(k),n.getX(k),n.getY(k),n.getZ(k)]);
    return at.sort((a,b)=>a[0]-b[0]);
  }
  for(const [i,j] of [[13,42],[17,28],[21,23]])assert.deepEqual(border(i-1,j,i*32),border(i,j,i*32));
});

test('Swift copies cannot add dynamic light sources when traffic or teammates enter the frustum',async()=>{
  const {lights}=await import('../dist/district.js');
  const {instance}=await import('../dist/net/fleet.js');
  const scene=new T.Scene(),group=new T.Group(),body=new T.Group(),label=new T.Group();
  scene.add(group);group.add(body,label);
  const swift={group,modelParts:[body],label,headlights:[],brakeLights:[],wheels:[]};
  const campus={lights:[[2,1,1]],group:new T.Group()};scene.add(campus.group);
  const weather=lights(scene,campus,swift);weather(true);
  const spots=()=>{const out=[];scene.traverseVisible(o=>{if(o.isSpotLight)out.push(o)});return out};
  const [headlamp]=spots();assert.equal(spots().length,1);assert(headlamp.intensity>0);
  const traffic=Array.from({length:5},()=>instance(swift));
  for(const copy of traffic)scene.add(copy.group);
  assert.equal(spots().length,1);
  group.visible=false;weather(false);
  assert.equal(spots().length,1);assert.equal(headlamp.intensity,0);
  group.position.set(13,.105,42);group.rotation.y=1.6;
  group.visible=true;weather(true);scene.updateMatrixWorld(true);
  const expected=group.localToWorld(new T.Vector3(0,.66,1.88));
  assert(headlamp.getWorldPosition(new T.Vector3()).distanceTo(expected)<.00001);
});

test('parked cars leave both render passes only behind opaque fog without changing gameplay visibility',async()=>{
  const {parkedMask}=await import('../dist/street-detail.js');
  const mask=parkedMask(),camera=new T.PerspectiveCamera(54,16/9,.05,1100);
  camera.position.set(1,2.4,1);camera.lookAt(0,2.4,1);camera.updateMatrixWorld();
  const cars=[-700,-700,-418,-410,-382,-540].map((x,i)=>{
    const group=new T.Group();
    group.position.set(x,.105,i===4?330:1);
    group.visible=i!==5;
    return {group};
  });
  const visibility=()=>cars.map(c=>c.group.visible);
  const old=visibility();
  for(let n=0;n<3;n++){
    mask.apply(cars,0,1,camera,402);
    assert.deepEqual(visibility(),[true,true,false,true,true,false]);
    mask.restore();assert.deepEqual(visibility(),old);
  }
  mask.apply(cars,0,1,camera,739);assert.deepEqual(visibility(),old);mask.restore();
  camera.lookAt(100,2.4,1);camera.updateMatrixWorld();
  mask.apply(cars,0,1,camera,402);assert.deepEqual(visibility(),old);mask.restore();
});

test('a trailing name fades from the rear glass, with visibility restored off-axis',async()=>{
  const {labelVisibility}=await import('../dist/net/fleet.js');
  const eye={x:3,z:-2.5},own={x:3,z:4};
  assert.equal(labelVisibility(eye,own,0,-3.5,4),0);
  assert.equal(labelVisibility(eye,own,0,3.5,10),1);
  assert.equal(labelVisibility(eye,own,3.5,-3.5,5),1);
  assert.equal(labelVisibility({x:9,z:4},own,0,-3.5,7),1);
  const partly=labelVisibility(eye,own,1.7,-3.5,4);
  assert(partly>0&&partly<1);
  assert.equal(labelVisibility(eye,own,0,35,42),0);
});

test('a silent terrain worker cannot reveal an instant stand, even across a generation change',t=>{
  const Worker=globalThis.Worker;
  let now=5000,stops=0;
  t.mock.method(performance,'now',()=>now+=.01);
  globalThis.Worker=class{postMessage(){} terminate(){stops++}};
  try{
    const root=new T.Group();
    const pine={x:164,y:2,z:16,h:13,s:.76,r:.15};
    const ground={
      sample(x,z,out){return Object.assign(out,{y:2,road:0,edge:2,sand:0,bog:0,asphalt:0,d:6,rut:0})},
      obstacles(i,j){return i===5&&j===0?[pine]:[]}
    };
    const load=stream(root,ground,{pine:new T.Texture(),stone:new T.Texture(),soil:new T.MeshStandardMaterial()});
    const trees=()=>{
      const list=[];
      root.traverseVisible(o=>{if(o.name==='forest.bark'||o.name==='forest.crowns')list.push(o)});
      return list;
    };
    load(31.99,16,true);
    assert(load.stats().worker&&load.stats().flying>0);assert.equal(trees().length,0);
    now=8200;load(32.01,16,false,10,0);
    const [trunk,crown]=trees().sort((a,b)=>a.count-b.count);
    assert.equal(trunk.count,1);assert.equal(crown.count,3);
    const stamp=trunk.instanceColor.getY(0);
    assert(stamp>8&&stamp<8.3,'new trunk should have a fade timestamp');
    for(let i=0;i<3;i++)assert.equal(crown.instanceColor.getY(i),stamp);
    assert(load.stats().nearestAdded>88);
    now=11400;load(64.01,16,false,10,0);
    assert(load.stats().worker);
    now=11600;load(65,16,false,10,0);
    assert.equal(stops,1);assert.equal(load.stats().timeouts,1);
    assert(!load.stats().worker&&!load.stats().flying);
    for(let i=0;i<24;i++)load(65+i,16,false,10,0);
    assert.equal(load.stats().previews,0);
    assert.equal(trees().length,2);
    assert(trees().includes(trunk)&&trees().includes(crown));
    assert.equal(trunk.instanceColor.getY(0),stamp);
    load.discard();
    assert.equal(trees().length,0);
  }finally{
    if(Worker===undefined)delete globalThis.Worker;else globalThis.Worker=Worker;
  }
});

test('parked paint and both LOD halves share one shader while two drivers have independent coverage',async()=>{
  const {tier,detailLevel,disposeLevels}=await import('../dist/net/detail.js');
  const paint=new T.MeshPhysicalMaterial(),g=new T.BoxGeometry(1,1,1);
  const marker={value:.76};
  paint.onBeforeCompile=shader=>{shader.uniforms.coat=marker};
  const camera=new T.PerspectiveCamera(53,16/9,.2,1000);
  const shader=material=>{
    const shader={uniforms:{},fragmentShader:'#include <clipping_planes_fragment>'};
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.coat,marker);
    assert.equal(shader.fragmentShader.match(/float cover=/g).length,1);
    return shader.uniforms;
  };
  function make(){
    const levels=[0,1,2].map(()=>{
      const body=new T.Mesh(g,paint);
      return tier([body],body,[]);
    });
    const car={size:4,modelParts:[levels[0].body],lowDetail:levels[2].body,wheels:[],levels};
    detailLevel(car,3,false,false,camera,0);
    detailLevel(car,12,false,false,camera,10);
    return car;
  }
  const a=make(),b=make();
  detailLevel(a,12,false,false,camera,62);
  detailLevel(b,12,false,false,camera,175);
  const from=a.levels[0].body.material,to=a.levels[1].body.material,other=b.levels[1].body.material;
  assert.equal(from.customProgramCacheKey(),paint.customProgramCacheKey());
  assert.equal(to.customProgramCacheKey(),paint.customProgramCacheKey());
  assert.equal(shader(paint).lodIn.value,-1);
  assert.equal(shader(from).lodIn.value,0);
  assert.equal(shader(to).lodIn.value,1);
  assert.equal(shader(from).lodAmount,shader(to).lodAmount);
  assert(shader(to).lodAmount.value<shader(other).lodAmount.value);
  detailLevel(a,12,false,false,camera,210);
  for(const l of a.levels)assert.equal(l.body.material,paint);
  assert.equal(shader(paint).lodIn.value,-1);
  assert(!a.transition&&b.transition);
  disposeLevels(b);disposeLevels(a);g.dispose();paint.dispose();
});


test('the real maple changes its index only after folding, without omitting any nonempty triangle',async()=>{
  const {readFileSync}=await import('node:fs');
  const {MeshoptDecoder}=await import('../dist/assets/meshopt_decoder.module.js');
  const bytes=readFileSync(new URL('../dist/assets/rain/acer.glb',import.meta.url));
  const parsed=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const campus={treePositions:[[0,0]],group:new T.Group()};
  const update=await avenue(campus,null,{fog:{far:425}},parsed);
  const mid=campus.group.getObjectByName('Дальние кроны');
  const far=campus.group.getObjectByName('Клёны у горизонта');
  const near=campus.group.getObjectByName('Клёны ближнего плана');
  assert(far&&mid&&near);
  assert.equal(near.customDepthMaterial,far.customDepthMaterial);
  assert.equal(near.material,mid.material);assert.equal(mid.material,far.material);
  assert.equal(near.geometry.index.count,19488*3);
  assert.equal(mid.geometry.index.count,3296*3);assert.equal(far.geometry.index.count,1200*3);
  for(const key of ['position','normal','color','_fold','_inset','_tint','_axis'])
    assert.equal(mid.geometry.getAttribute(key),far.geometry.getAttribute(key));
  const f=mid.geometry.getAttribute('_fold');
  const idx=mid.geometry.index.array,nz=far.geometry.index.array,ids=new Map();
  for(let i=0;i<f.count;i++){
    const xyz=[f.getX(i),f.getY(i),f.getZ(i)];
    const p=f.getW(i);
    if(ids.has(p))assert.deepEqual(ids.get(p),xyz);
    else ids.set(p,xyz);
    assert(Math.hypot(xyz[0]/2048,xyz[1]/2048-5,xyz[2]/2048)<6.4);
  }
  let kept=0;
  for(let i=0;i<idx.length;i+=3){
    const triangle=[idx[i],idx[i+1],idx[i+2]];
    if(new Set(triangle.map(v=>f.getW(v))).size!==3)continue;
    for(const v of triangle)assert.equal(nz[kept++],v);
  }
  assert.equal(kept,nz.length);
  const eye=new T.PerspectiveCamera(54,1.4,.1,800);
  function step(z){
    eye.position.set(0,5*.68-.098,z);
    update(eye);
    assert.equal(mid.count+far.count,1);
    const active=mid.count?mid:far;
    const mix=active.geometry.getAttribute('horizonBlend').getX(0);
    if(active===far)assert.equal(mix,1);
    return mix;
  }
  const weights=[];
  for(let z=103;z<=175;z+=.25)weights.push(step(z));
  assert.equal(weights[0],0);assert.equal(weights.at(-1),1);
  for(let i=1;i<weights.length;i++){
    assert(weights[i]>=weights[i-1]);
    assert(weights[i]-weights[i-1]<.0054);
  }
  for(let z=175;z>=103;z-=.25)assert.equal(step(z),weights.pop());
});

test('only maple instances inside the sun volume are submitted in the shadow pass',async()=>{
  const {readFileSync}=await import('node:fs');
  const {MeshoptDecoder}=await import('../dist/assets/meshopt_decoder.module.js');
  const bytes=readFileSync(new URL('../dist/assets/rain/acer.glb',import.meta.url));
  const parsed=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const campus={treePositions:[[0,0],[0,-110],[0,-71],[0,-268]],group:new T.Group()};
  const update=await avenue(campus,null,{fog:{far:400}},parsed);
  const mid=campus.group.getObjectByName('Дальние кроны');
  const far=campus.group.getObjectByName('Клёны у горизонта');
  const eye=new T.PerspectiveCamera(54,1.4,.1,800);
  eye.position.set(0,4,8);
  update(eye);
  assert.equal(mid.count,3);assert.equal(far.count,1);
  assert.equal(far.castShadow,false);
  mid.onBeforeShadow();assert.equal(mid.count,2);
  const pose=new T.Matrix4();mid.getMatrixAt(1,pose);
  assert.equal(pose.elements[14],-71);
  mid.onAfterShadow();assert.equal(mid.count,3);
  // A distant inspection camera can look back at the player's light.
  update(eye,false,new T.Vector3(0,4,-262));
  assert.equal(mid.castShadow,false);assert.equal(far.castShadow,true);
  far.onBeforeShadow();assert.equal(far.count,1);far.onAfterShadow();
  assert.equal(far.count,1);
  assert.equal(mid.count,3);
});


test('parked visitors reuse city geometry, stay inside their bays and restore the same poses after culling',async()=>{
  const {parkVisitors}=await import('../dist/parked-cars.js');
  const {readFileSync}=await import('node:fs');
  const {MeshoptDecoder}=await import('../dist/assets/meshopt_decoder.module.js');
  const cars=[];
  for(const [id,key] of [[6,'univ-gt'],[0,'swift-zc33s'],[4,'golf-gt']]){
    const bytes=readFileSync(new URL('../dist/assets/rain/'+key+'.glb',import.meta.url));
    const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    cars[id]={lowDetail:scene};
  }
  const bays=Array.from({length:160},(_,i)=>({position:[i*8,0],depth:5,yaw:0}));
  const campus=new T.Group(),obstacles=[],parking=parkVisitors(campus,bays,[],obstacles);
  assert.equal(parking.vehicles.length,obstacles.length);
  const known=JSON.stringify(obstacles),n=parking.vehicles.length;
  assert(n>=12);
  parking.install(cars);parking.install(cars);
  const batch=campus.children.filter(m=>m.name==='Гостевые машины');
  assert.equal(batch.length,6);
  const light=parking.vehicles[0].group.position.clone(),clip={intersectsSphere:()=>false};
  parking.cull(()=>true,light,clip,false);
  const poses=batch.map(m=>Array.from(m.instanceMatrix.array));
  assert.equal(batch.reduce((s,m)=>s+m.count,0),n*2);
  for(const mesh of batch){
    const geometry=mesh.geometry;
    geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox;
    assert(min.x>=-.9801&&max.x<=.9801&&min.y>=-.008&&max.y<2);
    assert(min.z>=-2.2201&&max.z<=2.2201);
    const count=mesh.count;
    mesh.onBeforeShadow();assert(mesh.count<=count);
    mesh.onAfterShadow();assert.equal(mesh.count,count);
  }
  parking.cull(()=>false,light,clip,true);
  assert(batch.every(m=>!m.count&&!m.visible));assert.equal(JSON.stringify(obstacles),known);
  parking.cull(()=>true,light,clip,true);
  assert.deepEqual(batch.map(m=>Array.from(m.instanceMatrix.array)),poses);
  assert.equal(batch.reduce((s,m)=>s+m.count,0),n*2);
});

function mirrorHarness(){
  const scene=new T.Scene(),eye=new T.PerspectiveCamera(),background={},events=[];
  const flags={autoUpdate:true,needsUpdate:true};
  let bound=background,failure;
  const call=(kind,s,m)=>{
    assert.equal(s,scene);
    assert.notEqual(m,eye);
    assert(bound.isWebGLRenderTarget);
    assert.equal(bound.texture.type,T.HalfFloatType);
    assert.deepEqual(flags,{autoUpdate:false,needsUpdate:false});
    events.push(kind);
    if(failure===kind)throw new Error('test '+kind);
  };
  const renderer={
    getRenderTarget:()=>bound,setRenderTarget:t=>{bound=t},
    shadowMap:flags,info:{render:{triangles:1234}},
    compile:(s,m)=>call('compile',s,m),render:(s,m)=>call('render',s,m)
  };
  return {scene,eye,renderer,events,fail:k=>{failure=k},restored(){
    assert.equal(bound,background);assert.deepEqual(flags,{autoUpdate:true,needsUpdate:true});
  }};
}
test('wet pavement queues its own shaders exactly once on the first visible reflection',async()=>{
  const {rainMirror}=await import('../dist/rain.js');
  const h=mirrorHarness(),weather={dusk:{value:0}};
  let lookups=0;
  h.renderer.info.programs=[{}, {getUniforms(){lookups++;assert.equal(h.events.at(-1),'render')}}];
  const reflect=rainMirror(h.renderer,h.scene,h.eye,[],weather);
  h.eye.position.y=25;
  assert.equal(reflect(true,true),0);
  h.eye.position.y=2;
  assert.equal(reflect(false,true),0);assert.deepEqual(h.events,[]);assert.equal(lookups,0);
  assert.equal(reflect(true,false),1234);h.restored();
  assert.equal(reflect(true,false),0);
  assert.equal(reflect(true,true),1234);
  h.eye.position.x=5;
  assert.equal(reflect(true,false),1234);
  weather.dusk.value=1;
  assert.equal(reflect(true,false),1234);
  assert.deepEqual(h.events,['compile','render','render','render','render']);assert.equal(lookups,1);
  h.restored();
});
test('failed mirror preparation or draw restores the camera target and retries the same view',async()=>{
  const {rainMirror}=await import('../dist/rain.js');
  const h=mirrorHarness();
  const reflect=rainMirror(h.renderer,h.scene,h.eye,[],{dusk:{value:1}});
  for(const kind of ['compile','render']){
    h.fail(kind);
    assert.throws(()=>reflect(true,false),new RegExp('test '+kind));h.restored();
  }
  h.fail(null);
  assert.equal(reflect(true,false),1234);
  assert.deepEqual(h.events,['compile','compile','render','render']);
  h.restored();
});
