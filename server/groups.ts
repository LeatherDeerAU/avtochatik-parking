import {WebSocket} from 'ws';
import {courses,progress} from '../dist/courses.js';
import {COUNTDOWN,createTrial} from '../dist/net/trial.js';
import {randomUUID} from 'node:crypto';

type Seat={id:number,driver:number,name:string,model:number};
type Run=ReturnType<typeof createTrial>;
type Member=Seat & {ws?:WebSocket,run?:Run,ready?:(start:number)=>void,out?:boolean,finish?:number};
const limit=6;
function send(ws:WebSocket|undefined,data:unknown){
  if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));
}

// Each driver's socket transitions from free drive to its own validated
// trial. Only the server knows which authenticated profiles own each seat.
export class Heat {
  course:string;
  members:Member[];
  start=0;
  timer:ReturnType<typeof setTimeout>;
  constructor(course:string,seats:Seat[],release:()=>void){
    this.course=course;
    this.members=seats.map(s=>({...s}));
    this.timer=setTimeout(()=>{
      release();
      for(const m of this.members)if(!m.ws)m.out=true;
      this.begin();
    },6000);
    this.release=release;
  }
  release:()=>void;
  attach(driver:number,run:Run,ws:WebSocket,ready:(start:number)=>void){
    const m=this.members.find(m=>m.driver===driver);
    if(this.start||!m||m.ws||m.out||m.model!==run.state.model||this.course!==run.route.id)return false;
    Object.assign(m,{ws,run,ready});
    ws.once('close',()=>{
      if(!m.finish)m.out=true;
      if(this.start)this.broadcast();
    });
    if(this.members.every(p=>p.ws)){
      this.release();
      clearTimeout(this.timer);
      this.begin();
    }
    return true;
  }
  begin(){
    const active=this.members.filter(m=>m.ws?.readyState===WebSocket.OPEN&&!m.out);
    if(active.length<2){
      for(const m of active)m.ws?.close(4014,'not enough drivers');
      return;
    }
    this.start=performance.now()+COUNTDOWN;
    for(const m of active)m.ready?.(this.start);
    this.timer=setInterval(()=>this.broadcast(),200);
    this.broadcast();
  }
  // Send every accepted input batch exactly once with its own simulation
  // timestamp. A polling timer would duplicate or skip poses under jitter.
  motion(ws:WebSocket,run:Run){
    const from=this.members.find(m=>m.ws===ws)!;
    const {model,x,z,yaw,speed,lateral,yawRate,steering,ax,ay,brake,spins}=run.state;
    const message=JSON.stringify({rival:{id:from.id,ticks:run.ticks,model,x,z,yaw,speed,lateral,yawRate,steering,ax,ay,brake,spins}});
    for(const m of this.members){
      if(m===from||m.out||m.finish||!m.ws||m.ws.readyState!==WebSocket.OPEN||m.ws.bufferedAmount>16384)continue;
      m.ws.send(message);
    }
  }
  finish(ws:WebSocket,ticks:number){
    const m=this.members.find(m=>m.ws===ws)!;
    m.finish=ticks;
    this.broadcast();
  }
  broadcast(){
    const done=this.members.every(m=>m.out||m.finish);
    const rows=this.members.map(({id,name,model,out,finish,run})=>{
      const distance=run&&!out?progress(run.route,run.splits.length,run.state):0;
      return {id,name,model,out,finish,distance};
    }).sort((a,b)=>Number(!!a.out)-Number(!!b.out)||
      (a.finish??Infinity)-(b.finish??Infinity)||b.distance-a.distance);
    for(const m of this.members){
      if(m.out||!m.ws||m.ws.readyState!==WebSocket.OPEN)continue;
      if(done||m.ws.bufferedAmount<16384)send(m.ws,{heat:{rows,done}});
      if(done)m.ws.close(1000);
    }
    if(done)clearInterval(this.timer);
  }
}

export function groups(){
  const pending=new Map<string,Heat>();
  let lobby:{key:string,course:string,seats:Seat[],expires:number}|undefined;
  function info(){
    return lobby?{key:lobby.key,course:lobby.course,ids:lobby.seats.map(s=>s.id),limit}:null;
  }
  function leave(id:number){
    if(!lobby)return;
    if(lobby.seats[0].id===id)lobby=undefined;
    else lobby.seats=lobby.seats.filter(s=>s.id!==id);
  }
  function act(seat:Seat,msg:{action:string,course:string,key:string}){
    if(msg.action==='create'&&!lobby&&courses.some(c=>c.id===msg.course)){
      lobby={key:randomUUID(),course:msg.course,seats:[seat],expires:performance.now()+90000};
      return;
    }
    if(!lobby||msg.key!==lobby.key)return;
    const {seats,key,course}=lobby;
    if(msg.action==='join'&&seats.length<limit&&!seats.some(s=>s.driver===seat.driver))seats.push(seat);
    if(msg.action==='leave')leave(seat.id);
    if(msg.action==='start'&&seat.id===seats[0].id&&seats.length>=2){
      lobby=undefined;
      pending.set(key,new Heat(course,seats,()=>pending.delete(key)));
      return {key,course,seats};
    }
  }
  return {act,info,leave,find:(key:string)=>pending.get(key),
    expire(now:number){if(lobby&&now>=lobby.expires)lobby=undefined;}};
}
