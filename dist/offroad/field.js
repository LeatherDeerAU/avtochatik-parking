import * as T from 'three';
import {seed,clamp} from './ground.js';
import {anchors,sections,corduroy,peatLevel,pool,waterDepth,gateX} from './sections.js';
import {socket} from './recovery.js';
import {MAX_PLAYERS} from '../net/protocol.js';

const up=new T.Vector3(0,1,0);
const {sin,cos,min,max,hypot}=Math;
const iron=0x343b3c,orange=0xf27626,cream=0xfff1d0;
function batch(parent,geometry,mat){
  const items=[];
  function place(x,y,z,sx,sy,sz,tint,axis,spin=0){
    const p=new T.Object3D();
    p.position.set(x,y,z);p.scale.set(sx,sy,sz);
    if(axis)p.quaternion.setFromUnitVectors(up,axis);
    p.rotateY(spin);
    p.updateMatrix();items.push([p.matrix,tint]);
  }
  function finish(){
    if(!items.length)return;
    const mesh=new T.InstancedMesh(geometry,mat,items.length);
    items.forEach(([m,tint],i)=>{
      mesh.setMatrixAt(i,m);
      mesh.setColorAt(i,new T.Color(tint));
    });
    mesh.receiveShadow=mesh.castShadow=true;
    mesh.computeBoundingSphere();parent.add(mesh);
    return mesh;
  }
  return {place,finish,get count(){return items.length;}};
}
function flag(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    0,0,0,0,1,0,.47,.86,-.16,.52,.11,-.19,1,.48,.12
  ],3));
  g.setIndex([0,2,1,0,3,2,3,4,2]);g.computeVertexNormals();return g;
}

// A flexible slalom stake folds away from the first bumper that touches
// it. Keep the bend direction until the truck clears the hinge, including
// reversals and parking on top of it. Gate timing uses the fixed roots.
export function bendStake(p,self,peers,dt){
  let pressure=0;
  for(let n=-1;n<peers.length;n++){
    const car=n<0?self:peers[n],dx=p.x-car.x,dz=p.z-car.z;
    if(dx*dx+dz*dz>8)continue;
    const a=sin(car.yaw),b=cos(car.yaw);
    const u=b*dx-a*dz,v=a*dx+b*dz,mini=car.model===7;
    const side=Math.abs(u)-(mini?.77:.86),end=Math.abs(v)-(mini?1.7:1.795);
    const load=clamp((.36-max(side,end))/.34);
    if(load<=pressure)continue;
    if(!p.bend){
      const direction=side>end?(u>=0?1:-1):(v>=0?1:-1);
      p.dx=(side>end?b:a)*direction;p.dz=(side>end?-a:b)*direction;
    }
    pressure=load;
  }
  const prev=p.bend;
  p.bend=max(pressure,prev*Math.exp(-dt*12));
  if(p.bend<.002)p.bend=0;
  return prev!==p.bend;
}

