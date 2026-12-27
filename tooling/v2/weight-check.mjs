// Run from the candidate directory. The two test passes only differ in
// drive.js. They share ground, input quantisation, track and live soil.
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';

const name=process.argv[2]||'weight-verified';
assert(/^[a-z0-9-]+$/.test(name));
const out='outputs/v2/runs/'+name;
mkdirSync(out,{recursive:true});
const tests=['baseline','live'].map((id,i)=>{
  const t=spawnSync(process.execPath,['tooling/v2/weight.mjs',name+'/'+id],
    {encoding:'utf8',env:{...process.env,WEIGHT_BASELINE:i?'0':'1'}});
  if(t.status)throw Error(t.stderr);
  return JSON.parse(readFileSync(out+'/'+id+'/weight.json'));
});
const [a,b]=tests;
assert(a.baseline&&!b.baseline&&a.hash!==b.hash);
assert.deepEqual(a.columns,b.columns);
const records=[];
assert.equal(a.data.length,b.data.length);
for(const [i,l] of a.data.entries()){
  const r=b.data[i],{site,model,action,range}=l.r;
  for(const key of ['site','model','action','range'])assert.equal(l.r[key],r.r[key]);
  assert.deepEqual(l.point,r.point);
  const same=l.trace===r.trace;
  if(['slab','dry'].includes(site)||site==='asphalt'&&action!=='start')assert(same,[site,model,action].join(' '));
  if(site==='asphalt'&&action==='start'){
    assert(r.firstSoft>3&&r.firstSoft<4);
    assert(Math.abs(l.r.distance-r.r.distance)<.006);
  }
  if(site==='dirt'&&range==='4L'){
    assert(!same);
    if(action==='start')assert(r.r.metre>l.r.metre+.15&&r.r.v1<l.r.v1*.8);
    if(action==='steer')assert(Math.abs(r.r.yaw250)<Math.abs(l.r.yaw250)*.85);
    if(action==='coast')assert(r.r.distance>l.r.distance);
  }
  const firstDifference=l.rows.findIndex((v,j)=>JSON.stringify(v)!==JSON.stringify(r.rows[j]));
  const row={model,site,action,range,same,firstMeasuredDiff:firstDifference>=0?l.rows[firstDifference][0]:null,
    firstSoft:r.firstSoft,deltaMetres:+(r.r.distance-l.r.distance).toFixed(4)};
  records.push(row);
}
console.table(records.filter(t=>t.site==='asphalt'||t.site==='slab'));
writeFileSync(out+'/result.json',JSON.stringify({baseline:a.hash,live:b.hash,columns:a.columns,records},null,2)+'\n');
