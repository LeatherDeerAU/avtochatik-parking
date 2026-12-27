import {blocks,districtWays,layDistrict,furnishDistrict} from './feodosiyskaya.js';
import {factories,streets} from './assets/polustrovo.js';
import {extendedWays,riverRoads,riverfront} from './polustrovo.js';
import * as THREE from 'three';
import { mergeGeometries } from './assets/BufferGeometryUtils.js';
import { roadTexture, pavingMaterial, addMedians, lightPools } from './parking-surfaces.js?v=race3';
import { parkVisitors } from './parked-cars.js';
import { campusLayout } from './assets/benois-layout.js';
import { createParkingLayout,selectMeetingBays } from './parking-layout.js?v=20261213';
import { addBenoisElevation, addBenoisRoof } from './benois-architecture.js?v=20261213';
import { addFerrumElevation, addFerrumRoof } from './ferrum-architecture.js?v=20261214b';
import { addSportsCourts } from './sports-courts.js?v=3';
import { mergeSurfaceRings, subtractSurfaceRegions, createCrossingMarkings } from './surface-layout.js';
import { campusLandmarks } from './campus-landmarks.js';
import { addCampusCanopy } from './campus-canopies.js';
import { createBuildingPlans, CAMPUS_GRADE } from './building-plan.js';

// Static opaque campus parts have a single UV set and flat Float32
// attributes. Write the transformed vertices directly into the final
// arrays. Shared source vertices keep their indices and UV seams.
export function batchCampus(meshes){
  let count=0,vertices=0,indexed=false;
  for(const {geometry:g} of meshes){
    const a=g.attributes;
    if(Object.keys(a).length!==3||!a.position||!a.normal||!a.uv||
       a.position.itemSize!==3||a.normal.itemSize!==3||a.uv.itemSize!==2||
       Object.keys(g.morphAttributes).length||Object.values(a).some(x=>
         x.count!==a.position.count||x.isInterleavedBufferAttribute||x.normalized||!(x.array instanceof Float32Array))){
      return mergeGeometries(meshes.map(m=>{
        const baked=m.geometry.clone().applyMatrix4(m.matrixWorld);
        return baked.index?baked.toNonIndexed():baked;
      }),false);
    }
    vertices+=a.position.count;
    indexed ||= !!g.index;
    count+=g.index?.count??a.position.count;
  }
  const position=new Float32Array(vertices*3),normal=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
  const index=!indexed?null:vertices>65535?new Uint32Array(count):new Uint16Array(count);
  const v=new THREE.Vector3(),n=new THREE.Matrix3();
  let first=0,cursor=0;
  for(const {geometry:g,matrixWorld:m} of meshes){
    const a=g.attributes,points=a.position.count;
    n.getNormalMatrix(m);
    for(let i=0;i<points;i++){
      const target=(first+i)*3;
      v.fromBufferAttribute(a.position,i).applyMatrix4(m).toArray(position,target);
      v.fromBufferAttribute(a.normal,i).applyNormalMatrix(n).toArray(normal,target);
    }
    uv.set(a.uv.array,first*2);
    if(index){
      if(g.index)for(const id of g.index.array)index[cursor++]=first+id;
      else for(let j=0;j<points;j++)index[cursor++]=first+j;
    }
    first+=points;
  }
  const merged=new THREE.BufferGeometry();
  merged.setAttribute('position',new THREE.BufferAttribute(position,3));
  merged.setAttribute('normal',new THREE.BufferAttribute(normal,3));
  merged.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  if(index)merged.setIndex(new THREE.BufferAttribute(index,1));
  return merged;
}


