import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {timeAttack} from '../../dist/net/time-attack.js';
import {RULES} from '../../dist/net/trial.js';
import {progress,previewInput} from '../../dist/courses.js';
import {track} from '../../server/campus.mjs';
import {server} from './lab.mjs';
import assert from 'node:assert/strict';

// Only runs against a new in-memory test club. No target URL can be supplied.
export async function trialLab(){
  const lab=await server(true);
  const origin='http://127.0.0.1:'+lab.port;
  async function post(action,user,params={},status=200){
    const res=await fetch(origin+'/club/'+action,{method:'POST',
      headers:{'content-type':'application/json',origin,cookie:user?.cookie||''},
      body:JSON.stringify({id:user?.id,...params})});
    assert.equal(res.status,status);
    const data=await res.json();
    if(action==='claim')return {...data.driver,cookie:res.headers.get('set-cookie').split(';')[0]};
    return data;
  }
  function socket(user){
    return new WebSocket(origin.replace('http:','ws:')+'/trial',{headers:{cookie:user.cookie,origin}});
  }
  async function connect(user,model=0,course='ferrum',failure=0,version=RULES){
    const ws=socket(user);
    await once(ws,'open');
    ws.send(JSON.stringify({driver:user.id,course,model,v:version}));
    if(failure){
      assert.equal((await once(ws,'close'))[0],failure);
      return;
    }
    const ready=JSON.parse((await once(ws,'message'))[0]);
    assert(ready.ready);
    return {ws,splits:ready.splits};
  }
  async function drive(user,model,course='ferrum',idle=0,target){
    let run,finished=false;
    const final=Promise.withResolvers();
    const client=timeAttack({driver:user.id,course,model,track,target,
      finish:result=>{finished=true;final.resolve(result);},
      fail:code=>{finished=true;final.reject(Error('trial '+code));}
    },()=>socket(user));
    final.promise.catch(()=>{});
    try{
      while(!finished){
        let input={forward:0,right:0};
        if(run&&run.ticks>=idle&&!run.done){
          const s=run.state,d=progress(run.route,run.splits.length,s);
          input=previewInput(run.route,d,s,s.yaw,s.speed);
        }
        run=client.frame(input)?.run??run;
        if(run&&run.ticks>16000)throw Error('missed gate');
        await wait(12);
      }
      const result=await final.promise;
      assert.equal(result.ticks,run.ticks);
      return result;
    }finally{client.stop();}
  }
  return {...lab,origin,post,connect,drive};
}
