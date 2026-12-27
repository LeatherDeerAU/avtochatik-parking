import * as THREE from 'three';
import { contactShadows } from './parking-surfaces.js';
import { CAMPUS_GRADE } from './building-plan.js';
import { hitsFootprint } from './footprint-collision.js';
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
  contactShadows(group,vehicles);
  // Only install after the original reflection meshes for the city are
  // ready. They are immutable, and their steering and paint remain separate.
  let batches;
  function install(cars){
    if(batches)return;
    const body=new THREE.MeshStandardMaterial({roughness:.27,metalness:.43});
    const details=new THREE.MeshStandardMaterial({roughness:.484,metalness:.18,vertexColors:true});
    const result=[];
    for(const [style,model] of [6,0,4].entries()){
      const slots=vehicles.filter(v=>v.style===style).map(v=>{
        const c=v.group.position.clone();c.y+=.8;
        return {matrix:v.group.matrix,paint:new THREE.Color(v.color),bounds:new THREE.Sphere(c,2.95)};
      });
      if(!slots.length)continue;
      const parts=vehicleParts(cars[model].lowDetail,style);
      const pair=parts.map((geometry,index)=>{
        const mesh=new THREE.InstancedMesh(geometry,index?details:body,slots.length);
        mesh.name='Гостевые машины';
        mesh.frustumCulled=false;mesh.receiveShadow=true;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if(!index){
          mesh.setColorAt(0,slots[0].paint);
          mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        }
        let total;
        mesh.onBeforeShadow=()=>{total=mesh.count;mesh.count=mesh.userData.shaded};
        mesh.onAfterShadow=()=>{mesh.count=total};
        mesh.count=0;
        return mesh;
      });
      result.push({slots,pair,active:[],rest:[]});
    }
    for(const batch of result)group.add(...batch.pair);
    batches=result;
  }
  const shadow=new THREE.Sphere();
  function cull(visible,sun,clip,night){
    if(!batches)return;
    for(const {slots,pair:[shell,trim],active,rest} of batches){
      let n=0,changed=false;
      rest.length=0;
      for(const row of slots){
        const {bounds}=row,lit=bounds.center.distanceToSquared(sun)<=75*75;
        if(!visible(bounds)){
          if(!lit)continue;
          // The longest shadow of a 2 m roof at dusk reaches 6.82 m.
          // Keep the entire swept volume, even with its base off screen.
          shadow.copy(bounds);
          shadow.center.x+=night?2.86:.69;
          shadow.center.z+=night?1.86:.69;
          shadow.radius+=night?3.9:1.55;
          if(!clip.intersectsSphere(shadow))continue;
        }
        if(!lit){rest.push(row);continue}
        if(active[n]!==row)changed=true;
        active[n++]=row;
      }
      shell.userData.shaded=trim.userData.shaded=n;
      shell.castShadow=trim.castShadow=n>0;
      for(const row of rest){
        if(active[n]!==row)changed=true;
        active[n++]=row;
      }
      shell.count=trim.count=n;
      shell.visible=trim.visible=n>0;
      if(!n||!changed)continue;
      for(let i=0;i<n;i++){
        const row=active[i];
        shell.setMatrixAt(i,row.matrix);trim.setMatrixAt(i,row.matrix);
        shell.setColorAt(i,row.paint);
      }
      shell.instanceMatrix.needsUpdate=trim.instanceMatrix.needsUpdate=true;
      shell.instanceColor.needsUpdate=true;
    }
  }
  return {vehicles,install,cull};
}

