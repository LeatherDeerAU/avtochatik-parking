import * as T from 'three';

const point=(x,y,z)=>new T.Vector3(x,y,z);

function coil(){
  const points=[];
  for(let i=0;i<=96;i++){
    const t=i/96,a=t*Math.PI*11;
    points.push(point(.056*Math.cos(a),t-.5,.056*Math.sin(a)));
  }
  return new T.TubeGeometry(new T.CatmullRomCurve3(points),112,.011,7,false);
}

// Render-only, outside the network-cloned hierarchy. Endpoints are always
// sampled after the suspension and camera updates, never fed into handling.
export function offroadDetail(scene,car){
  const mini=car.assetName==='pajero-h58a';
  const body=car.modelParts[0],root=new T.Group();
  root.name=mini?'Pajero close detail':'Jimny close detail';
  root.visible=false;scene.add(root);
  let rest;
  body.traverse(o=>{if(o.userData.suspension)rest=o});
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
  const handY=mini?1.124:1.101;
  function axle([left,right]){
    const a=left.pivot.position,b=right.pivot.position,z=left.pivot.userData.restZ??a.z,dir=left.front?1:-1;
    const at=t=>vec(0,0,0).lerpVectors(a,b,t);
    const independent=mini&&left.front;
    const diff=independent?chassis(.035,.366,z):at(.54);
    if(!independent)link(at(.04),at(.96),.052,iron);
    add(round,iron,diff,.148,mini?.108:.135,.137);
    link(diff,chassis(.04,.375,0),.035,black);
    for(const w of [left,right]){
      const {pivot}=w,s=Math.sign(pivot.position.x);
      const hub=(x,y=0,d=0)=>vec(x*s,y,d).applyQuaternion(pivot.quaternion).add(pivot.position);
      // Rotor and fixed brake caliper are attached at their GLB hubs.
      link(hub(-.17),hub(-.045),.074,black);
      if(left.front)link(hub(-.15),at(s<0?.105:.895).add(vec(0,-.045,.085)),.024,iron);
      const mount=at(s<0?.126:.874);
      if(independent){
        link(diff,hub(-.075),.026,iron);
        link(mount,chassis(.26*s,.343,z-.18),.023,iron);
        link(mount,chassis(.26*s,.343,z+.18),.023,iron);
      }else link(mount,chassis(.39*s,.405,z-dir*.79),.031,iron);
      const top=chassis((mini?.451:.518)*s,mini?.765:.792,z);
      link(mount,top,1,mini?0x818b93:0x454c54,springs);
      for(const end of [mount,top])add(round,iron,end,.088,.022,.088);
      const foot=vec(0,0,0).copy(mount);foot.z-=.125*dir;foot.y-=.03;
      const cap=chassis((mini?.455:.513)*s,mini?.74:.782,z-.19*dir);
      link(mount,foot,.032,iron);
      link(foot,cap,.015,alloy);
      link(foot,vec(0,0,0).copy(foot).lerp(cap,.58),.031,mini?gold:0x98652e);
      link(cap,vec(0,0,0).copy(cap).lerp(foot,.22),.034,black);
      link(chassis(.365*s,.42,0),chassis(.365*s,.46,z+dir*.22),.052,black);
    }
    if(left.front)link(at(.105).add(vec(0,-.045,.085)),at(.895).add(vec(0,-.045,.085)),.021,iron);
  }
  function driver(){
    const x=-.319,suit=0x30414d;
    function pad(mesh,c,dx,y,z,rx,ry,rz,tilt=0){
      q.setFromAxisAngle(vec(1,0,0),tilt).premultiply(body.quaternion);
      // The Mini's headliner sits lower. Leave the hands at the steering rim.
      const headroom=mini && mesh===helmet ? .052 : 0;
      add(mesh,c,chassis(x+dx,y-headroom,z),rx,ry,rz,q);
    }
    pad(jacket,suit,0,1.005,-.175,.211,.292,.141,-.14);
    pad(jacket,black,0,1.235,-.18,.117,.106,.12);
    for(const side of [-1,1]){
      const shoulder=chassis(x+side*.181,1.165,-.149);
      const elbow=chassis(x+side*.222,.987,.035);
      const hand=chassis(x+side*.16,handY,.281);
      link(shoulder,elbow,.083,suit,jacket);
      link(elbow,hand,.067,suit,jacket);
      pad(jacket,suit,side*.18,1.156,-.149,.085,.081,.087);
      pad(jacket,suit,side*.222,.987,.035,.071,.072,.077);
      pad(jacket,black,side*.16,handY,.281,.055,.064,.053);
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
    if(rest)rest.visible=!root.visible;
    if(!root.visible)return;
    cursor=0;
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
