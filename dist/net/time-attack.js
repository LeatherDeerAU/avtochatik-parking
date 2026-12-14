import {Timeline} from './client.js?v=slide3';
import {RenderPose} from './render-pose.js';
import {STEP,quantize} from './protocol.js';
import {RULES,COUNTDOWN,BATCH,createTrial,packTrial,stepTrial} from './trial.js?v=slide3';

function connect(){
  return new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/trial');
}
export function timeAttack({driver,course,model,track,finish,fail,target,group,onHeat},open=connect){
  const run=createTrial(course,model),inputs=[];
  const ws=open(),display=new RenderPose();
  const opponents=new Map();
  let confirmed=false;
  let start=null,closed=false,previous=[],timer;
  function stop(){
    closed=true;
    clearTimeout(timer);
    ws.close(1000);
  }
  function abort(code){
    if(closed)return;
    stop();
    if(!confirmed)fail(code);
  }
  timer=setTimeout(()=>abort(4008),group?12500:6500);
  ws.onopen=()=>{if(!closed)ws.send(JSON.stringify({driver,course,model,v:RULES,group:group?.key,ghost:target?[target.name,target.ticks]:undefined}));};
  ws.onclose=e=>abort(e.code);
  ws.onmessage=e=>{
    if(closed)return;
    const message=JSON.parse(e.data);
    if(message.rival){
      const p=message.rival;
      let timeline=opponents.get(p.id);
      if(!timeline){timeline=new Timeline();opponents.set(p.id,timeline);}
      timeline.push({time:p.ticks*STEP,others:[p]},performance.now());
      timeline.delay=Math.max(140,timeline.delay);
      return;
    }
    if(message.heat){
      const {rows,done}=message.heat;
      for(const row of rows)if(row.out||row.finish)opponents.delete(row.id);
      onHeat?.(rows,done);
      return;
    }
    clearTimeout(timer);
    if(message.ready){
      previous=message.splits;
      if(group){
        const transit=Math.min(250,(group.rtt||0)/2);
        const inferred=message.now-performance.now()+transit;
        const offset=Math.abs((group.offset??inferred)-inferred)<100?group.offset??inferred:inferred;
        start=message.start-offset;
      }else start=performance.now()+COUNTDOWN;
    }else if(message.result){
      confirmed=true;
      if(!group)stop();
      finish(message.result);
    }
  };
  function frame(input,now=performance.now()){
    if(closed||start===null||run.done||ws.readyState!==WebSocket.OPEN)return;
    const elapsed=now-start;
    const due=Math.floor(elapsed/STEP);
    if(due-run.ticks>150)return abort(4008);
    const command={...quantize(input),nitro:!!input.nitro};
    let impact=0;
    while(run.ticks<due&&!run.done){
      inputs.push(command);
      display.capture(run.state);
      const speed=Math.hypot(run.state.speed,run.state.lateral);
      if(stepTrial(run,command,track))impact=Math.max(impact,speed);
      display.commit(run.state);
      if(inputs.length===BATCH||run.done){
        ws.send(packTrial(run.ticks-inputs.length,inputs));
        inputs.length=0;
      }
    }
    if(run.done)timer=setTimeout(()=>abort(4008),5000);
    const alpha=run.done?1:elapsed/STEP-run.ticks;
    const view=display.sample(run.state,alpha);
    const viewTicks=run.ticks?run.ticks-1+alpha:0;
    return {run,view,viewTicks,impact,peers:group?[...opponents.values()].flatMap(t=>t.sample(now)):undefined,count:Math.max(0,-elapsed/1000),previous};
  }
  return {frame,stop};
}
