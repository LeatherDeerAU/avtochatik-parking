// Matched in-game stills. Run separately from the performance comparison.
// Camera transforms are from A or an explicit shared table. No filters.
import {launch,context,pageFor,go,target,root,save,metadata} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {readFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';

const [name='review',versions='AB',...pick]=process.argv.slice(2);
const inputs=JSON.parse(readFileSync(new URL('inputs.json',import.meta.url)));
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
const browser=await launch(),report={seed:18073,clock:13.24,scale:'css',captures:[]};
const city=[
 ['garage',[-64,9.3,25],[-61,1.3,9],45,true],
 ['campus',[170,146,69],[61,0,-66],55],
 ['benois',[58,2.26,24],[0,2.9,24],57],
 ['sports',[-5.8,2.3,-66],[41,2.55,-65],57],
 ['bike',[-.7,1.8,-70.6],[5,1.27,-75.5],46],
 ['ferrum',[126,2.13,-141],[125.8,2,-175],60],
 ['head',[150,2.3,-34.54],[151,16,-129],41],
 ['between',[131,2.05,-101],[130,3,-129],57],
 ['stop',[114.5,2.1,-94.5],[108,1.8,-106],56],
 ['garden',[310,162,526],[268,0,290],52],
 ['mall',[235,2.38,429],[278,4.35,414],58],
 ['avenue',[591,2.8,295],[671,8,309],58],
 ['april-dusk',[610,3.54,303],[703,4,328],56,true],
 ['park',[459,1.98,7],[464,2.54,89],57]
];
const extra={
 peat:[['peat-high',[528,39,925],[512,4,885],54],['peat-side',[515,7.63,897.28],[512,7.18,902],43]],
 ford:[['ford-high',[462,36,1514],[476,0,1477],55],['ford-bank',[469,1.78,1498],[477,1.04,1472],48]],
 ridge:[['ridge-high',[653,41,651],[677,8,620],54],['ridge-side',[681,10.32,625],[677,9.83,632],40]],
 benois:[],feodo:[]
};
const wanted=id=>!pick.length||pick.includes(id);
try{
  for(const v of versions)for(const loc of ['benois','feodo','peat','ford','ridge']){
    const driver='drive-'+loc;
    const presets=(loc==='benois'?city:[]).filter(([id])=>wanted(id));
    const road=extra[loc].filter(([id])=>wanted(id));
    if(wanted(driver)){
      const {initial:r}=JSON.parse(readFileSync(root+'runs/reference/A0-'+loc+'.json'));
      road.unshift([driver,r.camera,r.look,r.fov,loc==='benois'||loc==='feodo']);
    }
    if(!presets.length&&!road.length)continue;
    const c=await context(browser),p=await pageFor(c);
    try{
      await instrument(p);
      await go(p,target(v,loc));
      await p.waitForFunction(()=>document.querySelector('#loading').hidden);
      const meta=await metadata(p,browser);
      assert.deepEqual(meta.canvas,[2176,1224]);
      await p.evaluate(clock=>{
        lab.state.photo=true;lab.freeze=clock;
        lab.cars.forEach(c=>c.label.visible=false);
        document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
      },report.clock);
      const shoot=async([id,eye,look,fov,evening=false])=>{
        await p.evaluate(({eye,look,fov,evening})=>{lab.setEvening(evening);lab.aim(eye,look,fov)}, {eye,look,fov,evening});
        await p.waitForTimeout(425);
        await p.waitForFunction(()=>{
          const t=lab.trail?.load.stats?.(),s=lab.resources().benois.stream?.stats;
          if(t)return !t.previews&&!t.flying&&!t.completed&&!t.pending;
          return !s||!s.loading&&!s.queued;
        },null,{timeout:16000});
        await p.waitForTimeout(610);
        const info=await p.evaluate(()=>({...lab.info(),evening:lab.state.evening,
          cells:lab.resources().benois.stream?.stats,tiles:lab.trail?.load.stats?.(),clock:lab.trail?.materials.clock.value}));
        assert.deepEqual(info.camera,eye);
        assert.deepEqual(info.look,look);
        assert.equal(info.fov,fov);
        assert.equal(info.evening,evening);
        if(info.wet!==undefined){assert(info.wet);assert.equal(info.clock,report.clock)}
        if(info.cells)assert.equal(info.cells.failed,0);
        const file=v+'-'+id+'.jpg';
        const bytes=(await p.screenshot({path:out+'/'+file,quality:98,scale:'css'})).length;
        assert(bytes>5000);
        const previous=report.captures.find(e=>e.id===id);
        if(previous){
          for(const k of ['camera','look','evening','wet','clock','fov','driver','place'])assert.deepEqual(info[k],previous.info[k],id+' mismatch on '+k);
          if(id.startsWith('drive-'))assert(Math.hypot(...info.position.map((x,i)=>x-previous.info.position[i]))<.12,'Unmatched car placement');
        }
        report.captures.push({v,id,file,bytes,eye,look,fov,evening,info,meta});
        save(out+'/manifest.json',report);
        assert.deepEqual(p.errors,[]);
        console.log(v,id,bytes,info.draw.triangles);
      };
      for(const row of presets)await shoot(row);
      if(road.length){
        await p.evaluate(start=>lab.stage(start),inputs[loc].start);
        for(const row of road)await shoot(row);
      }
    }finally{await c.close()}
  }
}finally{await browser.close()}
