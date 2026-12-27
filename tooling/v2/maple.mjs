// Run after maple.py in the project root. Every leaf converges inside
// the volume on its own branch. The skeleton never switches to a billboard.
import {createRequire} from 'node:module';
import {strict as assert} from 'node:assert';
import {readFileSync,writeFileSync} from 'node:fs';
import {Vector3,IcosahedronGeometry} from 'three170';
const require=createRequire(new URL('../../model-sources/passat/package.json',import.meta.url));
const {Document,NodeIO}=require('@gltf-transform/core');
const {ALL_EXTENSIONS,EXTMeshoptCompression}=require('@gltf-transform/extensions');
const {MeshoptDecoder,MeshoptEncoder}=await import(require.resolve('meshoptimizer'));
await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const {branches,tufts}=JSON.parse(readFileSync('outputs/city/maple.json'));
assert.equal(tufts.length,112);
const doc=new Document(),buffer=doc.createBuffer(),scene=doc.createScene('Acer'),empty=new Vector3();
const vec=a=>new Vector3().fromArray(a);
const field=(type,array,n=false)=>doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(n);
function geometry(name){
  const pos=[],norm=[],colour=[],delta=[],idx=[];
  // The full core and the horizon shape both end on the same branches.
  // Pairs of adjacent vertices of each icosahedron collapse to the same
  // point of an octahedron. The index id allows removal of empty triangles
  // only after their positions, colours and normals have fully converged.
  const goal=[],axis=[],tint=[],labels=new Map();
  return {
    add(p,n,c,d=empty,u=p,v=n,k=c){
      if(name==='Skeleton'){
        const xyz=u.toArray().map(x=>Math.round(x*2048)),key=xyz.join(',');
        if(!labels.has(key))labels.set(key,labels.size);
        goal.push(...xyz,labels.get(key));
        axis.push(...v.toArray().map(x=>Math.round(x*127)),0);
        tint.push(...k.map(x=>Math.max(0,Math.min(255,Math.round(x*255)))),255);
      }
      pos.push(...p.toArray().map(x=>Math.round(x*2048)/2048));
      norm.push(...n.toArray().map(x=>Math.round(x*512)/512));
      colour.push(...c.map(x=>Math.max(0,Math.min(255,Math.round(x*255)))),255);
      delta.push(...d.toArray().map(x=>Math.round(x*127)),0);
      return pos.length/3-1;
    },
    tri(a,b,c){idx.push(a,b,c)},
    save(){
      assert(delta.every(x=>Math.abs(x)<=127));
      const p=doc.createPrimitive().setAttribute('POSITION',field('VEC3',new Float32Array(pos)))
        .setAttribute('NORMAL',field('VEC3',new Float32Array(norm)))
        .setAttribute('COLOR_0',field('VEC4',new Uint8Array(colour),true))
        .setAttribute('_INSET',field('VEC4',new Int8Array(delta),true))
        .setIndices(field('SCALAR',new Uint16Array(idx)));
      if(goal.length){
        assert(goal.every(n=>n>=-32768&&n<=32767));
        p.setAttribute('_FOLD',field('VEC4',new Int16Array(goal)))
          .setAttribute('_AXIS',field('VEC4',new Int8Array(axis),true))
          .setAttribute('_TINT',field('VEC4',new Uint8Array(tint),true));
      }
      scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)));
      console.log(name,pos.length/3,idx.length/3,'tris');
    }
  };
}
const core=geometry('Skeleton'),edge=geometry('Leaves');
for(const [a,b,r] of branches){
  const u=vec(a),v=vec(b),axis=v.clone().sub(u).normalize();
  const x=axis.clone().cross(new Vector3(1,0,0)).normalize(),y=axis.clone().cross(x);
  const n=r>.09?7:r>.04?5:3;
  const rings=[[],[]];
  for(let i=0;i<n;i++){
    const t=i*Math.PI*2/n,norm=x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y,Math.sin(t));
    const bark=[.084,.052,.025];
    rings[0].push(core.add(u.clone().addScaledVector(norm,r),norm,bark,empty,r<.055?u:undefined));
    rings[1].push(core.add(v.clone().addScaledVector(norm,r*.61),norm,bark,empty,r<.055?v:undefined));
  }
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    core.tri(rings[0][i],rings[0][j],rings[1][i]);core.tri(rings[0][j],rings[1][j],rings[1][i]);
  }
}
const ic=new IcosahedronGeometry(1,0).getAttribute('position');
for(const [i,[q,leaves]] of tufts.entries()){
  const pivot=vec(q),tint=[0,0,0];
  for(const [a,d,x,y,c] of leaves){
    c.forEach((v,j)=>tint[j]+=v/leaves.length);
    const normal=vec(d),tip=vec(a).addScaledVector(normal,.1);
    const add=(p,n)=>edge.add(p,n,c,p.clone().sub(pivot).multiplyScalar(.77));
    const mid=add(tip,normal),ring=[];
    for(let k=0;k<6;k++){
      const t=k*Math.PI/3,step=vec(x).multiplyScalar(Math.sin(t)).addScaledVector(vec(y),Math.cos(t));
      const n=normal.clone().addScaledVector(step,1.56).normalize();
      ring.push(add(vec(a).add(step),n));
    }
    for(let k=0;k<6;k++)edge.tri(mid,ring[(k+1)%6],ring[k]);
  }
  const slots=new Map(),vertices=[];
  for(let j=0;j<ic.count;j++){
    const n=new Vector3().fromBufferAttribute(ic,j),id=n.toArray().join(',');
    if(!slots.has(id)){
      const orientation=new Vector3(0,1,0);
      const pole=n.toArray().map(x=>Math.abs(x)>.8?Math.sign(x):0);
      const normal=new Vector3(...pole).applyAxisAngle(orientation,i*1.67);
      assert(Math.abs(normal.length()-1)<1e-6);
      const destination=pivot.clone().addScaledVector(normal,.95+.043*Math.sin(91*i));
      // Keep the folded tip inside the same culling volume as the near mesh.
      destination.y-=5;destination.clampLength(0,6.35);destination.y+=5;
      const hue=tint.map(x=>x*(.79+.14*normal.y));
      n.applyAxisAngle(orientation,i*1.67);
      const r=.81+.085*Math.sin(911*i+137*j),end=n.clone().multiplyScalar(r);
      const colour=tint.map(x=>x*(.79+.14*n.y+.09*Math.sin(i+116*j)));
      slots.set(id,core.add(pivot.clone().add(end),n,colour,end.clone().multiplyScalar(.55),destination,normal,hue));
    }
    vertices.push(slots.get(id));
    if(vertices.length===3){core.tri(...vertices);vertices.length=0}
  }
}
core.save();edge.save();
const validator=require('node:fs').existsSync('tooling/fixtures/gltf-validator/index.js')?require('../../tooling/fixtures/gltf-validator'):require('gltf-validator');
const check=await validator.validateBytes(await io.writeBinary(doc),{maxIssues:25});
writeFileSync('outputs/city/maple-check.json',JSON.stringify(check,null,2));
console.log(check.issues.numErrors,'errors',check.issues.numWarnings,'warnings');
assert.equal(check.issues.numErrors,0);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
const file='dist/assets/rain/acer.glb';
await io.write(file,doc);
const test=await io.read(file);
for(const node of test.getRoot().listNodes())assert(node.getMesh().listPrimitives()[0].getAttribute('_INSET'));
const skeleton=test.getRoot().listNodes().find(n=>n.getName()==='Skeleton').getMesh().listPrimitives()[0];
const folds=skeleton.getAttribute('_FOLD').getArray(),faces=skeleton.getIndices().getArray();
let remaining=0,radius=0;
for(let i=0;i<folds.length;i+=4)radius=Math.max(radius,Math.hypot(folds[i]/2048,folds[i+1]/2048-5,folds[i+2]/2048));
for(let i=0;i<faces.length;i+=3)remaining+=new Set(faces.slice(i,i+3).map(v=>folds[v*4+3])).size===3?1:0;
console.log(file,readFileSync(file).length,'horizon',remaining,'radius',radius);
assert(remaining>1000&&remaining<1320);
assert(radius<6.4);
