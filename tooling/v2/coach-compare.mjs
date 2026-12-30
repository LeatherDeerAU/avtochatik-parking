// Pair a frozen reference with a rebuild. No browser, Blender or live server needed.
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {PNG} from 'pngjs';

const phases=['before','after'];
const size=im=>[im.width,im.height];
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const png=file=>PNG.sync.read(readFileSync(file));
const keys=o=>Object.keys(o).sort();
const cameras={
  quarter:'Спереди ¾',rear:'Сзади ¾','low-front':'Низко спереди','low-rear':'Низко сзади',
  side:'Профиль',front:'Спереди',back:'Сзади',top:'Сверху',
  nose:'Фара и бампер',post:'Передняя стойка',gate:'Задняя дверь',rubber:'Колесо'
};
const modes={base:'Материал',noenv:'Без окружения',ao:'Карта AO',noao:'Без AO',
  noshadow:'Без динамических теней',normals:'Нормали'};

export function checkStudio(a,b){
  // The models change. Camera, light and render settings must not.
  const {source:first,...left}=a,{source:last,...right}=b;
  for(const field of ['views','quality','lights','probe'])assert.ok(left[field],'Missing rig.'+field);
  assert.deepEqual(right,left,'Studio camera, light or render settings changed');
  assert.ok(keys(a.views).length&&a.lights.length,'Empty studio rig');
  return [first,last];
}

export function checkLight(reports,model){
  const [a,b]=reports;
  assert.deepEqual(a.settings,b.settings,'Different WebGL capture settings');
  let pose;
  for(const r of reports){
    assert.deepEqual(r.errors,[],'Browser errors');
    assert.ok(r.settings,'Missing capture settings. Use coach-light.mjs for both versions.');
    assert.equal(r.settings.model,model);
    assert.equal(r.settings.level,0);
    assert.deepEqual(r.settings.viewport,[1680,1000]);
    assert.ok(r.shadows&&r.env?.length===2&&r.maps.length,'Incomplete light diagnostics');
    const prefix=model==='jimny-jb74'?'ridge':'mini';
    for(const mode of keys(modes)){
      const id=prefix+'-close-'+mode;
      const frame=r.frames[id];
      assert.ok(frame?.eye?.length===3&&frame.rot?.length===4&&Number.isFinite(frame.fov),'Missing camera '+id);
      const current=[frame.eye,frame.rot,frame.fov];
      pose??=current;
      assert.deepEqual(current,pose,'Camera moved at '+id);
    }
  }
}

export function rgbDelta(a,b,[x0,y0,x1,y1]){
  assert.deepEqual(size(a),size(b),'IBL image dimensions');
  assert.ok(0<=x0&&x0<x1&&x1<=a.width&&0<=y0&&y0<y1&&y1<=a.height,'Invalid glass region');
  let sum=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const i=4*(y*a.width+x);
    for(let k=i;k<i+3;k++)sum+=Math.abs(a.data[k]-b.data[k]);
  }
  return sum/(3*(x1-x0)*(y1-y0));
}

export function silhouette(ref,model){
  assert.deepEqual(size(ref),size(model),'Silhouette dimensions');
  const {width,height}=ref,diff=new PNG({width,height});
  let both=0,photoOnly=0,modelOnly=0;
  for(let i=0;i<ref.data.length;i+=4){
    const a=ref.data[i]>=128,b=model.data[i]>=128;
    if(a&&b)both++;
    else if(a)photoOnly++;
    else if(b)modelOnly++;
    const color=a?(b?0x3e5058ff:0x29dde8ff):(b?0xff9846ff:0x11161cff);
    diff.data.writeUInt32BE(color,i);
  }
  assert.ok(both+photoOnly>0&&both+modelOnly>0,'Empty silhouette');
  return {iou:both/(both+photoOnly+modelOnly),photoOnly,modelOnly,diff};
}

export function checkPhotos(a,b){
  assert.deepEqual(keys(a),keys(b),'Different photo sets');
  assert.ok(keys(a).length,'No photo masks');
  for(const id of keys(a)){
    assert.match(id,/^[\w-]+$/);
    const {camera,holdout}=a[id];
    assert.ok(Array.isArray(camera)&&camera.length&&camera.every(Number.isFinite)&&typeof holdout==='boolean',
      'Missing camera or sample assignment: '+id);
    for(const field of ['camera','lens','holdout'])
      assert.deepEqual(b[id][field],a[id][field],'Photo '+id+' changed '+field);
  }
}

export function summary(views){
  const average=rows=>rows.length?phases.map((_,i)=>rows.reduce((s,v)=>s+v.iou[i],0)/rows.length):null;
  return {main:average(views.filter(v=>!v.holdout)),control:average(views.filter(v=>v.holdout)),all:average(views),views};
}

