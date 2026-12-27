import * as T from 'three';

const point=(x,y,z)=>new T.Vector3(x,y,z);

// In the source GLB the inside barrel spans the wheel extraction boundary.
// Keep all other uses of the same two finishes (including the spare).
export function cleanJimnyShell(body,wheels,full=false){
  body.updateMatrixWorld(true);
  const p=point(0,0,0);
  body.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const name=mesh.material.name,g=mesh.geometry;
    if(full&&['Color_F03','Sierra bumpers','Pelle_Sedili','Plastica'].includes(name))soften(g);
    // Simplified meshes merge these triangles into the trim finishes.
    if(!['Color_M02','Color_M09','Panel gap','Diamond cut'].includes(name)||!g.index)return;
    const pos=g.attributes.position,ids=g.index.array,kept=[];
    const barrel=new Uint8Array(pos.count);
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
      barrel[i]=wheels.some(({pivot:{position:c}})=>
        Math.abs(p.x-c.x)<.16&&Math.hypot(p.y-c.y,p.z-c.z)<.265);
    }
    for(let i=0;i<ids.length;i+=3){
      const a=ids[i],b=ids[i+1],c=ids[i+2];
      if(!(barrel[a]&&barrel[b]&&barrel[c]))kept.push(a,b,c);
    }
    if(kept.length!==ids.length)g.setIndex(kept);
  });
}

// Share normals across coincident vertices on rounded panels only. Keep
// creases, panel gaps, original UV islands and the silhouette intact.
function soften(g){
  const {position:p,normal:n}=g.attributes,groups=new Map();
  for(let i=0;i<p.count;i++){
    const key=p.getX(i)+','+p.getY(i)+','+p.getZ(i);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(i);
  }
  const sum=point(0,0,0);
  for(const ids of groups.values()){
    if(ids.length===1)continue;
    const ns=ids.map(i=>point(0,0,0).fromBufferAttribute(n,i).normalize());
    ids.forEach((id,j)=>{
      sum.copy(ns[j]);
      for(let k=0;k<ns.length;k++)if(j!==k&&ns[j].dot(ns[k])>.76)sum.add(ns[k]);
      sum.normalize();n.setXYZ(id,sum.x,sum.y,sum.z);
    });
  }
  n.needsUpdate=true;
}

function coil(){
  const points=[];
  for(let i=0;i<=96;i++){
    const t=i/96,a=t*Math.PI*11;
    points.push(point(.056*Math.cos(a),t-.5,.056*Math.sin(a)));
  }
  return new T.TubeGeometry(new T.CatmullRomCurve3(points),112,.011,7,false);
}

// A recessed return behind the flares hides the cut ends of the stock
// bumper. It belongs to the sprung shell and has no collision shape.
function liners(wheels){
  const vertices=[];
  const profile=[[-.409,.35],[-.409,.635],[-.38,.748],[-.33,.84],[-.26,.89],
    [-.16,.906],[.16,.906],[.26,.89],[.33,.84],[.38,.748],[.401,.635],[.401,.35]];
  for(const {pivot} of wheels){
    const s=Math.sign(pivot.position.x),z=pivot.position.z;
    for(let i=1;i<profile.length;i++){
      const [a,y]=profile[i-1],[b,h]=profile[i];
      const p=[s*.442,y,z+a],q=[s*.737,y,z+a],r=[s*.737,h,z+b],t=[s*.442,h,z+b];
      vertices.push(...p,...q,...r,...p,...r,...t);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color:0x202327,roughness:.93,side:T.DoubleSide}));
  mesh.receiveShadow=true;
  return mesh;
}

