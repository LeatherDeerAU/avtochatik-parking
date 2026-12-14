import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsClearcoat } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplifyPrimitive, meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Color, CylinderGeometry, Matrix3, Matrix4, Vector3 } from '../../dist/assets/three.module.js';

await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder,
});
const project = new URL('../../',import.meta.url);
const rgb = hex => new Color(hex).toArray();
const p = new Vector3(), n = new Vector3(), value=[];
const round = x => +x.toFixed(5);

for (const kind of ['golf','cayman']) {
  const doc=await io.read(fileURLToPath(new URL(`model-sources/${kind}/source.glb`,project)));
  const root=doc.getRoot(), oldScenes=root.listScenes(), sourceNodes=root.listNodes().filter(n=>n.getMesh());
  const sourceMaterials=root.listMaterials();
  const buffer=doc.createBuffer('Prepared vehicle');
  const scene=doc.createScene(kind==='golf'?'Volkswagen Golf VIII 2022':'Porsche Cayman 987.1 2006');
  root.setDefaultScene(scene);
  const rotation=new Matrix4().makeRotationY(kind==='golf'?Math.PI/2:0);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  const sources=sourceNodes.map(node=>({node,matrix:rotation.clone().multiply(new Matrix4().fromArray(node.getWorldMatrix()))}));
  for(const {node,matrix} of sources)for(const prim of node.getMesh().listPrimitives()){
    const pos=prim.getAttribute('POSITION');
    for(let i=0;i<pos.getCount();i++){
      pos.getElement(i,value);p.fromArray(value).applyMatrix4(matrix);
      for(let c=0;c<3;c++){min[c]=Math.min(min[c],p.getComponent(c));max[c]=Math.max(max[c],p.getComponent(c));}
    }
  }
  const length=kind==='golf'?4.284:4.341,scale=length/(max[2]-min[2]);
  const normalization=new Matrix4().makeScale(scale,scale,scale).multiply(new Matrix4().makeTranslation(-(min[0]+max[0])/2,-min[1],-(min[2]+max[2])/2));
  const primitives=[];
  for(const {node,matrix} of sources)for(const prim of node.getMesh().listPrimitives()){
    const world=normalization.clone().multiply(matrix),normal=new Matrix3().getNormalMatrix(world),attributes={};
    for(const semantic of prim.listSemantics()){
      const accessor=prim.getAttribute(semantic),size=accessor.getElementSize(),array=new Float32Array(accessor.getCount()*size);
      for(let i=0;i<accessor.getCount();i++){
        accessor.getElement(i,value);
        if(semantic==='POSITION'){p.fromArray(value).applyMatrix4(world);p.toArray(value);}
        if(semantic==='NORMAL'||semantic==='TANGENT'){n.fromArray(value).applyMatrix3(normal).normalize();value[0]=n.x;value[1]=n.y;value[2]=n.z;}
        for(let c=0;c<size;c++)array[i*size+c]=value[c];
      }
      attributes[semantic]={array,size,type:accessor.getType()};
    }
    primitives.push({name:node.getName(),part:Number(node.getName().match(/_(\d{3})_wire/)?.[1]),material:prim.getMaterial(),materialIndex:sourceMaterials.indexOf(prim.getMaterial()),attributes,
      indices:prim.getIndices()?.getArray()||Uint32Array.from({length:prim.getAttribute('POSITION').getCount()},(_,i)=>i)});
  }
  function bounds(points){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const point of points)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],point[i]);hi[i]=Math.max(hi[i],point[i]);}return{min:lo,max:hi,center:lo.map((v,i)=>(v+hi[i])/2)};}
  function vertices(prim){const a=prim.attributes.POSITION.array;return Array.from({length:a.length/3},(_,i)=>Array.from(a.subarray(i*3,i*3+3)));}
  const tyreParts=primitives.filter(prim=>kind==='golf'?[11,13,15,17].includes(prim.part):prim.materialIndex===24);
  const corners=['RL','RR','FL','FR'];
  const wheelPoints=Array.from({length:4},()=>[]);
  for(const prim of tyreParts)for(const v of vertices(prim))wheelPoints[(v[0]>0?1:0)+(v[2]>0?2:0)].push(v);
  const wheels=wheelPoints.map((points,i)=>{
    assert(points.length>0,`Missing tyre ${kind} ${corners[i]}`);
    const b=bounds(points),radius=(b.max[1]-b.min[1])/2;
    const node=doc.createNode(`${corners[i]} wheel`).setTranslation(b.center).setExtras({wheel:true,corner:corners[i],front:i>=2,radius});scene.addChild(node);
    const caliper=doc.createNode(`${corners[i]} brake caliper`).setTranslation(b.center).setExtras({caliperFor:corners[i]});scene.addChild(caliper);
    return{...b,radius,node,caliper};
  });
  const clearcoat=doc.createExtension(KHRMaterialsClearcoat);
  function mat(name,color,roughness=.6,metalness=0,alpha=1){return doc.createMaterial(name).setBaseColorFactor([...rgb(color),alpha]).setRoughnessFactor(roughness).setMetallicFactor(metalness).setAlphaMode(alpha<1?'BLEND':'OPAQUE');}
  function paint(surface){return surface.setExtension('KHR_materials_clearcoat',clearcoat.createClearcoat().setClearcoatFactor(.85).setClearcoatRoughnessFactor(.19));}
  let golf,caymanPlate;
  if(kind==='golf'){
    golf={paint:paint(mat('Golf white paint','#f2f3ef',.28,.06)),interior:mat('Golf cabin','#292d2f',.94),rubber:mat('Golf tyre rubber','#171b1d',.96),trim:mat('Golf trim','#232b2d',.72),chrome:mat('Golf badges and brightwork','#b7c0c2',.26,.85),rim:mat('Golf alloy wheels','#7e878d',.3,.85),disc:mat('Golf brake discs','#343b3f',.42,.75),caliperMat:mat('Golf brake calipers','#22272a',.55,.3),glass:mat('Golf glazing','#30464b',.15,.12,.75),plate:mat('Golf number plates','#e4e6e0',.78),head:mat('Golf headlight reflectors','#aebdc2',.2,.65),lens:mat('Golf headlight lenses','#a6bcc3',.1,.08,.2),led:mat('Golf LED signatures','#d3e0df',.18,.25),headHousing:mat('Golf headlight housings','#182125',.65,.1),tail:mat('Golf tail lights','#a71b16',.25,.1)};
    golf.head.setExtras({lightRole:'headlight'});golf.led.setExtras({lightRole:'headlight'});golf.tail.setExtras({lightRole:'brake'});
  }else{
    paint(sourceMaterials[0].setName('Cayman red paint').setBaseColorFactor([...rgb('#c2241d'),1]).setMetallicFactor(.12).setRoughnessFactor(.26));
    sourceMaterials[24].setName('Cayman tyre rubber').setBaseColorFactor([...rgb('#171a1c'),1]).setMetallicFactor(0).setRoughnessFactor(.95);
    sourceMaterials[13].setName('Cayman alloy wheels').setBaseColorFactor([...rgb('#aeb7bc'),1]).setMetallicFactor(.8).setRoughnessFactor(.28);
    sourceMaterials[27].setName('Cayman glazing').setBaseColorFactor([...rgb('#30454c'),.72]).setMetallicFactor(.12).setRoughnessFactor(.15);
    sourceMaterials[21].setName('Cayman headlight lenses').setBaseColorFactor([...rgb('#c2d1d3'),.22]).setMetallicFactor(.1).setRoughnessFactor(.12);
    sourceMaterials[19].setName('Cayman headlight reflectors').setBaseColorFactor([...rgb('#cedde0'),1]).setRoughnessFactor(.21).setMetallicFactor(.35).setExtras({lightRole:'headlight'});
    sourceMaterials[9].setName('Cayman tail lights').setBaseColorFactor([...rgb('#ac211c'),1]).setRoughnessFactor(.24).setExtras({lightRole:'brake'});
    for(const i of [11,25])sourceMaterials[i].setBaseColorFactor([...rgb('#a69883'),1]).setRoughnessFactor(.88);
    sourceMaterials[1].setName('Cayman badges and brightwork').setBaseColorFactor([...rgb('#b7c0c2'),1]).setMetallicFactor(.8).setRoughnessFactor(.28);
    sourceMaterials[5].setName('Cayman wheel housings').setBaseColorFactor([...rgb('#202528'),1]).setMetallicFactor(0).setRoughnessFactor(.94);
    sourceMaterials[7].setName('Cayman tail light lens').setBaseColorFactor([...rgb('#d73a30'),.48]).setMetallicFactor(.04).setRoughnessFactor(.12).setAlphaMode('BLEND');
    caymanPlate=mat('Cayman number plate','#e4e6e0',.78);
  }
  // The FBX assigned one material to an entire door. Its disconnected surface
  // components still identify each window, seal and painted panel. Classify
  // whole components, never individual triangles across a guessed window edge.
  function components(prim){
    const a=prim.attributes.POSITION.array,parent=[],points=[],keys=new Map(),ids=[];
    for(let i=0;i<a.length;i+=3){const v=Array.from(a.subarray(i,i+3)),key=v.map(x=>x.toFixed(5)).join();if(!keys.has(key)){keys.set(key,points.length);points.push(v);parent.push(parent.length);}ids.push(keys.get(key));}
    function root(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}
    for(let t=0;t<prim.indices.length;t+=3){const a=root(ids[prim.indices[t]]),b=root(ids[prim.indices[t+1]]),c=root(ids[prim.indices[t+2]]);parent[b]=a;parent[c]=a;}
    const groups=new Map();
    for(let t=0;t<prim.indices.length;t+=3){const id=root(ids[prim.indices[t]]);if(!groups.has(id))groups.set(id,{triangles:0,min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]});const g=groups.get(id);g.triangles++;for(let j=0;j<3;j++)for(let c=0;c<3;c++){const v=points[ids[prim.indices[t+j]]][c];g.min[c]=Math.min(g.min[c],v);g.max[c]=Math.max(g.max[c],v);}}
    return t=>groups.get(root(ids[prim.indices[t]]));
  }
  function golfMaterial(part,component){
    if(part===1)return golf.interior;
    if(part===2||part===31)return golf.plate;
    if(part===3||part===7||part===18||part===25)return golf.trim;
    if(part===4)return golf.tail;
    if(part===5)return component?.triangles===216?golf.trim:golf.chrome;
    if(part===6){
      if(component.triangles===730)return golf.lens;
      if([618,416].includes(component.triangles))return golf.head;
      if(component.triangles<=182)return golf.led;
      return golf.headHousing;
    }
    if([10,12,14,16].includes(part))return golf.rim;
    if([11,13,15,17].includes(part))return golf.rubber;
    if(part===29)return golf.glass;
    if([23,24,27,28].includes(part)&&component.min[1]>.91){
      return component.triangles>=250&&component.max[1]>1.3?golf.glass:golf.trim;
    }
    if(part===21){
      if([732,720,476].includes(component.triangles))return golf.glass;
      if([294].includes(component.triangles))return golf.trim;
      if([248,216].includes(component.triangles))return golf.tail;
    }
    if(part===19){
      if(component.triangles===50)return golf.chrome;
      if([666,483,192].includes(component.triangles))return golf.trim;
      if(component.triangles===300)return golf.head;
    }
    // Part 26 is the front bumper: the large component is the painted shell,
    // everything else is grille slats, mesh and fog-light surround.
    if(part===26)return component.triangles>2000?golf.paint:golf.trim;
    return golf.paint;
  }
  let beforeTriangles=0;
  for(const prim of primitives){
    const buckets=new Map(),pos=prim.attributes.POSITION.array;
    const component=(kind==='golf'&&[5,6,19,21,23,24,26,27,28].includes(prim.part))||(kind==='cayman'&&prim.name==='Object_25')?components(prim):null;
    for(let t=0;t<prim.indices.length;t+=3){
      const ids=Array.from(prim.indices.subarray(t,t+3)),xyz=ids.map(i=>Array.from(pos.subarray(i*3,i*3+3)));
      let wheel=-1,caliper=false;
      if(kind==='golf'&&prim.part>=10&&prim.part<=17)wheel=(xyz[0][0]>0?1:0)+(xyz[0][2]>0?2:0);
      if(kind==='cayman'&&[6,10,13,14,24].includes(prim.materialIndex)){
        const wi=(xyz[0][0]>0?1:0)+(xyz[0][2]>0?2:0),w=wheels[wi];
        if(xyz.every(v=>Math.abs(v[0]-w.center[0])<.18&&Math.hypot(v[1]-w.center[1],v[2]-w.center[2])<w.radius+.008)){
          wheel=wi;caliper=prim.materialIndex===10;
        }
      }
      let surface=kind==='golf'?golfMaterial(prim.part,component?.(t)):prim.material;
      if(kind==='cayman'&&prim.name==='Object_11'&&xyz.every(v=>v[2]<-1.5))surface=sourceMaterials[9];
      if(kind==='cayman'&&prim.name==='Object_25'&&component?.(t)?.triangles===604)surface=caymanPlate;
      const key=`${wheel}|${caliper}|${surface.getName()}`;
      if(!buckets.has(key))buckets.set(key,{wheel,caliper,surface,indices:[]});
      buckets.get(key).indices.push(...ids);beforeTriangles++;
    }
    for(const {wheel,caliper,surface,indices} of buckets.values()){
      const remap=new Map(),vertices=[],rebased=[];
      for(const id of indices){if(!remap.has(id)){remap.set(id,vertices.length);vertices.push(id);}rebased.push(remap.get(id));}
      const out=doc.createPrimitive().setMaterial(surface);
      const origin=wheel>=0?wheels[wheel].center:[0,0,0];
      for(const [semantic,attr] of Object.entries(prim.attributes)){
        const array=new Float32Array(vertices.length*attr.size);
        vertices.forEach((id,index)=>{for(let c=0;c<attr.size;c++)array[index*attr.size+c]=attr.array[id*attr.size+c]-(semantic==='POSITION'?origin[c]:0);});
        out.setAttribute(semantic,doc.createAccessor().setType(attr.type).setArray(array).setBuffer(buffer));
      }
      out.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(rebased)).setBuffer(buffer));
      const mesh=doc.createMesh(prim.name).addPrimitive(out),node=doc.createNode(prim.name).setMesh(mesh);
      (wheel<0?scene:caliper?wheels[wheel].caliper:wheels[wheel].node).addChild(node);
    }
  }
  // The golf source has hollow wheels: nothing sits behind the spokes. Add a
  // ventilated-look disc spinning with each wheel and a static caliper.
  if(kind==='golf'){
    const disc=new CylinderGeometry(.19,.19,.026,48,1,false);
    disc.rotateZ(Math.PI/2);
    const caliper=new CylinderGeometry(.075,.075,.055,16,1,false);
    caliper.rotateZ(Math.PI/2);
    for(let i=0;i<4;i++){
      const inboard=i%2===0?.06:-.06;
      const parts=[[disc,golf.disc,wheels[i].node,inboard,0,0],[caliper,golf.caliperMat,wheels[i].caliper,inboard,-.03,i>=2?.12:-.12]];
      for(const [geometry,surface,parent,dx,dy,dz] of parts){
        const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
        const positions=new Float32Array(position.count*3),normals=new Float32Array(normal.count*3);
        for(let v=0;v<position.count;v++){
          positions[v*3]=position.getX(v)+dx;positions[v*3+1]=position.getY(v)+dy;positions[v*3+2]=position.getZ(v)+dz;
          normals[v*3]=normal.getX(v);normals[v*3+1]=normal.getY(v);normals[v*3+2]=normal.getZ(v);
        }
        const out=doc.createPrimitive().setMaterial(surface)
          .setAttribute('POSITION',doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer))
          .setAttribute('NORMAL',doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer))
          .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(geometry.getIndex().array)).setBuffer(buffer));
        parent.addChild(doc.createNode(`${corners[i]} brake hardware`).setMesh(doc.createMesh('Brake hardware').addPrimitive(out)));
      }
    }
  }
  for(const old of oldScenes)old.dispose();
  // The old hierarchy is no longer reachable; keep only the authored vehicle.
  await doc.transform(prune(),weld());
  for(const mesh of root.listMeshes())for(const prim of mesh.listPrimitives()){
    // Keep paint, lights and window silhouettes. Interior parts are only
    // visible through tinted glass, so they tolerate aggressive reduction;
    // tyres, wheels and brake hardware sit on the silhouette and get a
    // tighter error bound. The Cayman body shell sheds only subpixel detail.
    const material=prim.getMaterial(),name=material.getName();
    if(/cabin|wheel housings|Cayman badges|material_(8|11|12|18|25)$/.test(name))simplifyPrimitive(prim,{simplifier:MeshoptSimplifier,ratio:.3,error:.0008,lockBorder:true});
    else if(/tyre/.test(name))simplifyPrimitive(prim,{simplifier:MeshoptSimplifier,ratio:.35,error:.0005,lockBorder:true});
    else if(/alloy|material_(6|10)$/.test(name))simplifyPrimitive(prim,{simplifier:MeshoptSimplifier,ratio:.4,error:.0004,lockBorder:true});
    else if(name==='Cayman red paint')simplifyPrimitive(prim,{simplifier:MeshoptSimplifier,ratio:.75,error:.0001,lockBorder:true});
  }
  await doc.transform(dedup(),prune());
  scene.setExtras({wheelRadius:wheels[0].radius,sourceYear:kind==='golf'?2019:2006,displayYear:kind==='golf'?2022:2006});
  const afterTriangles=root.listMeshes().reduce((s,m)=>s+m.listPrimitives().reduce((n,p)=>n+(p.getIndices()?.getCount()||p.getAttribute('POSITION').getCount())/3,0),0);
  const uncompressed=new URL(`model-sources/${kind}/prepared.glb`,project);
  await io.write(fileURLToPath(uncompressed),doc);
  await doc.transform(meshopt({encoder:MeshoptEncoder,level:'high'}));
  const output=new URL(`dist/assets/models/${kind}.glb`,project);
  await io.write(fileURLToPath(output),doc);
  const check=await io.read(fileURLToPath(output));
  const finalWheels=check.getRoot().listNodes().filter(n=>n.getExtras().wheel);
  assert.equal(finalWheels.length,4);assert.equal(finalWheels.filter(n=>n.getExtras().front).length,2);
  const report={kind,length,scale,trianglesBefore:beforeTriangles,trianglesAfter:afterTriangles,bytes:(await fs.stat(output)).size,wheels:wheels.map((w,i)=>({corner:corners[i],center:w.center.map(round),radius:round(w.radius)})),wheelbase:round(wheels[2].center[2]-wheels[0].center[2]),requiredExtensions:check.getRoot().listExtensionsRequired().map(e=>e.extensionName)};
  await fs.writeFile(new URL(`outputs/${kind}-preparation.json`,project),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}