function markers(root,ground,s,index){
  const group=new T.Group();root.add(group);
  const post=batch(group,new T.CylinderGeometry(.96,1,1,10),new T.MeshStandardMaterial({roughness:.65}));
  const rings=batch(group,new T.TorusGeometry(.117,.024,7,18),new T.MeshStandardMaterial({roughness:.37,metalness:.59}));
  const cloth=batch(group,flag(),new T.MeshStandardMaterial({roughness:.8,side:T.DoubleSide}));
  const height=(x,z)=>ground.sample(x,z).y;
  const sleeves=[];
  for(const [i,z] of s.markers.entries()){
    for(const dir of [-1,1]){
      const x=gateX(s,z)+dir*2.35,bed=height(x,z),y=max(-.17,bed);
      const start=post.count;
      post.place(x,y+.51-(y-bed)/2,z,.032,1.51+(y-bed),.032,iron);
      post.place(x,y+.88,z,.035,.67,.035,0xe95724);
      post.place(x,y+.72,z,.036,.16,.036,cream);
      post.place(x,y+1.24,z,.038,.074,.038,cream);
      if(bed<0)for(let k=0;k<5;k++)post.place(x,.065+.095*k,z,.043,.095,.043,k%2?0x256679:cream);
      sleeves.push({x,y:bed+.02,z,gate:i,start,end:post.count,bend:0});
      cloth.place(x,y+.9,z,.54,.32,.56,i===s.markers.length-1?0x9aca58:orange,up,dir>0?0:Math.PI);
    }
  }
  const flags=cloth.finish();
  for(const [x,z] of anchors.slice(index*4,index*4+4)){
    const y=max(-.12,height(x,z));
    if(y<0)post.place(x,height(x,z),z,.121,2*(y-height(x,z))+.29,.121,iron);
    post.place(x,y+.005,z,.28,.19,.28,0x55514b);
    post.place(x,y+.516,z,.123,1.12,.123,0xe9a537);
    post.place(x,y+.47,z,.125,.4,.125,iron);
    post.place(x,y+.878,z,.125,.128,.125,cream);
    post.place(x,y+1.069,z,.145,.084,.145,iron);
    post.place(x,y+.48,z,.148,.098,.148,0x89857d);
    rings.place(x+Math.sign(gateX(s,z)-x)*.193,y+.495,z,1,1,1,0xb7b8ac,up,.24);
    for(let i=0;i<6;i++)post.place(x+.21*cos(i*1.047),y+.115,z+.21*sin(i*1.047),.03,.06,.03,iron);
  }
  const sticks=post.finish(),eyes=rings.finish();
  for(const mesh of [sticks,eyes,flags])mesh.layers.enable(5);
  const original=sticks.instanceMatrix.array.slice(),fabric=flags.instanceMatrix.array.slice();
  const axis=new T.Vector3(),base=new T.Vector3(),hinge=new T.Matrix4(),piece=new T.Matrix4();
  const fold=new T.Vector3();
  function flex(self,peers,dt){
    let changed=false;
    for(let i=0;i<sleeves.length;i++){
      const p=sleeves[i];
      if(!bendStake(p,self,peers,dt))continue;
      changed=true;
      // Rotate each part about a single ground-level hinge. Always start
      // from the unbent matrix to avoid numerical drift on repeated hits.
      axis.set(p.dz,0,-p.dx);
      hinge.makeRotationAxis(axis,p.bend*1.548);
      base.set(p.x,p.y,p.z).applyMatrix4(hinge).negate();
      hinge.setPosition(base.x+p.x,base.y+p.y,base.z+p.z);
      for(let j=p.start;j<p.end;j++){
        piece.fromArray(original,j*16).premultiply(hinge);sticks.setMatrixAt(j,piece);
      }
      piece.fromArray(fabric,i*16).premultiply(hinge);
      const scale=1-.93*p.bend*p.bend;
      flags.setMatrixAt(i,piece.scale(fold.set(scale,1,scale)));
    }
    if(changed)sticks.instanceMatrix.needsUpdate=flags.instanceMatrix.needsUpdate=true;
    return changed;
  }
  let last=-1;
  return (visible,run,self,peers,dt)=>{
    group.visible=visible;
    if(!visible)return false;
    const moved=flex(self,peers,dt);
    const gate=run?.section===s?run.gate:0;
    if(last===gate)return moved;
    last=gate;
    sleeves.forEach(({gate:i},k)=>flags.setColorAt(k,new T.Color(i<gate?0x5d9267:i===gate&&gate?0xffdc42:
      i===s.markers.length-1?0x9aca58:orange)));
    flags.instanceColor.needsUpdate=true;
    return moved;
  };
}

