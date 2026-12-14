// Seeded, independent ordered channels. A lost segment delays this and all
// subsequent messages until retransmission. Nothing is dropped above TCP.
export function channel(seed,rtt,jitter,loss){
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const events=[];
  let last=0;
  return {
    get length(){return events.length;},
    add(now,fn){
      const lost=rand()<loss/100;
      const delay=rtt/2+(rand()-.5)*2*jitter+(lost?Math.max(60,rtt):0);
      last=Math.max(last,now+Math.max(0,delay));
      events.push({time:last,fn});
    },
    pump(now){
      while(events.length&&events[0].time<=now){
        const {fn,time}=events.shift();
        fn(time);
      }
    },
  };
}