// Geographic outlines are OSM data (ODbL). Facades and landscaping are original,
// approximate game scenery; photographs and map tiles are not used as textures.
export function buildBenoisCampus({box,cylinder,sphere,sign,material,asphaltTexture,facadeTexture,vehicleCount=4,neighbourhood}) {
  const group=new THREE.Group(); group.name='Бенуа · вся территория';
  const colliders=[], lamps=[], mapFeatures=[], parkingSpots=[];
  const origin=[30.40495,59.95935], heading=Math.PI/6;
  const project=([lon,lat])=>{
    const east=(lon-origin[0])*111320*Math.cos(origin[1]*Math.PI/180), north=(lat-origin[1])*111320;
    return [east*Math.sin(heading)+north*Math.cos(heading),east*Math.cos(heading)-north*Math.sin(heading)];
  };
  let seed=78183;
  const random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  const features=campusLayout.features.map(feature=>({...feature,
    geometry:{...feature.geometry,coordinates:convert(feature.geometry.coordinates)}}));
  function convert(coords){return typeof coords[0]==='number'?project(coords):coords.map(convert);}
  function polygons(feature){return feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.type==='MultiPolygon'?feature.geometry.coordinates:[];}
  function lines(feature){return feature.geometry.type==='LineString'?[feature.geometry.coordinates]:feature.geometry.type==='MultiLineString'?feature.geometry.coordinates:[];}
  function inside(point,ring){let result=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])result=!result;
  }return result;}
  function segmentDistance(p,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);}
  function center(ring){const pts=ring.slice(0,-1);return pts.reduce((a,p)=>[a[0]+p[0]/pts.length,a[1]+p[1]/pts.length],[0,0]);}
  const tags=f=>f.properties.tags||{};
  const buildingFeatures=features.filter(f=>tags(f).building&&tags(f).building!=='no');
  const buildingPlans=createBuildingPlans([...buildingFeatures,...factories]);
  const districtPlans=createBuildingPlans(blocks);
  const parkings=features.filter(f=>tags(f).amenity==='parking').flatMap(polygons).map(p=>p[0]);
  const parks=features.filter(f=>['park','garden'].includes(tags(f).leisure)||['grass','forest','recreation_ground'].includes(tags(f).landuse)||['wood','scrub','grassland'].includes(tags(f).natural)).flatMap(polygons).map(p=>p[0]);
  const waters=features.filter(f=>tags(f).natural==='water'||tags(f).water).flatMap(polygons).map(p=>p[0]);
  const roads=[];
  const buildingRings=buildingFeatures.flatMap(f=>polygons(f).map(poly=>poly[0]));
  const turf=roadTexture();
  turf.repeat.set(77,77);
  const groundMat=new THREE.MeshStandardMaterial({color:'#8a995e',map:turf,roughness:1});
  const lawn=new THREE.MeshStandardMaterial({color:'#889957',map:turf.clone(),roughness:1});
  lawn.map.repeat.set(.5,.5);
  const paving=pavingMaterial(turf);
  const pavement=turf.clone();
  pavement.repeat.set(1,1);
  const asphalt=new THREE.MeshStandardMaterial({color:'#878993',map:pavement,roughness:.92});
  const markings=new THREE.MeshStandardMaterial({color:'#e4e3df',map:pavement,roughness:.84,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  markings.color.multiplyScalar(2.32);
  const paint=material('#e4e3cf');
  paint.polygonOffset=true;paint.polygonOffsetFactor=-1;paint.polygonOffsetUnits=-1;
  const lampGlow=new THREE.MeshStandardMaterial({color:'#fff1cc',emissive:'#ffd8a6',emissiveIntensity:.15});
  box(group,3100,.8,3100,groundMat,0,-.5,0).layers.set(2);
  const asphaltRings=[],sidewalkRings=[],shoulderRings=[];
  for(const plan of buildingPlans){
    if(plan.osmId==='1067792743')sidewalkRings.push(plan.outer);
    if(plan.kind==='benois')for(const {a,b,normal} of plan.facades){
      if(normal[1]>-.5)continue;
      const outside=([x,z])=>[x+normal[0]*4.3,z+normal[1]*4.3];
      sidewalkRings.push([a,b,outside(b),outside(a)]);
    }
  }
  function drawPolygon(ring,mat,y=.105,holes=[]){
    const shape=new THREE.Shape(ring.map(p=>new THREE.Vector2(p[0],-p[1])));
    for(const hole of holes)shape.holes.push(new THREE.Path(hole.map(p=>new THREE.Vector2(p[0],-p[1]))));
    const geometry=new THREE.ShapeGeometry(shape);
    // Every asphalt surface uses the same world-space UVs. Crossing road strips
    // must not fight over different copies of a stretched noise texture.
    if(mat===asphalt||mat===markings||mat===lawn){const p=geometry.attributes.position,uv=geometry.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/13,p.getY(i)/13);}
    const mesh=new THREE.Mesh(geometry,mat);mesh.rotation.x=-Math.PI/2;mesh.position.y=y;mesh.receiveShadow=true;group.add(mesh);return mesh;
  }
  function polygon(ring,mat,y=.105){
    if(mat===asphalt){asphaltRings.push(ring);return;}
    if(mat===paving){(y>.12?sidewalkRings:shoulderRings).push(ring);return;}
    return drawPolygon(ring,mat,y);
  }
  function flatStrip(a,b,width,mat,y=.105){
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);if(length<.01)return;
    const nx=-dz/length*width/2,nz=dx/length*width/2;
    return polygon([[a[0]+nx,a[1]+nz],[b[0]+nx,b[1]+nz],[b[0]-nx,b[1]-nz],[a[0]-nx,a[1]-nz]],mat,y);
  }
  function strip(a,b,width,mat,y=.11){
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<.1)return;
    const mesh=box(group,width,.025,length,mat,(a[0]+b[0])/2,y,(a[1]+b[1])/2);
    mesh.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);mesh.castShadow=false;return mesh;
  }
  const linePoints=(a,b,step)=>{const len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.floor(len/step);return Array.from({length:n},(_,i)=>[a[0]+(b[0]-a[0])*(i+.5)/n,a[1]+(b[1]-a[1])*(i+.5)/n]);};
  const parkCut=features.find(f=>Number(f.properties.osmId)===374105919);
  const oldGarden=parkCut&&polygons(parkCut)[0]?.[0];
  for(const ring of parks){if(neighbourhood&&ring===oldGarden)continue;polygon(ring,lawn,.075);mapFeatures.push({kind:'park',ring});}
  for(const ring of parkings){polygon(ring,asphalt);mapFeatures.push({kind:'parking',ring});}
  for(const feature of features){
    const t=tags(feature);
    if(!t.highway)continue;
    const walk=['footway','path','pedestrian','steps','cycleway'].includes(t.highway);
    const crossing=walk&&t.footway==='crossing';
    const width=Number.parseFloat(t.width)|| (walk?2.6:t.service==='parking_aisle'?5.5:['primary','secondary','tertiary'].includes(t.highway)?10:6.5);
    for(const line of lines(feature)){
      if(districtWays.has(Number(feature.properties.osmId))||neighbourhood?.replace.has(Number(feature.properties.osmId)))continue;
      roads.push({id:feature.properties.osmId,line,width,walk,crossing,tags:t});
      if(extendedWays.has(Number(feature.properties.osmId)))continue;
      mapFeatures.push({kind:walk?'path':'road',line,width});
      for(let i=1;i<line.length;i++){
        const a=line[i-1],b=line[i];
        if(crossing)continue;
        if(walk)flatStrip(a,b,width,paving,.18);
        else{
          // Aisles inside a parking polygon already have an asphalt surface.
          // There is no raised outline running across the middle of the lot.
          if(t.service!=='parking_aisle')flatStrip(a,b,width+.8,paving,.09);
          flatStrip(a,b,width,asphalt,.105);
        }
        if(!walk&&t.service!=='parking_aisle'&&Math.hypot(b[0]-a[0],b[1]-a[1])>10){
          const length=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;
          for(const p of linePoints(a,b,6))flatStrip([p[0]-dx,p[1]-dz],[p[0]+dx,p[1]+dz],.1,paint,.109);
        }
      }
    }
  }
  // A long mapped pedestrian route is not a continuous zebra. Only paint the
  // parts that actually cross vehicle lanes, with gaps at paths and islands.
  // Thin edge lines continue between the zebra sections without painting
  // pedestrian stripes down the full length of the car park.
  const path=roads.find(r=>String(r.id)==='514312109');
  if(path)for(const edge of [-1,1])for(let i=1;i<path.line.length;i++){
    const offset=([x,z])=>[x+edge*(path.width/2+.18),z];
    flatStrip(offset(path.line[i-1]),offset(path.line[i]),.075,markings,.109);
  }
  const crossingMarkings=createCrossingMarkings(roads);
  for(const stripe of crossingMarkings)flatStrip(stripe.a,stripe.b,stripe.width,markings,.109);
  riverRoads({flatStrip,polygon,asphalt,paving,markings,mapFeatures});
  const outerParking=layDistrict({polygon,flatStrip,asphalt,paving,markings,mapFeatures});
  // Baking the district uses exactly these campus polygons. The browser
  // reuses the triangulated union, including shared edges across cell borders.
  let asphaltSurfaces,sidewalkSurfaces,shoulderSurfaces;
  if(!neighbourhood?.baked){
    neighbourhood?.pave?.({asphaltRings,sidewalkRings,shoulderRings});
    asphaltSurfaces=mergeSurfaceRings(asphaltRings);
    sidewalkSurfaces=subtractSurfaceRegions(mergeSurfaceRings(sidewalkRings),asphaltSurfaces);
    shoulderSurfaces=subtractSurfaceRegions(mergeSurfaceRings(shoulderRings),asphaltSurfaces);
    if(!neighbourhood?.pave){
      for(const [outer,...holes] of asphaltSurfaces)drawPolygon(outer,asphalt,.105,holes).name='Unified campus asphalt';
      for(const [outer,...holes] of sidewalkSurfaces)drawPolygon(outer,paving,.18,holes);
      for(const [outer,...holes] of shoulderSurfaces)drawPolygon(outer,paving,.09,holes);
    }
  }
  for(const ring of waters){polygon(ring,material('#609a98',.25,.22),.035);colliders.push({polygon:ring});mapFeatures.push({kind:'water',ring});}

  const parkingPlan=createParkingLayout({roads,parkings,buildings:buildingRings});
  parkingSpots.push(...parkingPlan.bays);
  for(const [a,b] of parkingPlan.markings)flatStrip(a,b,.095,markings,.109);
  const lights=[];
  addMedians({group,islands:parkingPlan.islands,box,cylinder,material,colliders,lampGlow,lights});

  const facades=new Map();
  function windowTexture(color){
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const ctx=canvas.getContext('2d');
    ctx.fillStyle=color;ctx.fillRect(0,0,256,256);
    for(let row=0;row<4;row++)for(let col=0;col<4;col++){
      const x=col*64+11,y=row*64+12;
      ctx.fillStyle='#24201d44';ctx.fillRect(x-4,y-4,47,45);
      ctx.fillStyle='#303338';ctx.fillRect(x-1,y-1,41,38);
      const g=ctx.createLinearGradient(0,y,0,y+35);
      g.addColorStop(0,'#7494a4');g.addColorStop(1,'#21313e');
      ctx.fillStyle=g;ctx.fillRect(x,y,39,36);
      if((row*7+col*5)%4===0){
        ctx.fillStyle='#9eabaeaa';ctx.fillRect(x,y,39,12+row*4);
      }
      ctx.fillStyle='#4b4c4a';ctx.fillRect(x+17,y,3,36);ctx.fillRect(x,y+9,39,2);
      ctx.fillStyle='#c2b9ae';ctx.fillRect(x-4,y+36,47,2);
      ctx.fillStyle='#1f181738';ctx.fillRect(x-11,y+49,64,3);
      ctx.fillStyle='#fadcad4d';ctx.fillRect(x-11,y+52,64,1);
    }
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;return tex;
  }
  for(const plan of [...buildingPlans,...districtPlans]){
    const {tags:t,levels,height,outer:ring,holes}=plan,benois=plan.kind==='benois',ferrum=plan.kind==='ferrum';
    const tint=benois?'#2e4348':ferrum?'#243b45':/brick/.test(t['building:material']||'')?'#a76e51':['#bdc2b5','#c1bba3','#a3afa7','#9b7d68'][districtPlans.includes(plan)?Number(plan.osmId)%4:Math.floor(random()*4)];
      if(plan.kind==='canopy'){
        const busStop=plan.osmId==='1067792743';
        addCampusCanopy({group,ring,busStop,box,sign,material,colliders});
        mapFeatures.push({kind:'canopy',ring});
        continue;
      }
      const shape=new THREE.Shape(ring.map(p=>new THREE.Vector2(p[0],-p[1])));
      for(const hole of holes)shape.holes.push(new THREE.Path(hole.map(p=>new THREE.Vector2(p[0],-p[1]))));
      const mesh=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false}),material(tint,.65,.1));
      mesh.rotation.x=-Math.PI/2;mesh.position.y=CAMPUS_GRADE;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
      colliders.push({polygon:ring,holes});mapFeatures.push({kind:plan.kind,ring,holes,height,name:plan.name});
      const mainEdge=[...plan.facades].filter(e=>!e.inner).sort((a,b)=>b.length-a.length)[0];
      for(const [i,edge] of plan.facades.entries()){
        const {a,b,length:len,yaw,normal}=edge;if(len<2)continue;
        if(benois){
          addBenoisElevation({group,ring,height,edgeIndex:i,edge,rear:normal[1]<-.5,facadeTexture,sign});
          continue;
        }
        if(ferrum){
          addFerrumElevation({group,ring,height,levels,edgeIndex:i,edge,name:/II/.test(plan.name)?'FERRUM II':'FERRUM I',sign,main:edge===mainEdge});
          continue;
        }
        if(!facades.has(tint))facades.set(tint,new THREE.MeshStandardMaterial({map:windowTexture(tint),roughness:.8,metalness:.04,side:THREE.DoubleSide}));
        // Raised parapet caps and stone plinths stop the window grid at grade.
        const cap=box(group,len+.09,.33,.41,material('#555354',.67,.22),
          (a[0]+b[0])/2,height+.15,(a[1]+b[1])/2);
        cap.rotation.y=yaw;
        const plinth=box(group,len,.46,.34,material('#494749',.75),
          (a[0]+b[0])/2,.3,(a[1]+b[1])/2);
        plinth.rotation.y=yaw;
        const plane=new THREE.PlaneGeometry(len,height),uv=plane.attributes.uv;
        for(let v=0;v<uv.count;v++)uv.setXY(v,uv.getX(v)*Math.max(1,Math.round(len/2.95))/4,uv.getY(v)*levels/4);
        const wall=new THREE.Mesh(plane,facades.get(tint));
        wall.position.set((a[0]+b[0])/2+normal[0]*.03,height/2+.1,(a[1]+b[1])/2+normal[1]*.03);wall.rotation.y=yaw;wall.receiveShadow=true;group.add(wall);
      }
      if(benois)addBenoisRoof({group,ring,holes,height,center:plan.roofAnchor});
      if(ferrum)addFerrumRoof({group,ring,holes,height,center:plan.roofAnchor,variant:Number(/II/.test(plan.name))+1});
  }

  const courtCenter=project([30.40460,59.95987]);
  // The authored 2026 courts replace the coarse OSM pitch surfaces here.
  // Rendering both produced overlapping courts, lines and fences.
  const pitches=features.filter(f=>tags(f).leisure==='pitch'&&polygons(f).every(([ring])=>Math.hypot(center(ring)[0]-courtCenter[0],center(ring)[1]-courtCenter[1])>65));
  function fence(a,b,height=3){
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    for(const p of [...linePoints(a,b,4),a,b])cylinder(group,.035,.045,height,'#3d5852',p[0],height/2,p[1],6);
    for(const y of [.4,1,1.6,2.2,height]){const m=strip(a,b,.025,material('#687f70'),y);if(m)m.castShadow=false;}
  }
  for(const f of pitches)for(const [ring] of polygons(f)){
    polygon(ring,material('#ad6e5d'),.153);mapFeatures.push({kind:'pitch',ring});
    const c=center(ring),inner=ring.map(p=>[c[0]+(p[0]-c[0])*.89,c[1]+(p[1]-c[1])*.89]);polygon(inner,material('#708e6b'),.156);
    for(let i=1;i<inner.length;i++)strip(inner[i-1],inner[i],.08,paint,.18);
    for(let i=1;i<ring.length;i++)fence(ring[i-1],ring[i]);
  }
  addSportsCourts({group,center:courtCenter,material,colliders,mapFeatures});

  const fenceMaterial=material('#465650',.62,.35),wallMaterial=material('#9a9d92',.88);
  const pitchRings=mapFeatures.filter(f=>f.kind==='pitch').map(f=>f.ring);
  for(const feature of features){
    const t=tags(feature);if(!t.barrier||['kerb','entrance'].includes(t.barrier))continue;
    if(feature.geometry.type==='Point'){
      const [x,z]=feature.geometry.coordinates;
      if(t.barrier==='lift_gate'){
        if([1409538756,1852969465].includes(Number(feature.properties.osmId))){
          // Raised outbound and inbound arms. Keep both lanes clear.
          const side=z<-72?-3.2:3.2;
          cylinder(group,.13,.16,1.3,'#454e56',x,.74,z+side,8);
          box(group,.12,3.8,.12,'#fcf3de',x,3.1,z+side);
          for(let j=0;j<4;j++)box(group,.135,.34,.135,'#cc4536',x,1.45+j*.95,z+side);
          continue;
        }
        let nearest=null;
        for(const road of roads.filter(r=>!r.walk))for(let i=1;i<road.line.length;i++){
          const a=road.line[i-1],b=road.line[i],distance=segmentDistance([x,z],a,b);
          if(!nearest||distance<nearest.distance)nearest={a,b,distance};
        }
        const yaw=nearest?Math.atan2(-(nearest.b[1]-nearest.a[1]),nearest.b[0]-nearest.a[0])+Math.PI/2:0;
        cylinder(group,.1,.13,1.25,'#4d5753',x, .72,z,8);
        const arm=box(group,3.8,.09,.12,'#d8d8c7',x,1.18,z);arm.rotation.y=yaw;arm.castShadow=false;
        for(const offset of [-1.35,-.45,.45,1.35]){const stripe=box(group,.32,.095,.125,'#b25e49',x+Math.cos(yaw)*offset,1.18,z-Math.sin(yaw)*offset);stripe.rotation.y=yaw;stripe.castShadow=false;}
      }else if(t.barrier==='bollard')cylinder(group,.1,.13,.85,fenceMaterial,x,.52,z,8);
      else if(t.barrier==='turnstile'){cylinder(group,.055,.07,1.05,fenceMaterial,x,.62,z,8);box(group,.75,.045,.045,fenceMaterial,x,1.02,z);}
      continue;
    }
    if(!['fence','wall','retaining_wall'].includes(t.barrier))continue;
    const barrierLines=feature.geometry.type==='Polygon'?polygons(feature).map(p=>p[0]):lines(feature);
    for(const line of barrierLines)for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
      if(pitchRings.some(ring=>inside(mid,ring)))continue;
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.1)continue;
      const height=Number.parseFloat(t.height)||(t.barrier==='fence'?1.45:1.05),yaw=Math.atan2(dx,dz);
      if(t.barrier==='fence'){
        for(const p of [...linePoints(a,b,3.2),a,b])cylinder(group,.035,.045,height,fenceMaterial,p[0],height/2+.1,p[1],6);
        for(const y of [.45,height]){const rail=strip(a,b,.035,fenceMaterial,y+.1);if(rail)rail.castShadow=false;}
      }else{
        const wall=box(group,.18,height,len,wallMaterial,mid[0],height/2+.1,mid[1]);wall.rotation.y=yaw;
      }
    }
  }

  const treePositions=[];
  function clearOfObjects(p){
    return !pitchRings.some(r=>inside(p,r))&&!buildingRings.some(r=>inside(p,r))&&!parkings.some(r=>inside(p,r))&&!waters.some(r=>inside(p,r))&&!roads.some(r=>r.line.some((b,i)=>i&&segmentDistance(p,r.line[i-1],b)<r.width/2+1.5));
  }
  for(const f of features)if(f.geometry.type==='Point'&&tags(f).natural==='tree'&&clearOfObjects(f.geometry.coordinates))treePositions.push(f.geometry.coordinates);
  for(const ring of parks){
    const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
    const count=Math.min(170,Math.floor((maxX-minX)*(maxZ-minZ)/120));
    for(let i=0;i<count*3&&treePositions.length<550;i++){const p=[minX+random()*(maxX-minX),minZ+random()*(maxZ-minZ)];if(inside(p,ring)&&clearOfObjects(p)&&treePositions.every(q=>Math.hypot(p[0]-q[0],p[1]-q[1])>5))treePositions.push(p);}
  }
  // A tree belt along the outer edges of the lot. Keep footways, courts
  // and existing buildings clear, including the side access to the west.
  for(let i=0;i<200;i++){
    const p=[79+random()*24,-41+random()*78];
    if(clearOfObjects(p)&&treePositions.every(q=>Math.hypot(p[0]-q[0],p[1]-q[1])>4.1))treePositions.push(p);
  }
  // Keep the main lawns open. Add broken tree lines along the approach to
  // Ferrum and a second belt along the street behind the business park.
  for(const [a,b] of [[[83,-98],[223,-109]],[[90,-80],[215,-89]],[[62,-103],[56,-192]],
    [[18,-208],[225,-222]],[[12,-238],[205,-246]],[[135,-128],[132,-203]],[[193,-74],[212,-25]],
    [[-145,85],[160,99]],[[-140,107],[150,109]]]){
    for(const [x,z] of linePoints(a,b,6.7)){
      const p=[x+random()*3-1.5,z+random()*3-1.5];
      if(clearOfObjects(p)&&treePositions.every(q=>Math.hypot(p[0]-q[0],p[1]-q[1])>5.6)
          &&!colliders.some(c=>c.radius&&Math.hypot(c.x-p[0],c.z-p[1])<2))treePositions.push(p);
    }
  }
  riverfront({group,box,cylinder,sign,material,colliders,lights,lampGlow,treePositions,drawPolygon});
  for(let i=treePositions.length-1;i>=0;i--){
    const p=treePositions[i];
    if(p[0]<-100&&streets.some(({line,lanes})=>line.some((q,j)=>j&&segmentDistance(p,line[j-1],q)<Math.max(3.25,lanes*1.75)+1.2)))treePositions.splice(i,1);
  }
  furnishDistrict({group,box,cylinder,sign,material,colliders,lights,lampGlow,treePositions,clearOfObjects});
  neighbourhood?.plants?.(treePositions);
  if(neighbourhood?.baked)campusLandmarks({group,box,cylinder,material,treePositions,colliders});
  for(const [x,z] of treePositions)colliders.push({x,z,radius:.28});

  for(const feature of features){
    if(feature.geometry.type!=='Point'||tags(feature).highway!=='street_lamp')continue;
    const [x,z]=feature.geometry.coordinates;
    lights.push([x+.28,z,4.94]);
    cylinder(group,.045,.075,5,'#3e5753',x,2.5,z,8);box(group,.75,.1,.22,'#3e5753',x+.28,5,z);box(group,.6,.03,.15,lampGlow,x+.28,4.94,z);
    colliders.push({x,z,radius:.18});
  }
  neighbourhood?.populate?.({mapFeatures,colliders,lights});
  lamps.push({glow:lampGlow,pools:lightPools(group,lights)});
  const selected=selectMeetingBays(parkingSpots,vehicleCount);
  const ferrumBays=selectMeetingBays(parkingSpots,vehicleCount,[145,-50]);
  const northBays=selectMeetingBays(outerParking.bays,vehicleCount,[160,-485]);
  const parking=parkVisitors(group,[...parkingSpots,...outerParking.bays],[...selected,...ferrumBays,...northBays],colliders);

  const visitors=parking.vehicles;

  // Keep per-frame drawing cheap: merge opaque static meshes by material.
  const batches=new Map(),officeWindows=new Set();group.updateMatrixWorld(true);
  group.traverse(mesh=>{if(!mesh.isMesh||mesh.isInstancedMesh||Array.isArray(mesh.material)||mesh.material.transparent)return;
    if(mesh.material.emissiveMap)officeWindows.add(mesh.material);
    const key=`${mesh.material.uuid}|${mesh.castShadow}|${mesh.receiveShadow}`;
    if(!batches.has(key))batches.set(key,{material:mesh.material,castShadow:mesh.castShadow,receiveShadow:mesh.receiveShadow,meshes:[]});
    batches.get(key).meshes.push(mesh);
  });
  const consumed=new Set(),parents=new Set(),entryMeshes=[];
  for(const batch of batches.values())if(batch.meshes.length>1){
    const geometry=batchCampus(batch.meshes);if(!geometry)continue;
    const merged=new THREE.Mesh(geometry,batch.material);merged.castShadow=batch.castShadow;merged.receiveShadow=batch.receiveShadow;group.add(merged);
    // 32K static position / normal / UV records are already 1 MiB,
    // before counting indices. The driver can see five of these batches
    // immediately on leaving the garage.
    if(geometry.attributes.position.count>=32768)entryMeshes.push(merged);
    for(const mesh of batch.meshes){consumed.add(mesh);parents.add(mesh.parent)}
  }
  // Compact the unpublished construction groups once, in stable order.
  // Removing thousands of temporary children one by one is quadratic.
  for(const parent of parents){
    let n=0;
    for(const child of parent.children){
      if(consumed.has(child))child.parent=null;
      else parent.children[n++]=child;
    }
    parent.children.length=n;
  }
  const stream=neighbourhood?.render?.({group,asphalt,paving,markings,lawn,lampGlow,officeWindows,sign});
  function placement(bays){
    const spawn=bays.map(s=>[s.position[0],CAMPUS_GRADE,s.position[1]]);
    return {spawn,angles:bays.map(s=>s.yaw)};
  }
  const {spawn,angles}=placement(selected);
  const site=features.find(f=>String(f.properties.osmId)==='7360394');
  const sitePoints=site?polygons(site).flatMap(p=>p[0]):[[-220,-155],[260,560]];
  const bounds={minX:Math.min(...sitePoints.map(p=>p[0]))-15,maxX:Math.max(...sitePoints.map(p=>p[0]))+15,minZ:Math.min(...sitePoints.map(p=>p[1]))-25,maxZ:Math.max(...sitePoints.map(p=>p[1]))+15};
  Object.assign(bounds,neighbourhood?.bounds??{minX:-411,minZ:-724,maxX:570,maxZ:211});
  const mapScale=Math.min(276/(bounds.maxX-bounds.minX),176/(bounds.maxZ-bounds.minZ));
  return {group,entryMeshes,lights,treePositions,wetMaterials:[asphalt,markings],officeWindows,colliders,lamps,waterLines:[],mapFeatures,buildingPlans,spawn,visitors,parking,markings:parkingPlan.markings,angles,limits:bounds,
    surfacePlan:{asphalt:asphaltSurfaces,sidewalks:sidewalkSurfaces,shoulders:shoulderSurfaces,crossingMarkings},
    map:{centerX:(bounds.minX+bounds.maxX)/2,centerZ:(bounds.minZ+bounds.maxZ)/2,scale:mapScale},geography:{origin,heading},parkingCount:parkingSpots.length,
    districtPlans,outerParking,stream,landmarks:{garden:neighbourhood?.parking,ferrum:placement(ferrumBays),feodosiyskaya:placement(northBays)}};
}

