import assert from 'node:assert/strict';
import {districtLoop} from '../dist/feodosiyskaya.js';
import {track} from '../server/campus.mjs';
import {streets} from '../dist/assets/polustrovo.js';
import {extension} from '../dist/assets/feodosiyskaya.js';
import {vehicleHits} from '../dist/footprint-collision.js';
import {carDescriptions} from '../dist/vehicles.js';
const roads=[...streets,...extension.roads];
const road=id=>roads.find(r=>r.id===id).line;
let failures=0;
const test=(path,label)=>{
  let length=0,hit=0;
  for(let j=1;j<path.length;j++){
    const [x,z]=path[j-1],dx=path[j][0]-x,dz=path[j][1]-z,len=Math.hypot(dx,dz);
    length+=len;
    for(let d=0;d<len;d+=.7){
      const p={x:x+dx*d/len,z:z+dz*d/len};
      if(vehicleHits(p,Math.atan2(dx,dz),carDescriptions[2],track.blocked)){
        if(!hit++)console.log('blocked',label,p);failures++;
      }
    }
  }
  return length;
};
assert.deepEqual(districtLoop[0],districtLoop.at(-1));
const total=test(districtLoop,'ring');
assert.ok(total>2515&&total<2525);
console.log('outer loop',Math.round(total),'m');
for(const id of [1409328916,1409328917,516999336,516999319,242614496,174641832,242614495,514898811,514898810,514898809,514898804,514898805,514898806,514898807,514898808,514898803])test(road(id),id);
assert.equal(failures,0);