// Render-only, outside the network-cloned hierarchy. Endpoints are always
// sampled after the suspension and camera updates, never fed into handling.
export function jimnyDetail(scene,car){
  const body=car.modelParts[0],root=new T.Group();
  root.name='Jimny close detail';
  root.visible=false;scene.add(root);
  const lining=liners(car.wheels);
  root.add(lining);
  // Scratch positions live for one pose. Only matrix data reaches the GPU.
  const pool=[];
  let cursor=0;
  function vec(x,y,z){
    const v=(pool[cursor++]??=new T.Vector3());
    return v.set(x,y,z);
  }
  const up=point(0,1,0),tmp=new T.Object3D(),axis=point(0,0,0);
  const steel=new T.MeshStandardMaterial({roughness:.43,metalness:.48});
  const cloth=new T.MeshStandardMaterial({roughness:.76});
  const enamel=new T.MeshStandardMaterial({roughness:.22,metalness:.29});
  const cylinder=new T.CylinderGeometry(1,1,1,24);
  const sphere=new T.SphereGeometry(1,24,16);
  const batches=[];
  function batch(geometry,material,capacity){
    const mesh=new T.InstancedMesh(geometry,material,capacity);
    mesh.frustumCulled=false;mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);batches.push(mesh);return mesh;
  }
  const bars=batch(cylinder,steel,64),round=batch(sphere,steel,16);
  const springs=batch(coil(),steel,4),jacket=batch(sphere,cloth,18),helmet=batch(sphere,enamel,12);
  const colour=new T.Color(),identity=new T.Quaternion(),q=new T.Quaternion();
  function add(mesh,c,pos,x,y,z,rotation=identity){
    tmp.position.copy(pos);tmp.quaternion.copy(rotation);tmp.scale.set(x,y,z);
    tmp.updateMatrix();
    mesh.setMatrixAt(mesh.count,tmp.matrix);
    mesh.setColorAt(mesh.count++,colour.setHex(c));
  }
  const mid=point(0,0,0);
  function link(a,b,r,c,mesh=bars){
    axis.subVectors(b,a);
    const length=axis.length();
    q.setFromUnitVectors(up,axis.normalize());
    add(mesh,c,mid.lerpVectors(a,b,.5),r,length,r,q);
  }
  const iron=0x42474c,black=0x22262b,alloy=0xadb6bc,gold=0xf49a28;
  const axles=[true,false].map(front=>car.wheels.filter(w=>w.front===front).sort((a,b)=>a.pivot.position.x-b.pivot.position.x));
  function chassis(x,y,z){
    return vec(x,y,z).applyQuaternion(body.quaternion).add(body.position);
  }
  function axle([left,right]){
    const a=left.pivot.position,b=right.pivot.position,z=a.z,dir=left.front?1:-1;
    const at=t=>vec(0,0,0).lerpVectors(a,b,t);
    link(at(.04),at(.96),.052,iron);
    add(round,iron,at(.54),.156,.128,.145);
    link(at(.54),chassis(.04,.375,0),.035,black);
    for(const w of [left,right]){
      const {pivot}=w,s=Math.sign(pivot.position.x);
      const hub=(x,y=0,d=0)=>vec(x*s,y,d).applyQuaternion(pivot.quaternion).add(pivot.position);
      // Disc, hat, calliper and steering knuckle stay inside the rotating rim.
      link(hub(-.042),hub(-.022),.148,0x6a7074);
      link(hub(-.02),hub(.016),.081,iron);
      add(round,0x9c4823,hub(-.016,.022,-.129),.036,.068,.035,pivot.quaternion);
      link(hub(-.17),hub(-.045),.074,black);
      if(left.front)link(hub(-.15),at(s<0?.105:.895).add(vec(0,-.045,.085)),.024,iron);
      const mount=at(s<0?.126:.874);
      link(mount,chassis(.39*s,.405,z-dir*.79),.031,iron);
      const top=chassis(.526*s,.825,z);
      link(mount,top,1,0x818b93,springs);
      for(const end of [mount,top])add(round,iron,end,.088,.022,.088);
      const foot=vec(0,0,0).copy(mount);foot.z-=.125*dir;foot.y-=.03;
      const cap=chassis(.516*s,.812,z-.19*dir);
      link(mount,foot,.032,iron);
      link(foot,cap,.015,alloy);
      link(foot,vec(0,0,0).copy(foot).lerp(cap,.58),.031,gold);
      link(cap,vec(0,0,0).copy(cap).lerp(foot,.22),.034,black);
      link(chassis(.365*s,.42,0),chassis(.365*s,.46,z+dir*.22),.052,black);
    }
    if(left.front)link(at(.105).add(vec(0,-.045,.085)),at(.895).add(vec(0,-.045,.085)),.021,iron);
  }
  function driver(){
    const x=-.319,suit=0x30414d;
    function pad(mesh,c,dx,y,z,rx,ry,rz,tilt=0){
      q.setFromAxisAngle(vec(1,0,0),tilt).premultiply(body.quaternion);
      add(mesh,c,chassis(x+dx,y,z),rx,ry,rz,q);
    }
    pad(jacket,suit,0,1.005,-.175,.211,.292,.141,-.14);
    pad(jacket,black,0,1.235,-.18,.117,.106,.12);
    for(const side of [-1,1]){
      const shoulder=chassis(x+side*.181,1.165,-.149);
      const elbow=chassis(x+side*.222,.987,.035);
      const hand=chassis(x+side*.16,1.124,.281);
      link(shoulder,elbow,.083,suit,jacket);
      link(elbow,hand,.067,suit,jacket);
      pad(jacket,suit,side*.18,1.156,-.149,.085,.081,.087);
      pad(jacket,suit,side*.222,.987,.035,.071,.072,.077);
      pad(jacket,black,side*.16,1.124,.281,.055,.064,.053);
      pad(jacket,gold,side*.18,1.191,-.15,.084,.019,.082);
    }
    pad(helmet,0xe6dfc9,0,1.391,-.146,.153,.176,.162);
    pad(helmet,0x171f26,0,1.414,-.097,.157,.102,.164);
    pad(helmet,0x293d4d,0,1.418,-.08,.153,.083,.154);
    pad(helmet,0xe3dbc6,0,1.327,-.092,.147,.079,.151,-.12);
    pad(helmet,0x151d27,0,1.36,-.093,.153,.028,.16,-.1);
    pad(helmet,black,0,1.304,-.089,.144,.068,.143,-.12);
    for(const side of [-1,1]){
      pad(helmet,black,side*.098,1.321,.014,.025,.009,.014);
      pad(helmet,black,side*.151,1.412,-.132,.012,.033,.033);
      pad(helmet,gold,side*.16,1.412,-.132,.007,.017,.017);
    }
  }
  return (camera,occupied)=>{
    root.visible=car.group.visible&&body.visible&&camera.position.distanceToSquared(car.group.position)<18*18;
    if(!root.visible)return;
    cursor=0;
    lining.position.copy(body.position);lining.quaternion.copy(body.quaternion);
    root.position.copy(car.group.position);root.quaternion.copy(car.group.quaternion);
    root.scale.copy(car.group.scale);
    for(const mesh of batches)mesh.count=0;
    for(const pair of axles)axle(pair);
    if(occupied)driver();
    for(const mesh of batches){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.visible=mesh.count>0;
    }
  };
}
