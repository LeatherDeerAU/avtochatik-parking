// The thresholds describe projected length in CSS pixels. Hysteresis is
// independent of frame rate. A head-on view never drops a level on yaw alone.
const thresholds=[475,149,43];
export function screenLevel(px,previous){
  let i=previous??0;
  const hysteresis=previous===undefined?0:.095;
  while(i<3&&px<thresholds[i]*(1-hysteresis))i++;
  while(i>0&&px>thresholds[i-1]*(1+hysteresis))i--;
  return i;
}
export function tier(roots,body,wheels){
  const meshes=[];
  for(const root of roots)root.traverse(o=>{if(o.isMesh)meshes.push(o)});
  for(const mesh of meshes)prepareCoverage(mesh.material);
  return {roots,body,wheels,meshes};
}
function syncPose(car,body,wheels){
  const shell=car.modelParts[0];
  body.quaternion.copy(shell.quaternion);
  if(body.position)body.position.copy(shell.position);
  for(let i=0;i<car.wheels.length;i++){
    const from=car.wheels[i],to=wheels[i];
    to.pivot.rotation.y=from.pivot.rotation.y;
    if(from.pivot.userData?.restY!==undefined){
      to.pivot.rotation.z=from.pivot.rotation.z;
      to.pivot.position.copy(from.pivot.position);
    }
    if(from.pivot.scale)to.pivot.scale.copy(from.pivot.scale);
    to.spin.rotation.x=from.spin.rotation.x;
  }
}
export function syncLowPose(car){syncPose(car,car.lowBody,car.lowWheels)}
// The depth-writing halves use complementary coverage, never blended shells.
// Glass, running lights and shadows switch once halfway through. Per-car
// uniforms avoid interference between instances sharing the same geometry.
const originals=new WeakMap();
export const unfaded=mesh=>originals.get(mesh)?.material||mesh.material;
export function straightCopy(src,dst){
  const prior=originals.get(src);
  if(!prior)return;
  dst.material=prior.material;dst.visible=prior.visible;dst.castShadow=prior.shadow;
}
// The first zoom used to link a second set of car programs, delaying the
// very first accelerator input. The same program can draw an opaque car
// and both transition halves. A negative slot keeps normal paint intact.
const coverage=Symbol('screen coverage'),steady={amount:{value:0},slot:{value:-1}};
export function prepareCoverage(base){
  if(base[coverage]||base.transparent||base.isShaderMaterial||Array.isArray(base))return;
  const before=base.onBeforeCompile,key=base.customProgramCacheKey();
  base[coverage]=steady;
  base.customProgramCacheKey=()=>key+'-screen-lod';
  base.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer);
    const {amount,slot}=this[coverage];
    shader.uniforms.lodAmount=amount;
    shader.uniforms.lodIn=slot;
    shader.fragmentShader='uniform float lodAmount,lodIn;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      if(lodIn>=0.){
        float cover=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
        if((cover<lodAmount)!=(lodIn>.5))discard;
      }
    `);
  };
}
function variant(car,base,incoming){
  const slot=incoming?1:0;
  const registry=car.variants??=[new Map(),new Map()];
  const cache=registry[slot];
  if(cache.has(base))return cache.get(base);
  prepareCoverage(base);
  const copy=base.clone();
  copy[coverage]={amount:car.mix??={value:0},slot:{value:slot}};
  copy.customProgramCacheKey=base.customProgramCacheKey;
  copy.onBeforeCompile=base.onBeforeCompile;
  cache.set(base,copy);
  return copy;
}
function fade(car,level,incoming,dominant){
  for(const o of level.meshes){
    if(!originals.has(o)){
      const m=o.material;
      const single=m.transparent||m.isShaderMaterial||car.brakeLights?.includes(m)||car.headlights?.includes(m);
      originals.set(o,{material:m,visible:o.visible,shadow:o.castShadow,single});
      if(!single)o.material=variant(car,m,incoming);
    }
    const prior=originals.get(o);
    o.visible=prior.visible&&(!prior.single||dominant);
    o.castShadow=prior.shadow&&dominant;
  }
}
function restore(level){
  for(const mesh of level.meshes){
    const previous=originals.get(mesh);
    if(!previous)continue;
    mesh.material=previous.material;mesh.visible=previous.visible;mesh.castShadow=previous.shadow;
    originals.delete(mesh);
  }
}
export function showTier(car,i){
  for(const [key,level] of car.levels.entries())if(level){
    if(car.transition)restore(level);
    for(const root of level.roots)root.visible=key===i;
  }
  car.transition=null;car.detail=i;
}
export function resetTransition(car){
  if(car.transition)showTier(car,car.transition.to);
}
export function disposeLevels(car){
  resetTransition(car);
  car.retired=true;
  for(const map of car.variants||[])for(const m of map.values())m.dispose();
}
export function detailLevel(car,distance,near,active,camera,now=performance.now()){
  const low=car.lowDetail;
  if(!low)return;
  if(!car.levels||!camera){
    const far=!near&&distance>(active?(low.visible?44:54):(low.visible?19:24));
    low.visible=far;
    for(const part of car.modelParts)part.visible=!far;
    if(far)syncLowPose(car);
    return;
  }
  const pixels=car.size*camera.projectionMatrix.elements[5]*(globalThis.innerHeight||720)/Math.max(.05,distance*2);
  const desired=screenLevel(pixels,car.desired);
  car.desired=desired;
  if(!car.levels[desired]&&!car.retired)car.requestLevel?.(desired);
  const level=car.levels[desired]?desired:desired===1?0:2;
  const last=car.detail;
  if(last===undefined)showTier(car,level);
  else if(!car.transition&&level!==last){
    if(car.ghost||Math.abs(last-level)>1)showTier(car,level);
    else car.transition={from:last,to:level,start:now};
  }
  const shift=car.transition;
  if(shift){
    const t=Math.min(1,Math.max(0,(now-shift.start)/185));
    if(t===1)showTier(car,shift.to);
    else{
      (car.mix??={value:0}).value=t*t*(3-2*t);
      for(const i of [shift.from,shift.to]){
        const v=car.levels[i];
        for(const root of v.roots)root.visible=true;
        fade(car,v,i===shift.to,(i===shift.to)===(t>=.5));
        if(i)syncPose(car,v.body,v.wheels);
      }
    }
  }
  if(!car.transition&&car.detail){
    const v=car.levels[car.detail];syncPose(car,v.body,v.wheels);
  }
  return !!shift||last!==car.detail;
}

// The 66 m directional shadow camera follows the truck. A remote driver
// can enter/leave its frustum or change vehicle even while we are parked.
export function trailShadowChanged(prev,next,eye){
  if(prev.length!==next.length)return true;
  for(let i=0;i<next.length;i++){
    const a=prev[i],b=next[i];
    if(a.id!==b.id||a.epoch!==b.epoch||a.model!==b.model)return true;
    if((b.x-eye.x)**2+(b.z-eye.z)**2>76**2&&(a.x-eye.x)**2+(a.z-eye.z)**2>76**2)continue;
    if(a.x!==b.x||a.z!==b.z||a.yaw!==b.yaw||a.steering!==b.steering||
      a.ax!==b.ax||a.ay!==b.ay||!!a.rope!==!!b.rope)return true;
  }
  return false;
}
