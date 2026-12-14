import {playback} from '../../dist/net/replay.js';
import {courses} from '../../dist/courses.js';
import {trialLab} from './trial-lab.mjs';
import assert from 'node:assert/strict';

const lab=await trialLab();
try{
  const {post,drive}=lab;
  const host=await post('claim',null,{code:lab.host,name:'Тест 01'});
  const guest=async name=>post('claim',null,{name,code:(await post('create',host,{},201)).code});
  const users=[host,await guest('Тест 02'),await guest('Тест 03'),await guest('Тест 04')];
  const viewer=process.argv.includes('--view');
  if(viewer){
    const pass=await post('create',host,{},201);
    console.log(lab.origin+'/?online=1#invite='+pass.code);
  }
  const results=await Promise.all(users.map((u,i)=>drive(u,[0,5,0,2][i],'ferrum',i*40)));
  const {splits,ws}=await lab.connect(host);
  assert.equal(splits.length,16);
  assert.equal(splits.at(-1),results[0].ticks);
  ws.close();
  const {rows}=await post('scores',users[2],{course:'ferrum'});
  assert.equal(rows.length,4);
  assert.equal(rows.filter(r=>r.mine).length,1);
  assert.equal(rows.find(r=>r.mine).ticks,results[2].ticks);
  assert.equal(results[2].modelRank,2);
  assert.deepEqual((await post('scores',host,{course:'benois'})).rows,[]);
  for(const row of rows){
    assert(row.ghost);
    const query={course:'ferrum',name:row.name,model:row.model,ticks:row.ticks};
    await post('ghost',null,query,403);
    await post('ghost',host,{...query,ticks:row.ticks+1},404);
    const {path,splits}=await post('ghost',users[2],query);
    const read=playback(Buffer.from(path,'base64'),row.ticks,row.model);
    assert.equal(splits.at(-1),row.ticks);
    const route=courses[0],origin=route.at(0,-1.3),p=read(0);
    assert(Math.hypot(p.x-origin.x,p.z-origin.z)<.001);
    for(const [i,tick] of splits.entries()){
      const {x,z,yaw}=route.gates[i],pose=read(tick);
      const along=(pose.x-x)*Math.sin(yaw)+(pose.z-z)*Math.cos(yaw);
      assert(Math.abs(along)<.25);
    }
    console.log(row.name,Buffer.from(path,'base64').length,'bytes,',splits.length,'verified gates');
  }
  console.log('Verified four concurrent finishes',rows);
  if(viewer)await new Promise(resolve=>process.once('SIGINT',resolve));
}finally{lab.child.kill();}
