import * as THREE from 'three';
import { CAMPUS_GRADE } from './building-plan.js';

// Periodic value noise at metre, aggregate and grain scales. All tiles share
// world UVs, including joins between the driveways and the lots.
export function roadTexture() {
  let seed = 8543;
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const size = 1024, field = new Float32Array(size * size);
  const mix = (a,b,t) => a + (b-a)*t;
  for (const [n, amplitude] of [[4,22],[16,13],[64,9],[256,14]]) {
    const grid = Float32Array.from({length:n*n}, () => (rand()-.5)*amplitude);
    for(let y=0;y<size;y++) {
      const fy=y*n/size, j=Math.floor(fy), v=fy-j, a=j*n, b=((j+1)%n)*n;
      for(let x=0;x<size;x++) {
        const fx=x*n/size, i=Math.floor(fx), k=(i+1)%n, u=fx-i;
        field[y*size+x]+=mix(mix(grid[a+i],grid[a+k],u),mix(grid[b+i],grid[b+k],u),v);
      }
    }
  }
  const bytes=new Uint8Array(size*size*4);
  for(let i=0;i<field.length;i++) {
    const grain=rand(), value=118+field[i]+(grain-.5)*42+(grain>.96?34:0);
    const k=4*i;
    bytes[k]=value;bytes[k+1]=value+1;bytes[k+2]=value+3;bytes[k+3]=255;
  }
  const tex=new THREE.DataTexture(bytes,size,size);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.anisotropy=8;
  tex.needsUpdate=true;
  return tex;
}

// Staggered granite slabs, 60 × 30 cm. Reuse the aggregate from the asphalt.
export function pavingMaterial(grain){
  const size=512, pixels=new Uint8Array(size*size*4);
  const texture=new THREE.DataTexture(pixels,size,size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const row=y>>5, u=(x+32*(row%2))%size, col=u>>6;
    const edge=Math.min(u%64,63-u%64,y%32,31-y%32);
    const variation=((row*23+col*13+col*row*3)%29)-14;
    const stone=115+variation+.5*(grain.image.data[(y*grain.image.width+x)*4]-118);
    const value=edge===0?stone*.54:edge===1?stone+10:stone;
    const i=4*(y*size+x);
    pixels[i]=value;pixels[i+1]=value+2;pixels[i+2]=value+5;pixels[i+3]=255;
  }
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.anisotropy=8;
  texture.rotation=.30698;
  texture.repeat.setScalar(1/4.8);
  texture.needsUpdate=true;
  return new THREE.MeshStandardMaterial({map:texture,roughness:.71});
}

// Shared alpha masks keep contact shadows attached to the ground even when
// the bike leans. A single instanced draw handles the parked vehicles.
function mask(rectangular) {
  const size=128, bytes=new Uint8Array(size*size*4);
  for(let i=0;i<size*size;i++) {
    const x=Math.abs((i%size+.5)/64-1), y=Math.abs((Math.floor(i/size)+.5)/64-1);
    const r=rectangular?(x**4+y**4)**.25:Math.hypot(x,y);
    const f=rectangular?1-THREE.MathUtils.smoothstep(r,.36,1):Math.max(0,1-r*r)**3;
    bytes.set([255,255,255,Math.round(255*f)],4*i);
  }
  const tex=new THREE.DataTexture(bytes,size,size);
  tex.magFilter=tex.minFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

function decals(parent,count,options) {
  const plane=new THREE.PlaneGeometry(1,1);
  plane.rotateX(-Math.PI/2);
  const mesh=new THREE.InstancedMesh(plane,new THREE.MeshBasicMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,...options
  }),count);
  parent.add(mesh);
  return mesh;
}

export function contactShadows(parent,vehicles,hidden=()=>false) {
  const mesh=decals(parent,vehicles.length,{color:0x090b12,map:mask(true),opacity:.86});
  mesh.name='Подкузовные тени';
  mesh.frustumCulled=false;
  const item=new THREE.Object3D();
  function update(i) {
    const v=vehicles[i];
    item.position.copy(v.group.position);
    item.position.y+=.008;
    item.rotation.y=v.group.rotation.y;
    item.scale.set(v.halfWidth*2.7,1,v.length*1.22);
    if(!v.group.visible||hidden())item.scale.setScalar(0);
    item.updateMatrix();
    mesh.setMatrixAt(i,item.matrix);
    mesh.instanceMatrix.needsUpdate=true;
  }
  vehicles.forEach((v,i)=>update(i));
  return update;
}

export function addMedians({group,islands,box,cylinder,material,colliders,lampGlow,lights}) {
  const granite=['#858583','#929290','#7e807f'].map(c=>material(c,.93));
  const steel=material('#333942',.46,.55), metal=material('#aab0b4',.43,.58);
  for(const {a,b,width} of islands) {
    const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
    const ux=dx/length, uz=dz/length, yaw=Math.atan2(dx,dz);
    const point=(t,w=0)=>[a[0]+ux*t-uz*w,a[1]+uz*t+ux*w];
    colliders.push({polygon:[point(0,width/2),point(length,width/2),point(length,-width/2),point(0,-width/2)]});
    const curb=(t,w,y,d,h,surface)=>{
      const [x,z]=point(t);
      const m=box(group,w,h,d,surface,x,y,z);
      m.rotation.y=yaw;
      return m;
    };
    curb(length/2,width,.154,length,.101,steel);
    const n=Math.ceil(length/1.2);
    for(let i=0;i<n;i++)curb((i+.5)*length/n,width,.211,length/n-.014,.086,granite[i%3]);
    const posts=Math.max(1,Math.round(length/6.4));
    for(let i=0;i<posts;i++) {
      const t=(i+.5)*length/posts,[x,z]=point(t);
      curb(t,.27,.325,.28,.15,metal);
      cylinder(group,.05,.077,3.98,steel,x,2.38,z,10);
      cylinder(group,.09,.09,.17,metal,x,4.32,z,10);
      curb(t,.86,4.4,.09,.065,steel);
      for(const side of [-1,1]) {
        const [u,v]=point(t,.45*side);
        const hood=box(group,.38,.085,.24,metal,u,4.42,v);
        hood.rotation.y=yaw;
        const led=box(group,.33,.025,.2,lampGlow,u,4.365,v);
        led.rotation.y=yaw;
      }
      lights.push([x,z]);
    }
    for(const t of [.18,length-.18]) {
      const [x,z]=point(t);
      cylinder(group,.052,.07,.8,'#c73e23',x,.65,z,10);
      for(const y of [.83,.96])cylinder(group,.061,.063,.065,'#f3eee1',x,y,z,10);
    }
  }
}

export function lightPools(group,lights) {
  const pools=decals(group,lights.length,{map:mask(false),color:0xffcb89,opacity:.24,blending:THREE.AdditiveBlending});
  pools.name='Свет фонарей';
  const matrix=new THREE.Matrix4();
  lights.forEach(([x,z],i)=>pools.setMatrixAt(i,matrix.makeScale(8.7,1,8.7).setPosition(x,CAMPUS_GRADE+.009,z)));
  pools.visible=false;
  return pools;
}
