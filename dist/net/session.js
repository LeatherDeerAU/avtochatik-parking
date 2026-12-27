import {Client} from './client.js?v=slide3';
import {VERSION,SLEEP,PING,MAX_SNAPSHOT,clockPacket,readSnapshot} from './protocol.js';

const query=new URLSearchParams(location.search);
export const online=query.get('online')==='1';
const pad=n=>Number(n||0).toFixed(1);

export class Session {
  token=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
  attempts=0;
  connected=false;
  status='Подключение';
  bytesIn=0;
  bytesOut=0;
  frames=0;
  snaps=0;
  meterStart=performance.now();
  panel=document.createElement('pre');

  constructor(model,track,onFallback,driver,launch,onTask){
    this.lobby=null;
    this.launch=launch;this.onTask=onTask;
    this.driver=driver;
    this.names=new Map();
    this.convoy=new Set();
    this.model=model;
    this.track=track;
    this.onFallback=onFallback;
    this.panel.style.cssText='position:fixed;z-index:75;right:12px;top:76px;padding:10px 13px;border-radius:10px;background:#0d181be6;color:#e3fa94;font:12px/1.45 monospace;pointer-events:none';
    this.panel.hidden=query.get('debug')!=='1';
    document.body.append(this.panel);
    this.visibility=()=>{
      if(document.hidden){
        if(this.client?.state)this.send(new Uint8Array([SLEEP]));
        else this.detach();
      } else {this.outage=null;this.connect();}
    };
    this.key=e=>{
      if(e.code==='Backquote'||e.code==='F3'){
        e.preventDefault();
        if(!e.repeat)this.panel.hidden=!this.panel.hidden;
      }
    };
    document.addEventListener('visibilitychange',this.visibility);
    window.addEventListener('keydown',this.key);
    this.timer=setInterval(()=>this.heartbeat(),1000);
    this.connect();
  }

  send(data){
    if(this.ws?.readyState!==WebSocket.OPEN)return;
    this.ws.send(data);
    this.bytesOut+=data.byteLength??data.length;
  }

  detach(code=4000){
    clearTimeout(this.retry);
    const ws=this.ws;
    this.ws=null;
    this.client=null;
    this.convoy.clear();
    this.onTrafficReset?.();
    this.onTrailReset?.();
    ws?.close(code);
  }

  get ready(){
    return !!this.client?.state&&this.ws?.readyState===WebSocket.OPEN;
  }

  leaveConvoy(){
    if(this.launch!=='garage')return;
    if(this.ready)this.send('{"convoy":false}');
    this.launch=undefined;
    this.convoy.clear();this.onRoadFrame=null;
  }

  close(){
    window.removeEventListener('keydown',this.key);
    document.removeEventListener('visibilitychange',this.visibility);
    clearInterval(this.timer);
    this.panel.remove();
    this.detach(1000);
  }

  lost(full=false){
    this.detach();
    if(document.hidden)return;
    this.outage??=performance.now();
    if(full||(!this.connected&&this.attempts>=2)||performance.now()-this.outage>=15000){
      this.onFallback(full?'Парковка заполнена':'Сервер недоступен');
      return;
    }
    this.status='Восстановление связи';
    this.retry=setTimeout(()=>this.connect(),Math.min(3000,250*2**Math.min(4,this.attempts)));
  }

