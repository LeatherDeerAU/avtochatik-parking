// Play the final bytes at real speed after the capture browser closes.
// Counters refer to this decode pass. A callback is only an observation of
// an encoded image, not proof of a draw, or of 30 regular capture intervals.
import {launch,context,pageFor,root,save,percentile} from './browser.mjs';
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const [name='replayed',dir='reels',river='river-film',...selection]=process.argv.slice(2);
for(const s of [name,dir,river])assert(/^[a-zA-Z0-9_-]+$/.test(s));
const out=root+'runs/'+name;
mkdirSync(out,{recursive:true});
function pickMoments(movie){
  const frames=movie.video.states,duration=movie.verify.duration;
  const labels=[],first=fn=>frames.find(fn);
  const mark=(label,row,lead=0)=>{
    assert(row,label);
    const at=Math.max(.15,Math.min(duration-.35,row[0]/1000-lead));
    labels.push({label,at,measurement:row[0]/1000});
  };
  if(movie.key==='north'){
    // One segment along the forest road. Locate the fastest part, a bend
    // and a second segment by actual position rather than video fractions.
    const max=frames.reduce((p,t)=>t[3]>p[3]?t:p);
    let far=0;
    const path=frames.map((t,i)=>{
      if(i)far+=Math.hypot(t[1]-frames[i-1][1],t[2]-frames[i-1][2]);
      return far;
    });
    const corner=frames.reduce((p,t,i)=>{
      let j=i;
      while(j>0&&t[0]-frames[j][0]<1600)j--;
      const delta=t[11]-frames[j][11];
      const yaw=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)));
      return yaw>p.yaw?{yaw,row:t}:p;
    },{yaw:0});
    assert(corner.yaw>.2);
    mark('Разгон',frames[path.findIndex(x=>x>43)],1.4);
    mark('На скорости',max,2.1);
    mark('Поворот',corner.row,2.3);
    mark('Выезд',frames[path.findIndex(x=>x>far-55)],.6);
  }else if(movie.key==='peat'){
    mark('Въезд в яму',first(a=>a[2]<893),1.1);
    mark('Тяга троса',first(a=>a[5]>.2),.55);
    mark('Выход из ямы',first(a=>a[2]<874),1.1);
    mark('Гать',first(a=>a[2]<869.1),.3);
  }else if(movie.key==='metal'){
    mark('Старт',first(a=>a[4]>3),.65);
    const slow=first(a=>a[3]<3&&a[9]===-1&&a[4]>10);
    if(slow)mark('Светофор',slow,1.9);
    const rhythm=first(a=>a[9]>0&&a[4]>16);
    if(rhythm)mark('За потоком',rhythm,1.2);
    for(const step of [120,260,355]){
      const row=first(a=>a[4]>=step);
      if(row&&labels.every(a=>Math.abs(a.at-row[0]*.001)>4)&&labels.length<4)mark(step+' м',row);
    }
  }else if(movie.key==='river'){
    // Lead measured along the straight, positive when the filmed Mini is
    // ahead of the other participant. Both cars move during the overtaking.
    const pass=first(a=>a[10]>0);
    mark('Приближение',first(a=>a[7]===2),1.7);
    mark('Обгон',pass,1.95);
    mark('Крупный план',first(a=>a[7]===0),.7);
    mark('Встречный',first(a=>a[0]>pass[0]&&a[10]<0),1.55);
  }
  labels.sort((a,b)=>a.at-b.at);
  assert(labels.length>=2);
  return labels;
}
const keys=selection.length?selection:['north','peat','metal','river'];
const browser=await launch();
try{
  for(const key of keys){
    assert(['north','peat','metal','river'].includes(key));
    const folder=key==='river'?river:dir;
    const location=root+'runs/'+folder+'/';
    const movie=JSON.parse(readFileSync(location+key+'.json'));
    assert.equal(movie.key,key);assert(movie.passed&&!movie.video.sound);
    assert([key+'.mp4',key+'.webm'].includes(movie.file));
    const src=location+movie.file;
    assert.equal(createHash('sha256').update(readFileSync(src)).digest('hex'),movie.sha256);
    const points=pickMoments(movie);
    const html=out+'/'+key+'.html';
    writeFileSync(html,'<!doctype html><meta charset="utf-8"><title>'+key+'</title><style>*{margin:0}video{display:block;width:1280px;height:720px}</style><video playsinline muted preload="auto" src="../'+folder+'/'+movie.file+'"></video>');
    const c=await context(browser,{deviceScaleFactor:1}),p=await pageFor(c);
    const record={key,sha256:movie.sha256,points,errors:p.errors};
    const store=()=>save(out+'/'+key+'.json',record);
    try{
      await p.goto(pathToFileURL(html).href,{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>document.querySelector('video').readyState>=2,null,{timeout:8500});
      const run=await p.evaluate(async duration=>{
        const el=document.querySelector('video');
        const baseline=el.getVideoPlaybackQuality(),rows=[];
        const frame=(now,m)=>{
          rows.push([m.mediaTime,m.presentedFrames,m.processingDuration,now]);
          if(!el.ended)el.requestVideoFrameCallback(frame);
        };
        const end=new Promise((yes,no)=>{
          const timer=setTimeout(()=>no(Error('Playback timeout')),duration*1400+6500);
          el.onended=()=>{clearTimeout(timer);yes()};
          el.onerror=()=>{clearTimeout(timer);no(Error('Decoder '+el.error?.message))};
        });
        el.requestVideoFrameCallback(frame);
        const t=performance.now();await el.play();await end;
        const q=el.getVideoPlaybackQuality();
        return {width:el.videoWidth,height:el.videoHeight,duration:el.duration,elapsed:(performance.now()-t)/1000,
          total:q.totalVideoFrames,dropped:q.droppedVideoFrames,baseline:baseline.totalVideoFrames,rows};
      },movie.verify.duration);
      const {rows,...metrics}=run;
      const intervals=rows.slice(1).map((t,i)=>(t[0]-rows[i][0])*1000);
      record.metrics={...metrics,observed:rows.length,first:rows[0][0],last:rows.at(-1)[0],fps:run.total/run.duration,
        p95:percentile(intervals,.95),p99:percentile(intervals,.99),max:Math.max(...intervals)};
      save(out+'/'+key+'-frames.json',rows);store();
      assert(run.width===movie.video.width&&run.height===movie.video.height);
      assert(Math.abs(run.duration-movie.verify.duration)<.3&&run.total>run.duration*15);
      assert(rows[0][0]<.6&&rows.at(-1)[0]>run.duration-.65);
      assert(intervals.every(dt=>dt>0));
      console.log(key,record.metrics);
      for(const [i,t] of points.entries()){
        t.image=key+'-'+i+'.jpg';
        t.time=await p.evaluate(async at=>{
          const el=document.querySelector('video');el.pause();
          const seen=new Promise((yes,no)=>{
            const timer=setTimeout(()=>no(Error('seek timeout at '+at)),6000);
            el.onseeked=()=>{clearTimeout(timer);yes()};
          });
          el.currentTime=at;await seen;
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          return el.currentTime;
        },t.at);
        assert(Math.abs(t.at-t.time)<.12);
        await p.locator('video').screenshot({path:out+'/'+t.image,quality:96,scale:'css'});
        console.log('Frame',t.image,t.label,t.time.toFixed(2));
        store();
      }
      assert.deepEqual(p.errors,[]);record.passed=true;
    }catch(e){record.error=String(e.stack);throw e}
    finally{store();await c.close()}
  }
}finally{await browser.close()}

