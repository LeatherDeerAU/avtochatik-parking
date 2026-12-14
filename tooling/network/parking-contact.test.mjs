import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parkedContact,slidePast} from '../../dist/parked-contact.js';
import {hulls} from '../../dist/vehicle-hulls.js';
import {vehicleHits,hitsBox} from '../../dist/footprint-collision.js';
import {carDescriptions as fleet} from '../../dist/vehicles.js';

test('Swift passes the angled Cayman with 13 cm daylight along the body',()=>{
  const angle=1.15,b={x:-3.082,z:0};
  const oldHit=p=>vehicleHits(p,0,fleet[0],(pt,r)=>hitsBox(pt,r,b,angle,fleet[5].halfWidth,fleet[5].length/2));
  assert(oldHit({x:0,z:0}));
  for(let i=-500;i<=500;i++){
    const a={x:0,z:i/100};
    assert.equal(parkedContact(a,0,'swift',b,angle,'cayman'),null);
    assert.equal(parkedContact(b,angle,'cayman',a,0,'swift'),null);
  }
  assert(parkedContact({x:-.22,z:0},0,'swift',b,angle,'cayman'));
});
test('all fleet hulls are convex and head-on contact is symmetric',()=>{
  for(const {profile:id} of fleet){
    const points=hulls[id];
    for(let i=0;i<points.length;i++){
      const [x,z]=points[i],[u,v]=points[(i+1)%points.length];
      for(const [a,b] of points) assert((u-x)*(b-z)-(v-z)*(a-x)>=-1e-7,id);
    }
    const a={x:0,z:0},b={x:0,z:Math.max(...points.map(p=>p[1]))+1.945-.02};
    const ab=parkedContact(a,0,id,b,Math.PI,'swift');
    const ba=parkedContact(b,Math.PI,'swift',a,0,id);
    assert(ab&&ba&&ab.z<-.9&&Math.abs(ab.depth-ba.depth)<1e-7,id);
    assert(!slidePast({x:0,z:-.025},a,ab));
  }
});
test('glancing contact slides out along the normal, high speed impacts stop',()=>{
  const b={x:-1.766,z:0},p={x:0,z:0};
  const hit=parkedContact(p,0,'swift',b,0,'swift');
  assert(hit&&hit.x>.99);
  assert(!slidePast({x:0,z:-.1},p,hit));
  assert(slidePast({x:.003,z:-.01},p,hit));
  assert.equal(parkedContact(p,0,'swift',b,0,'swift'),null);
});
