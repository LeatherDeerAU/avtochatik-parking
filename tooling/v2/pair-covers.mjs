// Actual two-car starts and recovery, photographed from the live clients.
// Both use --practice on port 4361. Run with an empty practice room.
import {launch,context,pageFor,go,target,root,save} from './browser.mjs';
import {instrument} from './bridge.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

export async function shootPairs(browser,{dest,ids=['rescue','convoy'],name='pair-covers'}={}){
  const out=root+'runs/'+name;
  mkdirSync(out,{recursive:true});
  const report=[];
  for(const id of ids){
    const woods=id==='rescue',pages=[];
    const wait=(p,fn,arg,timeout=14000)=>p.waitForFunction(fn,arg,{timeout});
    const open=async i=>{
      const c=await context(browser,{viewport:{width:864,height:324},deviceScaleFactor:1.55});
      const p=await pageFor(c);pages.push(p);
      await instrument(p);
      const url=woods?target('B',i?'jimny':'peat',1)+'&guide=rescue':target('B','guide=garage&convoy=1',1);
      await go(p,url);await wait(p,()=>document.getElementById('loading').hidden);
      if(!woods){
        if(i){
          await p.locator('#trip-close').click();await p.locator('[data-person="1"]').click();
          await p.keyboard.press('KeyJ');await p.locator('[data-chapter=pair]').click();await p.locator('[data-trip=garage]').click();
        }
        await p.locator('#trip-go').click();
      }
      await wait(p,()=>lab.resources().session?.ready);
      return p;
    };
    try{
      const a=await open(0),b=await open(1),key=(p,k)=>p.keyboard.press(k);
      const ready=()=>lab.info().connected&&(lab.trail?.view.peers??lab.info().peers).length===1;
      for(const p of pages)await wait(p,ready);
      const capture=async (tag,start,look,fov)=>{
        await a.evaluate(({start,look,fov})=>lab.aim(start,look,fov),{start,look,fov});
        await a.waitForTimeout(425);
        const info=await a.evaluate(()=>{
          const s=lab.trail?.view.self,t=lab.trail?.view.peers[0];
          return {state:lab.info(),pair:s&&[s,t].map(o=>({x:o.x,z:o.z,model:o.model,tension:o.rope?.tension,peer:o.rope?.peer}))};
        });
        if(woods)assert(info.pair.every(q=>q.peer));
        assert.deepEqual(info.state.camera,start);
        const image=await a.screenshot({path:out+'/'+id+'-'+tag+'.jpg',quality:90,scale:'css'});
        const chosen=(woods?tag==='tight':tag==='front');
        if(dest&&chosen)writeFileSync(dest+'/'+id+'.jpg',image);
        report.push({id,tag,chosen,bytes:image.length,info});
        console.log(id,tag,image.length);
        save(out+'/captures.json',report);
      };
      if(woods){
        await a.keyboard.down('KeyW');
        await wait(a,()=>lab.trail.view.self.z<887.8);
        await a.keyboard.up('KeyW');await wait(a,()=>Math.abs(lab.state.speed)<.08);
        await b.keyboard.down('KeyW');
        await wait(b,()=>lab.trail.view.self.z<897.55);
        await b.keyboard.up('KeyW');await b.keyboard.down('Space');
        await wait(b,()=>Math.abs(lab.state.speed)<.08);await b.waitForTimeout(540);
        await key(a,'KeyT');await wait(b,()=>lab.trail.view.peers[0]?.assist);
        for(let i=0;i<36;i++){
          if(await b.evaluate(()=>lab.trail.winch.aim?.peer))break;
          await key(b,'KeyQ');await b.waitForTimeout(80);
        }
        assert(await b.evaluate(()=>lab.trail.winch.aim?.peer));
        await key(b,'KeyF');await wait(a,()=>!!lab.trail.view.self.rope?.peer);
      }
      await a.evaluate(()=>{
        lab.state.photo=true;
        document.querySelectorAll('#app > :not(#world)').forEach(o=>{if(o.tagName!=='SCRIPT')o.style.visibility='hidden'});
        lab.cars.forEach(c=>c.label.visible=false);
      });
      if(woods){
        const {y,z}=await a.evaluate(()=>({y:lab.selectedCar().group.position.y,z:lab.trail.view.self.z}));
        const m=await b.evaluate(()=>lab.trail.view.self.z);
        await capture('bank',[507.6,y+2.6,z-6.1],[513.2,y+1,z+2.8],22);
        await capture('low',[517,y+1.57,z-5.2],[512.54,y+1.05,z+3.1],23);
        await capture('angle',[517.3,y+1.9,z-6],[512.2,y+.92,z+3.15],22);
        await capture('side',[520,y+2.86,z-1.6],[512,y+1.05,(m+z)*.5+2],28);
        await b.keyboard.down('KeyL');
        await wait(a,()=>lab.trail.view.self.rope.tension>.05);
        await capture('tight',[517.64,y+2.18,z-5.67],[512.7,y+.91,z+3.25],23);
        await b.keyboard.up('KeyL');await key(b,'KeyF');await b.keyboard.up('Space');
      }else{
        await capture('front',[12,2.1,-4.73],[18.6,.89,1.4],25);
        await capture('ground',[14,1.24,-5.35],[18.5,.9,1.7],23);
        await capture('slots',[13.3,3.8,-4.88],[18.88,.97,1.3],26);
        await capture('right',[19.1,1.61,-6.76],[18.65,.91,2.3],24);
      }
      assert(pages.every(p=>!p.errors.length));
    }finally{
      for(const p of pages)await p.context().close();
    }
  }
  return report.filter(r=>r.chosen);
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const browser=await launch();
  try{await shootPairs(browser,{name:process.argv[2]||'pair-covers',dest:process.env.COVER==='1'?'dist/assets/routes':null})}
  finally{await browser.close()}
}
