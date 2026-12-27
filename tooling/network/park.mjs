// Park the six other showroom models after the driver's Swift joins.
// This keeps the geometry comparable when measuring GPU/frame-time cost.
import {connect,steer} from './lab.mjs';

const count=Number(process.argv[2]||6);
if(!Number.isInteger(count)||count<1||count>19)throw Error('Use 1..19 parked peers');
const port=Number(process.env.TEST_PORT||4361);
if(!Number.isInteger(port)||port<4360||port>4399)throw Error('Use a game lab port, 4360..4399');
const bots=[];
for(let i=1;i<=count;i++)bots.push(await connect('ws://127.0.0.1:'+port+'/net',i%7));
console.log('Parked',bots.length,port);process.send?.({parked:bots.length});
const timer=setInterval(()=>bots.forEach(b=>steer(b,0)),1000/30);
const stop=setTimeout(end,Number(process.argv[3]||90)*1000);
function end(){
  clearInterval(timer);
  clearTimeout(stop);
  bots.forEach(b=>b.ws.close(1000));
}
process.once('SIGINT',end);
