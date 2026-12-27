import * as T from 'three';
import {byYard} from './environment.js';
import {seed} from './ground.js';
import {LIGHT,BUMPER} from './damage.js';

// Saw cuts are rings of alternating light and dark latewood with radial cracks.
function endGrain(){
  const n=128,a=new Uint8Array(n*n*4);
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const u=i-61.3,v=j-67.5,r=Math.hypot(u,v),p=Math.atan2(u,v);
    let value=.91+.065*Math.sin(r*2.7+.036*r*Math.sin(p*5))+.07*seed(i,j,7);
    if(Math.sin(r*1.72+.1*u)>.87)value*=.74;
    if(r>57)value*=.68;
    if(r>34&&Math.cos(p*4.9+r*.05)>.997)value*=.48;
    a.set([204*value,166*value,113*value,255],4*(i+n*j));
  }
  const map=new T.DataTexture(a,n,n);
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  return map;
}
export function loggingYard(group,ground,materials){
  const root=new T.Group();root.name='Лесосека';group.add(root);
  const wood=materials.pine.clone();wood.repeat.set(1,1.3);wood.needsUpdate=true;
  const bark=new T.MeshStandardMaterial({map:wood,roughness:.89,color:0xbb9a71});
  const end=new T.MeshStandardMaterial({map:endGrain(),roughness:.83});
  const moss=new T.MeshStandardMaterial({color:0x626335,roughness:.96});
  const rock=new T.MeshStandardMaterial({map:materials.stone,roughness:.79,color:0x99928a,flatShading:true});
  const band=new T.MeshStandardMaterial({color:0xe37533,roughness:.82});
  const shadow=new T.MeshBasicMaterial({color:0x17130d,transparent:true,opacity:.32,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const items=ground.live.objects.map(b=>{
    const holder=new T.Group(),roll=new T.Group();
    holder.add(roll);root.add(holder);
    const add=(geometry,mat,x=0,y=0,z=0)=>{
      const mesh=new T.Mesh(geometry,mat);mesh.position.set(x,y,z);
      mesh.castShadow=mesh.receiveShadow=true;mesh.layers.enable(5);roll.add(mesh);return mesh;
    };
    if(b.half){
      const shape=new T.CylinderGeometry(b.r*.94,b.r*1.03,b.half*2,16,5);
      const points=shape.attributes.position;
      for(let i=0;i<points.count;i++){
        const s=1+.024*Math.sin(points.getX(i)*71+points.getY(i)*3);
        points.setX(i,points.getX(i)*s);points.setZ(i,points.getZ(i)*s);
      }
      shape.rotateZ(-Math.PI/2);shape.computeVertexNormals();
      add(shape,[bark,end,end]);
      add(new T.CylinderGeometry(b.r*1.05,b.r*1.05,.052,16,1,true).rotateZ(-Math.PI/2),band,-b.half+.14);
      for(let i=0;i<4;i++){
        const stump=add(new T.CylinderGeometry(.021,.046,b.r+.12,7),i%2?moss:bark,(i/4-.4)*b.half*1.6,b.r*.58,i%2?-.05:.05);
        stump.rotation.set(.37*i-.7,0,.2*(i-2));
      }
    }else{
      const shape=new T.IcosahedronGeometry(b.r,1),p=shape.attributes.position;
      for(let k=0;k<p.count;k++)p.setY(k,p.getY(k)*(.95+.06*Math.sin(p.getZ(k)*39)));
      shape.computeVertexNormals();add(shape,rock);
    }
    const contact=new T.Mesh(new T.CircleGeometry(1,24).rotateX(-Math.PI/2),shadow);
    contact.scale.set((b.r+b.half)*1.13,1,b.r*1.23);
    contact.position.y=.008;holder.add(contact);
    return {b,holder,roll};
  });
  return function update(x,z){
    root.visible=ground.zone!==2&&byYard(x,z,126);
    if(!root.visible)return false;
    let moving=false;
    for(const {b,holder,roll} of items){
      const y=ground.baseSample(b.x,b.z).y;
      moving||=b.awake||holder.position.x!==b.x||holder.position.z!==b.z;
      holder.position.set(b.x,y,b.z);
      holder.rotation.y=-b.yaw;
      roll.position.y=b.r;roll.rotation.x=b.roll;
    }
    return moving;
  };
}

export function precipitation(group,live){
  const xyz=[],lines=new T.BufferGeometry();
  for(let i=0;i<1340;i++){
    const x=(seed(i,13)-.5)*29,y=seed(i,28)*13,z=(seed(i,72)-.5)*29;
    xyz.push(x,y,z,x+.018,y+.13+.13*seed(i,24),z+.025);
  }
  lines.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  const drops=new T.LineBasicMaterial({color:0xb8cdda,transparent:true,depthWrite:false,opacity:.38});
  const time={value:0};
  drops.onBeforeCompile=shader=>{
    shader.uniforms.rainTime=time;
    shader.vertexShader='uniform float rainTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.y=mod(position.y-rainTime*11.4,13.)-4.;
      transformed.x+=.12*transformed.y;
      transformed.z+=.14*transformed.y;
    `);
  };
  const rain=new T.LineSegments(lines,drops);
  rain.frustumCulled=false;rain.visible=false;group.add(rain);
  return camera=>{
    const ramp=live.target&&live.changing?Math.min(1,live.moisture*6,(1-live.moisture)*6):0;
    rain.visible=ramp>0;
    if(!rain.visible)return;
    drops.opacity=.32*ramp;
    time.value=live.ticks/120;
    rain.position.copy(camera.position);
  };
}

// A cover blocks the actual left lens. The bent bumper exposes scrape marks.
// These are separate meshes; garage materials stay clean on return.
export function damageParts(car,mini){
  const key='Trail impact';
  const base=car.modelParts[0];
  const overlays=new Map();
  let condition=0;
  function fit(level){
    const body=level.body;
    let damaged=body.getObjectByName(key);
    if(!damaged){
      damaged=new T.Group();damaged.name=key;
      const lens=new T.Group(),bumper=new T.Group();damaged.add(lens,bumper);
      const dark=new T.MeshStandardMaterial({color:0x181a1b,roughness:.53,metalness:.18});
      const metal=new T.MeshStandardMaterial({color:0x625e54,metalness:.61,roughness:.48});
      const mesh=new T.Mesh(new T.CylinderGeometry(mini?.069:.095,mini?.065:.092,.02,17).rotateX(Math.PI/2),dark);
      lens.position.set(mini?.487:.481,mini?.786:.93,mini?1.692:1.72);lens.add(mesh);
      for(let j=0;j<7;j++){
        const ang=.13+j*.897,l=(mini?.05:.07)*(.6+seed(j,41)*.63);
        const sliver=new T.Mesh(new T.BoxGeometry(l,.005,.003),metal);
        sliver.position.set(.5*l*Math.cos(ang),.5*l*Math.sin(ang),.012);
        sliver.rotation.z=ang;lens.add(sliver);
      }
      bumper.position.set(.34,mini?.424:.506,mini?1.677:1.752);
      const loose=new T.Mesh(new T.BoxGeometry(.61,.058,.068),dark);
      loose.rotation.z=-.16;bumper.add(loose);
      for(let k=0;k<4;k++){
        const scratch=new T.Mesh(new T.BoxGeometry(.124+seed(k,31)*.126,.006,.003),metal);
        scratch.position.set(.064+k*.021,-.039+k*.01,.036);scratch.rotation.z=-.16;bumper.add(scratch);
      }
      body.add(damaged);
    }
    overlays.set(level,damaged);
    damaged.children[0].visible=!!(condition&LIGHT);damaged.children[1].visible=!!(condition&BUMPER);
    damaged.visible=!!(condition&(LIGHT|BUMPER));
  }
  const prev=car.onLevel;
  car.onLevel=level=>{prev?.(level);fit(level)};
  car.levels.forEach(fit);
  return n=>{
    if(n===condition)return;
    condition=n;
    for(const o of overlays.values()){
      o.visible=!!(n&(LIGHT|BUMPER));
      o.children[0].visible=!!(n&LIGHT);o.children[1].visible=!!(n&BUMPER);
    }
  };
}
