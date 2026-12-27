import {detailLevel} from './net/detail.js';
import * as THREE from 'three';
import {instance,pose} from './net/fleet.js?v=slide3';
import {addCarLabel} from './car-labels.js?v=poly1';
import {playback} from './net/replay.js';

export function challenge(row,{path,splits}){
  const bytes=Uint8Array.from(atob(path),c=>c.charCodeAt(0));
  return {...row,splits,read:playback(bytes,row.ticks,row.model)};
}

export function ghostCar(scene,camera,source,target){
  const car=instance(source);
  car.ghost=true;car.requestLevel=null;
  const fade={value:0};
  const shell=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{fade},
    vertexShader:`
      varying vec3 vNormalView;
      varying vec3 vEye;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vEye=-mv.xyz;
        vNormalView=normalMatrix*normal;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec3 vNormalView;
      varying vec3 vEye;
      uniform float fade;
      void main(){
        vec3 n=normalize(vNormalView);
        float rim=pow(1.-clamp(abs(dot(n,normalize(vEye))),0.,1.),2.);
        float scan=.5+.5*cos(gl_FragCoord.y*1.57);
        vec3 paint=mix(vec3(.015,.35,.83),vec3(.32,1.,1.),rim+.19*max(0.,n.y));
        gl_FragColor=vec4(paint,fade*(.22+.55*rim+.075*scan));
        #include <colorspace_fragment>
      }`
  });
  const lamp=new THREE.MeshBasicMaterial({color:0xff5078,transparent:true,depthWrite:false});
  car.group.traverse(o=>{
    if(!o.isMesh)return;
    o.material=car.brakeLights.includes(o.material)?lamp:shell;
    o.castShadow=o.receiveShadow=false;
    o.layers.set(3);
  });
  // Only the shared GLB geometry survives this clone. Do not edit the garage materials.
  for(const light of car.brakeLights)light.dispose();
  for(const light of car.headlights)light.dispose();
  car.brakeLights=[];car.headlights=[];
  car.group.visible=false;
  addCarLabel(car,target.name,'#54eaff');
  car.label.position.y=source.label.position.y+.12;
  car.label.layers.set(3);
  camera.layers.enable(3);
  scene.add(car.group);
  function update(ticks,own,dt){
    const s=target.read(ticks);
    pose(car,s,dt,true);
    const p=car.group.position;
    const distance=camera.position.distanceTo(p);
    // Fade while overlapping the player's model or crossing the chase camera.
    fade.value=THREE.MathUtils.smoothstep(Math.hypot(s.x-own.x,s.z-own.z),.65,3.8)*
      THREE.MathUtils.smoothstep(distance,3,6)*(1-THREE.MathUtils.smoothstep(ticks,target.ticks,target.ticks+90));
    car.group.visible=fade.value>.01&&distance<110;
    lamp.opacity=(s.brake>.07?.96:.32)*fade.value;
    detailLevel(car,distance,false,true,camera);
    const w=Math.min(5,distance*.15);
    car.label.visible=distance<48;
    car.label.scale.set(w,w*.28125,1);
    car.label.material.opacity=fade.value;
    return s;
  }
  function dispose(){
    scene.remove(car.group);
    shell.dispose();lamp.dispose();
    car.label.material.map.dispose();car.label.material.dispose();
  }
  return {update,dispose};
}