  connect(){
    this.detach();
    if(document.hidden)return;
    this.attempts++;
    this.last=performance.now();
    const url=new URL('/net',location.href);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    const ws=this.ws=new WebSocket(url);
    ws.binaryType='arraybuffer';
    ws.onopen=()=>{
      if(this.ws!==ws)return;
      this.send(JSON.stringify({v:VERSION,model:this.model,token:this.token,driver:this.driver,launch:this.launch,stop:this.track.stop}));
      this.send(clockPacket(performance.now()));
    };
    ws.onclose=e=>{
      if(this.ws!==ws)return;
      if(e.code===4003||e.code===4009){
        this.onFallback(e.code===4003?'Нужен новый пропуск':'Уже за рулём в другом окне',e.code);
      }else this.lost(e.code===4013);
    };
    ws.onmessage=e=>{
      if(this.ws!==ws||document.hidden)return;
      const data=e.data, now=performance.now();
      this.bytesIn+=data.byteLength??data.length;
      try{
        if(!this.client){
          if(typeof data!=='string'||data.length>128)throw Error();
          const {v,id,done}=JSON.parse(data);
          if(v!==VERSION||!Number.isInteger(id))throw Error();
          if(this.id!==id)this.placed=false;
          this.id=id;
          if(done)this.onTask?.({done});
          this.client=new Client(this.track,packet=>this.send(packet));
          return;
        }
        if(typeof data==='string'){
          if(data.length>2048)throw Error();
          const message=JSON.parse(data);
          if(message.convoy){
            if(this.launch==='garage')this.convoy=new Set(message.convoy);
            return;
          }
          if(message.traffic){this.onTraffic?.(message.traffic);return}
          if(message.contact)this.onContact?.(message.contact);
          if(message.trail)this.onTrail?.(message.trail);
          if(message.completed||message.unlocked?.length)this.onTask?.(message);
          if(message.launch){
            const timeline=this.client.timeline;
            this.onLaunch?.({...message.launch,offset:timeline.offset,rtt:timeline.rtt});
            return;
          }
          if(message.drivers){this.lobby=message.lobby;this.names=new Map(message.drivers);this.titles=message.titles;}
          if(message.bay)this.bay=message.bay;
          return;
        }
        const d=new DataView(data);
        if(d.byteLength>(this.track.maxPacket??MAX_SNAPSHOT))throw Error();
        if(d.getUint8(0)===PING){
          this.client.timeline.clock(d.getFloat64(1,true),d.getFloat64(9,true),now);
          return;
        }
        const frame=(this.track.readSnapshot??readSnapshot)(data,this.model);
        this.onTrailFrame?.(frame);
        this.onRoadFrame?.(frame);
        this.client.receive(frame,now);
        this.model=frame.state.model;
        this.last=now;
        this.snaps++;
        this.attempts=0;
        this.status='Онлайн';
        this.outage=null;
        this.connected=true;
      }catch{this.lost();}
    };
  }

  heartbeat(){
    if(document.hidden)return;
    if(this.outage && performance.now()-this.outage>=15000){this.lost();return;}
    if(!this.ws)return;
    const now=performance.now();
    if(now-this.last>3500||this.ws.bufferedAmount>4096)this.lost();
    else this.send(clockPacket(now));
  }

  frame(input,now=performance.now()){
    const dt=Math.max(0,now-(this.previous??now));
    this.previous=now;
    this.frames++;
    if(document.hidden)return;
    if(this.client?.state && this.client.pending.length>65)this.lost();
    const client=this.client;
    const ms=now-this.meterStart;
    if(ms>500){
      const hz=1000/ms, t=client?.timeline;
      this.panel.textContent=[
        this.status+' #'+(this.id??'–')+' · '+(client?.latest?.connected??0)+' игр. · '+pad(this.frames*hz)+' FPS',
        'Ping / RTT '+pad(t?.rtt)+' ms · jitter '+pad(t?.jitter)+' ms',
        'Tick '+(client?.latest?.cost??0).toFixed(2)+' ms · '+pad(this.snaps*hz)+' snap/s',
        '↓ '+pad(this.bytesIn*hz/1000)+' ↑ '+pad(this.bytesOut*hz/1000)+' kB/s',
        'Буфер '+pad(t?.delay)+' ms · '+(t?.frames.length??0)+' кадр.',
        'Ошибка '+pad(client?.error*100)+' см · max '+pad(client?.largest*100)+' см',
        'Коррекции >2 см '+(client?.corrections??0)+' · >10 см '+(client?.noticeable??0),
      ].join('\n');
      this.frames=this.bytesIn=this.bytesOut=this.snaps=0;
      this.meterStart=now;
    }
    if(!client?.state)return;
    // A paused renderer need not tear down a healthy socket. Discard wall
    // time that wasn't sampled, and recover from authoritative frames.
    return {own:client.step(dt>300?0:dt,input),others:client.timeline.sample(now).filter(p=>!p.inactive)};
  }
}
