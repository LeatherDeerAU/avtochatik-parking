import {groups} from './groups.ts';
import {Impacts,ReverseParking} from './career.ts';
import {DriveTasks} from './daily.ts';
import {carDescriptions} from '../dist/vehicles.js';
import {trials} from './trials.ts';
import {createServer} from 'node:http';
import {openClub} from './club.ts';
import {configuredOrigin,acceptsHost} from './origin.ts';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {extname, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {WebSocketServer, WebSocket} from 'ws';
import {Room, Backlog, type Player} from './room.ts';
import {track, spawns, dailyBay, speedGrid, riverGrid, reverseGrid} from './campus.mjs';
import {VERSION,TICK,PING,INPUT,SLEEP,clockPacket,readCommand,snapshot,packViews} from '../dist/net/protocol.js';

// The isolated practice server has no connection to the private room or database.
const practice=process.argv.includes('--practice');
const external=practice||process.argv.includes('--test-club')?null:configuredOrigin();
const club=practice?null:openClub(process.argv.includes('--test-club')&&!!process.send,external);
const port=Number(process.env.PORT??(practice?4322:4320));
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const types:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css',
  '.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml',
  '.glb':'model/gltf-binary','.wasm':'application/wasm','.json':'application/json'};
const http=createServer(async (req,res)=>{
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  if(req.url?.startsWith('/club/')){
    if(!club){res.writeHead(404).end();return;}
    if(!acceptedHost(req.headers.host)){res.writeHead(403).end();return;}
    return club.handle(req,res,kick);
  }
  try {
    const path=decodeURIComponent(new URL(req.url!, 'http://localhost').pathname);
    const file=resolve(root,'.'+(path==='/'?'/index.html':path));
    if(!file.startsWith(root)||file.includes(sep+'.')||!['GET','HEAD'].includes(req.method!))throw Error();
    const meta=await stat(file);
    if(!meta.isFile())throw Error();
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream',
      'Content-Length':meta.size,'Cache-Control':'no-cache'});
    if(req.method==='HEAD')return res.end();
    const stream=createReadStream(file);
    res.on('close',()=>stream.destroy());
    stream.on('error',()=>res.destroy()).pipe(res);
  } catch {res.writeHead(404).end();}
});

const room=new Room(track,club?spawns.filter((p:typeof dailyBay)=>p!==dailyBay):spawns);
const sockets=new WebSocketServer({noServer:true,maxPayload:128,perMessageDeflate:false});
function acceptedHost(host:string|undefined){
  const address=http.address();
  return address&&typeof address!=='string'&&acceptsHost(host,address.port,external);
}
http.on('upgrade',(req,socket,head)=>{
  if(!acceptedHost(req.headers.host)||(req.url!=='/net'&&!(club&&req.url==='/trial'))||sockets.clients.size>=48||
     (req.headers.origin && req.headers.origin!==(external?.origin??'http://'+req.headers.host)))return socket.destroy();
  sockets.handleUpgrade(req,socket,head,ws=>sockets.emit('connection',ws,req));
});
type Link={socialAt?:number,tasks?:DriveTasks & {reverse:ReverseParking,impacts:Impacts},socket:WebSocket, token:string, player?:Player, last:number, credit:number, ping:number, inputAt:number};
const links=new Map<WebSocket,Link>();
const owners=new Map<Player,Link>();
room.onImpact=(a,b,speed)=>{
  const s=a.state;
  const x=b?(s.x+b.state.x)/2:s.x,z=b?(s.z+b.state.z)/2:s.z;
  const data=JSON.stringify({contact:{x,z,speed,a:a.id,b:b?.id,yaw:b?Math.atan2(b.state.x-s.x,b.state.z-s.z):s.yaw}});
  for(const [p,{socket}] of owners){
    if(p.sleeping||socket.readyState!==WebSocket.OPEN||socket.bufferedAmount>8192)continue;
    if(Math.hypot(p.state.x-x,p.state.z-z)<48)socket.send(data);
  }
};
const drivers=new Map<Player,{id:number,name:string,title?:string}>();
const events=groups();
const timed=club&&trials(club,events.find,id=>[...drivers].some(([p,d])=>d.id===id&&owners.has(p)));
let roster='';
function sendRoster(){
  if(!club)return;
  const message=JSON.stringify({lobby:events.info(),bay:dailyBay,titles:Object.fromEntries([...drivers].map(([p,d])=>[p.id,d.title])),drivers:[...drivers].map(([p,d])=>[p.id,d.name])});
  if(roster===message)return;
  roster=message;
  for(const {socket} of owners.values())if(socket.readyState===WebSocket.OPEN)socket.send(roster);
}
function remove(player:Player,code:number){
  const link=owners.get(player);
  if(link){
    drop(link,true);
    link.socket.close(code,'session ended');
  }else{
    for(const [key,p] of room.players)if(p===player)room.players.delete(key);
    drivers.delete(player);
  }
}
function kick(id:number){
  timed?.kick(id);
  for(const [player,driver] of drivers)if(driver.id===id)remove(player,4003);
  sendRoster();
}

