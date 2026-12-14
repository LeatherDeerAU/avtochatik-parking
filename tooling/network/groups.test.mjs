import test from 'node:test';
import assert from 'node:assert/strict';
import {groups} from '../../server/groups.ts';
import {detailLevel} from '../../dist/net/detail.js';
import {packViews} from '../../dist/net/protocol.js';
import {Player} from '../../server/room.ts';
import {trialLab} from './trial-lab.mjs';
import {park,until} from './group-lab.mjs';

test('single gathering, explicit join, limit, ownership, stale keys and expiry',()=>{
  const g=groups();
  const act=(id,action,key=g.info()?.key,course='neva')=>g.act({id,driver:id,name:String(id),model:0},{action,key,course});
  act(1,'create',null,'fake');
  assert.equal(g.info(),null);
  act(1,'create');
  const first=g.info().key;
  act(2,'create');
  act(2,'join','expired');
  assert.deepEqual(g.info().ids,[1]);
  assert.equal(act(1,'start'),undefined);
  for(let i=1;i<=8;i++)act(i,'join');
  assert.deepEqual(g.info().ids,[1,2,3,4,5,6]);
  assert.equal(act(2,'start'),undefined);
  act(3,'leave');act(8,'join');
  assert.deepEqual(g.info().ids,[1,2,4,5,6,8]);
  g.leave(1);
  assert.equal(g.info(),null);
  act(5,'create');act(2,'join',first);
  assert.deepEqual(g.info().ids,[5]);
  g.expire(performance.now()+91000);
  assert.equal(g.info(),null);
});

test('far model follows wheel rotation and steering, nearby vehicle stays detailed',()=>{
  const wheel=()=>({pivot:{rotation:{y:0}},spin:{rotation:{x:0}}});
  const car={lowDetail:{visible:false},modelParts:[{quaternion:{}}],lowBody:{quaternion:{copy(){}}},
    wheels:[wheel()],lowWheels:[wheel()]};
  car.wheels[0].spin.rotation.x=231;
  car.wheels[0].pivot.rotation.y=.27;
  detailLevel(car,60,false,true);
  assert.deepEqual(car.lowWheels,car.wheels);
  assert.equal(car.modelParts[0].visible,false);
  detailLevel(car,50,false,true);
  assert.equal(car.lowDetail.visible,true);
  detailLevel(car,100,true,true);
  assert.equal(car.modelParts[0].visible,true);
  detailLevel(car,24,false,true);
  assert.equal(car.modelParts[0].visible,true);
  const player=new Player(1,0,{x:0,z:0,yaw:0});
  assert.equal(packViews([player])[5]&128,0);
  player.resetStream(true);
  assert.equal(packViews([player])[5]&128,128);
});

test('host exit cancels invitation for others and duplicate join never adds seats',async t=>{
  const lab=await trialLab();
  t.after(()=>lab.child.kill());
  const user=await lab.post('claim',null,{code:lab.host,name:'Тест 01'});
  const guest=await lab.post('claim',null,{name:'Тест 02',code:(await lab.post('create',user,{},201)).code});
  const a=await park(lab,user,0),b=await park(lab,guest,5);
  a.act('create','benois');
  await until(()=>b.lobby);
  b.act('join');
  await until(()=>a.lobby?.ids.length===2);
  assert.deepEqual(a.lobby.ids,[a.id,b.id]);
  a.ws.close(1000);
  await until(()=>b.lobby===null&&b.frame.connected===1);
  assert(!b.launch);
  b.ws.close(1000);
});