export function compare(root){
  const report={pairs:[]};
  const paths=path=>phases.map(p=>join(root,p,path));
  const pair=(title,files,expected)=>{
    const images=files.map(f=>png(join(root,f)));
    assert.deepEqual(size(images[0]),size(images[1]),'Image dimensions: '+title);
    if(expected)assert.deepEqual(size(images[0]),expected,'Viewport: '+title);
    report.pairs.push({title,files});
    return images;
  };
  const sets=path=>paths(path).some(existsSync)?paths(path).map(read):null;
  for(const [key,model,roi] of [['ridge','jimny-jb74',[524,144,859,346]],['mini','pajero-h58a',[561,163,782,342]]]){
    const reports=sets('engine/'+key+'.json');
    if(!reports)continue;
    checkLight(reports,model);
    let base;
    for(const [mode,label] of Object.entries(modes)){
      const images=pair(model+' · '+label,phases.map(p=>p+'/engine/'+key+'-close-'+mode+'.png'),reports[0].settings.viewport);
      if(mode==='base')base=images;
      if(mode==='noenv'){
        const delta=base.map((im,i)=>rgbDelta(im,images[i],roi));
        report[model]={roi,delta,glb:reports.map(r=>r.glb)};
        console.log(model,'glass RGB delta (IBL on/off)',delta.map(v=>v.toFixed(2)).join(' -> '));
      }
    }
  }
  const studio=sets('cycles/rig.json');
  if(studio){
    report.studio=checkStudio(...studio);
    for(const id of Object.keys(studio[0].views)){
      assert.match(id,/^[a-z0-9-]+$/);
      pair('Cycles · '+(cameras[id]||id),phases.map(p=>p+'/cycles/'+id+'.png'));
    }
  }
  const match=sets('match/iou.json');
  if(match){
    const [a,b]=match,views=[];
    checkPhotos(a,b);
    mkdirSync(join(root,'compare-diff'),{recursive:true});
    for(const id of keys(a)){
      const ref=png(join(root,'ref',id+'-mask.png'));
      const files=phases.map(p=>'compare-diff/'+p+'-'+id+'.png');
      const iou=paths('match/'+id+'-model.png').map((file,i)=>{
        const score=silhouette(ref,png(file));
        writeFileSync(join(root,files[i]),PNG.sync.write(score.diff));
        return score.iou;
      });
      const holdout=a[id].holdout;
      views.push({id,holdout,iou});
      report.pairs.push({title:(holdout?'Контроль ':'Фото ')+id+' · IoU '+iou.map(v=>(v*100).toFixed(2)+'%').join(' → '),files});
    }
    report.iou=summary(views);
    console.log('Mean silhouette IoU',report.iou.main,'control',report.iou.control,'all',report.iou.all);
  }
  assert.ok(report.pairs.length,'No paired cycles/rig.json, engine/{ridge,mini}.json or match/iou.json');
  writeFileSync(join(root,'compare.json'),JSON.stringify(report,null,2)+'\n');
  writeFileSync(join(root,'compare.html'),viewer(report.pairs));
  console.log(report.pairs.length,'verified pairs ·',join(root,'compare.html'));
  return report;
}

function viewer(pairs){
  // Paths are relative to the report. No server, fetch or external scripts.
  return `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Авточатик · Сравнение моделей</title>
<style>
*{box-sizing:border-box}body{background:#10191e;color:#eef6f4;font:16px/1.5 system-ui;margin:0 auto;width:min(94vw,1320px);padding:3vh 0}
header,footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px}
h1{font-size:clamp(22px,3vw,34px);letter-spacing:-.03em;margin:0}
select,button{background:#1b2b32;color:inherit;font:inherit;border:1px solid #49595d;padding:7px 12px;border-radius:4px;max-width:100%;cursor:pointer}
a{color:#a6f2c3}main{position:relative;margin:18px auto;max-width:100%;--split:50%;line-height:0}
img{width:100%;height:auto}#old{position:absolute;inset:0;clip-path:inset(0 calc(100% - var(--split)) 0 0)}
input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize}
main:focus-within{outline:2px solid #a6f2c3}i{position:absolute;left:var(--split);background:white;top:0;bottom:0;width:2px;box-shadow:0 0 5px #0007}
i:after{content:"↔";position:absolute;top:50%;background:white;color:#10191e;border-radius:50%;padding:8px;line-height:19px;transform:translate(-50%,-50%)}
p{color:#afc0c6}strong{color:#a6f2c3}
</style>
<header><h1>Авточатик <strong> / </strong> Сравнение</h1>
<select id="views" aria-label="Ракурс"></select>
<div><button id="prev" aria-label="Предыдущий кадр">←</button> <button id="next" aria-label="Следующий кадр">→</button></div></header>
<main><img id="fresh" alt="После"><img id="old" alt="До"><i></i><input aria-label="Граница сравнения" type="range" value="50"></main>
<footer><a id="before">До · исходный PNG</a><a href="compare.json">Замеры</a><a id="after">После · исходный PNG</a></footer>
<p id="note"></p>
<script>
const pairs=${JSON.stringify(pairs)},get=id=>document.getElementById(id);
const select=get('views'),slider=document.querySelector('input'),stage=document.querySelector('main');
pairs.forEach(p=>select.add(new Option(p.title)));
function show(i){
  select.selectedIndex=(i+pairs.length)%pairs.length;
  const [a,b]=pairs[select.selectedIndex].files;
  get('old').src=get('before').href=a;get('fresh').src=get('after').href=b;
  get('note').textContent=a.startsWith('compare-diff/')?
    'Бирюзовый — только фото. Оранжевый — только модель. Серый — совпадение.':
    'Перетащите границу для сравнения. Кнопки переключают ракурсы.';
}
select.onchange=()=>show(select.selectedIndex);
get('next').onclick=()=>show(select.selectedIndex+1);get('prev').onclick=()=>show(select.selectedIndex-1);
get('fresh').onload=()=>{stage.style.width=76*get('fresh').naturalWidth/get('fresh').naturalHeight+'vh'};
slider.oninput=()=>{stage.style.setProperty('--split',slider.value+'%');document.querySelector('i').hidden=+slider.value===0||+slider.value===100};
show(0);
</script></html>`;
}

if(import.meta.main){
  if(process.argv.length!==3)throw Error('Usage: node tooling/v2/coach-compare.mjs <directory containing before and after>');
  compare(process.argv[2]);
}
