import {fork} from 'node:child_process';
import {once} from 'node:events';
import {WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {PING,VERSION,command,readSnapshot,quantize} from '../../dist/net/protocol.js';
import {randomBytes} from 'node:crypto';

export async function server(privateRoom=false){
  const child=fork(new URL('../../server/main.ts',import.meta.url),[privateRoom?'--test-club':'--practice'],{env:{...process.env,PORT:'0'},execArgv:[]});
  const [{port,host}]=await Promise.race([once(child,'message'),once(child,'exit').then(()=>{throw Error('server exited')})]);
  return {port,host,url:'ws://127.0.0.1:'+port+'/net',child,async stats(){
    child.send('metrics');
    return (await once(child,'message'))[0];
  }};
}

export async function connect(url,model=0,token=randomBytes(16).toString('hex')){
  const ws=new WebSocket(url);
  ws.binaryType='arraybuffer';
  await once(ws,'open');
  const bot={ws,model,token,rx:0,tx:0,n:0,seq:0};
  ws.on('message',(data,binary)=>{
    if(!binary)bot.id=JSON.parse(data.toString()).id??bot.id;
    else{
      if(new DataView(data).getUint8(0)===PING)return;
      bot.frame=readSnapshot(data,model);
      bot.rx+=data.byteLength;
      bot.n++;
    }
  });
  ws.send(JSON.stringify({v:VERSION,model,token}));
  while(!bot.id||!bot.frame)await once(ws,'message');
  return bot;
}

export function steer(bot,forward,right=0){
  const step=quantize({forward,right});
  const buf=command(++bot.seq,Array(4).fill(step));
  bot.ws.send(buf);
  bot.tx+=buf.byteLength;
}
