import * as THREE from 'three';
import { mergeGeometries } from './assets/BufferGeometryUtils.js';
import { contactShadows } from './parking-surfaces.js';
import { CAMPUS_GRADE } from './building-plan.js';
import { hitsFootprint } from './footprint-collision.js';

// Cross sections from tail to nose. The wheels, lamp units, window pillars
// and trim are shared by all paint colours of a body style.
function profile(rows) {
  const vertices=[], indices=[];
  for(const [z,w,bottom,top,roof] of rows){
    const lip=Math.min(.09,(top-bottom)*.24);
    const section=[[w*.91,bottom],[w,bottom+lip],[w,top-lip],[roof,top-.025],[roof*.83,top]];
    const ring=[...section,...section.slice().reverse().map(([x,y])=>[-x,y])];
    const start=vertices.length/3, n=ring.length;
    for(const [x,y] of ring)vertices.push(x,y,z);
    for(let i=0;i<n;i++) {
      const a=start+i,b=start+(i+1)%n;
      if(start)indices.push(a-n,b-n,b,b,a,a-n);
      if(i>0&&i<n-1){
        if(!start)indices.push(0,b,a);
        if(start+n===rows.length*n)indices.push(start,a,b);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo.toNonIndexed();
}

function vehicleParts(style) {
  const suv=style===2, hatch=style!==0;
  const h=suv?1.69:hatch?1.47:1.425, belt=suv?1.11:.965;
  const tail=hatch?-1.98:-1.55, back=hatch?-1.59:-.86;
  const paint=[], trim=[];
  function part(geometry,color) {
    geometry.deleteAttribute('uv');
    if(!color){paint.push(geometry);return;}
    const tint=new THREE.Color(color), attr=new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3),3);
    for(let i=0;i<attr.count;i++)attr.setXYZ(i,tint.r,tint.g,tint.b);
    geometry.setAttribute('color',attr);
    trim.push(geometry);
  }
  function block(x,y,z,w,v,d,color,angle=0) {
    part(new THREE.BoxGeometry(w,v,d).toNonIndexed().rotateX(angle).translate(x,y,z),color);
  }
  part(profile([[-2.2,.725,.31,belt-.08,.68],[-2.11,.86,.24,belt,.81],[-1.79,.9,.22,belt+.02,.86],
    [-1.23,.9,.21,belt+.01,.84],[.75,.9,.21,belt,.84],[1.37,.895,.21,belt-.038,.78],
    [1.89,.858,.21,belt-.13,.77],[2.12,.77,.23,belt-.21,.64],[2.2,.62,.27,belt-.255,.54]]));
  part(profile([[tail,.823,belt-.045,belt+.07,.79],[back,.827,belt-.045,h-.082,.681],
    [back+.24,.823,belt-.045,h-.032,.674],[.22,.817,belt-.045,h-.049,.66],[1.05,.805,belt-.065,belt+.041,.75]]),'#192839');
  part(profile([[back-.048,.688,h-.118,h-.058,.64],[back+.23,.684,h-.09,h,.64],[.18,.676,h-.09,h-.014,.62],[.325,.657,h-.097,h-.068,.6]]));
  for(const side of [-1,1]) {
    block(side*.774,(belt+h)/2-.026,-.32,.081,h-belt-.046,.099,'#171b21');
    block(side*.78,(belt+h)/2-.04,(tail+back)/2,.106,.1,Math.hypot(h-belt,tail-back),null,-Math.atan2(h-belt,back-tail));
    block(side*.915,belt+.036,.738,.203,.106,.17);
    block(side*.893,.264,0,.048,.095,2.1,'#202328');
    block(side*.56,belt-.224,2.111,.384,.109,.11,'#d7e5ed');
    block(side*.56,belt-.178,-2.163,.438,.137,.098,'#b71520');
    for(const z of [-1.375,1.346]) {
      for(const [r,x,width,c] of [[.348,.831,.207,'#14161b'],[.224,.936,.02,'#969fa6'],[.148,.95,.018,'#434951']]){
        part(new THREE.CylinderGeometry(r,r,width,16).toNonIndexed().rotateZ(Math.PI/2).translate(side*x,.348,z),c);
      }
      for(let j=0;j<3;j++)block(side*.962,.348,z,.015,.384,.036,'#aab0b5',j*Math.PI/3);
    }
  }
  block(0,.485,2.188,1.06,.31,.05,'#141b22');
  for(const side of [-1,1])block(0,.56,side*2.22,.475,.114,.021,'#dddbd7');
  return [mergeGeometries(paint),mergeGeometries(trim)];
}

export function parkVisitors(group, bays, reserved, colliders) {
  const palette=['#b5bdc6','#c8c9c7','#353d4c','#505967','#e2e0d9','#81292a','#222936','#3d607c','#55585a','#937861'];
  const vehicles=[];
  let seed=492;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const bay of bays) {
    const [x,z]=bay.position;
    if(rand()>.16||reserved.some(b=>Math.hypot(b.position[0]-x,b.position[1]-z)<12))continue;
    const style=Math.floor(rand()*3), length=Math.min(bay.depth-.18,[4.68,4.12,4.47][style]);
    const yaw=bay.yaw+(rand()<.52?Math.PI:0);
    const polygon=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>[
      x+u*.98*Math.cos(yaw)+v*length/2*Math.sin(yaw),z-u*.98*Math.sin(yaw)+v*length/2*Math.cos(yaw)]);
    if(colliders.some(c=>c.polygon ? hitsFootprint([x,z],2.55,c.polygon,c.holes) : hitsFootprint([c.x,c.z],c.radius||.15,polygon)))continue;
    const car=new THREE.Object3D();
    car.position.set(x,CAMPUS_GRADE,z);
    car.rotation.y=yaw;
    car.scale.z=length/4.44;
    car.updateMatrix();
    colliders.push({polygon});
    vehicles.push({group:car,style,length,halfWidth:.96,color:palette[Math.floor(rand()*palette.length)]});
  }
  const body=new THREE.MeshStandardMaterial({roughness:.29,metalness:.43});
  const details=new THREE.MeshStandardMaterial({roughness:.37,metalness:.26,vertexColors:true});
  for(let style=0;style<3;style++) {
    const batch=vehicles.filter(v=>v.style===style);
    if(!batch.length)continue;
    vehicleParts(style).forEach((geometry,index)=>{
      const mesh=new THREE.InstancedMesh(geometry,index?details:body,batch.length);
      mesh.name='Гостевые машины';
      batch.forEach((v,i)=>{
        mesh.setMatrixAt(i,v.group.matrix);
        if(!index)mesh.setColorAt(i,new THREE.Color(v.color));
      });
      mesh.castShadow=mesh.receiveShadow=true;
      group.add(mesh);
    });
  }
  contactShadows(group,vehicles);
  return vehicles;
}
