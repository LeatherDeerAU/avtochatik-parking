import {test} from 'node:test';
import assert from 'node:assert/strict';
import {profiles,stepTime as dt,resetMotion,stepMotion} from '../../dist/handling.js';
import {carDescriptions} from '../../dist/vehicles.js';
import {Room} from '../../server/room.ts';
import {Client} from '../../dist/net/client.js';
import {readCommand,readSnapshot,snapshot,TICK} from '../../dist/net/protocol.js';

const gas={forward:1,right:0},lift={forward:0,right:0},service={forward:-1,right:0};
const emergency={...gas,brake:true};
function launch(p,kmh){
  const s={};
  resetMotion(s);
  for(let i=0;i<25/dt&&s.speed*3.6<kmh;i++)stepMotion(s,p,gas);
  assert(s.speed*3.6>=kmh);
  return s;
}
function hold(s,p,input,seconds){
  for(let i=0;i<Math.round(seconds/dt);i++)stepMotion(s,p,input);
}
function stop(s,p,input){
  let distance=0;
  for(let i=0;i<8/dt&&s.speed>0;i++){
    const v=s.speed;
    stepMotion(s,p,input);
    assert(s.speed<=v);
    distance+=(v+s.speed)*.5*dt;
  }
  assert.equal(s.speed,0);
  assert(!s.reversing);
  return distance;
}

for(const [model,car] of carDescriptions.entries()){
  const p=profiles[car.profile];
  test(car.name+' eases through the first upshift and cuts drive on lift',()=>{
    const s=launch(p,.74*p.gears[0]);
    const v=s.speed;
    hold(s,p,lift,.25);
    assert(s.speed<v);
    stepMotion(s,p,gas);
    assert.equal(s.gear,1,'no spurious upshift on reapplying gas');
    let shifted=false;
    for(let i=0;i<6/dt;i++){
      const prev=s.load;
      stepMotion(s,p,gas);
      if(s.shift||shifted){
        assert(Math.abs(s.load-prev)<.16,'no single-tick torque cut or spike');
        shifted=true;
        if(!s.shift)break;
      }
    }
    assert(shifted&&s.gear===2&&!s.shift);
    for(const kmh of [10,50,100]){
      const coasting=launch(p,kmh);
      for(let i=0;i<120;i++){
        const v=coasting.speed;
        stepMotion(coasting,p,lift);
        assert(coasting.speed<=v);
        assert.equal(coasting.load,0);
      }
    }
  });
  test(car.name+' separates a tap, normal stop, emergency stop and deliberate reverse',()=>{
    const pulse=launch(p,50),v=pulse.speed;
    hold(pulse,p,service,.1);hold(pulse,p,lift,.1);
    assert((v-pulse.speed)*3.6>1&&(v-pulse.speed)*3.6<2.6);
    for(const kmh of [6,50,100]){
      const normal=launch(p,kmh),urgent={...normal};
      const soft=stop(normal,p,service),hard=stop(urgent,p,emergency);
      assert(hard<.9*soft);
      const afterStop={...urgent};
      hold(afterStop,p,service,.16);
      assert(afterStop.reversing&&afterStop.speed<0,'fresh S after Space must work immediately');
      hold(urgent,p,emergency,1);
      assert(!urgent.reversing&&urgent.speed===0);
      const fresh={...normal};
      hold(fresh,p,lift,.08);hold(fresh,p,service,.18);
      assert(fresh.reversing&&fresh.speed<0);
      hold(normal,p,service,.45);
      assert(!normal.reversing&&normal.speed===0);
      hold(normal,p,service,.2);
      assert(normal.reversing&&normal.speed<0);
    }
  });
  test(car.name+' predicts pedal transitions across authoritative snapshots',()=>{
    const track={blocked:()=>false};
    const room=new Room(track,[{x:0,z:0,yaw:0}]),player=room.join('one',model);
    const client=new Client(track,packet=>player.enqueue(readCommand(new DataView(packet))));
    const sync=()=>client.receive(readSnapshot(snapshot(player,[player],room.tick,room.tick*TICK,0),model),room.tick*TICK);
    sync();
    // The Triumph enters this stop at ~166 km/h. Allow enough time to
    // observe the full stop, the direction delay and reverse on both ends.
    for(const [cmd,ticks] of [[gas,200],[lift,9],[gas,13],[service,225],[gas,91],[emergency,100]]){
      for(let i=0;i<ticks;i++){
        client.step(TICK,cmd);
        room.step(room.tick*TICK);
        sync();
      }
      if(cmd===service)assert(client.state.reversing&&player.state.reversing);
    }
    assert.equal(player.state.speed,0);
    assert(client.largest<1e-8);
  });
}
