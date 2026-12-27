import {createGround} from '../../dist/offroad/ground.js';
import {prepareTile} from '../../dist/offroad/tile-data.js';
export type Request={zone:number,generation:number,k:number,i:number,j:number,near:boolean,base:boolean,stocked?:boolean};
export type Response={request:Request,data:ReturnType<typeof prepareTile>,elapsed:number};
let ground:ReturnType<typeof createGround>;
function transfers(value:unknown,all:ArrayBuffer[]){
  if(ArrayBuffer.isView(value))all.push(value.buffer as ArrayBuffer);
  else if(value&&typeof value==='object')for(const v of Object.values(value))transfers(v,all);
}
self.onmessage=({data:request}:MessageEvent<Request>)=>{
  const start=performance.now();
  if(ground?.zone!==request.zone)ground=createGround(request.zone);
  const data=prepareTile(request,ground),buffers:ArrayBuffer[]=[];
  transfers(data,buffers);
  const response:Response={request,data,elapsed:performance.now()-start};
  postMessage(response,buffers);
};
