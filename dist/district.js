import * as T from 'three';
import {mergeGeometries} from './assets/BufferGeometryUtils.js';

// A non-navigable silhouette outside the surveyed campus, inspired by the
// brick warehouses and pale residential slabs in the aerial panorama.
export function district(campus){
  let seed=21314;
  const r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const c=document.createElement('canvas');c.width=512;c.height=512;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#72635a';ctx.fillRect(0,0,512,512);
  for(let i=0;i<16;i++)for(let j=0;j<12;j++){
    const x=i*32,y=j*42;
    ctx.fillStyle='#282c37';ctx.fillRect(x+4,y+3,23,30);
    ctx.fillStyle=r()<.17?'#edb573':'#445062';ctx.fillRect(x+6,y+5,9,25);ctx.fillRect(x+17,y+5,8,25);
    ctx.fillStyle='#a5a3a0';ctx.fillRect(x+3,y+33,25,2);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const walls=new T.MeshStandardMaterial({map,roughness:.8,emissiveMap:map,emissive:0xffb278,emissiveIntensity:.31});
  const roof=new T.MeshStandardMaterial({color:'#3e4655'});
  const mass=[],caps=[];
  for(let i=0;i<62;i++){
    const a=2*Math.PI*i/62,dist=284+36*r();
    const x=Math.sin(a)*dist,z=Math.cos(a)*dist,h=12+r()*37,w=19+r()*16;
    if(x<-218)continue;
    if(x>campus.limits.minX-22&&x<campus.limits.maxX+22&&z>campus.limits.minZ-22&&z<campus.limits.maxZ+22)continue;
    mass.push(new T.BoxGeometry(w,h,18).rotateY(a).translate(x,h/2,z));
    caps.push(new T.BoxGeometry(w+.4,.74,18.4).rotateY(a).translate(x,h,z),
      new T.BoxGeometry(8,3,6).rotateY(a).translate(x,h+1.6,z));
    if(i%4===0)caps.push(new T.CylinderGeometry(.63,1.43,h+17,10).translate(x+13,(h+17)/2,z));
  }
  // Far-bank silhouette, kept hazy in both lighting presets.
  for(let i=0;i<38;i++){
    const z=320-i*32,x=-762-Math.max(0,z*.8)-Math.max(0,-z-440)*.37-18*r();
    const h=13+17*r(),w=23+9*r();
    mass.push(new T.BoxGeometry(28,h,w).translate(x,h/2,z));
    caps.push(new T.BoxGeometry(29,.72,w+.6).translate(x,h,z),
      new T.BoxGeometry(12,2,w*.78).translate(x,h+1,z));
    if(i%11===3){
      caps.push(new T.CylinderGeometry(1.3,2.2,54,10).translate(x+22,27,z),
        new T.CylinderGeometry(1.8,1.8,1,10).translate(x+22,54,z));
    }
  }
  caps.push(new T.BoxGeometry(90,2,1270).translate(-782,.5,-270));
  if(mass.length)campus.group.add(new T.Mesh(mergeGeometries(mass),walls),new T.Mesh(mergeGeometries(caps),roof));

  // Broken drifts of fallen maple leaves avoid a uniformly speckled lot.
  const leaf=new T.Shape();
  const outline=[[0,-.7],[.09,-.22],[.56,-.34],[.49,-.13],[.93,.16],[.52,.23],[.63,.65],[.28,.5],[0,1.16],[-.28,.5],[-.63,.65],[-.52,.23],[-.93,.16],[-.49,-.13],[-.56,-.34],[-.09,-.22]];
  outline.forEach(([x,y],i)=>i?leaf.lineTo(x,y):leaf.moveTo(x,y));leaf.closePath();
  const geo=new T.ShapeGeometry(leaf).rotateX(-Math.PI/2);
  const leaves=new T.InstancedMesh(geo,new T.MeshStandardMaterial({color:'#eeba6b',roughness:.7,side:T.DoubleSide}),1450);
  const m=new T.Object3D();
  const colors=['#dd5e15','#e3942c','#753125','#e38913','#d9b346'];
  let n=0;
  for(let i=0;i<70;i++){
    const [x,z]=i<3?[[14,-6],[11.5,-4],[17,-7]][i]:campus.markings[Math.floor(r()*campus.markings.length)][0];
    for(let j=0;j<20;j++){
      const radius=.26+4*r()**2,angle=r()*Math.PI*2;
      m.position.set(x+Math.cos(angle)*radius,.117+r()*.004,z+Math.sin(angle)*radius*.56);
      m.rotation.set(r()*.08,r()*6.28,0);
      m.scale.setScalar(.024+r()*.055);
      m.updateMatrix();
      leaves.setMatrixAt(n,m.matrix);
      leaves.setColorAt(n++,new T.Color(colors[Math.floor(r()*5)]));
    }
  }
  leaves.count=n;leaves.receiveShadow=true;leaves.layers.set(2);campus.group.add(leaves);
}

export function lights(scene,campus,swift){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [x,a] of [[0,1],[.06,.94],[.125,.36],[.27,.13],[.56,.035],[1,0]])g.addColorStop(x,'rgba(255,255,255,'+a+')');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const tex=new T.CanvasTexture(canvas);
  function glint(group,x,y,z,size,color){
    const glow=new T.Sprite(new T.SpriteMaterial({map:tex,color,transparent:true,opacity:.87,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    glow.scale.set(size,size,1);glow.position.set(x,y,z);group.add(glow);
  }
  const vertices=campus.lights.map(([x,z,h=4.36])=>new T.Vector3(x,h,z));
  const lamps=new T.Points(new T.BufferGeometry().setFromPoints(vertices),
    new T.PointsMaterial({map:tex,size:5.7,color:0xffbb78,transparent:true,opacity:.87,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
  campus.group.add(lamps);
  const optic=new T.Group();swift.optic=optic;swift.group.add(optic);
  for(const s of [-1,1]){
    glint(optic,s*.608,.71,1.756,.81,0xe6f4ff);
    glint(optic,s*.674,.36,1.77,.45,0xffd69a);
  }
  const beam=new T.SpotLight(0xd6e8ff,0,15,.53,.78,1.6);
  beam.position.set(0,.66,1.88);
  beam.target.position.set(0,.06,6.35);
  // A light in a cloneable vehicle changes NUM_SPOT_LIGHTS on every
  // visibility change. That relinks the entire street and mirror in one
  // frame. Keep one projector in the district and only copy the glints.
  const projector=new T.Group();
  projector.add(beam,beam.target);campus.group.add(projector);
  function follow(){
    projector.position.copy(swift.group.position);
    projector.quaternion.copy(swift.group.quaternion);
    beam.intensity=optic.visible&&swift.group.visible?17:0;
  }
  function change(evening){
    lamps.visible=optic.visible=evening;
    follow();
  }
  change.follow=follow;
  return change;
}
