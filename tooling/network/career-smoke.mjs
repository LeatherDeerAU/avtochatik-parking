import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {trialLab} from './trial-lab.mjs';
import {command,quantize,TICK,VERSION} from '../../dist/net/protocol.js';
import assert from 'node:assert/strict';

const lab=await trialLab();
const {post,drive,origin}=lab;
try{
  const owner=await post('claim',null,{code:lab.host,name:'Пилот'});
  const guest=await post('claim',null,{name:'Тест',code:(await post('create',owner,{},201)).code});
  const race=drive(guest,4,'neva');
  race.catch(()=>{});
  const ws=new WebSocket(lab.url,{headers:{cookie:owner.cookie,origin}});
  let unlocked=[],roster,id;
  ws.on('message',(buf,binary)=>{
    if(!binary){
      const packet=JSON.parse(buf);
      if(packet.unlocked)unlocked.push(...packet.unlocked);
      if(packet.titles)roster=packet.titles;
      if(packet.id)id=packet.id;
    }
  });
  await once(ws,'open');
  ws.send(JSON.stringify({driver:owner.id,launch:'reverse',model:0,token:'a'.repeat(32),v:VERSION}));
  await once(ws,'message');
  const start=performance.now();
  let n=1;
  async function move(end){
    for(;n<=end;n++){
      const step=quantize({forward:n<=85?-1:0,right:0,brake:n>85});
      ws.send(command(n,Array(4).fill(step)));
      await wait(Math.max(0,start+(n-3)*TICK-performance.now()));
    }
  }
  await move(195);
  assert.deepEqual(unlocked,['reverse']);
  assert.equal(roster[id],'reverse');
  const profile=await post('profile',owner);
  assert.equal(profile.current.points,2);
  assert.equal(profile.active,'reverse');
  assert.equal((await post('profile',owner,{title:null})).active,null);
  await move(240);
  assert.equal(roster[id],undefined);
  await post('profile',owner,{title:'reverse'});
  await move(290);
  assert.equal(roster[id],'reverse');
  console.log('Reverse parked, awarded, unequipped and re-equipped',profile);
  if(process.argv.includes('--view')){
    const pass=await post('create',owner,{},201);
    console.log(lab.origin+'/?online=1#invite='+pass.code);
  }
  const moving=move(2550);
  const result=await race;
  assert.equal(result.rank,1);
  const {rows}=await post('scores',owner,{course:'neva'});
  assert.equal(rows[0].ticks,result.ticks);
  assert(rows[0].ghost);
  console.log('Neva record and ghost',result);
  await moving;
  if(process.argv.includes('--view'))await move(18000);
  ws.close(1000);
}finally{lab.child.kill();}