export function drawCampusMap(ctx,mapX,mapY,scale,location,labels=true,style={}){
  const colors={park:'#b0c397',parking:'#d0d5c9',road:'#c4cbbe',path:'#e7e6cf',water:'#95bdb5',building:'#a8ada4',benois:'#5c7978',ferrum:'#9a6b4e',pitch:'#bd9a80',canopy:'#b28d70',...style};
  for(const kind of ['park','water','parking','road','path','pitch','building','benois','ferrum','canopy'])for(const feature of location.mapFeatures){
    if(feature.kind!==kind)continue;ctx.beginPath();const points=feature.ring||feature.line;
    points.forEach((p,i)=>i?ctx.lineTo(mapX(p[0]),mapY(p[1])):ctx.moveTo(mapX(p[0]),mapY(p[1])));
    if(feature.ring){ctx.closePath();for(const hole of feature.holes||[]){hole.forEach((p,i)=>i?ctx.lineTo(mapX(p[0]),mapY(p[1])):ctx.moveTo(mapX(p[0]),mapY(p[1])));ctx.closePath();}ctx.fillStyle=colors[kind];ctx.fill('evenodd');}else{ctx.strokeStyle=colors[kind];ctx.lineWidth=Math.max(.7,feature.width*scale);ctx.stroke();}
  }
  if(!labels)return;
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 6px Arial';ctx.fillStyle='#33423d';
  ctx.fillText('ФЕОДОСИЙСКАЯ',mapX(97),mapY(-547));
  ctx.fillText('ПОЛЮСТРОВСКИЙ',mapX(450),mapY(-378));
  ctx.fillText('ПИСКАРЁВСКИЙ',mapX(270),mapY(42));
  ctx.fillText('НЕВА',mapX(-283),mapY(-121));
  ctx.fillText('СВЕРДЛОВСКАЯ НАБ.',mapX(-243),mapY(-310));
  for(const feature of location.mapFeatures){
    if(!['benois','ferrum'].includes(feature.kind))continue;
    const points=feature.ring.slice(0,-1),c=points.reduce((a,p)=>[a[0]+p[0]/points.length,a[1]+p[1]/points.length],[0,0]);
    const label=feature.kind==='benois'?'БЕНУА':/II/.test(feature.name)?'ФЕРРУМ II':'ФЕРРУМ I';
    ctx.fillText(label,mapX(c[0]),mapY(c[1]));
  }
}