// Fit an existing rig to the original bay length. Combine its opaque
// exterior into two indexed draws, using vertex colours for trim and
// neutral window reflections in place of several transparent interiors.
function vehicleParts(root,style){
  root.updateWorldMatrix(true,true);
  const local=new THREE.Matrix4().copy(root.matrixWorld).invert();
  const batches=[0,1].map(()=>({p:[],n:[],c:[],indices:[]}));
  const q=new THREE.Vector3(),extent=new THREE.Box3();
  const glass=new THREE.Color('#233341'),wheels=[];
  root.traverse(o=>{
    if(o.userData.wheel){
      const pivot=new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(local);
      wheels.push([pivot,o.userData.radius]);return;
    }
    if(!o.isMesh)return;
    for(let p=o;p&&p!==root;p=p.parent)if(p.userData.wheel||p.userData.caliperFor)return;
    const {index,attributes:{position,normal}}=o.geometry;
    const m=o.material,name=m.name;
    if(/cabin|instrument panel|inner glazing|Seat bolster|Sport stitching|suspension|brake apertures|clear lamp lenses|headlight lenses/.test(name))return;
    const paint=['New_Material','UNI-V dark grey paint','Golf white paint'].includes(name);
    const dst=batches[+!paint],first=dst.p.length/3;
    const transform=new THREE.Matrix4().multiplyMatrices(local,o.matrixWorld);
    const rotate=new THREE.Matrix3().getNormalMatrix(transform);
    const colour=m.color.clone();
    const glazing=/glazing|Glass/.test(name);
    if(glazing)colour.copy(glass);
    else if(/rear lens|tail lights|ZC stop|brake lights/.test(name))colour.set('#ae1422');
    else if(/Diamond cut|alloy wheels/.test(name))colour.set('#969ba2');
    else if(m.map)colour.set(/Lhdp|Puncheff/.test(name)?'#b4c6d7':'#1f2731');
    for(let i=0;i<position.count;i++){
      q.fromBufferAttribute(position,i).applyMatrix4(transform);
      extent.expandByPoint(q);
      dst.p.push(q.x,q.y,q.z);
      q.fromBufferAttribute(normal,i).applyNormalMatrix(rotate);
      dst.n.push(q.x,q.y,q.z);
      if(!paint)dst.c.push(colour.r,colour.g,colour.b);
    }
    const offset=dst.indices.length;
    for(let i=0;i<(index?.count??position.count);i++)dst.indices.push(first+(index?index.getX(i):i));
    if(glazing){
      // Some side panes have opposite winding. Keep the outside opaque
      // from either direction while leaving the other trim single sided.
      const last=dst.indices.length;
      for(let i=0;i<position.count;i++){
        const j=(first+i)*3;
        dst.p.push(dst.p[j],dst.p[j+1],dst.p[j+2]);
        dst.n.push(-dst.n[j],-dst.n[j+1],-dst.n[j+2]);
        dst.c.push(colour.r,colour.g,colour.b);
      }
      for(let i=last-1;i>=offset;i--)dst.indices.push(dst.indices[i]+position.count);
    }
  });
  if(wheels.length!==4)throw Error('Missing visitor wheel');
  for(const [p,radius] of wheels)parkedWheel(batches[1],p,radius,style);
  extent.min.y=0;
  const center=extent.getCenter(q),size=extent.getSize(new THREE.Vector3());
  return batches.map(({p,n,c,indices})=>{
    if(!indices.length)throw Error('Missing visitor body or trim');
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
    if(c.length)g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
    g.setIndex(indices);
    return g.translate(-center.x,-extent.min.y,-center.z).scale(Math.min(1,1.96/size.x),1,4.44/size.z);
  });
}

// Preserve each original axle. A stationary tyre needs the profile and
// spokes on the outside, not suspension bolts behind the brake disc.
function parkedWheel(dst,p,r,style){
  const side=Math.sign(p.x),width=[.112,.095,.113][style];
  const count=[7,5,5][style],segments=28,turn=Math.PI*2;
  const black=[.008,.009,.012],silver=[.39,.43,.48],metal=[.08,.091,.105];
  function vertex(x,v,a,nx,nr,c){
    const y=Math.cos(a),z=Math.sin(a);
    dst.p.push(p.x+side*x*width,r+v*r*y,p.z+v*r*z);
    dst.n.push(side*nx,nr*y,nr*z);
    dst.c.push(...c);
    return dst.p.length/3-1;
  }
  function face(a,b,c){if(side<0)dst.indices.push(c,b,a);else dst.indices.push(a,b,c)}
  const profile=[
    [-.94,.76,-1,0,black],[-.91,.944,-.8,.6,black],
    [-.76,.995,0,1,black],[.82,.995,0,1,black],
    [1,.93,.91,.412,black],[1,.74,1,0,black],
    [.99,.692,1,0,black],[1.025,.676,1,0,silver],
    [1.035,.614,1,0,silver],[.84,.591,.35,-.937,metal],
    [.48,.557,1,0,black],[.49,.495,1,0,metal],[.5,.04,1,0,metal]
  ];
  let last;
  for(const [x,v,axial,radial,c] of profile){
    const first=dst.p.length/3;
    for(let i=0;i<segments;i++)vertex(x,v,turn*i/segments,axial,radial,c);
    if(last!==undefined)for(let i=0;i<segments;i++){
      const j=(i+1)%segments;
      face(last+i,last+j,first+i);face(first+i,last+j,first+j);
    }
    last=first;
  }
  for(let i=0;i<count;i++){
    const a=turn*i/count;
    for(const dir of [-1,1]){
      const arm=(v,t,x,n,c)=>vertex(x,v,a+dir*t,n,Math.sqrt(Math.max(0,1-n*n)),c);
      const h=arm(.102,0,1.052,1,metal),j=arm(.2,.24,1.07,.965,silver);
      const k=arm(.63,style===0?.178:.267,1.03,1,silver);
      const l=arm(.64,style===0?.11:.171,1.041,.991,silver);
      const m=arm(.231,.011,1.072,.983,silver);
      if(dir>0){face(h,m,j);face(m,k,j);face(m,l,k)}
      else{face(h,j,m);face(m,j,k);face(m,k,l)}
    }
  }
  const cap=vertex(1.13,0,0,1,0,metal);
  let prev;
  for(let i=0;i<=12;i++){
    const j=vertex(1.11,.145,turn*i/12,.96,.28,silver);
    if(i)face(cap,prev,j);
    prev=j;
  }
}

