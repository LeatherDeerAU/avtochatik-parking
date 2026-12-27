import {statSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {strict as assert} from 'node:assert';
import {createDebris,advanceDebris,inventory} from '../../dist/offroad/debris.js';
const start=performance.now();
const {default:R}=await import('@dimforge/rapier3d-compat');
await R.init();
const init=performance.now()-start;
const dt=1/120;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const results=[];
for(let i=0;i<4;i++)for(const type of ['planar','rapier','rapierLocal']){
  const t=performance.now(),items=createDebris();
  const ox=type==='rapierLocal'?531:0,oz=type==='rapierLocal'?954:0;
  const world=new R.World({x:0,y:-9.81,z:0});world.timestep=dt;
  const bodies=[];
  if(type!=='planar'){
    world.createCollider(R.ColliderDesc.cuboid(18,.125,20).setTranslation(531-ox,-.125,954-oz).setFriction(.65));
    for(const a of items){
      const shape=a.half?R.ColliderDesc.cylinder(a.half,a.r):R.ColliderDesc.ball(a.r);
      const full=R.RigidBodyDesc.dynamic().setTranslation(a.x-ox,a.r,a.z-oz).setCanSleep(true)
        .setLinearDamping(.72).setAngularDamping(1.45).setRotation({x:0,y:-Math.sin(a.yaw/2),z:0,w:Math.cos(a.yaw/2)});
      const b=world.createRigidBody(full);
      if(a.half)shape.setRotation({x:0,y:0,z:-Math.SQRT1_2,w:Math.SQRT1_2});
      world.createCollider(shape.setFriction(.65).setRestitution(.03).setMass(a.mass),b);
      bodies.push(b);
    }
  }
  const construction=performance.now()-t;
  const read=j=>{
    if(type==='planar')return {...items[j],y:items[j].r};
    const p=bodies[j].translation();
    return {x:p.x+ox,y:p.y,z:p.z+oz};
  };
  const rows=[],initial=items.map((_,j)=>read(j));let peak=0,height=0,drift=0,settled=0,sleeping=0;
  let previous=initial;
  for(let n=0;n<1500;n++){
    const start=performance.now();
    // Identical four shapes and masses. Two horizontal pushes from +Z
    // followed by a horizontal 2 m/s winch pickup in the opposite direction.
    if(n===60||n===82||n===260){
      for(const [j,a] of items.entries()){
        const dz=n===260?2:-1.1;
        if(type==='planar')a.vz+=dz;
        else bodies[j].applyImpulse({x:0,y:0,z:a.mass*dz},true);
      }
    }
    if(type==='planar')advanceDebris(items,dt,true);else world.step();
    rows.push(performance.now()-start);
    const now=items.map((_,j)=>read(j));
    const delta=Math.max(...now.map((b,j)=>distance(b,previous[j])));
    peak=Math.max(peak,...now.map((b,j)=>distance(b,initial[j])));
    height=Math.max(height,...now.map((b,j)=>Math.abs(b.y-items[j].r)));
    if(n>260&&delta>.0001)settled=(n-260)/120;
    if(n>1380)drift+=delta;
    previous=now;
  }
  sleeping=type==='planar'?items.filter(b=>!b.awake).length:bodies.filter(b=>b.isSleeping()).length;
  rows.sort((a,b)=>a-b);
  const median=rows[750],p95=rows[1424],p99=rows[1484];
  assert(peak>.1&&peak<12&&height<1);
  results.push({i,type,construction,median,p95,p99,peak,height,drift,settled,sleeping,final:previous,rows});
  world.free();
}
const file=new URL('./node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs',import.meta.url);
const bundle={raw:statSync(file).size,gzip:gzipSync(readFileSync(file)).length};
console.log('init',init,bundle);console.table(results.map(({rows,final,...r})=>r));
const out='outputs/v2/runs/'+(process.argv[2]||'woods');
mkdirSync(out,{recursive:true});
writeFileSync(out+'/debris.json',JSON.stringify({init,bundle,inventory,results},null,2));
