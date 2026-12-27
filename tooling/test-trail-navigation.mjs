import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {bearing,mapPick,overviewPoint,plot} from '../dist/offroad/navigation.js';
import {stops} from '../dist/offroad/sections.js';
import {signs} from '../dist/offroad/ground.js';

registerHooks({resolve(id,context,next){
  if(id!=='three')return next(id,context);
  return {url:new URL('../dist/assets/three.module.js',import.meta.url).href,shortCircuit:true};
}});
const T=await import('three');
const {directionBoards}=await import('../dist/offroad/signposts.js');
const {bendStake}=await import('../dist/offroad/field.js');

test('relative bearing points ahead, right, back and left after turning',()=>{
  for(const yaw of [0,Math.PI,.31,-8.7]){
    for(const angle of [0,1.57,Math.PI,-1.57]){
      const peer={x:19+456*Math.sin(yaw-angle),z:60+456*Math.cos(yaw-angle)};
      const {radians,metres}=bearing({x:19,z:60,yaw},peer);
      assert.equal(metres,456);
      assert(Math.abs(Math.cos(radians-angle)-1)<1e-8);
    }
  }
});

const noop=()=>{};
function context(){
  const text=[];
  return new Proxy({text,canvas:{width:720,height:760},measureText:t=>({width:t.length*10}),
    createLinearGradient:()=>({addColorStop:noop}),fillText:(...args)=>text.push(args)},
    {get:(obj,key)=>obj[key]??noop});
}
test('clicking the driver or their caption at a start cannot teleport the car',()=>{
  const ctx=context(),own={x:476,z:1509,yaw:3};
  for(const [i,[,x,z]] of stops.entries()){
    const peer={id:100,x,z,yaw:0,assist:true};
    const marks=plot(ctx,0,own,true,[peer],new Map([[100,'Сергей']]),null,null,null,100);
    const pin=marks[0],p=overviewPoint(720,760,x,z);
    assert.deepEqual(mapPick(720,760,p.x,p.z,[]),{stop:i});
    assert.deepEqual(mapPick(720,760,p.x,p.z,marks),{id:100});
    assert(pin.label);
    assert.deepEqual(mapPick(720,760,pin.label.x,pin.label.z,marks),{id:100});
  }
  assert.equal(mapPick(720,760,0,0,[]),undefined);
});
test('a full room retains the selected label and never stacks labels on top of each other',()=>{
  const ctx=context(),own={x:512,z:902,yaw:3};
  const crew=Array.from({length:19},(_,id)=>({...own,id:id+1,z:902+id*6.2}));
  const names=new Map(crew.map(p=>[p.id,'Pajero Mini #'+p.id]));
  const marks=plot(ctx,1,own,true,crew,names,null,null,null,2);
  assert.equal(marks.length,19);
  assert(marks.find(p=>p.id===2).label);
  for(const p of marks.filter(m=>m.label)){
    const {x,z,w}=p.label;
    assert(x-w/2>=0&&x+w/2<=720&&z>=14&&z<=746);
    assert.deepEqual(mapPick(720,760,x,z,marks),{id:p.id});
    for(const q of marks)if(q!==p&&q.label)
      assert(Math.abs(x-q.label.x)>(w+q.label.w)/2||Math.abs(z-q.label.z)>28);
  }
});
test('the slalom stake folds with the bumper, stays down under a stationary truck and recovers',()=>{
  for(const model of [1,7])for(const direction of [-1,1]){
    const p={x:0,z:0,bend:0},idle={model,yaw:0,x:3,z:0};
    const car={model,yaw:0,x:0,z:-1.6*direction};
    assert(!bendStake(p,idle,[],1/60));
    assert(bendStake(p,idle,[car],1/60));assert.equal(p.bend,1);
    assert.equal(p.dz,direction);
    car.z=direction*1.35;
    assert(!bendStake(p,car,[],1/60));
    assert.equal(p.dz,direction);assert.equal(p.bend,1);
    assert(bendStake(p,idle,[],1/60));assert(p.bend>0&&p.bend<1);
    for(let i=0;i<60;i++)bendStake(p,idle,[],1/60);
    assert.equal(p.bend,0);
    car.x=.74;car.z=0;
    assert(bendStake(p,car,[],1/60));assert.equal(p.dx,-1);
  }
});
test('the sign atlas references both sides of each section and fits the long captions',()=>{
  const ctx=context();
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  try{
    const mesh=directionBoards(new T.Group(),{sample:()=>({y:1.75})});
    const captions=ctx.text.map(([text])=>text);
    for(const [,,,lines,reverse] of signs)for(const text of [...lines,reverse])
      assert(captions.includes(text),text);
    assert(ctx.text.every(([,,,max])=>max<=480));
    assert(mesh.layers.isEnabled(5));
    assert(mesh.geometry.attributes.uv.array.every(v=>v>0&&v<1));
    assert(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }finally{delete globalThis.document;}
});
