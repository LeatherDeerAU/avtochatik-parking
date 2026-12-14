import {recorder,playback} from '../../dist/net/replay.js';
import {test} from 'node:test';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {mkdtempSync,unlinkSync,rmdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {openScores} from '../../server/scores.ts';
import {track} from '../../server/campus.mjs';
import {trialLab} from './trial-lab.mjs';
import {courses,previewInput,progress} from '../../dist/courses.js';
import {carDescriptions} from '../../dist/vehicles.js';
import {quantize} from '../../dist/net/protocol.js';
import {createTrial,stepTrial,packTrial,readTrial,BATCH,RULES,timeText,gapText} from '../../dist/net/trial.js';

test('all courses × all rigs replay identical control packets and finish only at final gate',()=>{
  for(const course of courses)for(const model of carDescriptions.keys()){
    const local=createTrial(course.id,model),remote=createTrial(course.id,model);
    const tape=recorder();
    tape.sample(remote);
    while(!local.done&&local.ticks<16000){
      const commands=[],first=local.ticks;
      while(commands.length<BATCH&&!local.done){
        const s=local.state,d=progress(course,local.splits.length,s);
        const input={...quantize(previewInput(course,d,s,s.yaw,s.speed)),nitro:d>12&&d<21};
        commands.push(input);
        stepTrial(local,input,track);
      }
      for(const input of readTrial(packTrial(first,commands),remote.ticks)){
        stepTrial(remote,input,track);
        tape.sample(remote);
      }
    }
    assert(local.done,course.id+' '+model);
    assert.deepEqual(remote.splits,local.splits);
    assert.equal(remote.splits.length,course.gates.length);
    assert.equal(remote.splits.at(-1),remote.ticks);
    assert.deepEqual(remote.state,local.state);
    const read=playback(tape.bytes(),remote.ticks,model);
    for(const [i,tick] of remote.splits.entries()){
      const {x,z,yaw}=course.gates[i],p=read(tick);
      assert(Math.abs((p.x-x)*Math.sin(yaw)+(p.z-z)*Math.cos(yaw))<.25);
    }
    const finish=read(remote.ticks+1);
    for(const key of ['x','z','yaw','steering','ax','ay','brake'])
      assert.equal(finish[key],Math.fround(remote.state[key]));
    assert.deepEqual(finish.spins,remote.state.spins.map(Math.fround));
    assert.equal(read(0).x,Math.fround(course.at(0,-1.3).x));
  }
  assert.equal(gapText(3604,3515),'+0.741');
  assert.equal(timeText(7201),'1:00.008');
  const buf=packTrial(0,[{forward:1,right:0}]);
  assert.throws(()=>readTrial(buf,1));
  new DataView(buf).setUint8(6,16);
  assert.throws(()=>readTrial(buf,0));
});

test('best per driver, route and model, ties, slower attempts and persistence',t=>{
  const dir=mkdtempSync(fileURLToPath(new URL('./.trial-',import.meta.url)));
  const file=dir+'/test.sqlite';
  let db=new DatabaseSync(file);
  t.after(()=>{if(db.isOpen)db.close();unlinkSync(file);rmdirSync(dir);});
  db.exec("CREATE TABLE passes(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO passes VALUES(1,'One'),(2,'Two')");
  const {board,personal,finish}=openScores(db);
  const a=finish(1,'ferrum',0,[200,600]);
  assert(a.improved);
  assert(!finish(1,'ferrum',0,[201,620]).improved);
  assert(!finish(1,'ferrum',0,[201,600]).improved);
  assert.deepEqual(personal(1,'ferrum',0),[200,600]);
  assert.equal(finish(2,'ferrum',0,[210,600]).rank,1);
  assert.equal(finish(1,'ferrum',5,[190,590]).rank,1);
  assert.deepEqual(finish(2,'ferrum',0,[210,610]),{improved:false,rank:2,modelRank:1,gap:10,ticks:610,best:600});
  assert.equal(finish(2,'ferrum',0,[190,580]).rank,1);
  assert.equal(finish(1,'benois',5,[200,900]).rank,1);
  assert.equal(board(1,'ferrum').length,3);
  db.close();
  db=new DatabaseSync(file);
  assert.deepEqual(openScores(db).board(1,'ferrum').map(r=>[r.ticks,r.mine]),[[580,false],[590,true],[600,true]]);
  db.exec('DELETE FROM passes WHERE id=2');
  assert.equal(db.prepare('SELECT count(*) n FROM records').get().n,3);
  db.close();
});

test('private results, invalid attempts, concurrent access, early start and revoke',{timeout:15000},async t=>{
  const lab=await trialLab();
  t.after(()=>lab.child.kill());
  const {post,connect}=lab;
  const host=await post('claim',null,{code:lab.host,name:'Админ'});
  const guest=await post('claim',null,{code:(await post('create',host,{},201)).code,name:'Гость'});
  const course='ferrum';
  await post('ghost',null,{course},403);
  await post('ghost',guest,{course,model:0,ticks:1,name:'Гость'},404);
  await post('scores',null,{course},403);
  await post('scores',null,{course,archive:true},403);
  assert.deepEqual((await post('scores',guest,{course,archive:true})).rows,[]);
  await post('scores',guest,{course:'fake'},400);
  await connect({...guest,cookie:host.cookie},0,course,4003);
  await connect(guest,99,course,4002);
  await connect(guest,0,'fake',4002);
  await connect(guest,0,course,4002,RULES-1);
  const {ws}=await connect(guest);
  await connect(guest,0,course,4009);
  ws.send(JSON.stringify({ticks:1,driver:1}));
  assert.equal((await once(ws,'close'))[0],4002);
  const early=await connect(guest);
  early.ws.send(packTrial(0,Array(BATCH).fill({forward:1,right:0})));
  assert.equal((await once(early.ws,'close'))[0],4008);
  const live=await connect(guest);
  const closed=once(live.ws,'close');
  await post('revoke',host,{pass:guest.id});
  assert.equal((await closed)[0],4003);
  await post('scores',guest,{course},403);
  assert.deepEqual((await post('scores',host,{course})).rows,[]);
});

test('pre-update lap remains visible only in the archive and cannot affect current rank or ghosts',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE passes(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO passes VALUES(1,'One')");
  const {board,personal,finish,ghost}=openScores(db);
  db.exec("INSERT INTO records VALUES(1,'ferrum','swift',1,500,'[200,500]',X'2A')");
  db.exec("INSERT INTO records VALUES(2,'ferrum','swift',1,570,'[240,570]',X'2B')");
  assert.deepEqual(board(1,'ferrum'),[]);
  assert.deepEqual(personal(1,'ferrum',0),[]);
  assert(!ghost('ferrum',0,'One',500));
  assert.deepEqual(finish(1,'ferrum',0,[250,620],Uint8Array.of(83)),
    {ticks:620,best:620,improved:true,rank:1,modelRank:1,gap:0});
  assert.deepEqual(board(1,'ferrum',true),[
    {rules:2,name:'One',model:0,ticks:570,mine:true,ghost:false},
    {rules:1,name:'One',model:0,ticks:500,mine:true,ghost:false}]);
  assert.deepEqual(board(1,'ferrum'),[{name:'One',model:0,ticks:620,mine:true,ghost:true}]);
  db.close();
});

test('ghost migration, ties, improvement, obsolete and revoked recordings',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE passes(id INTEGER PRIMARY KEY,name TEXT);
    INSERT INTO passes VALUES(1,'One');
    CREATE TABLE records(rules INTEGER,course TEXT,profile TEXT,driver INTEGER REFERENCES passes(id) ON DELETE CASCADE,
      ticks INTEGER,splits TEXT,PRIMARY KEY(rules,course,profile,driver));
    INSERT INTO records VALUES(${RULES},'ferrum','swift',1,600,'[200,600]');
  `);
  const {board,finish,ghost}=openScores(db);
  assert.equal(board(1,'ferrum')[0].ghost,false);
  const a=Uint8Array.of(42),b=Uint8Array.of(83);
  assert(!finish(1,'ferrum',0,[205,600],a).improved);
  assert(board(1,'ferrum')[0].ghost);
  for(const time of [601,600])assert(!finish(1,'ferrum',0,[201,time],b).improved);
  assert.deepEqual(ghost('ferrum',0,'One',600),{path:'Kg==',splits:[205,600]});
  assert(!ghost('benois',0,'One',600));
  assert(!ghost('ferrum',1,'One',600));
  assert(finish(1,'ferrum',0,[199,590],b).improved);
  assert(!ghost('ferrum',0,'One',600));
  assert.equal(ghost('ferrum',0,'One',590).path,'Uw==');
  db.exec('DELETE FROM passes WHERE id=1');
  assert(!ghost('ferrum',0,'One',590));
  db.close();
});

test('ghost interpolation uses the exact short final interval and unwrapped angles',()=>{
  const tape=recorder();
  for(let ticks=0;ticks<=8;ticks++)tape.sample({ticks,done:ticks===8,state:{
    x:ticks,z:-ticks,yaw:ticks,steering:0,ax:0,ay:0,brake:0,spins:[ticks*2,0,0,0]
  }});
  const read=playback(tape.bytes(),8,0);
  assert.equal(read(7).x,7);
  assert.equal(read(3).yaw,3);
  assert.equal(read(7.5).spins[0],15);
  assert.throws(()=>playback(tape.bytes().slice(1),8,0));
});
