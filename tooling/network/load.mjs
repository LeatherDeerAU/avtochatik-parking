import {server,connect,steer} from './lab.mjs';
import {setTimeout as wait} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const lab=await server(),rows=[];
const seconds=Number(process.argv[3]||8);
const round=v=>Math.round(v*1000)/1000;
try{
  for(const size of [2,8,12,20]){
    const bots=await Promise.all(Array.from({length:size},(_,i)=>connect(lab.url,i%7)));
    const start=performance.now();
    let sent=0;
    const timer=setInterval(()=>{
      if(performance.now()-start<sent*1000/30)return;
      for(const [i,b] of bots.entries())steer(b,Math.sin(sent/23+i),Math.cos(sent/19+i));
      sent++;
    },4);
    try{
      await wait(1000);
      const a=await lab.stats();
      for(const b of bots)b.rx=b.tx=b.n=0;
      await wait(seconds*1000);
      const b=await lab.stats();
      const elapsed=(b.now-a.now)/1000;
      const t=b.ticks.sort((x,y)=>x-y),p=q=>round(t[Math.floor(q*t.length)]);
      const avg=k=>round(bots.reduce((sum,o)=>sum+o[k],0)/size/elapsed);
      assert.equal(b.players,size);
      assert(bots.every(bot=>bot.frame.count===size&&bot.frame.ack>seconds*20));
      const row={players:size,seconds:round(elapsed),samples:t.length,p50:p(.5),p95:p(.95),p99:p(.99),peak:round(t.at(-1)),
        skipped:b.skipped-a.skipped,cpuPct:round((b.cpu.user+b.cpu.system-a.cpu.user-a.cpu.system)/1e4/elapsed),
        rssMiB:round(b.rss/1048576),rxBps:avg('rx'),txBps:avg('tx'),snapHz:avg('n')};
      rows.push(row);
      console.log(row);
    }finally{
      clearInterval(timer);
      await Promise.all(bots.map(b=>{b.ws.close(1000);return once(b.ws,'close');}));
    }
  }
  writeFileSync(process.argv[2]||'outputs/network/load.json',JSON.stringify(rows,null,2));
}finally{lab.child.kill();}
