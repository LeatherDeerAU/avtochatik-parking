import {rigWheels} from './fleet-cars.js?v=meet1';
import {detailLevel} from './net/detail.js';
import * as T from 'three';
import {GLTFLoader} from './assets/GLTFLoader.js';
import {MeshoptDecoder} from './assets/meshopt_decoder.module.js';

const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function vehicleLevels(cars){
  const models=[];
  await Promise.all(cars.map(async(car,i)=>{
    const name=car.assetName;
    if(!name)return;
    const {scene}=await loader.loadAsync('./assets/rain/'+name+'.glb');
    const surfaces=new Map();
    car.group.traverse(o=>{
      if(o.isMesh && o.material.name)surfaces.set(o.material.name,o.material);
    });
    const parts=[],calipers=[];
    scene.traverse(o=>{
      if(o.userData.wheel)parts.push(o);
      if(o.userData.caliperFor)calipers.push(o);
      if(!o.isMesh)return;
      const source=surfaces.get(o.material.name);
      if(!source)throw new Error('Missing finish '+o.material.name+' for '+name);
      o.material=source;
      o.castShadow=!o.material.transparent;
      o.receiveShadow=true;
      if(o.material.transparent)o.material.depthWrite=false;
    });
    const low=car.lowDetail=new T.Group();
    low.add(scene);
    const rig=rigWheels(low,scene,parts,calipers);
    car.lowWheels=car.wheels.map(w=>rig.find(v=>v.corner===w.corner));
    car.lowBody=scene;
    low.visible=false;
    car.group.add(low);
    models.push({i,car});
  }));
  return (camera,driver,rival)=>{
    for(const {car,i} of models){
      if(!car.group.visible)continue;
      detailLevel(car,camera.position.distanceTo(car.group.position),i===driver,i===rival);
    }
  };
}

// Capture the actual Blender tree once in linear colour for distant groves.
// Crossed cards preserve the silhouette at oblique viewing angles.
function mapleCards(renderer,tree) {
  const stage=new T.Scene(),lens=new T.OrthographicCamera(-4,4,11,0,.1,30);
  lens.position.z=12;
  const target=new T.WebGLRenderTarget(384,528,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const subject=new T.Mesh(tree.geometry,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}));
  subject.applyMatrix4(tree.matrixWorld);
  const sun=new T.DirectionalLight(0xffefd9,1.18);
  sun.position.set(-4,7,4);
  stage.add(subject,sun,new T.HemisphereLight(0xe4edff,0x776451,1.28));
  const previous=renderer.getRenderTarget(),alpha=renderer.getClearAlpha(),color=renderer.getClearColor(new T.Color());
  renderer.setClearColor(0,0);
  renderer.setRenderTarget(target);
  renderer.render(stage,lens);
  renderer.setRenderTarget(previous);
  renderer.setClearColor(color,alpha);
  subject.material.dispose();
  const material=new T.MeshBasicMaterial({map:target.texture,side:T.DoubleSide,alphaTest:.32});
  return material;
}

export async function avenue(campus,renderer){
  const {scene}=await loader.loadAsync('./assets/rain/acer.glb');
  let tree;scene.traverse(o=>{if(o.isMesh)tree=o;});
  tree.updateWorldMatrix(true,false);
  const bark=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.89});
  const palettes=['#e59b37','#bda844','#ce501f','#ec842f','#809346'];
  const sprites=mapleCards(renderer,tree);
  const treePlane=new T.PlaneGeometry(8,11).translate(0,5.5,0);
  const distant=new T.InstancedMesh(treePlane,sprites,campus.treePositions.length*2);
  const mesh=new T.InstancedMesh(tree.geometry,bark,18);
  mesh.name='Клёны ближнего плана';distant.name='Дальние кроны';
  mesh.frustumCulled=distant.frustumCulled=false;
  mesh.castShadow=mesh.receiveShadow=true;
  campus.group.add(mesh,distant);
  const clip=new T.Frustum(),vp=new T.Matrix4(),prev=new T.Matrix4();
  const trees=campus.treePositions.map(([x,z],i)=>{
    const s=.68+(i*31%19)*.024;
    const pose=new T.Matrix4().makeRotationY(i*2.39).scale(new T.Vector3(s,s,s)).setPosition(x,0,z);
    return {bounds:new T.Sphere(new T.Vector3(x,5*s,z),6*s),color:new T.Color(palettes[i%5]),
      pose,cross:pose.clone().multiply(new T.Matrix4().makeRotationY(Math.PI/2)),full:pose.clone().multiply(tree.matrixWorld)};
  });
  return camera=>{
    if(!campus.group.visible)return;
    camera.updateMatrixWorld();
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(prev.equals(vp))return;
    prev.copy(vp);
    clip.setFromProjectionMatrix(vp);
    const visible=trees.filter(t=>clip.intersectsSphere(t.bounds));
    for(const t of visible)t.distance=t.bounds.center.distanceToSquared(camera.position);
    visible.sort((a,b)=>a.distance-b.distance);
    mesh.count=distant.count=0;
    for(const t of visible){
      if(t.distance<92**2&&mesh.count<18){
        mesh.setMatrixAt(mesh.count,t.full);
        mesh.setColorAt(mesh.count++,t.color);
      }else{
        distant.setMatrixAt(distant.count,t.pose);
        distant.setColorAt(distant.count++,t.color);
        distant.setMatrixAt(distant.count,t.cross);
        distant.setColorAt(distant.count++,t.color);
      }
    }
    for(const batch of [mesh,distant]){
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
