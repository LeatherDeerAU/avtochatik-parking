import * as T from 'three';
import {generateTraffic,trafficTimeline,trafficContact,vehicleAt,routes} from './flow.js';
import {instance,pose} from '../net/fleet.js';
import {detailLevel} from '../net/detail.js';
import {carDescriptions} from '../vehicles.js';
import {contactShadows} from '../parking-surfaces.js?v=race3';

export function cityTraffic(parent,models,camera){
  const sim=generateTraffic(),network=trafficTimeline(),pool=new Map();
  const slots=Array.from({length:12},()=>({group:{visible:false,position:new T.Vector3(),rotation:{y:0}},length:1,halfWidth:1}));
  const shadow=contactShadows(parent,slots);
  const clip=new T.Frustum(),vp=new T.Matrix4(),bounds=new T.Sphere(new T.Vector3(),3.2);
  const before=new Float64Array(slots.length).fill(NaN);
  let frame={cars:[],time:0},elapsed=0,mode='off',allocations=0;
  function reset(){
    network.clear();sim.reset();before.fill(NaN);elapsed=0;mode='off';
    frame={cars:[],time:0};
    for(const [id,car] of pool){car.group.visible=false;shadow(id)}
  }
  function update(player,dt,session,enabled,evening){
    const type=!enabled?'off':session?'net':'solo';
    let dirty=mode!==type;
    if(type==='off'){
      if(mode!==type)reset();
      return dirty;
    }
    if(type==='net'){
      if(mode==='solo')sim.reset();
      frame=network.sample(session.client?.timeline.cursor);
    }else{
      elapsed+=dt;
      while(elapsed>=1/30){
        for(const c of sim.cars)before[c.id]=c.d;
        sim.step([player],1/30);elapsed-=1/30;
      }
      // The collision test, stop lamps and wheels share the interpolated
      // lane position. No alternating still and moving frames at 60/120 Hz.
      const a=elapsed*30;
      frame={time:Math.max(0,sim.time+(a-1)/30),cars:sim.cars.map(c=>{
        const d=before[c.id];
        if(!Number.isFinite(d)||d===c.d)return c;
        const L=routes[c.id%2].total;
        const pos=(d+a*((c.d-d+L)%L))%L;
        return vehicleAt(c.id,pos,c.speed,c.brake);
      })};
    }
    mode=type;
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    clip.setFromProjectionMatrix(vp);
    const visible=new Set();
    let made=false;
    for(const s of frame.cars){
      const id=s.id,d=Math.hypot(s.x-camera.position.x,s.z-camera.position.z);
      if(d>284)continue;
      bounds.center.set(s.x,1,s.z);
      if(d>35&&!clip.intersectsSphere(bounds))continue;
      let car=pool.get(id);
      // The garage already owns the immutable meshes. Pool each traffic rig
      // at most once and spread allocations over separate render frames.
      if(!car){
        if(made&&d>45)continue;
        car=instance(models[s.model]);allocations++;made=true;
        car.group.name='Поток · '+id;
        slots[id]={...carDescriptions[s.model],group:car.group};
        parent.add(car.group);pool.set(id,car);
        car.group.visible=false;
      }
      visible.add(id);
      if(!car.group.visible||car.d!==s.d||car.brake!==s.brake)dirty=true;
      car.group.visible=true;
      const L=routes[id%2].total;
      const delta=car.d==null?0:(s.d-car.d+1.5*L)%L-.5*L;
      car.travel=(car.travel||0)+(Math.abs(delta)<4?delta:0);
      car.d=s.d;car.brake=s.brake;
      pose(car,{...s,spins:car.wheels.map(w=>car.travel/(w.radius||.319)),ax:s.brake?-2.3:0,ay:Math.tan(s.steering)*s.speed*s.speed/2.6},dt,evening);
      for(const light of car.headlights)light.emissiveIntensity=evening?2:.72;
      if(detailLevel(car,d,false,false,camera))dirty=true;
      shadow(id);
    }
    for(const [id,car] of pool)if(car.group.visible&&!visible.has(id)){
      car.group.visible=false;shadow(id);dirty=true;
    }
    return dirty;
  }
  return {update,reset,receive:packet=>network.push(packet),lost:()=>network.clear(),
    get time(){return frame.time},get cars(){return frame.cars},get mode(){return mode},
    stats:()=>({mode,allocations,visible:slots.filter(a=>a.group.visible).length,active:frame.cars.length,time:frame.time}),
    blocked:(p,r)=>trafficContact(frame.cars,p,r)};
}
