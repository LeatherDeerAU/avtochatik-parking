import {createEnvironment,byYard} from '../dist/offroad/environment.js';
import {impact,repair} from '../dist/offroad/damage.js';
import {Room,type Player} from './room.ts';
import {createGround,regionFor} from '../dist/offroad/ground.js';
import {trailTrack,trailCar,trailGrid,selectStop,closestRoad} from '../dist/offroad/simulation.js';
import {attach,targets,tether,couple,rescueSpot} from '../dist/offroad/recovery.js';
import {createMotion} from '../dist/net/motion.js';
import {resetMotion} from '../dist/handling.js';

function stopIndex(value:number,zone:number){
  const {stops}=regionFor(zone);
  if(!Number.isInteger(value)||!stops[value])throw Error('unknown trail stop');
  return value;
}
export class Expedition extends Room {
  declare world:ReturnType<typeof createEnvironment>;
  onRescue?:(driver:Player,helper:Player)=>void;
  rescues=new WeakMap<Player,{helper:Player,travel:number,done:boolean}>();
  // Credit only an actual pull from deep peat to firm ground. Warps, slack
  // lines, ordinary driving and a revocation cannot complete the objective.
  rescue(p:Player,helper:Player){
    const s=p.state,r=s.rope;
    if(!r)return;
    const peat=this.track.ground.sample(s.x,s.z).peat;
    let run=this.rescues.get(p);
    if(!run&&peat>.84&&Math.abs(s.speed)<.25){
      if(this.track.ground.sample(helper.state.x,helper.state.z).peat>.45)return;
      run={helper,travel:0,done:false};
      this.rescues.set(p,run);
    }
    if(!run||run.done||run.helper!==helper)return;
    if(r.tension>.12)run.travel+=r.haul/120;
    if(peat<.2&&run.travel>=3.5){
      run.done=true;
      this.onRescue?.(p,helper);
    }
  }
  constructor(zone=1){
    const world=createEnvironment(zone);
    const ground=Object.assign(createGround(zone),{live:world});
    super(trailTrack(ground,true,world),trailGrid(ground,selectStop(1,1,zone)));
    this.world=world;
    this.onImpact=(a,b,speed)=>{if(b){impact(a.state,speed,'Машина');impact(b.state,speed,'Машина')}};

    this.prepareStep=(players,commands,sub)=>{
      world.begin(players.some(p=>!p.sleeping&&byYard(p.state.x,p.state.z,54)));
      for(let i=0;i<players.length;i++){
        const a=players[i],r=a.state.rope;
        if(a.state.assist&&Math.abs(a.state.speed)>2)a.state.assist=false;
        if(!r?.peer){this.rescues.delete(a);continue;}
        const j=players.findIndex(p=>p.id===r.peer);
        const b=players[j];
        if(!b||b.sleeping||b.state.rope?.peer!==a.id){a.state.rope=null;this.rescues.delete(a);continue;}
        this.rescue(a,b);
        if(i<j)couple(a.state,b.state,commands[i]?.[sub]?.reel,commands[j]?.[sub]?.reel);
      }
    };
  }
  arrive(token:string,model:number,stop=1){
    if(!trailCar(model))throw Error('trail vehicle');
    const old=this.players.get(token);
    const grid=stop===1?this.spawns:trailGrid(this.track.ground,selectStop(stopIndex(stop,this.world.zone),1,this.world.zone));
    const p=this.join(token,model,grid);
    if(p&&!old){p.state.fourHigh=true;p.state.lowRange=stop>=7;}
    return p;
  }
  detach(p:Player){
    const peer=p.state.rope?.peer;
    if(peer)for(const b of this.players.values()){
      if(b.id===peer&&b.state.rope?.peer===p.id){b.state.rope=null;this.rescues.delete(b);}
    }
    this.rescues.delete(p);
    p.state.rope=null;p.state.assist=false;
  }
  leave(token:string,now:number,permanent=false){
    const p=this.players.get(token);
    if(p)this.detach(p);
    super.leave(token,now,permanent);
    if(!this.players.size)this.world.reset();
  }
  step(now:number){
    const was=this.players.size;
    super.step(now);
    if(was&&!this.players.size)this.world.reset();
  }
  action(p:Player,msg:{trail:string,stop:number,route:number,id:string,allow:boolean,model:number,peer:number}){
    const s=p.state,others=[...this.players.values()].filter(q=>q!==p&&!q.sleeping);
    switch(msg.trail){
      case 'weather':{
        if(typeof msg.allow!=='boolean')throw Error('unknown weather');
        if(!this.world.weather(msg.allow))return 'Подожди завершения смены погоды';
        return;
      }
      case 'repair':{
        if(s.rope||Math.abs(s.speed)>.05)return 'Остановись и отцепи трос для ремонта';
        if((s as {damage?:number}).damage===undefined)return;
        repair(s);p.discardInputs();s.epoch=((s.epoch??0)+1)&65535;
        return;
      }
      case 'car':{
        if(!trailCar(msg.model))throw Error('unknown trail car');
        if(msg.model===s.model)return;
        if(Math.abs(s.speed)>.05||s.rope)return 'Остановись и отцепи трос для смены машины';
        if(this.track.ground.blocked(s.x,s.z,s.yaw,msg.model===7)||others.some(b=>Math.hypot(s.x-b.state.x,s.z-b.state.z)<4))
          return 'Мало места для смены машины';
        p.discardInputs();
        p.state={...createMotion(msg.model,s),fourHigh:s.fourHigh,lowRange:s.lowRange,epoch:((s.epoch??0)+1)&65535};
        return;
      }
      case 'assist':
        if(typeof msg.allow!=='boolean')throw Error('invalid tow');
        if(!msg.allow){this.detach(p);return;}
        if(s.rope||Math.abs(s.speed)>=2)return 'Сначала остановись и отцепи трос';
        s.assist=true;
        return;
      case 'detach':this.detach(p);return;
      case 'hook':{
        if(typeof msg.id!=='string')throw Error('invalid target');
        if(s.rope||Math.abs(s.speed)>=2)return 'Для зацепа остановись';
        const peers=others.map(q=>({...q.state,id:q.id}));
        const choice=targets(this.track.ground,s,peers).find(c=>c.id===msg.id);
        if(!choice)return 'Точка недоступна · выбери другую';
        if(choice.peer){
          const q=others.find(q=>q.id===choice.peer)!;
          tether(s,q.state,p.id,choice);
        }else{s.assist=false;s.rope=attach(choice);}
        return;
      }
      case 'meet':
      case 'jump':
      case 'recover':{
        let next;
        if(msg.trail==='meet'){
          if(s.rope)return 'Сначала отцепи трос';
          const poses=others.map(q=>({...q.state,id:q.id}));
          const peer=poses.find(q=>q.id===msg.peer);
          if(!peer?.assist||peer.rope||Math.abs(peer.speed)>.25)return 'Напарник уже уехал или отменил помощь';
          next=rescueSpot(this.track.ground,s.model,peer,poses);
          if(!next)return 'Рядом нет свободной опоры. Подъедь по карте.';
        }else{
          const route=Number.isInteger(msg.route)&&msg.route>=0&&msg.route<=2?msg.route:1;
          const location=msg.trail==='jump'?selectStop(stopIndex(msg.stop,this.world.zone),route,this.world.zone):closestRoad(s,this.world.zone);
          const grid=trailGrid(this.track.ground,location);
          next=grid.find(q=>others.every(b=>Math.hypot(q.x-b.state.x,q.z-b.state.z)>5));
          if(!next)return 'Площадка занята · выбери другую';
        }
        this.detach(p);p.discardInputs();resetMotion(s);
        if(msg.trail==='recover')repair(s);
        s.x=next.x;s.z=next.z;s.yaw=next.yaw;s.spins.fill(0);
        if(msg.trail==='meet'||msg.trail==='jump'&&msg.stop>=7)s.fourHigh=s.lowRange=true;
        s.epoch=((s.epoch??0)+1)&65535;
        return;
      }
      default:throw Error('invalid trail command');
    }
  }
}
