import {generateTraffic,trafficContact} from '../dist/city/flow.js';
import {encodeEnvironment} from '../dist/offroad/environment.js';
import {versions} from '../dist/asset-path.js';
import {groups} from './groups.ts';
import {Expedition} from './expedition.ts';
import {trailSnapshot} from '../dist/offroad/wire.js';
import {trailName} from '../dist/offroad/simulation.js';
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
import {track, spawns, dailyBay, speedGrid, riverGrid, reverseGrid, gardenGrid} from './campus.mjs';
import {VERSION,TICK,PING,INPUT,SLEEP,clockPacket,readCommand,snapshot,packViews} from '../dist/net/protocol.js';

// The isolated practice server has no connection to the private room or database.
const practice=process.argv.includes('--practice');
const external=practice||process.argv.includes('--test-club')?null:configuredOrigin();
const club=practice?null:openClub(process.argv.includes('--test-club')&&!!process.send,external);
const port=Number(process.env.PORT??(practice?4322:4320));
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const types:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css',
  '.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml',
  '.glb':'model/gltf-binary','.ktx2':'image/ktx2','.ttf':'font/ttf','.hdr':'image/vnd.radiance','.wasm':'application/wasm','.json':'application/json'};
const http=createServer(async (req,res)=>{
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  if(req.url?.startsWith('/club/')){
    if(!club&&req.method==='POST'&&req.url==='/club/me'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end('null');return;
    }
    if(!club){res.writeHead(404).end();return;}
    if(!acceptedHost(req.headers.host)){res.writeHead(403).end();return;}
    return club.handle(req,res,kick);
  }
  try {
    const parsed=new URL(req.url!, 'http://localhost');
    const path=decodeURIComponent(parsed.pathname);
    const file=resolve(root,'.'+(path==='/'?'/index.html':path));
    if(!file.startsWith(root)||file.includes(sep+'.')||!['GET','HEAD'].includes(req.method!))throw Error();
    const meta=await stat(file);
    if(!meta.isFile())throw Error();
    const key=path.slice('/assets/'.length);
    const immutable=path.startsWith('/assets/')&&Object.hasOwn(versions,key)&&
      parsed.search==='?v='+versions[key as keyof typeof versions];
    const etag='W/"'+meta.size.toString(16)+'-'+meta.mtimeMs.toString(16)+'"';
    res.setHeader('ETag',etag);
    res.setHeader('Cache-Control',immutable?'public, max-age=31536000, immutable':'no-cache');
    if(req.headers['if-none-match']===etag){res.writeHead(304).end();return;}
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream',
      'Content-Length':meta.size});
    if(req.method==='HEAD')return res.end();
    const stream=createReadStream(file);
    res.on('close',()=>stream.destroy());
    stream.on('error',()=>res.destroy()).pipe(res);
  } catch {res.writeHead(404).end();}
});

// Only the free-driving room sees road traffic. Trial tracks and asynchronous
// ghosts continue to use campus geometry alone, with identical conditions.
const traffic=generateTraffic();
const publicRoad={blocked:(p:{x:number,z:number},r:number)=>track.blocked(p,r)||trafficContact(traffic.cars,p,r)};
const room=new Room(publicRoad,club?spawns.filter((p:typeof dailyBay)=>p!==dailyBay):spawns);
room.prepareStep=(players,commands,sub)=>{
  if(sub)return;
  if(players.length)traffic.step(players.map(p=>p.state),1/30);
  else if(traffic.cars.length)traffic.reset();
};

