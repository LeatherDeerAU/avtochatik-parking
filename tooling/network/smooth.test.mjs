import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '../../dist/net/client.js';
import {createMotion} from '../../dist/net/motion.js';
import {timeAttack} from '../../dist/net/time-attack.js';
import {COUNTDOWN} from '../../dist/net/trial.js';
import {STEP} from '../../dist/net/protocol.js';

const track={blocked:()=>false},input={forward:1,right:0};
for(const hz of [87,144])test('smooth display with fixed physics at '+hz+' fps',()=>{
  const client=new Client(track,()=>{});
  client.state=createMotion(0,{x:0,z:0,yaw:0});
  const errors=[];
  let prev;
  for(let i=0;i<3*hz;i++){
    const s=client.step(1000/hz,input);
    if(i>hz){
      assert(s.z>prev.z);
      errors.push(Math.abs(s.z-prev.z-(s.speed+prev.speed)*.5/hz));
    }
    prev=s;
  }
  const p95=errors.sort((a,b)=>a-b)[Math.floor(.95*errors.length)];
  assert(p95<.002,'p95 '+p95);
  console.log(hz+' Hz, p95 '+(100*p95).toFixed(3)+' cm');
});
test('trial renders between ticks without moving the timed physics or sending extra inputs',()=>{
  let sent=0;
  const ws={readyState:WebSocket.OPEN,send(){sent++;},close(){}};
  const trial=timeAttack({course:'ferrum',model:0,track,fail:assert.fail},()=>ws);
  ws.onmessage({data:JSON.stringify({ready:true,splits:[]})});
  try{
    const t=performance.now()+COUNTDOWN+STEP*60.1;
    const a=trial.frame(input,t);
    const snapshot=structuredClone(a.run.state),ticks=a.run.ticks,count=sent;
    const b=trial.frame(input,t+STEP*.3);
    assert.deepEqual(b.run.state,snapshot);
    assert.equal(b.run.ticks,ticks);
    assert.equal(sent,count);
    assert(b.viewTicks>a.viewTicks&&b.viewTicks<b.run.ticks);
    assert(Math.hypot(b.view.x-a.view.x,b.view.z-a.view.z)>0);
  }finally{trial.stop();}
});
