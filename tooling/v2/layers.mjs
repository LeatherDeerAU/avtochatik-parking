// Cost of each layer with the same production shader set and camera.
// Only one browser process at a time. Individual passes can be resumed.
import {spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {root,save,percentile} from './browser.mjs';
const [name='layers',route='reference']=process.argv.slice(2);
assert(/^[a-zA-Z0-9_-]+$/.test(name)&&/^[a-zA-Z0-9_-]+$/.test(route));
const dir=root+'runs/'+name;
mkdirSync(dir,{recursive:true});
const bench=fileURLToPath(new URL('bench.mjs',import.meta.url));
const read=file=>JSON.parse(readFileSync(file));
const release=createHash('sha256').update(readFileSync(new URL('../../dist/world.js',import.meta.url))).digest('hex');
const plan=[
  ['live','reflection','grass','boxes','car','shadow'],
  ['car','shadow','boxes','live','reflection','grass'],
  ['grass','boxes','reflection','shadow','live','car']
];
const data={release,route,plan,rows:[]},store=()=>save(dir+'/manifest.json',data);
const ground=readFileSync(new URL('../../dist/offroad/landscape.js',import.meta.url),'utf8');
assert.equal(ground.split('  grassMat.onBeforeCompile').length,2);
for(const [i,order] of plan.entries())for(const kind of order){
  const paths=kind==='grass'?['peat']:kind==='boxes'?['benois']:i===1?['benois','peat']:['peat','benois'];
  const dest=name+'/'+kind+'-'+i;
  const env={...process.env,REPLAY:route,PROFILE:'1',CPU:'',PREVIOUS:'',MAPLE_TEST:'',
    VISITOR_TEST:kind==='boxes'?'B':'',OMIT:['boxes','live'].includes(kind)?'':kind};
  const command=[bench,dest,'B','21',...paths];
  console.log('Layer',i,kind,paths.join(' '));
  const child=spawnSync(process.execPath,command,{env,stdio:'inherit'});
  assert.equal(child.status,0);
  for(const k of paths){
    const path=kind+'-'+i+'/B0-'+k+'.json';
    const {meta,report:r,rows,bad,gpu}=read(dir+'/'+path);
    assert.equal(r.v,'B');assert.equal(r.k,k);assert.equal(r.replay,route);
    assert.equal(meta.version,release);assert.equal(meta.timer,true);
    assert.deepEqual(meta.canvas,[2176,1224]);assert(!r.errors.length);
    assert.equal(r.omit,env.OMIT);
    assert.equal(r.visitors,kind==='boxes'?'box':undefined);
    assert.equal(gpu.length,r.gpuN);assert(gpu.length>r.n*.9&&gpu.every(t=>t>0&&Number.isFinite(t)));
    if(kind==='reflection')assert(rows.every(t=>!t[15]));
    const other=data.rows.find(q=>q.k===k);
    if(other)assert(Math.abs(other.distance-r.distance)<.35);
    data.rows.push({kind,i,k,path,distance:r.distance,calls:r.calls,tris:r.tris,reflected:r.reflection,
      n:r.n,count:gpu.length,bad,p50:percentile(gpu,.5),p95:percentile(gpu,.95),p99:percentile(gpu,.99)});
    store();
  }
}
assert.equal(data.rows.length,30);
for(const k of ['peat','benois']){
  const rows=kind=>data.rows.filter(t=>t.k===k&&t.kind===kind);
  const mid=(kind,q)=>percentile(rows(kind).map(t=>t[q]),.5);
  assert(mid('live','reflected')>0&&mid('live','tris')>mid('car','tris'));
  assert(mid('live','tris')>mid(k==='peat'?'grass':'boxes','tris'));
  assert(mid('live','reflected')>mid('reflection','reflected'));
}
data.passed=true;
store();

