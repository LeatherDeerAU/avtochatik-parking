// Loopback-only test harness. Forward assets as-is, queue WS messages in order.
import {createServer,request} from 'node:http';
import {WebSocketServer,WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {channel} from './channel.mjs';
const [rtt=80,jitter=10,loss=1]=process.argv.slice(2).map(Number);
const local=Number(process.env.PROXY_PORT||4362),remote=Number(process.env.TEST_PORT||4361);
if(![local,remote].every(n=>Number.isInteger(n)&&n>=4360&&n<=4399)||local===remote)throw Error('Use two separate game lab ports, 4360..4399');
const origin='http://127.0.0.1:'+local,backendOrigin='http://127.0.0.1:'+remote;
const http=createServer((req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+local||req.headers.origin&&req.headers.origin!==origin||
     !['GET','HEAD','POST'].includes(req.method)||req.method==='POST'&&req.url!=='/club/me'){
    res.writeHead(403).end();return;
  }
  const headers={host:'127.0.0.1:'+remote,origin:backendOrigin};
  for(const name of ['if-none-match','content-type','content-length','accept'])if(req.headers[name])headers[name]=req.headers[name];
  const upstream=request({hostname:'127.0.0.1',port:remote,method:req.method,path:req.url,headers},source=>{
    res.writeHead(source.statusCode,source.headers);
    source.pipe(res);
  });
  upstream.on('error',()=>res.writeHead(502).end());
  req.pipe(upstream);
});
let seed=49;
const server=new WebSocketServer({server:http,path:'/net',maxPayload:128,perMessageDeflate:false});
server.on('connection',(client,req)=>{
  if(req.headers.origin!==origin||req.headers.host!=='127.0.0.1:'+local)return client.terminate();
  const backend=new WebSocket('ws://127.0.0.1:'+remote+'/net',{origin:backendOrigin,maxPayload:32768});
  const up=channel(seed++,rtt,jitter,loss), down=channel(seed++,rtt,jitter,loss);
  const tick=setInterval(()=>{
    if(backend.readyState===WebSocket.OPEN)up.pump(performance.now());
    if(client.readyState===WebSocket.OPEN)down.pump(performance.now());
  },2);
  function close(){
    clearInterval(tick);
    backend.close(4000);
    client.close(4000);
  }
  for(const [from,to,queue] of [[client,backend,up],[backend,client,down]]){
    from.on('error',close);
    from.on('close',code=>{
      if(code===1000&&to.readyState===WebSocket.OPEN)to.close(1000);
      close();
    });
    from.on('message',(data,binary)=>{
      if(queue.length>=120)return close();
      queue.add(performance.now(),()=>to.send(data,{binary}));
    });
  }
});
http.listen(local,'127.0.0.1',()=>{
  console.log(origin+'/?online=1&debug=1',{rtt,jitter,loss,remote});
  process.send?.({ready:true,local,remote});
});