let cost=0, stamp=performance.now();
function sendFrame(link:Link,players:Player[],views=packViews(players)){
  const ws=link.socket;
  if(ws.readyState!==WebSocket.OPEN || ws.bufferedAmount>8192)return;
  ws.send(snapshot(link.player,players,room.tick,stamp,cost,views));
}
function drop(link:Link,permanent=false){
  links.delete(link.socket);
  if(link.player && owners.get(link.player)===link){
    events.leave(link.player.id);
    owners.delete(link.player);
    room.leave(link.token,performance.now(),permanent);
    if(permanent)drivers.delete(link.player);
  }
}
sockets.on('connection',(socket,req)=>{
  if(req.url==='/trial')return timed!.connect(socket,req.headers.cookie);
  const link:Link={socket,token:'',last:performance.now(),credit:40,ping:0,inputAt:performance.now()};
  links.set(socket,link);
  socket.binaryType='arraybuffer';
  socket.on('error',()=>socket.terminate());
  socket.on('close',code=>drop(link,code===1000));
  socket.on('message',(raw,binary)=>{
    if(!links.has(socket)||socket.readyState!==WebSocket.OPEN)return;
    const now=performance.now();
    link.credit=Math.min(40,link.credit+(now-link.last)*.045)-1;
    link.last=now;
    try {
      if(link.credit<0)throw Error();
      if(!link.player){
        if(binary)throw Error();
        const {v,token,model,driver,launch}=JSON.parse(raw.toString());
        if(v!==VERSION||typeof token!=='string'||!/^[a-f0-9]{32}$/.test(token))throw Error();
        const user=club?.authenticate(req.headers.cookie,driver);
        if(club&&!user)return socket.close(4003,'invitation required');
        const key=user?user.id+'/'+token:token;
        if(user){
          if(timed?.busy(user.id))return socket.close(4009,'already driving');
          for(const [p,record] of drivers){
            if(record.id!==user.id||p===room.players.get(key))continue;
            // Do not let a second tab steal an active driver's seat.
            if(owners.has(p))return socket.close(4009,'already driving');
            remove(p,4009);
          }
        }
        const speedRun=user&&launch==='brick'&&carDescriptions[model]?.profile==='jimny';
        const player=room.join(key,model,speedRun?speedGrid:user&&launch==='neva'?riverGrid:user&&launch==='reverse'?reverseGrid:undefined);
        if(!player)return socket.close(4013,'full');
        const prior=owners.get(player);
        owners.set(player,link);
        if(prior){drop(prior);prior.socket.terminate();}
        link.player=player;
        link.inputAt=now;
        link.token=key;
        const done=user?club?.daily.completed(user.id):undefined;
        socket.send(JSON.stringify({v:VERSION,id:player.id,done}));
        if(user){
          link.tasks=Object.assign(new DriveTasks(done),{reverse:new ReverseParking(),impacts:new Impacts()});
          drivers.set(player,{id:user.id,name:user.name,title:club?.career.active(user.id)});
          roster='';
          sendRoster();
        }
        sendFrame(link,[...room.players.values()]);
        return;
      }
      if(!binary){
        const p=link.player,driver=drivers.get(p);
        if(!driver||p.sleeping)throw Error();
        if(now<(link.socialAt??0))return;
        link.socialAt=now+120;
        const launch=events.act({id:p.id,driver:driver.id,name:driver.name,model:p.state.model},JSON.parse(raw.toString()));
        if(launch){
          for(const [member,peer] of owners){
            if(!launch.seats.some(s=>s.id===member.id))continue;
            drop(peer,true);
            if(peer.socket.readyState===WebSocket.OPEN){
              peer.socket.send(JSON.stringify({launch:{key:launch.key,course:launch.course,id:member.id}}));
              peer.socket.close(1000);
            }
          }
        }
        sendRoster();
        return;
      }
      const d=new DataView(raw as ArrayBuffer);
      switch(d.getUint8(0)){
        case INPUT: link.player.enqueue(readCommand(d));link.inputAt=now;break;
        case SLEEP:
          if(d.byteLength!==1||link.player.sleeping)throw Error();
          link.inputAt=now;
          events.leave(link.player.id);
          link.player.resetStream(true);
          break;
        case PING: {
          const time=d.getFloat64(1,true);
          if(d.byteLength!==9||!Number.isFinite(time))throw Error();
          if(now>=link.ping && socket.bufferedAmount<8192){
            link.ping=now+100;
            socket.send(clockPacket(time,now));
          }
          break;
        }
        default:throw Error();
      }
    } catch(error) {
      if(error instanceof Backlog){
        drop(link);
        socket.close(4008,'resync');
      }else{
        drop(link,true);
        socket.close(4002,'invalid stream');
      }
    }
  });
});