// Bent grass with a dark root, broad middle and a bleached, narrow tip.
// The same clump, seeded from its world position, grows along both banks.
function reeds(parent,ground,clusters){
  const blade=new T.BufferGeometry();
  const verts=[],colors=[],index=[];
  for(let i=0;i<5;i++){
    const t=i/4,r=(1-t*t)*.46+.014;
    for(const dir of [-1,1]){
      verts.push(dir*r,t-.5,t*t*.31);
      colors.push(.21+.79*t,.27+.72*t,.17+.72*t);
    }
    if(i>0){const k=i*2;index.push(k-2,k-1,k,k,k-1,k+1);}
  }
  blade.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  blade.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  blade.setIndex(index);blade.computeVertexNormals();
  const leaves=batch(parent,blade,new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}));
  const rods=batch(parent,new T.CylinderGeometry(.76,1,1,6),new T.MeshStandardMaterial({roughness:.86}));
  const catkins=batch(parent,new T.CapsuleGeometry(1,5.5,2,7),new T.MeshStandardMaterial({roughness:1}));
  for(const [x,z] of clusters){
    const i=Math.round(1000*x+100*z);
    const size=.32+seed(i,52)*.64;
    const y=ground.sample(x,z).y;
    for(let k=0;k<11;k++){
      const phi=seed(i,k,3)*Math.PI*2;
      const dx=sin(phi),dz=cos(phi),tilt=.03+.61*seed(i,k,7);
      const h=size*(1.15-.72*tilt),w=.022+seed(i,k,9)*.025;
      leaves.place(x+dx*(.066+tilt*h*.3),y+h*.43-.035,z+dz*(.066+tilt*h*.3),w,h,tilt*h*1.35,
        k%3?0x859742:0xbdb359,up,phi);
    }
    if(seed(i,2)>.65){
      rods.place(x,y+size*.58,z,.009,size*1.36,.009,0x646436);
      const r=.021+seed(i,52)*.009;
      catkins.place(x,y+size*1.14,z,r,r,r,i%3?0x673f27:0x493221);
    }
  }
  leaves.finish();rods.finish();catkins.finish();
}

