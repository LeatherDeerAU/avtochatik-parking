import {detailLevel} from './detail.js';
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
  const original=[], nodes=new Map();
  source.group.traverse(o=>original.push(o));
  const group=source.group.clone(true);
  const lamps=new Map(source.brakeLights.map(m=>[m,m.clone()]));
  let i=0;
  group.traverse(o=>{
    nodes.set(original[i++],o);
    if(lamps.has(o.material))o.material=lamps.get(o.material);
  });
  // Three decomposes quaternions on clone. For yaw outside ±π/2 that
  // introduces π rotations on X and Z, so start with a clean Euler basis.
  group.rotation.set(0,0,0);
  group.visible=true;
  nodes.get(source.label).visible=false;
  const high=source.modelParts?.map(p=>nodes.get(p));
  const low=nodes.get(source.lowDetail);
  const lowWheels=source.lowWheels?.map(w=>({spin:nodes.get(w.spin),pivot:nodes.get(w.pivot)}));
  const steering=nodes.get(source.steeringPivot);
  return {group,modelParts:high,lowDetail:low,lowWheels,lowBody:nodes.get(source.lowBody),steeringPivot:steering,brakeLights:[...lamps.values()],
    wheels:source.wheels.map(w=>({front:w.front,spin:nodes.get(w.spin),pivot:nodes.get(w.pivot)}))};
}

export function pose(car,s,dt,evening){
  const p=profiles[carDescriptions[s.model].profile];
  car.group.position.set(s.x,.105,s.z);
  car.group.rotation.y=s.yaw;
  const damp=THREE.MathUtils.damp;
  if(car.steeringPivot){
    car.steeringPivot.rotation.y=THREE.MathUtils.clamp(s.steering,-.55,.55);
    car.group.rotation.z=damp(car.group.rotation.z,-Math.atan(s.ay/9.81)*.72,8,dt);
  }else{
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

export function remoteFleet(scene,cars,camera){
  const carsById=new Map();
  const slots=Array.from({length:MAX_PLAYERS-1},()=>{
    const group=new THREE.Group();
    group.visible=false;
    return {group,length:0,halfWidth:0};
  });
  const shadow=contactShadows(scene,slots);
  function update(others,dt,evening,names,photo,titles,own,racing=false){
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
      for(const light of car.brakeLights)light.dispose();
      carsById.delete(id);
    }
    for(const s of others){
      let car=carsById.get(s.id);
      if(!car){
        car=instance(cars[s.model]);
        car.model=s.model;
        car.slot=slots.findIndex(v=>!v.occupied);
        slots[car.slot]={...carDescriptions[s.model],group:car.group,occupied:true};
        carsById.set(s.id,car);
        scene.add(car.group);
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
      if(car.label){
        const dist=camera.position.distanceTo(car.group.position);
        const w=Math.min(3.2,dist*.19);
        car.label.scale.set(w,w*(title?.40625:.28125),1);
        car.label.visible=!!name&&!photo&&dist<42;
      }
      const near=Math.hypot(dx,dz)<32;
      detailLevel(car,camera.position.distanceTo(car.group.position),near,true);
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
