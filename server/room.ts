import { advance, createMotion } from '../dist/net/motion.js';
import { BLOCK, MAX_PLAYERS, STOP, readCommand } from '../dist/net/protocol.js';
import { carDescriptions } from '../dist/vehicles.js';
import type { attach } from '../dist/offroad/recovery.js';
import { overlap, resolveCars } from './contacts.ts';

type Command = ReturnType<typeof readCommand>;
type Pose = {x:number, z:number, yaw:number};
type Track = Parameters<typeof advance>[2];
export const GRACE = 15000;
export const MAX_QUEUE = 16;
export class Backlog extends Error {}
const neutral = Array(BLOCK).fill(STOP);

export class Player {
  id: number;
  state: ReturnType<typeof createMotion> & {lowRange?:boolean,epoch?:number,assist?:boolean,rope?:ReturnType<typeof attach>|null};
  queue: Command[] = [];
  ack = 0;
  received = 0;
  started = false;
  sleeping = false;
  expires = Infinity;
  missed = 0;
  impact=0;
  nextEffect=0;
  last = neutral;

  constructor(id:number, model:number, spawn:Pose) {
    this.id = id;
    this.state = createMotion(model, spawn);
  }

  resetStream(sleeping = false) {
    this.queue.length = 0;
    this.ack = this.received = this.missed = 0;
    this.started = false;
    this.sleeping = sleeping;
    this.last = neutral;
  }

  // An ordered location/garage change supersedes every command that
  // preceded it on this connection. The sender's sequence must keep going.
  discardInputs() {
    this.ack=Math.max(this.ack,this.received);
    this.queue.length=0;
    this.started=false;
    this.missed=0;
    this.last=neutral;
  }

  enqueue(cmd: Command) {
    if (this.sleeping || cmd.seq !== this.received+1)
      throw Error('command stream');
    if (this.queue.length >= MAX_QUEUE) throw new Backlog();
    this.received++;
    if (cmd.seq > this.ack) this.queue.push(cmd);
  }

  inputs() {
    this.impact=0;
    // A brand new car is at rest. Do not build up brake pressure while
    // waiting for its first inputs. Resume/timeout still require braking.
    if (!this.sleeping && !this.ack && !this.started && this.queue.length<2 &&
        !this.state.speed && !this.state.lateral && !this.state.yawRate) return;
    let steps = neutral;
    if (this.queue.length >= 2) this.started = true;
    if (this.started) {
      this.ack++;
      const command = this.queue.shift();
      if (command) {
        this.missed = 0;
        steps = command.steps;
        this.last = Array(BLOCK).fill(steps[BLOCK-1]);
      } else {
        // Consume a missing time slot, never simulate extra time on late delivery.
        if (++this.missed <= 3) steps = this.last;
        if (this.missed >= 6) this.started = false;
      }
    }
    return steps;
  }
}

export class Room {
  players = new Map<string,Player>();
  track: Track;
  spawns: Pose[];
  nextId = 1;
  tick = 0;
  prepareStep?:(active:Player[],commands:ReturnType<Player['inputs']>[],sub:number)=>void;
  onImpact?:(a:Player,b:Player|undefined,speed:number)=>void;
  constructor(track:Track, spawns:Pose[]) {
    this.track = track;
    this.spawns = spawns;
  }
  join(token:string, model:number, grid?:Pose[], spacing=grid?4.6:2.7) {
    if (!Number.isInteger(model) || !carDescriptions[model]) throw Error('unknown vehicle');
    const old = this.players.get(token);
    if (old) {
      if (old.state.model !== model) throw Error('model changed');
      old.resetStream();
      old.expires = Infinity;
      return old;
    }
    if (this.players.size >= MAX_PLAYERS) return;
    const spawn = (grid??this.spawns).find(p => {
      for (const {state:s} of this.players.values())
        if (Math.hypot(s.x-p.x,s.z-p.z)<spacing||overlap(p,model,s)) return false;
      return true;
    });
    if (!spawn) return;
    const player = new Player(this.nextId++, model, spawn);
    this.players.set(token, player);
    return player;
  }
  leave(token:string, now:number, permanent = false) {
    const p = this.players.get(token);
    if (!p) return;
    if (permanent) this.players.delete(token);
    else {
      p.resetStream(true);
      p.expires = now+GRACE;
    }
  }
  step(now:number) {
    this.tick++;
    const active:Player[]=[],commands=[];
    for (const [token, p] of this.players) {
      if (now >= p.expires) this.players.delete(token);
      else {active.push(p);commands.push(p.inputs());}
    }
    for(let sub=0;sub<BLOCK;sub++){
      this.prepareStep?.(active,commands,sub);
      for(let i=0;i<active.length;i++){
        const p=active[i],input=commands[i]?.[sub];
        if(!input)continue;
        const speed=Math.hypot(p.state.speed,p.state.lateral);
        if(advance(p.state,input,this.track)){
          p.impact=Math.max(p.impact,speed);
          if(!p.sleeping)this.effect(now,p,undefined,speed);
        }
      }
      // Revisit chains when one correction pushed a third vehicle.
      for(let pass=0;pass<3;pass++){
        let contact=false;
        for(let i=0;i<active.length;i++){
          const a=active[i];
          if(a.sleeping)continue;
          for(let j=i+1;j<active.length;j++){
            const b=active[j];
            if(b.sleeping)continue;
            const speed=resolveCars(a.state,b.state,this.track);
            if(speed===undefined)continue;
            contact=true;
            this.effect(now,a,b,speed);
          }
        }
        if(!contact)break;
      }
    }
  }
  effect(now:number,a:Player,b:Player|undefined,speed:number){
    if(speed<1.6||now<a.nextEffect||(b&&now<b.nextEffect))return;
    a.nextEffect=now+300;
    if(b)b.nextEffect=now+300;
    this.onImpact?.(a,b,speed);
  }
}
