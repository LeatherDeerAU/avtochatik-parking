import {test} from 'node:test';
import assert from 'node:assert/strict';
import {navigatorView} from '../dist/minimap.js';
import {sounding} from '../dist/offroad/sounding.js';
import {createGround} from '../dist/offroad/ground.js';
import {selectStop} from '../dist/offroad/simulation.js';
import {createMotion} from '../dist/net/motion.js';
const near=(x,y)=>assert(Math.abs(x-y)<1e-7,x+' ≈ '+y);
const at={x:50,z:-60,yaw:Math.PI};
test('street camera follows the rendered position and eases only scale and preview',()=>{
  const map=navigatorView();
  assert.deepEqual(map.follow(at,0,0),{x:50,z:-60,scale:2.05});
  let previous=2.05,view;
  for(let n=0;n<240;n++){
    const p={...at,x:50+n*.3};view=map.follow(p,22,1/60);
    assert(view.scale<previous&&previous-view.scale<.05);
    near(view.x,p.x);assert(view.z<p.z&&view.z>p.z-39);
    previous=view.scale;
  }
  assert(view.scale<.80);
  const x=view.x;
  for(let n=0;n<300;n++){
    view=map.follow({...at,x},0,1/60);assert(view.scale>previous&&view.scale-previous<.04);previous=view.scale;
  }
  assert(view.scale>2.045);near(view.x,x);assert(Math.abs(view.z+60)<.001);
});
test('zoom is time based, reverses gently and remains continuous across the heading seam',()=>{
  function step(hz){
    const map=navigatorView();map.follow(at,0,0);let r;
    for(let i=0;i<hz;i++)r=map.follow(at,18,1/hz);
    return r;
  }
  for(const key of ['x','z','scale'])near(step(30)[key],step(120)[key]);
  const map=navigatorView(),a=map.follow(at,21,1/60);
  const b=map.follow({...at,yaw:-Math.PI},21,1/60);near(a.x,b.x);near(a.z,b.z);
  const c=map.follow(at,-7,1/60);assert(c.z<at.z&&c.z>b.z);
  const d=map.follow(at,-7,4);assert(d.z>at.z);
});
test('terrain close-up is gradual, respawns and new regions reset immediately',()=>{
  const map=navigatorView();
  assert.equal(map.follow(at,0,0,1,true).scale,3.2);
  assert(map.follow(at,9,1/60,1).scale>3);
  assert.equal(map.follow(at,0,1/60,2).scale,1.47);
  assert.equal(map.follow({...at,x:474},0,1/60,2,true).scale,3.2);
  map.reset();assert.equal(map.follow(at,0,1/60).scale,2.05);
});
test('the only water cue is brief and independent of the high camera',()=>{
  const attrs={},button={setAttribute(k,v){attrs[k]=v}};
  const original=globalThis.document;
  try{
    globalThis.document={getElementById(id){assert.equal(id,'trail-scan');return button}};
    const ground=createGround(),camera=sounding(ground),p=createMotion(7,selectStop(9).point);
    camera.set(true);camera.update(p,0);assert.equal(camera.warning,'');
    camera.toggle();assert.equal(attrs['aria-pressed'],'false');
    camera.update({...p,z:p.z-11},100);
    assert.equal(camera.warning,'Глубоко · мель справа');
    camera.update(p,350);assert(camera.warning);
    camera.update(p,450);assert.equal(camera.warning,'');
    camera.update({...p,z:p.z-11},500);camera.update({...p,speed:-1},550);
    assert.equal(camera.warning,'');
    camera.update({...p,z:p.z-11},620);camera.reset();assert.equal(camera.warning,'');
  }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original}
});