function checkTasks(now:number){
  if(!club)return;
  for(const [player,link] of owners){
    const tasks=link.tasks,driver=drivers.get(player);
    if(!tasks||!driver||player.sleeping||!player.started||player.missed){
      if(tasks){tasks.held=0;tasks.reverse.reset();}
      continue;
    }
    const key=tasks.step(player.state,dailyBay);
    const candidates:string[]=[];
    if(tasks.reverse.step(player.state,dailyBay))candidates.push('reverse');
    if(player.impact&&tasks.impacts.hit(now,player.impact))candidates.push('crash');
    if(!key&&!candidates.length)continue;
    try{
      const {earned,unlocked}=club.transaction(()=>{
        const earned=key?club.daily.earn(driver.id,[key],now):[];
        if(earned.length)candidates.push(...club.career.checkList(driver.id));
        return {earned,unlocked:club.career.unlock(driver.id,candidates,now)};
      });
      if(key)tasks.credited.add(key);
      if(unlocked.length)driver.title=club.career.active(driver.id);
      if(!key&&!unlocked.length)continue;
      if(link.socket.readyState===WebSocket.OPEN)link.socket.send(JSON.stringify({earned,completed:key,unlocked}));
    }catch(error){
      console.error('Cannot save task',error);
      link.socket.close(1011,'task storage unavailable');
    }
  }
}

// Bound catch-up work. Phase snapshots against the 30 Hz physics clock.
let deadline=stamp+TICK, phase=0, skipped=0;
const samples:number[]=[];
function pump(){
  const start=performance.now();
  if(start>=deadline){
    const due=1+Math.floor((start-deadline)/TICK);
    skipped+=Math.max(0,due-3);
    deadline+=due*TICK;
    stamp=deadline-TICK;
    for(const link of links.values()){
      const timeout=!link.player?4000:link.player.sleeping?90000:6500;
      if(start-link.inputAt>timeout || link.socket.bufferedAmount>65536){
        drop(link);link.socket.terminate();
      }
    }
    const steps=Math.min(3,due);
    for(let i=0;i<steps;i++){room.step(start);if(club)checkTasks(Date.now());}
    if(club){
      events.expire(start);
      for(const player of drivers.keys())if(start>=player.expires)drivers.delete(player);
      if(room.tick%30<steps){
        club.settle();
        for(const [player,driver] of drivers){
          if(!club.active(driver.id))remove(player,4003);
          else driver.title=club.career.active(driver.id);
        }
      }
      sendRoster();
    }
    phase+=20*steps;
    if(phase>=30){
      phase%=30;
      const players=[...room.players.values()];
      const views=packViews(players);
      for(const link of owners.values())if(!link.player!.sleeping)sendFrame(link,players,views);
    }
    cost=performance.now()-start;
    if(process.send && samples.length<10000)samples.push(cost);
  }
  setTimeout(pump,Math.max(1,deadline-performance.now()));
}
// IPC is only available to local benchmark runners, never to a game client.
if(process.send)process.on('message',message=>{
  if(message==='stall'){
    const end=performance.now()+240;
    while(performance.now()<end){}
  }
  if(message==='metrics'){
    process.send!({cpu:process.cpuUsage(),rss:process.memoryUsage().rss,ticks:samples.splice(0),
      players:owners.size,skipped,now:performance.now()});
  }
});
http.listen(port,'127.0.0.1',()=>{
  const address=http.address();
  if(!address||typeof address==='string')throw Error('listen');
  console.log((external?.origin??'http://127.0.0.1:'+address.port)+'/?online=1');
  process.send?.({port:address.port,...(club&&process.argv.includes('--test-club')?{host:club.issue(true).code}:{})});
  pump();
});
