import {detailLevel,tier,straightCopy,disposeLevels} from './detail.js';
import {titleName} from './titles.js';
import * as THREE from 'three';
import {contactShadows} from '../parking-surfaces.js?v=race3';
import {carDescriptions} from '../vehicles.js?v=drive1';
import {profiles,wheelAngle} from '../handling.js';
import {addCarLabel} from '../car-labels.js?v=poly1';
import {MAX_PLAYERS} from './protocol.js';
import {parkedContact} from '../parked-contact.js';

// Keep immutable GLB buffers shared, but never share animated pivots or stops.
export function instance(source){
  const lamps=new Map([...source.brakeLights,...(source.headlights||[])].map(m=>[m,m.clone()]));
  function subtree(root){
    const original=[], nodes=new Map();
    root.traverse(o=>original.push(o));
    const group=root.clone(true);
    let i=0;
    group.traverse(o=>{
      const ref=original[i++];
      nodes.set(ref,o);straightCopy(ref,o);
      // The local close-up suspension lives outside the cloned hierarchy.
      if(ref.userData.suspension)o.visible=true;
      if(lamps.has(o.material))o.material=lamps.get(o.material);
    });
    return {nodes,group};
  }
  const {group,nodes}=subtree(source.group);
  const rig=(wheels,refs)=>wheels?.map(w=>({front:w.front,corner:w.corner,radius:w.radius,spin:refs.get(w.spin),pivot:refs.get(w.pivot)}));
  // Three decomposes quaternions on clone. For yaw outside ±π/2 that
  // introduces π rotations on X and Z, so start with a clean Euler basis.
  group.rotation.set(0,0,0);group.visible=true;
  nodes.get(source.label).visible=false;
  const car={group,optic:nodes.get(source.optic),modelParts:source.modelParts?.map(p=>nodes.get(p)),
    lowDetail:nodes.get(source.lowDetail),lowWheels:rig(source.lowWheels,nodes),lowBody:nodes.get(source.lowBody),
    steeringPivot:nodes.get(source.steeringPivot),brakeLights:source.brakeLights.map(m=>lamps.get(m)),
    headlights:source.headlights?.map(m=>lamps.get(m))||[],wheels:rig(source.wheels,nodes),
    size:source.size,assetName:source.assetName};
  if(!source.levels)return car;
  const copy=(level,refs)=>tier(level.roots.map(p=>refs.get(p)),refs.get(level.body),rig(level.wheels,refs));
  car.levels=source.levels.map(l=>copy(l,nodes));
  const pending=new Set();
  car.requestLevel=i=>{
    if(pending.has(i)||car.retired)return;
    const job=source.requestLevel(i);
    if(!job)return;
    pending.add(i);
    job.then(l=>{
      if(!l||car.retired||car.ghost||car.levels[i])return;
      const branch=subtree(l.roots[0]);
      branch.group.visible=false;
      const next=copy(l,branch.nodes);
      // A late clone may originate from a dirty local car.
      car.group.add(branch.group);car.levels[i]=next;
      car.onLevel?.(next);
    }).finally(()=>pending.delete(i));
  };
  return car;
}

export function pose(car,s,dt,evening){
  const p=profiles[carDescriptions[s.model].profile];
  if(car.optic)car.optic.visible=evening;
  car.group.position.set(s.x,.105,s.z);
  car.group.rotation.y=s.yaw;
  const damp=THREE.MathUtils.damp;
  if(car.steeringPivot){
    car.steeringPivot.rotation.y=THREE.MathUtils.clamp(s.steering,-.55,.55);
    car.group.rotation.z=damp(car.group.rotation.z,-Math.atan(s.ay/9.81)*.72,8,dt);
  }else if(s.epoch===undefined){
    const body=car.modelParts[0].rotation;
    body.x=damp(body.x,-s.ax*p.height*.007,8,dt);
    body.z=damp(body.z,s.ay*p.height*.012,7,dt);
  }
  car.wheels.forEach((w,i)=>{
    w.spin.rotation.x=s.spins[i];
    if(w.front&&!car.steeringPivot)w.pivot.rotation.y=wheelAngle(s.steering,p.base,w.pivot.position.x);
  });
  for(const light of car.brakeLights)light.emissiveIntensity=s.brake>.07||s.handbrake>.15?2:evening?.56:.15;
}

