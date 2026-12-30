import test from 'node:test';
import assert from 'node:assert/strict';
import {checkLight,checkPhotos,checkStudio,rgbDelta,silhouette,summary} from './v2/coach-compare.mjs';

test('a different mesh is expected, different studio framing or lighting invalidates the pair',()=>{
  const rig={source:'old',quality:'final',views:{low:[[3,-4,.85],[0,0,.8],45]},lights:[['key',600]],probe:'hdr',color:['AgX',-.25]};
  const next={...rig,source:'new'};
  assert.deepEqual(checkStudio(rig,next),['old','new']);
  for(const field of ['quality','probe','lights','views','color'])
    assert.throws(()=>checkStudio(rig,{...next,[field]:null}),/Studio/);
});

test('IBL can change, camera drift, missing modes, wrong LOD and browser errors cannot pass',()=>{
  const model='jimny-jb74',frames={};
  for(const mode of ['base','ao','noao','noshadow','normals','noenv'])
    frames['ridge-close-'+mode]={eye:[1,2,3],rot:[0,0,0,1],fov:29};
  const a={frames,settings:{model,level:0,viewport:[1680,1000]},maps:['orm'],shadows:true,env:[336,256],errors:[]};
  const b={...structuredClone(a),env:[768,1024]};
  checkLight([a,b],model);
  assert.throws(()=>checkLight([a,{...b,errors:['404']}],model),/Browser errors/);
  assert.throws(()=>checkLight([a,{...b,settings:{...b.settings,level:1}}],model),/WebGL/);
  b.frames['ridge-close-ao'].eye[0]+=.01;
  assert.throws(()=>checkLight([a,b],model),/Camera moved/);
  delete b.frames['ridge-close-ao'];
  assert.throws(()=>checkLight([a,b],model),/Missing camera/);
});

const image=(...values)=>({width:values.length,height:1,data:Buffer.from(values.flatMap(x=>[x,x,x,255]))});
test('glass metric measures absolute RGB difference only inside the chosen rectangle',()=>{
  const a=image(0,20,30),b=image(230,10,40);
  b.data[7]=0;
  assert.equal(rgbDelta(a,b,[1,0,3,1]),10);
  assert.throws(()=>rgbDelta(a,b,[0,0,4,1]),/region/);
});

test('silhouette IoU counts the union, preserves error direction and rejects empty masks',()=>{
  const a=image(0,255,255,0),b=image(0,0,255,255);
  const score=silhouette(a,b);
  assert.equal(score.iou,1/3);
  assert.equal(score.photoOnly,1);
  assert.equal(score.modelOnly,1);
  assert.equal(score.diff.data.readUInt32BE(4),0x29dde8ff);
  assert.equal(score.diff.data.readUInt32BE(12),0xff9846ff);
  assert.equal(silhouette(a,a).iou,1);
  assert.throws(()=>silhouette(a,image(0,0,0,0)),/Empty/);
  assert.throws(()=>silhouette(a,image(255)),/dimensions/);
});

test('holdout assignments and cameras are frozen and improvements cannot hide a control regression',()=>{
  const a={1:{camera:[0,1,2],lens:65,holdout:true}};
  checkPhotos(a,structuredClone(a));
  for(const change of [{holdout:false},{camera:[1,1,2]},{lens:45}])
    assert.throws(()=>checkPhotos(a,{1:{...a[1],...change}}),/Photo 1/);
  assert.throws(()=>checkPhotos(a,{}),/photo sets/);
  const result=summary([{iou:[.5,1],holdout:false},{iou:[1,.75],holdout:true}]);
  assert.deepEqual(result.main,[.5,1]);
  assert.deepEqual(result.control,[1,.75]);
  assert.deepEqual(result.all,[.75,.875]);
  assert.equal(summary([{iou:[1,1],holdout:false}]).control,null);
});
