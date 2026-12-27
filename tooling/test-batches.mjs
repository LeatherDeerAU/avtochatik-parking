import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(id,ctx,next){
  if(id!=='three')return next(id,ctx);
  return {url:new URL('../dist/assets/three.module.js',import.meta.url).href,shortCircuit:true};
}});
const T=await import('three');
const {batchCampus}=await import('../dist/benois-campus.js');
const {mergeGeometries}=await import('../dist/assets/BufferGeometryUtils.js');

function fixture(geometries){
  const area=new T.Group();
  area.position.set(-5.4,1.3,112.3);area.rotation.y=.3;
  const meshes=geometries.map((g,i)=>{
    const part=new T.Mesh(g);
    part.position.set(1+i,4-i*.2,7+i);part.rotation.set(.2+i,.31,.14);
    part.scale.set(.4+i,1,1.8);area.add(part);
    return part;
  });
  area.updateMatrixWorld(true);
  return meshes;
}
function compare(meshes){
  const output=batchCampus(meshes);
  const expanded=output.index?output.toNonIndexed():output;
  const expected=mergeGeometries(meshes.map(m=>{
    const g=m.geometry.clone().applyMatrix4(m.matrixWorld);
    return g.index?g.toNonIndexed():g;
  }));
  assert.deepEqual(Object.keys(expanded.attributes).sort(),Object.keys(expected.attributes).sort());
  for(const [name,attribute] of Object.entries(expanded.attributes)){
    const ref=expected.attributes[name];
    assert.equal(attribute.itemSize,ref.itemSize);
    assert.equal(attribute.normalized,ref.normalized);
    assert.deepEqual(Buffer.from(attribute.array.buffer),Buffer.from(ref.array.buffer),name);
  }
  return output;
}
test('campus preserves transformed positions, normals, UV seams and order across indexed and flat shapes',()=>{
  const shared=new T.BoxGeometry(2,3,7);
  const before=shared.clone();
  const packed=compare(fixture([shared,new T.SphereGeometry(3,10,7).toNonIndexed(),shared,new T.CylinderGeometry(3,4,8,7)]));
  assert(packed.index.array instanceof Uint16Array);
  assert(packed.attributes.position.count<packed.index.count);
  for(const key of ['position','normal','uv'])assert.deepEqual(shared.attributes[key].array,before.attributes[key].array);
  assert.deepEqual(shared.index.array,before.index.array);
});
test('a stitched block crossing 65,535 vertices keeps valid 32-bit indices',()=>{
  const tile=new T.PlaneGeometry(10,8,181,181);
  const packed=compare(fixture([tile,tile]));
  assert(packed.index.array instanceof Uint32Array);
  assert(packed.index.array.includes(2*tile.attributes.position.count-1));
});
test('a nontrivial index with exactly as many entries as vertices is retained',()=>{
  const g=new T.PlaneGeometry().toNonIndexed();
  g.setIndex([1,0,2,4,3,5]);
  const result=compare(fixture([g,g]));
  assert.equal(result.index.array[6],7);
  assert.equal(result.index.array[7],6);
  assert.equal(compare(fixture([g.toNonIndexed(),g.toNonIndexed()])).index,null);
});
test('static parts with extra vertex attributes keep the general material path',()=>{
  const g=new T.BoxGeometry(1,2,3);
  const colors=new Uint8Array(g.attributes.position.count*3).fill(210);
  g.setAttribute('color',new T.BufferAttribute(colors,3,true));
  const result=compare(fixture([g,g]));
  assert.equal(result.index,null);
  assert.equal(result.attributes.color.normalized,true);
});
