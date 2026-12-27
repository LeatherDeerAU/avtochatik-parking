import * as T from 'three';
// Centre of the two lamps in metres (height, forward).
const mounts={
  'swift-zc33s':[.66,1.88],'jimny-jb74':[.93,1.72],
  'pajero-h58a':[.79,1.7],'passat-gt':[.62,2.24],
  'golf-gt':[.69,1.98],'cayman-gt':[.65,1.88],
  'univ-gt':[.74,2.24],bike:[.84,.72]
};
function beamMount(car){
  return mounts[car.motorcycle?'bike':car.assetName]||mounts['swift-zc33s'];
}

function lightLenses(car,level){
  for(const light of car.headlights||[])light.emissiveIntensity=.15+2.3*level;
}

const lines=[
  ['Город','Ещё одна доработка и всё'],
  ['4×4 + лебёдка','Аэродинамика кирпича'],
  ['Город','Переговорка на колёсах'],
  ['Спринт','На созвон за три секунды'],
  ['Город','Строго по регламенту. Почти.'],
  ['Дрифт','Стоимость ошибки 11/10'],
  ['Город','Согласовано с отделом дизайна'],
  ['4×4 + лебёдка','Эвакуатор в ручной клади']
];
const $=id=>document.getElementById(id);
export function showroom(audio,reduced){
  let rev=-Infinity,blink=-Infinity,flashed,pulse=0;
  const text=$('rev').querySelector('span');
  $('rev').onclick=()=>{
    if($('drive-audio').getAttribute('aria-pressed')!=='true')audio.toggle();
    rev=performance.now();
  };
  $('blink').onclick=()=>blink=performance.now();
  const c=document.createElement('canvas');c.width=c.height=128;
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'#fff');g.addColorStop(.14,'#fff9');g.addColorStop(1,'#fff0');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const flare=new T.SpriteMaterial({map:new T.CanvasTexture(c),blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
  const spots=[new T.Sprite(flare),new T.Sprite(flare)];
  function describe(i){
    const [kind,line]=lines[i];
    $('character').innerHTML='<b>'+kind+'</b><span>'+line+'</span>';
  }
  function update(now,car,data,state,profile,level,enabled){
    if(!enabled)rev=blink=-Infinity;
    const t=Math.max(0,now-rev)/1150,b=now-blink;
    const on=b<220||b>315&&b<600;
    if(flashed&&(!on||flashed!==car)){
      lightLenses(flashed,level);
      for(const m of flashed.brakeLights)m.emissiveIntensity=.15+.41*level;
      for(const s of spots)s.removeFromParent();
      flashed=null;
    }
    if(on){
      lightLenses(car,5);
      for(const m of car.brakeLights)m.emissiveIntensity=9;
      if(flashed!==car){
        const [height,z]=beamMount(car);
        for(const [i,s] of spots.entries()){
          if(i&&data.motorcycle)break;
          s.scale.setScalar(1.09);s.position.set(data.motorcycle?0:(i?1:-1)*data.halfWidth*.65,height,z+.115);
          car.group.add(s);
        }
        flashed=car;
      }
    }
    pulse=t<1?Math.min(1,t*5)*(1-t)**1.6:0;
    if(!pulse){if(text.textContent!=='Газануть')text.textContent='Газануть';return state}
    const rpm=Math.round(850+(profile.limit-950)*pulse*1.35);
    text.textContent=Math.round(rpm/100)*100+' об/мин';
    return {...state,rpm,driving:true,load:pulse,frontSlip:0,rearSlip:0,speed:0};
  }
  // Apply only to the rendered pose. Keep every motion and collision sample intact.
  function render(car,now,renderer,scene,camera){
    if(!pulse||reduced.matches){renderer.render(scene,camera);return}
    const z=car.group.rotation.z;
    try{car.group.rotation.z+=pulse*(.018*Math.sin(now*.111)+.014);renderer.render(scene,camera)}
    finally{car.group.rotation.z=z}
  }
  return {describe,update,render,get shaking(){return pulse>0&&!reduced.matches}};
}
