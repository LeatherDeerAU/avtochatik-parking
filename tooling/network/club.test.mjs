import {VERSION} from '../../dist/net/protocol.js';
import {test} from 'node:test';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {server} from './lab.mjs';

test('closed room, single-use invites, session binding, roster and immediate revocation',{timeout:15000},async t=>{
  const lab=await server(true);
  t.after(()=>lab.child.kill());
  const origin='http://127.0.0.1:'+lab.port;
  async function post(action,data={},cookie='',status=200,from=origin){
    const res=await fetch(origin+'/club/'+action,{method:'POST',
      headers:{'content-type':'application/json',origin:from,cookie},body:JSON.stringify(data)});
    const result=await res.json();
    assert.equal(res.status,status,JSON.stringify(result.error));
    if(res.headers.has('set-cookie')){
      const header=res.headers.get('set-cookie');
      assert.match(header,/HttpOnly; SameSite=Strict/);
      result.cookie=header.split(';')[0];
    }
    return result;
  }
  async function ride(id,cookie='',failure=0,token='a'.repeat(32)){
    const ws=new WebSocket(lab.url,{headers:{cookie,origin}});
    const data={ws,frames:0,roster:[],id:null,flow:0};
    t.after(()=>ws.terminate());
    ws.on('message',(buf,binary)=>{
      if(binary)data.frames++;
      else{
        const packet=JSON.parse(buf.toString());
        if(packet.drivers)data.roster=packet.drivers;
        else if(packet.traffic)data.flow++;
        else if(packet.v===VERSION){
          assert.equal(data.id,null);
          assert(Number.isInteger(packet.id));
          data.id=packet.id;
        }
      }
    });
    await once(ws,'open');
    ws.send(JSON.stringify({driver:id,v:VERSION,model:0,token,name:'fake'}));
    if(failure){
      assert.equal((await once(ws,'close'))[0],failure);
      assert.equal(data.frames,0);
      assert.deepEqual(data.roster,[]);
    }else{
      // Traffic may arrive in the same socket read as the first snapshot,
      // or on a subsequent tick. It never replaces the welcome identity.
      while(!data.frames||!data.flow)await once(ws,'message');
      assert(Number.isInteger(data.id));
    }
    return data;
  }
  await post('list',{},'',403);
  await post('create',{},'',403);
  await ride(1,'',4003);
  const admin=await post('claim',{code:lab.host,name:'Хозяин'});
  const auth={id:admin.driver.id};
  assert(admin.driver.owner);
  await post('create',auth,admin.cookie,403,'http://other.invalid');
  const invite=await post('create',auth,admin.cookie,201);
  await post('claim',{code:invite.code,name:'хозяин'},'',400);
  await post('claim',{code:invite.code,name:'<img>'},'',400);
  const guest=await post('claim',{code:invite.code,name:'  Глеб  ',owner:true});
  assert.equal(guest.driver.name,'Глеб');
  assert.equal(guest.driver.owner,false);
  await post('claim',{code:invite.code,name:'Повтор'},'',400);
  const guestId=guest.driver.id;
  assert.equal((await post('me',{id:guestId},guest.cookie)).driver.name,'Глеб');
  await post('list',{id:guestId},guest.cookie,403);
  await post('create',auth,guest.cookie,403);
  await post('revoke',{id:guestId,pass:auth.id},guest.cookie,403);
  await ride(auth.id,guest.cookie,4003);
  const a=await ride(auth.id,admin.cookie);
  const b=await ride(guestId,guest.cookie);
  assert.notEqual(a.id,b.id);
  assert.deepEqual(b.roster,[[a.id,'Хозяин'],[b.id,'Глеб']]);
  await ride(guestId,guest.cookie,4009,'b'.repeat(32));
  const closed=once(b.ws,'close');
  await post('revoke',{...auth,pass:guestId},admin.cookie);
  assert.equal((await closed)[0],4003);
  await ride(guestId,guest.cookie,4003);
  assert.equal((await post('me',{id:guestId},guest.cookie)).driver,null);
  assert.deepEqual(a.roster,[[a.id,'Хозяин']]);
  const unused=await post('create',auth,admin.cookie,201);
  await post('revoke',{...auth,pass:unused.id},admin.cookie);
  await post('claim',{code:unused.code,name:'Сергей'},'',400);
  assert.deepEqual((await post('list',auth,admin.cookie)).passes,[]);
});

test('HTTPS proxy origin is explicit, validated and pinned',async()=>{
  const {configuredOrigin,acceptsHost}=await import('../../server/origin.ts');
  const app=configuredOrigin('https://parking.example.test');
  assert(acceptsHost('parking.example.test',4320,app));
  assert(!acceptsHost('parking.example.test',4320,null));
  assert(!acceptsHost('127.0.0.1:4320',4320,app));
  assert(acceptsHost('127.0.0.1:4320',4320,null));
  for(const bad of ['http://example.test','https://example.test/invite','https://x@example.test'])
    assert.throws(()=>configuredOrigin(bad));
});

test('one shared link creates independent guests, rotation preserves active sessions',async t=>{
  const lab=await server(true);
  t.after(()=>lab.child.kill());
  const origin='http://127.0.0.1:'+lab.port;
  async function post(action,body={},user,status=200){
    const res=await fetch(origin+'/club/'+action,{method:'POST',
      headers:{'content-type':'application/json',origin,cookie:user?.cookie??''},
      body:JSON.stringify({id:user?.driver.id,...body})});
    assert.equal(res.status,status,action);
    return {...await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
  }
  await post('room',{},null,403);
  await post('claim',{code:lab.host,room:true,name:'Тест'},null,400);
  const admin=await post('claim',{code:lab.host,name:'Хозяин'});
  const {code}=await post('room',{},admin,201);
  const link={code,room:true,owner:true};
  await post('claim',{code,name:'Кирилл'},null,400);
  const [a,b]=await Promise.all(['Глеб','Кирилл'].map(name=>post('claim',{...link,name})));
  assert.notEqual(a.driver.id,b.driver.id);
  assert.notEqual(a.cookie,b.cookie);
  await post('claim',{...link,name:'гЛЕб'},null,400);
  const info=await post('list',{},admin);
  assert.equal(info.room.remaining,98);
  assert.equal(info.passes.length,2);
  assert(!JSON.stringify(info).includes(code));
  for(const guest of [a,b]){
    assert.equal(guest.driver.owner,false);
    await post('room',{},guest,403);
    await post('close-room',{},guest,403);
    await post('list',{},guest,403);
    await post('scores',{course:'ferrum'},guest);
    await post('daily',{},guest);
  }
  const next=await post('room',{},admin,201);
  await post('claim',{...link,name:'Никита'},null,400);
  await post('close-room',{},admin);
  await post('claim',{...link,code:next.code,name:'Никита'},null,400);
  assert.equal((await post('me',{},a)).driver.name,'Глеб');
  assert.equal((await post('me',{},b)).driver.name,'Кирилл');
});