function bog(root,ground,m){
  const group=new T.Group();root.add(group);
  const pine=m.pine.clone();pine.repeat.set(1,1.18);pine.needsUpdate=true;
  const bark=batch(group,new T.CylinderGeometry(.92,1,1,14,1,true),new T.MeshStandardMaterial({map:pine,roughness:.68}));
  const cuts=batch(group,new T.CylinderGeometry(1,1,1,16),new T.MeshStandardMaterial({map:m.stone,roughness:.86}));
  const bands=batch(group,new T.CylinderGeometry(1,1,1,14,1,true),new T.MeshStandardMaterial({roughness:.94}));
  for(const [i,z] of corduroy.entries()){
    const x=512+seed(i,12)*.15-.075,half=1.89+seed(i,31)*.17,skew=(seed(i,34)-.5)*.117;
    const r=.179+seed(i,9)*.026;
    const y=ground.sample(x,z).y-r+.012;
    const a=ground.sample(x+1.42,z+skew).y,b=ground.sample(x-1.42,z-skew).y;
    const axis=new T.Vector3(half,(a-b)*half/2.84,skew).normalize();
    bark.place(x,y,z,r,2*half,r,i%3?0x917456:0x756558,axis,seed(i,88)*5);
    for(const d of [-1,1]){
      const s=d===1?r*.91:r*.99;
      cuts.place(x+d*axis.x*half,y+d*axis.y*half,z+d*axis.z*half,s,.009,s,0xedc689,axis);
      const t=d*(half-.24);
      bands.place(x+t*axis.x,y+t*axis.y,z+t*axis.z,s*1.038,.042,s*1.038,0x4c4237,axis);
    }
  }
  bark.finish();cuts.finish();bands.finish();

  // A shallow, irregular basin. Its surface actually intersects the bank
  // and disappears with the dry setting. Wheel wakes fade into the peat.
  const geometry=new T.PlaneGeometry(pool.halfWidth*2,pool.halfLength*2);
  geometry.rotateX(-Math.PI/2);
  const waterMat=new T.MeshStandardMaterial({color:0x4c3826,roughness:.38,metalness:.025,envMapIntensity:.22});
  waterMat.onBeforeCompile=shader=>{
    const uniform=m.water.material.uniforms;
    Object.assign(shader.uniforms,m.shadows.uniforms,{trailClock:m.clock,rigPose:m.car,noiseMap:uniform.ripples,
      mirrorVP:uniform.mirrorVP,grove:uniform.grove});
    shader.vertexShader='varying vec3 pitPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npitPos=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader=m.shadows.glsl+m.shadows.wake+'varying vec3 pitPos; uniform float trailClock; uniform vec3 rigPose; uniform sampler2D noiseMap,grove; uniform mat4 mirrorVP;\n'+
      shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 shift=pitPos.xz-rigPose.xy;
        float dist=length(shift);
        float rings=sin(dist*18.-trailClock*5.)*smoothstep(.2,1.6,dist)*(1.-smoothstep(1.7,3.8,dist));
        vec2 undulation=texture2D(noiseMap,pitPos.xz*.19+vec2(.01,-.014)*trailClock).xy-.5;
        diffuseColor.rgb*=(.91+undulation.x*.53)*(1.-.86*exp(-dist*dist*.78));
      `).replace('#include <normal_fragment_maps>',`
        vec3 wake=wheelWake(pitPos.xz,trailClock,undulation.x);
        vec2 ripple=undulation*.32+rings*shift*.015+wake.xy*.24;
        normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y));
      `).replace('#include <opaque_fragment>',`
        vec4 q=mirrorVP*vec4(pitPos,1.);
        vec4 trees=texture2D(grove,clamp(q.xy/q.w*.5+.5+ripple*.16,.002,.998));
        float angle=max(0.,normalize(cameraPosition-pitPos).y);
        float fres=.15+.58*pow(1.-angle,3.);
        vec3 sky=mix(vec3(.44,.47,.48),trees.rgb,trees.a);
        outgoingLight=mix(mix(outgoingLight*.89,sky,fres),vec3(.29,.191,.117),min(wake.z,.68))*trailShade(pitPos.xz);
        #include <opaque_fragment>
      `);
  };
  const water=new T.Mesh(geometry,waterMat);
  water.receiveShadow=true;water.position.set(pool.x,peatLevel,pool.z);group.add(water);
  reeds(group,ground,Array.from({length:136},(_,i)=>
    [512+(i%2?1:-1)*(1.94+seed(i,53)*1.23),875+seed(i,14)*18]));
  return visible=>{group.visible=visible;water.visible=m.wet.value>.07;water.position.y=peatLevel-.29*(1-m.wet.value);};
}

function shale(){
  const geometry=new T.IcosahedronGeometry(1,1),p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const r=1+.13*sin(x*3.1+y*7-z*6.2)+.08*cos(4*z+8*x);
    p.setXYZ(i,x*r+.14*y,min(.61,y*r)+x*.122,z*r);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function ridge(root,ground,m){
  const group=new T.Group();root.add(group);
  const shards=batch(group,shale(),new T.MeshStandardMaterial({map:m.stone,roughness:.69}));
  for(let i=0;i<480;i++){
    const z=585+seed(i,42)*44,side=i%2?1:-1;
    const x=677+side*(1.9+seed(i,392)*2.6);
    const y=ground.sample(x,z).y;
    const size=.07+seed(i,27)**2*.56;
    const axis=new T.Vector3(side*seed(i,34)*.36,1,(seed(i,87)-.5)*.81).normalize();
    const color=[0x919598,0x686a6b,0x686f76,0x938776,0x787955][i%5];
    shards.place(x,y-size*.12,z,size*.88,size*.54,size*1.31,color,axis,z*.74);
  }
  shards.finish();
  return visible=>{group.visible=visible;};
}

// One slightly cupped leaf with a radial vein map, instanced on quiet
// shallows. All leaves share a single small texture and material.
function lily(parent){
  const c=document.createElement('canvas');
  c.width=c.height=128;
  const pen=c.getContext('2d'),g=pen.createRadialGradient(64,64,1,64,64,64);
  g.addColorStop(0,'#e5e9bb');g.addColorStop(.38,'#b3c388');
  g.addColorStop(.91,'#b0c7a2');g.addColorStop(1,'#667642');
  pen.fillStyle=g;pen.fillRect(0,0,128,128);
  pen.translate(64,64);
  for(let i=0;i<17;i++){
    pen.rotate(Math.PI*2/17);
    pen.strokeStyle='#e2ecbb9a';pen.lineWidth=1.6;
    pen.beginPath();pen.moveTo(0,0);pen.quadraticCurveTo(25,1,61,6);pen.stroke();
    for(let n=0;n<3;n++){
      pen.lineWidth=.85;pen.beginPath();pen.moveTo(18+10*n,2);pen.lineTo(31+10*n,n%2?10:-7);pen.stroke();
    }
  }
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  const geo=new T.CircleGeometry(1,22,.135,Math.PI*2-.27).rotateX(-Math.PI/2);
  const pos=geo.attributes.position;
  for(let i=1;i<pos.count;i++)pos.setY(i,.007+.006*sin(i*1.46)+.01*cos(i*1.14));
  geo.computeVertexNormals();
  return batch(parent,geo,new T.MeshStandardMaterial({map:texture,roughness:.57,envMapIntensity:.35,side:T.DoubleSide}));
}
function ford(root,ground,m){
  const group=new T.Group();root.add(group);
  const stones=batch(group,new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({map:m.stone,roughness:.78}));
  const pads=lily(group);
  const buds=batch(group,new T.SphereGeometry(1,8,5),new T.MeshStandardMaterial({roughness:.64}));
  const clumps=[];
  for(let i=0;i<1700;i++){
    const z=1445+71*seed(i,63),x=459+28*seed(i,91);
    const g=ground.sample(x,z);
    if(g.edge<.54||g.y<-.46||g.y>.37)continue;
    if(g.y<-.1&&seed(i,48)>.3){
      const size=.074+seed(i,61)*.143;
      for(let j=0;j<3;j++){
        const h=size*(.87+.28*seed(i,21,j));
        const px=x+.43*seed(i,6,j),pz=z+.4*seed(i,9,j);
        pads.place(px,.019+.003*j,pz,h,1,h*.87,j%2?0x62944d:0x789641,up,seed(i,72,j)*6.28);
        if(!j&&seed(i,28)>.77){
          buds.place(px,.067,pz,.026,.057,.026,0x7d932c);
          for(let petal=0;petal<5;petal++){
            const a=petal*1.2566;
            buds.place(px+.028*cos(a),.108,pz+.028*sin(a),.019,.034,.021,0xffd12b);
          }
          buds.place(px,.14,pz,.019,.012,.019,0xf09d0b);
        }
      }
    }else if(g.y>-.16&&seed(i,56)>.36)clumps.push([x,z]);
    else{
      const r=.063+seed(i,5)*.24;
      stones.place(x,g.y-.016,z,r,r*.49,r*1.45,i%3?0x908679:0x60594d,up,seed(i,24)*6);
    }
  }
  reeds(group,ground,clumps);stones.finish();pads.finish();buds.finish();
  return visible=>{group.visible=visible;};
}

export function field(root,ground,m){
  const poles=sections.map((s,i)=>markers(root,ground,s,i));
  const places=[bog(root,ground,m),ridge(root,ground,m),ford(root,ground,m)];
  return (x,z,run,self,peers,dt)=>{
    let moved=false;
    for(let i=0;i<sections.length;i++){
      const s=sections[i],visible=hypot(s.x-x,(s.start+s.end)/2-z)<232;
      if(poles[i](visible,run,self,peers,dt))moved=true;
      places[i]?.(visible);
    }
    return moved;
  };
}

// Breakaway edge reflectors on the right, grouped more closely around
// junctions. Their position also makes the travel direction legible in fog.
export function blazes(root,ground,path){
  const group=new T.Group();
  group.visible=false;root.add(group);
  const stakes=batch(group,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.7}));
  const caps=batch(group,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({
    roughness:.37,emissive:0xff7c12,emissiveIntensity:.39}));
  let prev;
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1],[u,v]=path[i],d=hypot(u-x,v-z);
    if(!d)continue;
    const a=(u-x)/d,b=(v-z)/d,yaw=Math.atan2(a,b);
    for(let n=0;n<d;n+=16){
      const cx=x+a*n,cz=z+b*n;
      if(sections.some(s=>Math.abs(cx-s.x)<6&&cz<s.start+3&&cz>s.end-3))continue;
      if(prev&&hypot(cx-prev.x,cz-prev.z)<8)continue;
      for(const width of [2.67,3.1,3.55,4.1]){
        const px=cx-width*b,pz=cz+width*a,g=ground.sample(px,pz);
        if(g.edge<.15||g.y<0||g.peat>.25)continue;
        const shift=(height,w,h,tint,object=stakes)=>object.place(px,g.y+height,pz,w,h,.064,tint,up,yaw);
        shift(.394,.095,.954,0x423e32);
        shift(.701,.099,.272,0x292f33);
        shift(.745,.108,.216,0xf57d12,caps);
        shift(.863,.11,.041,cream);
        prev={x:cx,z:cz};
        break;
      }
    }
  }
  stakes.finish();caps.finish();
  return group;
}


export function cables(root,ground,wet,body){
  // One draw for twenty lines, both rollers on each bumper and tree slings.
  const mesh=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,7,1,true),
    new T.MeshStandardMaterial({roughness:.48,metalness:.22}),MAX_PLAYERS*68);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;mesh.visible=false;
  root.add(mesh);
  const indicator=new T.Group();
  const loop=new T.RingGeometry(.69,1,4);
  for(const [color,size] of [[0x241d0e,1.28],[0xffd060,1]]){
    const outline=new T.Mesh(loop,new T.MeshBasicMaterial({color,toneMapped:false}));
    outline.scale.setScalar(size);
    outline.position.z=size===1?.018:0;
    indicator.add(outline);
  }
  indicator.visible=false;root.add(indicator);
  const item=new T.Object3D(),a=new T.Vector3(),b=new T.Vector3();
  const last=new T.Vector3(),next=new T.Vector3(),dir=new T.Vector3(),color=new T.Color(),soil={};
  const u=new T.Vector3(),v=new T.Vector3();
  let count;
  function segment(start,end,radius,tint){
    item.position.lerpVectors(start,end,.5);
    dir.subVectors(end,start);
    const len=dir.length();
    item.quaternion.setFromUnitVectors(up,dir.normalize());
    item.scale.set(radius,len+.006,radius);item.updateMatrix();
    mesh.setMatrixAt(count,item.matrix);
    mesh.setColorAt(count++,color.setHex(tint));
  }
  function rollers(p){
    if(p.model!==1)return;
    const shell=body(p);
    if(!shell)return;
    shell.updateWorldMatrix(true,false);
    for(const side of [-1,1]){
      const [,y,z]=socket(p.model,side);
      for(const h of [-.028,.028]){
        u.set(-.12,y+h,z).applyMatrix4(shell.matrixWorld);
        v.set(.12,y+h,z).applyMatrix4(shell.matrixWorld);
        segment(u,v,.015,0x959b9a);
      }
      for(const x of [-.107,.107]){
        u.set(x,y+.046,z+side*.012).applyMatrix4(shell.matrixWorld);
        v.set(x,y-.046,z+side*.012).applyMatrix4(shell.matrixWorld);
        segment(u,v,.018,0xcf5425);
        v.set(x,y,z-side*.103).applyMatrix4(shell.matrixWorld);
        u.set(x,y,z).applyMatrix4(shell.matrixWorld);
        segment(u,v,.041,iron);
      }
    }
  }
  function sling(x,y,z){
    const trunk=ground.obstacles(Math.floor(x/32),Math.floor(z/32)).find(o=>o.x===x&&o.z===z);
    const radius=(trunk?.r??.16)+.025;
    const toward=Math.atan2(a.z-z,a.x-x);
    b.set(x+1.62*radius*cos(toward),y,z+1.62*radius*sin(toward));
    u.copy(b);
    for(let i=0;i<=12;i++){
      const t=toward+.92+i*(Math.PI*2-1.84)/12;
      v.set(x+radius*cos(t),y,z+radius*sin(t));
      segment(u,v,.036,i%6?0xd04519:0xff9a27);
      u.copy(v);
    }
    segment(u,b,.036,orange);
  }
  function line(s,r,other){
    const from=body(s),to=other&&body(other);
    if(!from||r.peer&&!to)return;
    from.localToWorld(a.fromArray(socket(s.model,r.side)));
    if(to)to.localToWorld(b.fromArray(socket(other.model,r.endSide)));
    else{
      const y=ground.sample(r.x,r.z).y;
      if(r.body){
        const item=ground.live.objects[r.body-1];
        b.set(r.x,ground.baseSample(r.x,r.z).y+item.r,r.z);
      }else if(r.kind==='tree')sling(r.x,y+.76,r.z);
      else{
        const index=anchors.findIndex(([x,z])=>r.x===x&&r.z===z);
        const section=sections[Math.floor(index/4)];
        const sign=Math.sign((section?gateX(section,r.z):a.x)-r.x);
        b.set(r.x+sign*.193,max(-.12,y)+.495,r.z);
      }
    }
    const length=a.distanceTo(b);
    if(length>34||length<.1)return;
    const slack=max(0,r.rest-length),sag=min(2.2,.018*length*(1-r.tension)+Math.sqrt(slack*length*.33));
    const n=min(32,max(8,Math.ceil(length*1.65)));
    last.copy(a);
    for(let i=1;i<=n;i++){
      const t=i/n;
      next.lerpVectors(a,b,t);
      if(i<n){
        const g=ground.sample(next.x,next.z,soil);
        const surface=g.y+waterDepth(next.x,next.z,g,wet.value);
        next.y=max(surface+.035,next.y-4*t*(1-t)*sag);
      }
      const sleeve=i===1||i===n||i===Math.round(n*.51);
      segment(last,next,sleeve?.027:.0145,sleeve?(r.tension>.88?0xff5022:0xff9a26):0x555b59);
      last.copy(next);
    }
  }
  return (self,others,choice,camera,show,time)=>{
    count=0;
    rollers(self);
    if(self.rope)line(self,self.rope,others.find(a=>a.id===self.rope.peer));
    for(const s of others){
      const r=s.rope;
      if(hypot(s.x-self.x,s.z-self.z)<34)rollers(s);
      if(!r||hypot(s.x-self.x,s.z-self.z)>100)continue;
      if(r.peer&&(r.peer===self.id||r.peer<s.id))continue;
      line(s,r,others.find(a=>a.id===r.peer));
    }
    mesh.visible=!!count;mesh.count=count;
    if(count){
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
    indicator.visible=!!(choice&&show);
    if(!indicator.visible)return;
    const {x,z,kind}=choice;
    const soil=ground.sample(x,z);
    indicator.position.set(x,soil.y+waterDepth(x,z,soil,wet.value)+(kind==='car'?2.55:1.55)+.083*sin(time*3),z);
    indicator.quaternion.copy(camera.quaternion);
    indicator.scale.setScalar(clamp(camera.position.distanceTo(indicator.position)*.012,.115,.39));
  };
}
