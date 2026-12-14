import {VERSION} from '../../dist/net/protocol.js';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {command,STOP,readSnapshot} from '../../dist/net/protocol.js';
import {timeAttack} from '../../dist/net/time-attack.js';
import {previewInput,progress} from '../../dist/courses.js';
import {track} from '../../server/campus.mjs';

export async function until(fn,ms=3500){
  const limit=performance.now()+ms;
  while(!fn()){
    if(performance.now()>limit)throw Error('timeout '+fn);
    await wait(15);
  }
}
export async function park(lab,user,model,launch){
  const headers={origin:lab.origin,cookie:user.cookie};
  const ws=new WebSocket(lab.url,{headers});
  const bot={ws,user,model,act(action,course){
    ws.send(JSON.stringify({action,course,key:bot.lobby?.key}));
  }};
  let seq=0;
  ws.binaryType='arraybuffer';
  ws.on('message',(data,binary)=>{
    if(binary)bot.frame=readSnapshot(data,model);
    else Object.assign(bot,JSON.parse(data.toString()));
  });
  await once(ws,'open');
  ws.send(JSON.stringify({v:VERSION,driver:user.id,model,launch,token:randomBytes(16).toString('hex')}));
  const timer=setInterval(()=>{
    if(ws.readyState===1)ws.send(command(++seq,Array(4).fill(bot.input??STOP)));
  },1000/30);
  ws.on('close',()=>clearInterval(timer));
  await until(()=>bot.frame);
  return bot;
}

export async function race(lab,bot,idle=0){
  const group=bot.launch,headers={origin:lab.origin,cookie:bot.user.cookie};
  let run;
  const client=timeAttack({driver:bot.user.id,model:bot.model,course:group.course,track,group,
    finish:result=>bot.result=result,fail:code=>bot.error=code,
    onHeat:(rows,done)=>{bot.rows=rows;bot.heatComplete=done;}
  },()=>{
    const ws=new WebSocket(lab.origin.replace('http:','ws:')+'/trial',{headers});
    ws.on('message',buf=>{
      const msg=JSON.parse(buf.toString());
      if(msg.ready)bot.start=msg.start;
    });
    return ws;
  });
  try{
    await until(()=>{
      if(bot.error)throw Error('group abort '+bot.error);
      let input=STOP;
      if(run&&run.ticks>=idle&&!run.done){
        const s=run.state;
        input=previewInput(run.route,progress(run.route,run.splits.length,s),s,s.yaw,s.speed);
      }
      const frame=client.frame(input);
      if(frame){
        run=frame.run;
        if(frame.peers.some(p=>p.speed>3&&p.id!==group.id))bot.sawMoving=true;
      }
      return bot.heatComplete;
    },120000);
  }finally{client.stop();}
}
