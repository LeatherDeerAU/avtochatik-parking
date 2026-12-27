import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {planCampus} from '../../server/campus-plan.mjs';
import {districtCore} from '../../dist/city/core.js';
import {districtLoop} from '../../dist/feodosiyskaya.js';
import {garage} from './lane-paths.mjs';
import {circuit} from '../../dist/city/itinerary.js';
import assert from 'node:assert/strict';

const p=await planCampus(districtCore());
const root=new URL('../../outputs/v2/',import.meta.url),file=key=>new URL('runs/traffic-drives/'+key+'.json',root);
const round=n=>Math.round(n*10)/10;
const path=points=>'M'+points.map(([x,z])=>round(x)+','+round(z)).join(' ');
const shapes=(kind,fill,stroke,width=1)=>{
  const shapes=p.mapFeatures.filter(f=>f.kind===kind);
  return '<path fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'" fill-rule="evenodd" d="'+
    shapes.map(f=>path(f.ring)+'Z'+(f.holes||[]).map(r=>path(r)+'Z').join('')).join('')+'"/>';
};
const lines=(kind,fresh,colour,factor=1)=>{
  const strokes={};
  for(const f of p.mapFeatures){
    if(f.kind!==kind||kind==='road'&&fresh!==Boolean(f.id))continue;
    const w=round(Math.min(14,Math.max(1,f.width||1))*factor);
    (strokes[w]??=[]).push(path(f.line));
  }
  return Object.entries(strokes).map(([w,a])=>'<path stroke="'+colour+'" stroke-width="'+w+'" d="'+a.join('')+'"/>').join('');
};
const background=[
  shapes('park','#203b3a','none'),shapes('water','#164d65','none'),shapes('parking','#2b3d48','none'),
  lines('path',false,'#435455',.55),lines('road',false,'#526370'),lines('road',true,'#6f8a95'),
  shapes('building','#3d515b','#506770',1.5),shapes('pitch','#80493e','none'),shapes('benois','#bd9860','none'),shapes('ferrum','#c87750','none'),
  shapes('canopy','#b68767','none')
].join('\n');
const routes={
  garage:{name:'Из гаража и обратно',ink:'#ffdd49',model:'Swift',action:'Поехать из гаража',query:'online=0&guide=garage',
    text:'От Бенуа мимо кортов и Феррума на улицу Жукова. У сада поверни на шоссе Революции и возвращайся через набережную. В пути 88 отметок и городской поток.'},
  garden:{name:'Сад «Нева»',ink:'#ff9967',model:'Swift',action:'Открыть гонку',query:'online=0&guide=garden',
    text:'Из города на Среднеохтинский и шоссе Революции. На схеме едет Swift. Гонка на UNI-V проходит без трафика через 61 створ.'},
  metal:{name:'Апрельская',ink:'#64e5ed',model:'Passat CC',action:'Выбрать прогулку',query:'online=0&guide=metal',
    text:'Пройди 73 отметки в потоке. С Полюстровского поверни на Апрельскую, затем на Металлистов и Пискарёвский. Пользуйся подсказками перед поворотами.'}
};
const length=path=>path.reduce((s,[x,z],i)=>i?s+Math.hypot(x-path[i-1][0],z-path[i-1][1]):0,0);
const format=n=>(n/1000).toFixed(2).replace('.',',')+' км';
let curves='',labels='',options='';
for(const [key,r] of Object.entries(routes)){
  assert(existsSync(file(key)),'Run node tooling/v2/test-drives.mjs first');
  const log=JSON.parse(readFileSync(file(key))),run=log.reports[0];
  assert(!log.hit&&run.travel>1300);
  const pts=log.rows.filter(q=>q[0]<=run.steps).map(q=>q.slice(2,4));
  const trace=[...pts.filter((q,i)=>i===0||i%2===1),pts.at(-1)];
  assert(Math.abs(length(trace)-run.travel)<18);
  r.metres=Math.round(run.travel);
  r.clock=Math.floor(run.steps/7200)+' мин '+String(Math.floor(run.steps%7200/120)).padStart(2,'0')+' с';
  r.road='По оси дорог '+format(key==='garage'?garage.length:length(circuit(key)));
  r.size=format(run.travel);
  curves+='<path id="'+key+'" stroke="'+r.ink+'" d="'+path(trace)+'"/>';
  options+='<button type="button" aria-pressed="'+(key==='garage')+'" data-key="'+key+'" style="--ink:'+r.ink+'"><i></i><strong>'+r.name+'</strong><b>'+r.size+'</b></button>';
}
for(const [name,x,z,ang] of [
  ['Феодосийская',119,-601,-6],['Пискарёвский пр.',757,-166,-18],
  ['пр. Металлистов',1025,116,-74],['Апрельская',658,350,16],
  ['Среднеохтинский',455,421,-63],['ш. Революции',127,355,55],
  ['Полюстровский пр.',260,88,-18],['Свердловская наб.',-262,-185,79],
  ['Нева',-350,-91,85],['Жукова',278,-246,86]
])labels+='<text class="street" transform="translate('+x+' '+z+') rotate('+ang+')">'+name+'</text>';
for(const [name,x,z,u,v,colour] of [
  ['Бенуа',18,2,12,65,'#ffdd49'],['Феррум',125,-107,-1,-50,'#ffffff'],['Сад «Нева»',247,422,0,-61,'#ff9967'],
  ['Старт колец',465,118,123,-46,'#64e5ed'],['Корты',35,-48,-81,-42,'#fff']
]){
  labels+='<g transform="translate('+x+' '+z+')"><path d="M0 0 L'+u+' '+(v>0?v-23:v+16)+'" stroke="#d7e4ea" stroke-width="2.2"/>'+
    '<circle r="11" fill="'+colour+'" stroke="#0f1822" stroke-width="5"/><text x="'+u+'" y="'+v+'">'+name+'</text></g>';
}
const template=readFileSync(new URL('route-map.template.html',import.meta.url),'utf8');
const html=template.replace('<!--BASE-->',background).replace('@@LEGACY@@',path(districtLoop))
  .replace('<!--ROUTES-->',curves).replace('<!--LABELS-->',labels).replace('<!--OPTIONS-->',options)
  .replace('/*ROUTES*/null',JSON.stringify(routes));
writeFileSync('dist/route-map.html',html);
mkdirSync(root,{recursive:true});
writeFileSync(new URL('map.html',root),html);
console.log(Object.values(routes).map(r=>[r.name,r.metres,r.clock,r.road]));

