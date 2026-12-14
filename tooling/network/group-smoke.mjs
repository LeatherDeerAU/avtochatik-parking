import {trialLab} from './trial-lab.mjs';
import {park,until,race} from './group-lab.mjs';
import assert from 'node:assert/strict';

const lab=await trialLab();
try{
  const owner=await lab.post('claim',null,{code:lab.host,name:'Тест 01'});
  const {code}=await lab.post('room',owner,{},201);
  const guest=name=>lab.post('claim',null,{name,room:true,code});
  const users=[owner,await guest('Тест 02'),await guest('Тест 03'),await guest('Тест 04')];
  const [a,b,c,d]=await Promise.all(users.map((u,i)=>park(lab,u,[0,5,2,1][i])));
  a.act('create','ferrum');
  await until(()=>b.lobby&&c.lobby);
  b.act('join');c.act('join');
  await until(()=>a.lobby?.ids.length===3&&a.frame.tick>9);
  a.act('start');
  await until(()=>a.launch&&b.launch&&c.launch&&d.lobby===null);
  assert(!d.launch);
  console.log('3 participants, 1 still in free drive');
  const bots=[a,b,c];
  await Promise.all(bots.map((bot,i)=>race(lab,bot,40*i)));
  for(const bot of bots){
    assert.equal(bot.start,a.start);
    assert(bot.sawMoving);
    assert.equal(bot.rows.find(p=>p.id===bot.id).finish,bot.result.ticks);
    assert.deepEqual(bot.rows,a.rows);
  }
  assert.equal((await lab.post('scores',d.user,{course:'ferrum'})).rows.length,3);
  assert.equal(d.frame.connected,1);
  console.log('Verified simultaneous start, moving rivals, shared results and saved standings',a.rows);
}finally{lab.child.kill();}