// A following driver's tag must not cover our rear glass. Project onto
// the horizontal sight line, including an orbit viewed from the side.
export function labelVisibility(eye,own,dx,dz,dist){
  const x=eye.x-own.x,z=eye.z-own.z,length=Math.hypot(x,z);
  const smooth=THREE.MathUtils.smoothstep;
  const fade=1-smooth(dist,37,42);
  if(length<.1||!fade)return fade;
  const along=(x*dx+z*dz)/length,across=Math.abs(x*dz-z*dx)/length;
  return fade*(1-smooth(along,.8,2.1)*(1-smooth(along,length,length+2))*(1-smooth(across,1.25,2.3)));
}

export function remoteFleet(scene,cars,camera,offroad=()=>false){
  const carsById=new Map();
  const slots=Array.from({length:MAX_PLAYERS-1},()=>{
    const group=new THREE.Group();
    group.visible=false;
    return {group,length:0,halfWidth:0};
  });
  const shadow=contactShadows(scene,slots,offroad);
  function update(others,dt,evening,names,photo,titles,own,racing=false,trail=null){
    // Layer 3 is visible to the driver, never to the wet road's mirror.
    camera.layers.enable(3);
    for(const [id,car] of carsById){
      if(others.some(s=>s.id===id&&s.model===car.model))continue;
      car.group.visible=false;
      slots[car.slot].occupied=false;
      shadow(car.slot);
      scene.remove(car.group);
      if(car.label){
        car.label.material.map.dispose();
        car.label.material.dispose();
      }
      disposeLevels(car);
      car.suspension?.dispose();
      for(const light of car.headlights)light.dispose();
      for(const light of car.brakeLights)light.dispose();
      carsById.delete(id);
    }
    for(const s of others){
      let car=carsById.get(s.id);
      if(!car){
        car=instance(cars[s.model]);
        car.model=s.model;
        if(trail)car.suspension=trail.remoteRig(car,s.model);
        car.slot=slots.findIndex(v=>!v.occupied);
        slots[car.slot]={...carDescriptions[s.model],group:car.group,occupied:true};
        carsById.set(s.id,car);
        scene.add(car.group);
      }
      // Outside the stream and beyond the solid fog, only the map marker
      // is visible. Retain the rig for a cheap return to the view.
      if(trail){
        car.group.visible=Math.hypot(s.x-camera.position.x,s.z-camera.position.z)<207;
        if(!car.group.visible)continue;
      }
      const name=names.get(s.id);
      const title=titleName(titles?.[s.id]);
      if(name&&(!car.label||car.title!==title||car.driver!==name)){
        if(car.label){
          car.label.removeFromParent();
          car.label.material.map.dispose();
          car.label.material.dispose();
        }
        car.driver=name;car.title=title;
        addCarLabel(car,name,carDescriptions[s.model].color,title);
        car.label.position.y=cars[s.model].label.position.y+(title?.35:.1);
        car.label.layers.set(3);
      }
      const dx=s.x-own.x,dz=s.z-own.z;
      // The remote timeline trails our predicted position. Keep the two
      // visible bumpers apart until the authoritative impulse catches up.
      // Never write this presentation offset into the timeline or controls.
      const hit=!racing&&dx*dx+dz*dz<36&&parkedContact(s,s.yaw,carDescriptions[s.model].profile,
        own,own.yaw,carDescriptions[own.model].profile);
      pose(car,hit?{...s,x:s.x+hit.x*hit.depth,z:s.z+hit.z*hit.depth}:s,dt,evening);
      if(car.suspension)car.suspension.pose(s,dt);
      if(car.label){
        const dist=camera.position.distanceTo(car.group.position);
        const w=Math.min(3.2,dist*.19);
        car.label.scale.set(w,w*(title?.40625:.28125),1);
        const opacity=labelVisibility(camera.position,own,dx,dz,dist);
        car.label.material.opacity=opacity;
        car.label.visible=!!name&&!photo&&opacity>.001;
      }
      const near=Math.hypot(dx,dz)<32;
      detailLevel(car,camera.position.distanceTo(car.group.position),near,true,camera);
      // Same starting line for everyone. Suppress overlapping geometry and
      // its shadow, while keeping the rival on the radar and in the standings.
      if(racing){
        const ahead=dx*Math.sin(own.yaw)+dz*Math.cos(own.yaw);
        const across=dx*Math.cos(own.yaw)-dz*Math.sin(own.yaw);
        car.group.visible=!(Math.abs(across)<2.05&&ahead<4.2&&ahead>-8);
      }
      shadow(car.slot);
    }
  }
  return update;
}
