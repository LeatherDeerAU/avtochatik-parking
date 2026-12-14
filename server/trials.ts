import type {Heat} from './groups.ts';
import {Impacts} from './career.ts';
import {raceTasks} from './daily.ts';
import {recorder} from '../dist/net/replay.js';
import {WebSocket} from 'ws';
import type {openClub} from './club.ts';
import {track} from './campus.mjs';
import {STEP} from '../dist/net/protocol.js';
import {BATCH,COUNTDOWN,LIMIT,RULES,createTrial,readTrial,stepTrial} from '../dist/net/trial.js';

type Club=ReturnType<typeof openClub>;
type Attempt={target?:number,tape:ReturnType<typeof recorder>,id:number,run:ReturnType<typeof createTrial>,start:number};
export function trials(club:Club,findHeat:(key:string)=>Heat|undefined,busy:(driver:number)=>boolean){
  const active=new Map<number,WebSocket>();
  function connect(ws:WebSocket,cookie:string|undefined){
    let attempt:Attempt|undefined,heat:Heat|undefined;
    const impacts=new Impacts();
    let crash=false;
    ws.binaryType='arraybuffer';
    let timeout=setTimeout(()=>ws.close(4008,'timeout'),4500);
    ws.on('error',()=>ws.terminate());
    ws.on('close',()=>{
      clearTimeout(timeout);
      if(attempt&&active.get(attempt.id)===ws)active.delete(attempt.id);
    });
    ws.on('message',(data,binary)=>{
      if(ws.readyState!==WebSocket.OPEN)return;
      const now=performance.now();
      try{
        if(!attempt){
          if(binary)throw Error();
          const {v,course,model,driver,ghost,group}=JSON.parse(data.toString());
          if(v!==RULES)throw Error();
          const user=club.authenticate(cookie,driver);
          if(!user)return ws.close(4003,'invitation required');
          if(active.has(user.id)||busy(user.id))return ws.close(4009,'already driving');
          const run=createTrial(course,model);
          const tape=recorder();
          tape.sample(run);
          active.set(user.id,ws);
          const target=Array.isArray(ghost)?club.scores.ownerTargets(user.id,course)
            .find(r=>r.model===model&&r.name===ghost[0]&&r.ticks===ghost[1])?.ticks:undefined;
          attempt={id:user.id,run,tape,start:Infinity,target};
          const seat=attempt;
          function ready(start:number){
            seat.start=start;
            clearTimeout(timeout);
            timeout=setTimeout(()=>ws.close(4008,'timeout'),4500);
            ws.send(JSON.stringify({ready:true,splits:club.scores.personal(seat.id,course,model),
              ...(heat?{start,now:performance.now()}:{})}));
          }
          if(group!==undefined){
            clearTimeout(timeout);
            timeout=setTimeout(()=>ws.close(4008,'assembly'),11000);
            heat=findHeat(group);
            if(!heat?.attach(user.id,run,ws,ready))return ws.close(4014,'invalid invitation');
          }else ready(now+COUNTDOWN);
          return;
        }
        if(!binary||attempt.run.done)throw Error();
        const {id,run,start,tape}=attempt;
        const inputs=readTrial(data,run.ticks);
        const elapsed=now-start,simulated=(run.ticks+inputs.length)*STEP;
        // Bound latency and burst delivery without adding network RTT to the time.
        if(elapsed<0||simulated>elapsed+50||elapsed-simulated>1250||simulated>LIMIT)
          return ws.close(4008,'clock');
        timeout.refresh();
        for(const input of inputs){
          const speed=Math.hypot(run.state.speed,run.state.lateral);
          if(stepTrial(run,input,track)&&impacts.hit(run.ticks*STEP,speed))crash=true;
          tape.sample(run);
          if(run.done)break;
        }
        if(!run.done){
          if(inputs.length!==BATCH)throw Error();
          heat?.motion(ws,run);
          return;
        }
        if(!club.active(id))return ws.close(4003,'expired');
        const finished=Date.now();
        const result=club.transaction(()=>({
          ...club.scores.finish(id,run.route.id,run.state.model,run.splits,tape.bytes()),
          earned:club.daily.earn(id,raceTasks(run,attempt?.target),finished),clean:!run.collided,
          unlocked:[...club.career.finish(id,run,finished),...(crash?club.career.unlock(id,['crash'],finished):[])]
        }));
        ws.send(JSON.stringify({result}));
        if(heat){
          clearTimeout(timeout);
          heat.finish(ws,run.ticks);
        }else ws.close(1000);
      }catch{ws.close(4002,'invalid trial');}
    });
  }
  return {connect,busy:(id:number)=>active.has(id),kick:(id:number)=>active.get(id)?.close(4003,'expired')};
}
