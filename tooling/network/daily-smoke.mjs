import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {trialLab} from './trial-lab.mjs';
import {command,quantize,TICK,VERSION} from '../../dist/net/protocol.js';
import assert from 'node:assert/strict';

const lab=await trialLab();
const {post,drive,origin}=lab;
async function roam(user,launch,model,throttle,expect){
  const ws=new WebSocket(lab.url,{headers:{cookie:user.cookie,origin}});
  let award;
  ws.on('message',(buf,binary)=>{
    if(!binary){
      const packet=JSON.parse(buf);
      if(packet.completed)award=packet;
    }
  });
  await once(ws,'open');
  ws.send(JSON.stringify({driver:user.id,launch,model,token:'a'.repeat(32),v:VERSION}));
  const hello=JSON.parse((await once(ws,'message'))[0]);
  assert.equal(hello.done.includes(launch),!expect.length);
  const start=performance.now();
  for(let n=1;n<(expect.length?650:200)&&!award;n++){
    const step=quantize({forward:n<=throttle?1:0,right:0,brake:n>throttle});
    ws.send(command(n,Array(4).fill(step)));
    await wait(Math.max(0,start+(n-3)*TICK-performance.now()));
  }
  ws.close(1000);
  await once(ws,'close');
  if(expect.length)assert.deepEqual(award?.earned,expect);
  else assert.equal(award,undefined);
  console.log(launch,award);
}
try{
  const owner=await post('claim',null,{code:lab.host,name:'Глеб'});
  const guest=async name=>post('claim',null,{name,code:(await post('create',owner,{},201)).code});
  const pilot=await guest('Пилот'),tester=await guest('Тест');
  if(process.argv.includes('--view')){
    const pass=await post('create',owner,{},201);
    console.log(lab.origin+'/?online=1#invite='+pass.code);
  }
  await post('daily',null,{},403);
  const [record,ring]=await Promise.all([
    drive(owner,2,'ferrum',240),
    drive(tester,0,'benois'),
    (async()=>{
      await roam(pilot,'parking',0,59,['parking']);
      await roam(pilot,'parking',0,59,[]);
      await roam(pilot,'brick',1,560,['brick']);
    })()
  ]);
  assert.deepEqual(record.earned,['standup']);
  assert.deepEqual(ring.earned,['deploy']);
  const {targets}=await post('daily',pilot);
  assert.equal(targets[0].name,owner.name);
  const result=await drive(pilot,2,'ferrum',0,targets[0]);
  assert.deepEqual(result.earned,['standup','owner']);
  const report=await post('daily',pilot);
  assert.equal(report.rows[0].points,12);
  console.log('Verified all five tasks',report.rows);
  if(process.argv.includes('--view'))await new Promise(resolve=>process.once('SIGINT',resolve));
}finally{lab.child.kill();}
