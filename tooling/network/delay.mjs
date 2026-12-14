// Loopback-only test harness. Forward assets as-is, queue WS messages in order.
import {createServer,get} from 'node:http';
import {WebSocketServer,WebSocket} from '../../server/node_modules/ws/wrapper.mjs';
import {channel} from './channel.mjs';
const [rtt=80,jitter=10,loss=1]=process.argv.slice(2).map(Number);
const http=createServer((req,res)=>{
  const upstream=get({hostname:'127.0.0.1',port:4322,path:req.url},source=>{
    res.writeHead(source.statusCode,source.headers);
    source.pipe(res);
  });
  upstream.on('error',()=>res.writeHead(502).end());
});
let seed=49;
const server=new WebSocketServer({server:http,path:'/net',maxPayload:128,perMessageDeflate:false});
server.on('connection',(client,req)=>{
  if(req.headers.origin!=='http://127.0.0.1:4321')return client.terminate();
  const backend=new WebSocket('ws://127.0.0.1:4322/net');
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
http.listen(4321,'127.0.0.1',()=>console.log('http://127.0.0.1:4321/?online=1&debug=1',{rtt,jitter,loss}));