const forest=new Expedition(),north=new Expedition(2),forests=[forest,north];
const forestIds=new WeakMap<Player,Expedition>();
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
type Link={convoy?:boolean,flowAt?:number,hasFlow?:boolean,area:Room,terrainCursor?:Record<string,number|boolean>,socialAt?:number,tasks?:DriveTasks & {reverse:ReverseParking,impacts:Impacts},socket:WebSocket, token:string, player?:Player, last:number, credit:number, ping:number, inputAt:number};
const links=new Map<WebSocket,Link>();
const owners=new Map<Player,Link>();
room.onImpact=(a,b,speed)=>{
  const s=a.state;
  const x=b?(s.x+b.state.x)/2:s.x,z=b?(s.z+b.state.z)/2:s.z;
  const data=JSON.stringify({contact:{x,z,speed,a:a.id,b:b?.id,yaw:b?Math.atan2(b.state.x-s.x,b.state.z-s.z):s.yaw}});
  for(const [p,{socket,area}] of owners){
    if(area!==room||p.sleeping||socket.readyState!==WebSocket.OPEN||socket.bufferedAmount>8192)continue;
    if(Math.hypot(p.state.x-x,p.state.z-z)<48)socket.send(data);
  }
};
const drivers=new Map<Player,{id:number,name:string,title?:string}>();
forest.onRescue=(driver,helper)=>{
  const pair=[driver,helper],a=drivers.get(driver),b=drivers.get(helper);
  let payouts:boolean[]=[],failed=false;
  // Both drivers have to be in this club, in this forest, right now. Grant
  // their first rescues in one transaction. A veteran can still help a rookie.
  if(club&&a&&b&&a.id!==b.id&&pair.every(p=>owners.get(p)?.area===forest)){
    const now=Date.now();
    try{
      payouts=club.transaction(()=>{
        if(!club.active(a.id)||!club.active(b.id))return [];
        return [a,b].map(({id})=>{
          const earned=club.daily.earn(id,['rescue'],now);
          if(earned.length)club.career.unlock(id,earned,now);
          return !!earned.length;
        });
      });
      for(const d of [a,b])d.title=club.career.active(d.id);
    }catch(error){
      failed=true;
      console.error('Cannot save rescue',error);
    }
  }
  pair.forEach((p,i)=>{
    const link=owners.get(p);
    if(link?.socket.readyState===WebSocket.OPEN)
      link.socket.send(JSON.stringify({trail:{rescued:driver.id,helper:helper.id,earned:!!payouts[i],failed}}));
  });
};
const events=groups();
const timed=club&&trials(club,events.find,id=>[...drivers].some(([p,d])=>d.id===id&&owners.has(p)));
let roster='';
const trailRosters=new Map<Expedition,string>();
function sendRoster(){
  const local=[...drivers].filter(([p])=>!forestIds.has(p));
  if(club){
    const message=JSON.stringify({lobby:events.info(),bay:dailyBay,titles:Object.fromEntries(local.map(([p,d])=>[p.id,d.title])),drivers:local.map(([p,d])=>[p.id,d.name])});
    if(roster!==message){
      roster=message;
      for(const {socket,area} of owners.values())if(area===room&&socket.readyState===WebSocket.OPEN)socket.send(roster);
    }
  }
  for(const area of forests)sendTrailRoster(area);
}
function sendTrailRoster(forest:Expedition){
  if(!forest.players.size){trailRosters.delete(forest);return;}
  const crew=[...forest.players.values()];
  const list=crew.map(p=>[p.id,drivers.get(p)?.name??(trailName(p.state.model)+' #'+p.id)]);
  const message=JSON.stringify({drivers:list,titles:Object.fromEntries(crew.map(p=>[p.id,drivers.get(p)?.title]))});
  if(trailRosters.get(forest)===message)return;
  trailRosters.set(forest,message);
  for(const {socket,area} of owners.values())if(area===forest&&socket.readyState===WebSocket.OPEN)socket.send(message);
}
function remove(player:Player,code:number){
  const link=owners.get(player);
  if(link){
    drop(link,true);
    link.socket.close(code,'session ended');
  }else{
    const area=forestIds.get(player)??room;
    for(const [key,p] of area.players)if(p===player)area.leave(key,performance.now(),true);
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
  if(link.area instanceof Expedition){
    const env=encodeEnvironment(link.area.world,link.terrainCursor??={},link.player!.state);
    ws.send(trailSnapshot(link.player,players,link.area.tick,stamp,cost,views,env));
   }else {
    ws.send(snapshot(link.player,players,link.area.tick,stamp,cost,views));
    if(link.flowAt===undefined||link.area.tick-link.flowAt>=3){
      link.flowAt=link.area.tick;
      const frame=traffic.packet(link.player!.state,stamp);
      if(frame[2].length||link.hasFlow||link.area.tick%30<3){
        link.hasFlow=!!frame[2].length;
        ws.send(JSON.stringify({traffic:frame}));
      }
    }
  }
}
// The road, collision rules and traffic are the ordinary free-drive room.
// Only drivers who chose the shared guide see the convoy membership list.
function sendConvoy(){
  const seats=[...owners.values()].filter(s=>s.convoy&&s.area===room&&s.socket.readyState===WebSocket.OPEN);
  if(!seats.length)return;
  const message=JSON.stringify({convoy:seats.map(s=>s.player!.id)});
  for(const seat of seats)seat.socket.send(message);
}
function drop(link:Link,permanent=false){
  links.delete(link.socket);
  if(link.player && owners.get(link.player)===link){
    if(link.area===room)events.leave(link.player.id);
    owners.delete(link.player);
    if(link.convoy)sendConvoy();
    link.area.leave(link.token,performance.now(),permanent);
    if(permanent)drivers.delete(link.player);
  }
}
sockets.on('connection',(socket,req)=>{
  if(req.url==='/trial')return timed!.connect(socket,req.headers.cookie);
  const link:Link={area:room,socket,token:'',last:performance.now(),credit:40,ping:0,inputAt:performance.now()};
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
        const {v,token,model,driver,launch,stop}=JSON.parse(raw.toString());
        if(launch==='shapki')link.area=forest;
        if(launch==='north')link.area=north;
        if(v!==VERSION||typeof token!=='string'||!/^[a-f0-9]{32}$/.test(token))throw Error();
        const user=club?.authenticate(req.headers.cookie,driver);
        if(club&&!user)return socket.close(4003,'invitation required');
        const key=user?user.id+'/'+token:token;
        if(user){
          if(timed?.busy(user.id))return socket.close(4009,'already driving');
          for(const [p,record] of drivers){
            if(record.id!==user.id||p===link.area.players.get(key))continue;
            // Do not let a second tab steal an active driver's seat.
            if(owners.has(p))return socket.close(4009,'already driving');
            remove(p,4009);
          }
        }
        const speedRun=user&&launch==='brick'&&carDescriptions[model]?.profile==='jimny';
        const player=link.area instanceof Expedition?link.area.arrive(key,model,stop):room.join(key,model,launch==='garden'?gardenGrid:speedRun?speedGrid:user&&launch==='neva'?riverGrid:user&&launch==='reverse'?reverseGrid:undefined,launch==='garden'?2.78:undefined);
        if(!player)return socket.close(4013,'full');
        if(link.area instanceof Expedition)forestIds.set(player,link.area);
        const prior=owners.get(player);
        owners.set(player,link);
        if(prior){drop(prior);prior.socket.terminate();}
        link.player=player;
        link.inputAt=now;
        link.token=key;
        const done=user&&link.area===room?club?.daily.completed(user.id):undefined;
        socket.send(JSON.stringify({v:VERSION,id:player.id,done}));
        link.convoy=link.area===room&&launch==='garage';
        if(link.convoy||prior?.convoy)sendConvoy();
        if(user){
          if(link.area===room)link.tasks=Object.assign(new DriveTasks(done),{reverse:new ReverseParking(),impacts:new Impacts()});
          drivers.set(player,{id:user.id,name:user.name,title:club?.career.active(user.id)});
        }
        if(link.area instanceof Expedition)trailRosters.delete(link.area);
        else roster='';
        sendRoster();
        sendFrame(link,[...link.area.players.values()]);
        return;
      }
      if(!binary){
        const p=link.player,driver=drivers.get(p);
        if(p.sleeping)throw Error();
        if(link.area instanceof Expedition){
          // Keep the command budget above the 30 Hz input stream. Never
          // silently discard a request to release a cable or revoke consent.
          const msg=JSON.parse(raw.toString());
          if(now<(link.socialAt??0)&&msg.trail!=='detach'&&!(msg.trail==='assist'&&msg.allow===false)){
            socket.send(JSON.stringify({trail:'Повтори через секунду'}));return;
          }
          link.socialAt=now+100;
          const note=link.area.action(p,msg);
          if(note)socket.send(JSON.stringify({trail:note}));
          return;
        }
        if(link.convoy&&JSON.parse(raw.toString()).convoy===false){
          link.convoy=false;sendConvoy();return;
        }
        if(!driver)throw Error();
        if(now<(link.socialAt??0))return;
        link.socialAt=now+120;
        const launch=events.act({id:p.id,driver:driver.id,name:driver.name,model:p.state.model},JSON.parse(raw.toString()));
        if(launch){
          for(const [member,peer] of owners){
            if(peer.area!==room||!launch.seats.some(s=>s.id===member.id))continue;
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
        case INPUT: link.player.enqueue(readCommand(d,link.area instanceof Expedition));link.inputAt=now;break;
        case SLEEP:
          if(d.byteLength!==1||link.player.sleeping)throw Error();
          link.inputAt=now;
          if(link.area instanceof Expedition){link.terrainCursor=undefined;link.area.detach(link.player)}
          else events.leave(link.player.id);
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
    for(let i=0;i<steps;i++){
      room.step(start);
      for(const area of forests)if(area.players.size)area.step(start);
      if(club)checkTasks(Date.now());
    }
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
    }
    if(club||trailRosters.size||forests.some(f=>f.players.size))sendRoster();
    phase+=20*steps;
    if(phase>=30){
      phase%=30;
      for(const area of [room,...forests]){
        if(!area.players.size)continue;
        const players=[...area.players.values()];
        const views=packViews(players);
        for(const link of owners.values())if(link.area===area&&!link.player!.sleeping)sendFrame(link,players,views);
      }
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
      players:owners.size,skipped,traffic:traffic.stats(),now:performance.now()});
  }
});
http.listen(port,'127.0.0.1',()=>{
  const address=http.address();
  if(!address||typeof address==='string')throw Error('listen');
  console.log((external?.origin??'http://127.0.0.1:'+address.port)+'/?online=1');
  process.send?.({port:address.port,...(club&&process.argv.includes('--test-club')?{host:club.issue(true).code}:{})});
  pump();
});
