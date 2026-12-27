import {createEnvironment,byYard} from './environment.js';
import {damageParts,loggingYard,precipitation} from './yard.js';
import {LIGHT,faultName,repair} from './damage.js';
import {resetTransition,prepareCoverage} from '../net/detail.js';
import * as T from 'three';
import {nearest,createGround,clamp} from './ground.js';
import {articulate} from './drive.js';
import {landscape,stream} from './landscape.js';
import {stepTime,resetMotion} from '../handling.js';
import {selfFields} from '../net/protocol.js';
import {titleName} from '../net/titles.js';
import {taskById} from '../net/tasks.js';
import {createMotion,advance} from '../net/motion.js';
import {maxWorldPacket,readTrailSnapshot} from './wire.js';
import {line,fromStop} from '../directions.js';
import {peatLevel,waterDepth,gateX} from './sections.js';
import {selectStop,trailTrack,trailCar,trailName,closestRoad,attempt} from './simulation.js';
import {field,cables,blazes} from './field.js';
import {stages,trophyRun,gateCount,legInfo,lengthMetres,trophyLine} from './trophy.js';
import {winchControls} from './controls.js';
import {navigatorView} from '../minimap.js';
import {plot,colors,bearing,mapPick} from './navigation.js';
import {directionBoards} from './signposts.js';
import {sounding} from './sounding.js';

const $=id=>document.getElementById(id);
function spray(group){
  const bits=[],obj=new T.Object3D(),color=new T.Color();
  const drops=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.65}),190);
  drops.frustumCulled=false;drops.count=0;group.add(drops);
  const local=[];
  let cursor=0;
  const tread=document.createElement('canvas');
  tread.width=64;tread.height=96;
  const ink=tread.getContext('2d');
  for(let y=0;y<96;y++)for(let x=0;x<64;x++){
    const edge=clamp(Math.min(x,63-x)/10);
    const lug=(y+Math.abs(32-x)*.52)%24;
    const weight=lug<4||Math.abs(x-32)<2?.31:.89;
    ink.fillStyle='rgba(255,255,255,'+edge*weight*(.5+.5*Math.random())+')';
    ink.fillRect(x,y,1,1);
  }
  const geometry=new T.BufferGeometry(),material=new T.MeshBasicMaterial({map:new T.CanvasTexture(tread),color:0x382919,opacity:.26,
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,side:T.DoubleSide});
  const track=new T.Mesh(geometry,material);
  const pos=new T.BufferAttribute(new Float32Array(720*18),3).setUsage(T.DynamicDrawUsage);
  const texCoords=new Float32Array(720*12);
  for(let n=0;n<720;n++)texCoords.set([0,0,1,0,1,1,0,0,1,1,0,1],n*12);
  geometry.setAttribute('uv',new T.BufferAttribute(texCoords,2));
  geometry.setAttribute('position',pos);geometry.setDrawRange(0,0);
  track.frustumCulled=false;group.add(track);
  function emit(dt,s,contact,yaw,wet,last,weight=1){
    if(!dt)return;
    const a=Math.sin(yaw),b=Math.cos(yaw);
    for(let n=0;n<4;n++){
      const w=contact.wheels[n],speed=Math.abs(s.speed)+(n>=2?s.rearSpin:s.frontSpin)+Math.abs(s.haul||0);
      const old=last[n],dx=b*.112,dz=-a*.112;
      if(w.gap>.005){last[n]=null;continue;}
      const dist=old?Math.hypot(w.x-old.x,w.z-old.z):Infinity;
      if(dist>.19){
        if(dist<2&&w.asphalt<.4&&w.y>.02&&old.y>.02){
          const x=w.x,z=w.z,y=w.y+.023,k=(cursor++%720)*6;
          pos.setXYZ(k,old.x-old.dx,old.y,old.z-old.dz);
          pos.setXYZ(k+1,old.x+old.dx,old.y,old.z+old.dz);
          pos.setXYZ(k+2,x+dx,y,z+dz);
          pos.copyAt(k+3,pos,k);pos.copyAt(k+4,pos,k+2);pos.setXYZ(k+5,x-dx,y,z-dz);
          geometry.setDrawRange(0,Math.min(cursor,720)*6);pos.needsUpdate=true;
        }
        last[n]={x:w.x,z:w.z,y:w.y+.023,dx,dz};
      }
      if(w.asphalt>.6||speed<.85)continue;
      const surface=peatLevel-.29*(1-wet);
      const flooded=wet>.07&&w.peat>.45&&w.y<surface;
      const splash=w.y<.03||flooded,soft=wet*w.bog;
      const rate=weight*(splash?17:2+10*soft)*Math.min(speed,10)*(1-.9*w.rock);
      for(let j=dt*rate+Math.random();j>=1&&bits.length<(last===local?190:119);j--){
        const v=(.16+.42*Math.random())*speed*(s.reversing?-1:1);
        bits.push({x:w.x,z:w.z,y:Math.max(flooded?surface:.03,w.y)+.08,dx:-a*v+(Math.random()-.5)*2,
          dy:Math.random()*(splash?4:1.55+soft*2.35),dz:-b*v+(Math.random()-.5)*2,
          life:.32+Math.random()*.43,size:(.01+Math.random()*.031)*(splash?1.18:.82),tint:flooded?0x715235:splash?0x9dafae:soft>.35?0x483122:0xb39c77});
      }
    }
  }
  function render(dt,s,contact,yaw,wet){
    emit(dt,s,contact,yaw,wet,local);
    let count=0;
    for(let n=bits.length-1;n>=0;n--){
      const t=bits[n];t.life-=dt;t.dy-=9.81*dt;
      if(t.life<=0){bits.splice(n,1);continue;}
      t.x+=t.dx*dt;t.y+=t.dy*dt;t.z+=t.dz*dt;
      obj.position.set(t.x,t.y,t.z);obj.scale.setScalar(t.size*Math.min(1,t.life*4));obj.updateMatrix();
      drops.setMatrixAt(count,obj.matrix);drops.setColorAt(count++,color.setHex(t.tint));
    }
    drops.count=count;drops.instanceMatrix.needsUpdate=true;
    if(count)drops.instanceColor.needsUpdate=true;
  }
  return {emit,render,reset(){
    local.length=bits.length=0;drops.count=cursor=0;geometry.setDrawRange(0,0);
  }};
}

// The coachwork mesh is authored in metres. Only the local close-up material
// gets this treatment. Restore the shared garage material when changing maps.
const cleanFinishes=new WeakMap();
function trailPaint(car,materials){
  let active=false;
  const parts=[],coat={value:0};
  function attach(body){
    body.traverse(mesh=>{
    if(!mesh.isMesh||!['Color_F03','H58A White Pearl','H58A pearl cladding'].includes(mesh.material.name))return;
    const clean=cleanFinishes.get(mesh.material)||mesh.material,dirty=clean.clone();
    cleanFinishes.set(dirty,clean);
    if(clean.name==='Color_F03')dirty.color.set('#bea578');
    dirty.roughness=.38;dirty.clearcoat=.56;
    dirty.onBeforeCompile=shader=>{
      shader.uniforms.coat=coat;
      shader.uniforms.dirt={value:materials.clay};
      shader.uniforms.twoTone={value:Number(clean.name==='Color_F03')};
      shader.vertexShader='varying vec3 paintPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\npaintPos=position;');
      shader.fragmentShader=`
        uniform float coat,twoTone;
        uniform sampler2D dirt;
        varying vec3 paintPos;
        float speck(vec2 p){
          vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float splat(vec2 uv){
          vec2 cell=floor(uv);
          float rad=.041+.233*pow(speck(cell),1.7);
          vec2 ctr=.26+.48*vec2(speck(cell+17.),speck(cell-9.));
          float d=distance(fract(uv),ctr);
          float blur=min(.18,max(.022,.52*length(fwidth(uv))));
          return (1.-smoothstep(rad-blur,rad+blur,d))*smoothstep(.19,.62,speck(cell-3.));
        }
      `+shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 face=vec2(paintPos.z+.64*paintPos.x,paintPos.y+.16*paintPos.x);
        vec2 turn=mat2(.866,.5,-.5,.866)*face;
        vec3 mudTint=texture2D(dirt,turn*1.35).rgb;
        float grit=clamp(mudTint.r*3.25+texture2D(dirt,face*5.).g*1.76,.02,1.2);
        float arch=1.-smoothstep(.05,.56,abs(abs(paintPos.z)-1.13));
        float flecks=splat(turn*23.)+splat(face*73.)*.73+splat(turn*9.)*.8;
        float h=paintPos.y-.06*sin(8.*paintPos.z)-.155*arch;
        float stain=smoothstep(.28,.65,.27*grit+.78*coat+.49*flecks-.76*h);
        stain*=smoothstep(.0,.37,coat)*(1.-smoothstep(.7,1.13,h));
        #ifdef USE_AOMAP
          float splashZone=texture2D(aoMap,vAoMapUv).a;
          stain*=.35+.65*smoothstep(.04,.64,splashZone);
        #endif
        vec3 base=mix(diffuseColor.rgb,vec3(.019,.023,.024),twoTone*smoothstep(1.63,1.66,paintPos.y));
        vec3 darkEarth=mix(vec3(.053,.029,.017),mudTint*vec3(.58,.47,.39),.72);
        diffuseColor.rgb=mix(base,darkEarth,stain*.96);
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.88,stain);
      `);
    };
    prepareCoverage(dirty);
    parts.push({mesh,clean,dirty});
    mesh.material=active?dirty:clean;
    });
  }
  resetTransition(car);
  car.levels.forEach(l=>attach(l.body));
  car.onLevel=l=>attach(l.body);
  return {enter(){resetTransition(car);active=true;for(const p of parts)p.mesh.material=p.dirty;},
    leave(){resetTransition(car);active=false;coat.value=0;for(const p of parts)p.mesh.material=p.clean;},
    dispose(){car.onLevel=null;for(const p of parts)p.dirty.dispose();},
    set(amount){coat.value=amount||0;}};
}

export async function makeTrail({weather,cars,state,notify,clearInput,reset,switched,join,guide}){
  // Keep the rig, materials and input bindings. Only terrain and map-specific
  // scenery change. Both map sources refer to the current session's live data.
  const live=createEnvironment(),main=Object.assign(createGround(),{live});
  const ground={...main};
  let north,zone=1,{paths,tours,sections,stops,stopKeys,map:shapki}=main.region;
  const southSet=new T.Group(),northSet=new T.Group();
  const materials=await landscape(weather,ground),group=new T.Group();
  group.add(southSet,northSet);
  const yard=loggingYard(southSet,ground,materials),rain=precipitation(group,live);
  group.add(materials.water);
  directionBoards(southSet,main);
  const lamp=new T.SpotLight(0xffe7be,0,29,.54,.49,1.37);
  group.add(lamp,lamp.target);
  const load=stream(group,ground,materials),mud=spray(group);
  const bodies=new Map();
  const body=s=>(s===view.self?car:bodies.get(s.id))?.modelParts[0];
  const updateField=field(southSet,ground,materials),drawLines=cables(group,ground,materials.wet,body);
  const wayposts=blazes(southSet,ground,trophyLine);
  const track=Object.assign(trailTrack(ground,true,live),{stop:1,maxPacket:maxWorldPacket,readSnapshot:readTrailSnapshot});
  const gear=new Map([1,7].map(i=>[i,{rig:articulate(cars[i],ground,i===7),paint:trailPaint(cars[i],materials),damage:damageParts(cars[i],i===7)}]));
  const view={self:null,net:null,names:new Map(),peers:[]};
  const winch=winchControls(ground,view,notify);
  const scan=sounding(ground);
  const run=attempt(),panel=$('trail-panel'),map=$('trail-map').getContext('2d');
  let trophy=null,pending=null;
  const splitTime=t=>{
    const ticks=Math.round(t*10);
    return Math.floor(ticks/600)+':'+(ticks%600/10).toFixed(1).padStart(4,'0');
  };
  const lengthsFor=paths=>paths.map(path=>path.reduce((sum,q,i,a)=>i?sum+Math.hypot(q[0]-a[i-1][0],q[1]-a[i-1][1]):sum,0));
  let lengths=lengthsFor(paths);
  let route=1,lastHit=-Infinity,arrived=false;
  let car,rig,paint,damage,stamp,epoch,lastFrameTime,remoteId,focused=1;
  let finish='',showUntil=0,uiTime=0,rescues=0,cooperation=false;
  const pose=()=>({x:car.group.position.x,z:car.group.position.z,yaw:car.group.rotation.y});
  function recordKey(id){
    return ['shapki.2',id,state.participant,live.target?'wet':'dry'].join('.');
  }
  function best(id){
    try{return Number(localStorage.getItem(recordKey(id)))||0;}catch{return 0;}
  }
  function report(done){
    guide.report(done);
    const prev=best(done.id),newTime=!prev||prev>done.elapsed;
    if(newTime)try{localStorage.setItem(recordKey(done.id),String(done.elapsed));}catch{}
    return newTime;
  }
  function resetRun(){
    run.reset();trophy?.reset();
  }
  function progress(s,dt){
    guide.move(s,dt);
    if(zone!==1)return;
    if(live.changing){resetRun();return}
    const done=run.update(s,dt);
    const racing=trophy&&!trophy.finished;
    const rally=racing&&trophy.update(s,dt,run.status,done);
    if(!done)return;
    const improved=report(done);
    const newTime=rally?report(rally):improved;
    cooperation=false;
    const duration=rally?splitTime(rally.elapsed):done.elapsed.toFixed(1)+' с';
    finish=(newTime?'Лучшее время · ':'Финиш · ')+duration+((rally||done).winched?' · с тросом':'');
    showUntil=performance.now()+(rally?10000:trophy?2800:6500);
    if(racing&&!rally)notify('Дальше · '+stages[trophy.leg].name+' · по оранжевым меткам');
  }
  const pin=$('trail-pin');
  let target=null,markers=[];
  function compass(){
    if(target===null){pin.hidden=true;return;}
    const p=view.peers.find(p=>p.id===target);
    if(!p){
      pin.hidden=true;target=null;
      notify('Напарник вышел из Шапок');
      return;
    }
    const {radians,metres}=bearing(view.self,p);
    const name=view.names.get(target)||'#'+target;
    pin.hidden=false;
    pin.firstElementChild.style.transform='rotate('+radians+'rad)';
    pin.children[1].textContent=name;
    pin.lastElementChild.textContent=metres+' м';
    pin.setAttribute('aria-label','Снять метку · '+name+' · '+metres+' м');
    pin.classList.toggle('ready',p.assist);
  }
  function mark(id){
    target=target===id?null:id;
    compass();
    if(panel.open)panel.close();
    else $('world').focus({preventScroll:true});
  }
  pin.onclick=()=>mark(null);
  const trailView=navigatorView();
  function paintMap(ctx,overview,dt=0){
    const p=overview?view.self:{...pose(),rope:view.self.rope};
    const close=!overview&&(!!p.rope||sections.some(s=>Math.abs(p.x-s.x)<16&&Math.abs(p.z-s.start+25)<52));
    const center=overview?null:trailView.follow(p,state.speed,dt,zone,close);
    const drawn=plot(ctx,route,p,overview,view.peers,view.names,winch.aim,trophy,run.status,target,zone,guide,center);
    if(overview)markers=drawn;
  }
  function status(){
    const n=view.net;
    return !n?'Одиночный выезд':n.status!=='Онлайн'?n.status:
      'Онлайн · '+(n.client?.latest?.connected??1)+' / 20';
  }
  function trailURL(online,model=state.participant){
    const url=new URL(location.pathname,location.origin);
    url.search=new URLSearchParams({online:+online,place:ground.region.id,stop:trophy?'trophy':stopKeys[focused],car:model===7?'pajero':'jimny'});
    return url.href;
  }
  const crew=new Map();
  function roster(){
    const box=$('trail-mates'),{peers,self,names}=view;
    $('trail-crew').hidden=!peers.length;
    for(const [id,row] of crew){
      if(peers.some(p=>p.id===id))continue;
      row.remove();crew.delete(id);
    }
    for(const p of peers){
      let row=crew.get(p.id);
      if(!row){
        const label=document.createElement('span'),button=document.createElement('button'),locate=document.createElement('button');
        row=document.createElement('div');
        locate.className='trail-locate';
        locate.onclick=()=>mark(p.id);
        button.textContent='К напарнику';
        button.onclick=()=>command('meet',{peer:p.id});
        row.append(label,locate,button);
        box.append(row);crew.set(p.id,row);
      }
      const d=Math.round(Math.hypot(p.x-self.x,p.z-self.z));
      const name=names.get(p.id)||'#'+p.id;
      const txt=name+(view.net?.driver?' · '+trailName(p.model):'')+' · '+d+' м'+(p.rope?' · на тросе':p.assist?' · зацеп разрешён':'');
      if(row.firstElementChild.textContent!==txt)row.firstElementChild.textContent=txt;
      const locate=row.children[1],marked=p.id===target;
      if(locate.getAttribute('aria-pressed')!==String(marked)){
        locate.textContent=marked?'Снять метку':'Отметить';
        locate.setAttribute('aria-pressed',String(marked));
      }
      locate.title=(marked?'Снять метку':'Показать направление')+' · '+name;
      const button=row.lastElementChild;
      button.hidden=!p.assist||!!p.rope;
      button.disabled=!!self.rope||Math.abs(p.speed)>.25;
      row.classList.toggle('ready',!!p.assist);
    }
  }
  function forecast(){
    const wet=live.moisture,damaged=faultName(view.self?.damage);
    const lock=live.changing||live.ticks-live.changeAt<2160;
    $('trail-weather').textContent=live.changing?(live.target?'Дождь':'Подсыхает'):live.target?'Подсушить':'Вызвать дождь';
    $('trail-weather').disabled=lock;
    $('trail-weather').setAttribute('aria-pressed',String(!!live.target));
    $('trail-forecast').textContent=(view.net?'Для всех · ':'')+'влажность '+Math.round(wet*100)+'%'+
      (live.changing?' · без зачёта':lock?' · пауза '+Math.ceil((2160-live.ticks+live.changeAt)/120)+' с':'')+
      (damaged?' · '+damaged:'');
    $('trail-repair').hidden=!damaged;
  }
  function weatherChanged(){
    resetRun();showUntil=0;
    notify((live.target?'Пошёл дождь':'Грунт подсыхает')+' · 12 с без зачёта');
  }
  function draw(){
    paintMap(map,true);
    const net=!!view.net;
    $('trail-subtitle').textContent='Ленинградская область · '+status()+' · '+trailName(state.participant);
    forecast();
    $('trail-share').hidden=!net;
    $('trail-join').hidden=net;
    roster();
    $('trail-help').textContent=zone===2?'Берега и дороги взяты из OpenStreetMap. Пунктиром показана игровая тропа на северном берегу. Для буксировки напарник должен нажать «Дать трос» или «Позвать».':net?'«Своих не бросаем» · '+rescues+' за выезд. Один едет в торф и жмёт «Позвать». Второй остаётся на старте или выбирает «К напарнику», нажимает «Зацепить» и держит тормоз и «Тянуть» одновременно.'+(matchMedia('(pointer:coarse)').matches?'':' На клавиатуре это T, F и Пробел + L.'):
      'Погода меняет сцепление. Время сохраняется в этом браузере отдельно для машины и погоды.';
    for(const el of $('trail-cars').children)el.setAttribute('aria-pressed',String(+el.dataset.trailCar===state.participant));
    [...$('trail-routes').children].forEach((el,i)=>el.setAttribute('aria-pressed',String(!trophy&&i===route)));
    const total=best('trophy');
    $('trail-trophy').setAttribute('aria-pressed',String(!!trophy));
    $('trail-trophy').firstElementChild.textContent=(trophy?'Рестарт':'Трофи')+' · '+gateCount+' ворот · '+lengthMetres.toLocaleString('ru-RU',{useGrouping:'always'})+' м';
    $('trail-trophy').lastElementChild.textContent='Брод → Торф → Гребень'+(total?' · '+splitTime(total):'');
    for(const el of panel.querySelectorAll('[data-stop]')){
      const i=+el.dataset.stop;
      el.setAttribute('aria-pressed',String(!trophy&&i===focused));
      if(i<7)continue;
      const section=sections[i-7],t=best(section.id);
      el.lastElementChild.textContent=t?'Лучшее · '+t.toFixed(1)+' с':section.brief;
    }
  }
  function show(){
    clearInput();$('trail-copy-note').textContent='';draw();panel.showModal();
  }
  function useCar(model){
    if(!trailCar(model))model=1;
    rig?.reset();paint?.leave();damage?.(0);
    car=cars[model];
    ({rig,paint,damage}=gear.get(model));
    state.participant=model;
    paint.enter();
    switched(model);
  }
  function sync(s){
    if(s.damage&&s.damage!==state.damage)notify(faultName(s.damage));
    state.damage=s.damage||0;
    for(const k of selfFields)state[k]=s[k];
    for(const k of ['frontSpin','rearSpin','reversing','fourHigh','lowRange'])state[k]=s[k]??false;
    state.haul=s.rope?s.rope.haul*s.rope.side:0;
  }
  function position(s){
    car.group.position.set(s.x,0,s.z);car.group.rotation.set(0,s.yaw,0);
    car.wheels.forEach((w,i)=>w.spin.rotation.x=s.spins[i]);
  }
  function place(s){
    panel.close();clearInput();rig.reset();winch.reset();resetRun();showUntil=0;
    mud.reset();
    view.self=s;
    $('club-solo').href=trailURL(false);
    position(s);
    load(s.x,s.z,true);
    arrived=false;scan.reset();trailView.reset();
    sync(s);rig.pose(s,0);
    reset();sync(s);
    winch.update(0);uiTime=0;
  }
  function put(point,model=state.participant,low=state.lowRange,high=state.fourHigh){
    const s=createMotion(model,point);
    s.fourHigh=high;s.lowRange=low;
    if(view.self?.model===model){s.coat=view.self.coat;s.damage=view.self.damage||0}
    place(s);
  }
  function command(trail,data={},rally=false){
    const net=view.net;
    if(!net?.ready||pending){
      const text=pending?'Дождись переноса':'Дождись подключения к Шапкам';
      if(panel.open)$('trail-copy-note').textContent=text;
      else notify(text);
      return;
    }
    // Keep the live route until a snapshot confirms the relocation. A full
    // grid or a cancelled tow must not erase a valid attempt or share link.
    pending={trail,...data,rally};
    if(trail==='meet'||trail==='jump'&&data.stop>=7)net.requestedRange={fourHigh:true,lowRange:true};
    net.send(JSON.stringify({trail,...data}));
    clearInput();panel.close();
  }
  function focusStop(i,r,rally=false){
    trophy=rally?trophyRun():null;
    route=r;track.stop=focused=i;
    scan.set(stopKeys[i]==='ford');
  }
  function focusNear(s){
    let index=0,distance=Infinity;
    for(const [i,[,x,z]] of stops.entries()){
      const d=Math.hypot(s.x-x,s.z-z);
      if(d<distance){index=i;distance=d;}
    }
    focusStop(index,paths.indexOf(closestRoad(s,zone).path));
    scan.set(false);
  }
  function jump(i,rally=false){
    const {point,route:r}=selectStop(i,route,zone);
    if(view.net)return command('jump',{stop:i,route:r},rally);
    if(guide.key&&!guide.busy)guide.stop();
    focusStop(i,r,rally);
    put(point,state.participant,i>=7||state.lowRange,i>=7||state.fourHigh);
  }
  function recover(){
    if(view.net)return command('recover');
    if(guide.key)guide.stop();
    repair(view.self);
    const {point}=closestRoad(pose(),zone);
    focusNear(point);put(point);
    notify('Возвращаемся на дорогу');
  }
  function selectZone(id){
    const goal=id==='north'?2:1;
    if(goal!==zone){
      load.discard();
      if(goal===2&&!north){
        north=Object.assign(createGround(2),{live});
        directionBoards(northSet,north);
      }
      Object.assign(ground,goal===2?north:main);
      zone=live.zone=goal;
      ({paths,tours,sections,stops,stopKeys,map:shapki}=ground.region);
      lengths=lengthsFor(paths);
      live.reset();materials.invalidate();
    }
    southSet.visible=zone===1;northSet.visible=zone===2;
    trophy=null;showUntil=0;run.reset();
    $('trail-title').textContent=ground.region.title;
    fillStops();
  }
  function enter(model,stop){
    useCar(model);
    route=1;
    if(zone===1&&stop==='trophy'){jump(stopKeys.indexOf('ford'),true);return;}
    const index=stopKeys.indexOf(stop);
    jump(index<0?1:index);
  }
  function connect(net,resume=false){
    if(!resume)live.reset();
    live.authority=!net;track.wet=live.moisture>=.5;materials.wet.value=live.moisture;
    view.net=net;
    target=null;pin.hidden=true;
    pending=null;
    view.peers=[];view.names=new Map();
    lastFrameTime=remoteId=epoch=stamp=undefined;
    winch.reset();resetRun();roster();
    if(net){
      track.wet=true;materials.wet.value=1;
      rescues=0;
      let refresh=false;
      net.onTrailReset=()=>{
        // Keep the last visible ground, weather, obstacles and camera while
        // waiting. The next connection has its own soil baseline.
        refresh=true;
        pending=null;net.requestedRange=undefined;
        if(view.self){view.self.rope=null;view.self.assist=false;state.haul=0}
        winch.reset();resetRun();lastFrameTime=stamp=undefined;
      };
      net.onTrail=message=>{
        if(typeof message==='string'){pending=null;net.requestedRange=undefined;notify(message);return;}
        if(!message.rescued)return;
        guide.report({id:'rescue'});
        rescues++;cooperation=true;showUntil=performance.now()+7200;
        const helped=message.helper===net.id;
        const peer=net.names.get(helped?message.rescued:message.helper)||'Напарник';
        finish=helped?peer+' на твёрдой земле':peer+' вытащил тебя из торфа';
        if(message.earned)notify('+'+taskById.rescue.sp+' SP · Титул «'+titleName('rescue')+'»');
        if(message.failed)notify('Спасение удалось, но прогресс не сохранился');
      };
      net.onTrailFrame=f=>{
        if(refresh){live.reset();refresh=false}
        const old=live.changeId,first=live.lastAccepted<0;
        live.apply(f.environment);
        track.wet=live.moisture>=.5;
        if(!first&&live.changeId!==old)weatherChanged();
        if(stamp!==f.state.epoch||f.time<=lastFrameTime||f.time-lastFrameTime>1000){
          resetRun();stamp=f.state.epoch;
        }
        progress(f.state,Math.max(0,(f.time-(lastFrameTime??f.time))/1000));
        lastFrameTime=f.time;
      };
    }else if(view.self){
      const s=view.self;
      s.rope=null;s.assist=false;state.haul=0;
      clearInput();resetMotion(s);
    }
  }
  function receive(own,others){
    const {net}=view;
    own.id=net.id;
    view.self=own;view.peers=others;view.names=net.names;
    // Consent can be revoked between HUD refreshes. Drop the reticle in the
    // same frame as the snapshot, even when the map covers the controls.
    if(winch.aim?.peer&&!others.some(p=>p.id===winch.aim.peer&&p.assist&&!p.rope))winch.update(0);
    const changed=own.model!==state.participant;
    if(changed)useCar(own.model);
    if(epoch!==own.epoch||remoteId!==net.id){
      epoch=own.epoch;remoteId=net.id;
      if((pending?.trail==='jump'||pending?.trail==='recover')&&guide.key)guide.stop();
      if(pending?.trail==='jump')focusStop(pending.stop,pending.route,pending.rally);
      if(pending?.trail==='recover'||pending?.trail==='meet'){
        focusNear(own);
        notify(pending.trail==='meet'?'У напарника · F зацепить, Space + L тянуть':'Снова на дороге');
      }
      if(pending?.trail==='repair')notify('Ремонт завершён');
      pending=null;
      place(own);
      if(changed)notify(trailName(own.model)+' · машина заменена');
    }
    sync(own);
  }
  function step(input){
    const s=view.self;
    live.begin(byYard(s.x,s.z,54));
    track.wet=live.moisture>=.5;
    const hit=advance(s,input,track);
    if(hit&&performance.now()-lastHit>2500){
      lastHit=performance.now();notify(hit+' · Сдай назад или нажми R');
    }
    sync(s);position(s);
    progress(s,stepTime);
  }
  function remoteRig(other,model){
    const suspension=articulate(other,ground,model===7),finish=trailPaint(other,materials),condition=damageParts(other,model===7);
    finish.enter();
    const last=[];
    let id,prev;
    return {pose(s,dt){
      if(id!==s.id){id=s.id;bodies.set(id,other);}
      const contact=suspension.pose(s,dt);
      finish.set(s.coat);condition(s.damage||0);
      const distance=Math.hypot(s.x-view.self.x,s.z-view.self.z);
      if(distance>38||s.inactive){prev=null;last.length=0;return;}
      // Spin phases are continuous in the existing packet. Average opposite
      // sides so the inner wheel in a turn does not throw fake spray.
      if(prev&&prev.epoch===s.epoch&&dt>0&&dt<.2){
        const radius=model===7?.3305:.354;
        let front=0,rear=0;
        for(let i=0;i<4;i++){
          const v=(s.spins[i]-prev.spins[i])*radius/(2*dt);
          if(other.wheels[i].front)front+=v;else rear+=v;
        }
        const delta=Math.hypot(s.x-prev.x,s.z-prev.z)/dt;
        const slip=v=>clamp(Math.abs(v)-delta-.08,0,8);
        const effects={...s,frontSpin:slip(front),rearSpin:slip(rear),haul:s.rope?.haul};
        mud.emit(dt,effects,contact,s.yaw,live.moisture,last,.72*clamp((38-distance)/20));
        if(slip(rear)>.15)peerSpin.set(s.id,slip(rear));
      }else last.length=0;
      prev=s;
    },dispose(){bodies.delete(id);finish.dispose();}};
  }
  for(const el of $('trail-cars').children)el.onclick=()=>{
    const model=+el.dataset.trailCar;
    if(model===state.participant)return;
    if(Math.abs(view.self.speed)>.05||view.self.rope){
      $('trail-copy-note').textContent='Остановись и отцепи трос для смены машины.';return;
    }
    if(view.net){command('car',{model});return;}
    const p=pose();
    if(ground.blocked(p.x,p.z,p.yaw,model===7)){
      $('trail-copy-note').textContent='Мало места. Сначала вернись на дорогу.';return;
    }
    useCar(model);put(p,model);
    notify(trailName(model)+' · машина заменена');
  };
  $('trail-trophy').onclick=()=>jump(stopKeys.indexOf('ford'),true);
  function fillStops(){
    $('trail-stops').replaceChildren();$('trail-tests').replaceChildren();
    $('trail-trophy').hidden=$('trail-tests').hidden=$('trail-tests').previousElementSibling.hidden=zone!==1;
    $('trail-routes').replaceChildren(...tours.map((name,i)=>{
    const el=document.createElement('button');el.textContent=name+' · '+shapki.km[i]+' км';
    el.style.setProperty('--route',colors[i]);el.onclick=()=>{guide.stop();trophy=null;route=i;draw();};return el;
  }));
  for(const [i,[name]] of stops.entries()){
    const el=document.createElement('button');el.textContent=name;el.onclick=()=>jump(i);
    el.dataset.stop=i;
    if(i>6)el.append(document.createElement('small'));
    $(i<7?'trail-stops':'trail-tests').append(el);
  }
  }
  $('trail-weather').onclick=()=>{
    if(view.net){
      if(view.net.ready)view.net.send(JSON.stringify({trail:'weather',allow:!live.target}));
    }else if(live.weather(!live.target))weatherChanged();
    panel.close();clearInput();
  };
  $('trail-repair').onclick=()=>{
    if(view.net)return command('repair');
    if(view.self.rope||Math.abs(view.self.speed)>.05){
      $('trail-copy-note').textContent='Остановись и отцепи трос для ремонта';return;
    }
    repair(view.self);rig.reset();sync(view.self);resetRun();panel.close();notify('Ремонт завершён');
  };
  $('trail-map').onclick=e=>{
    const rect=e.currentTarget.getBoundingClientRect(),w=map.canvas.width,h=map.canvas.height;
    const picked=mapPick(w,h,(e.clientX-rect.left)*w/rect.width,(e.clientY-rect.top)*h/rect.height,markers,zone);
    if(!picked)return;
    if('id' in picked)mark(picked.id);
    else jump(picked.stop);
  };
  $('trail-join').onclick=()=>{panel.close();join(trailURL(true));};
  $('trail-share').onclick=async()=>{
    const url=trailURL(true,state.participant===1?7:1);
    const note=$('trail-copy-note');
    try{
      await navigator.clipboard.writeText(url);
      note.textContent='Скопировано · '+(trophy?'Трофи':stops[focused][0])+(location.hostname==='127.0.0.1'||location.hostname==='localhost'?' · только на этом компьютере':' · вход с пропуском');
    }catch{note.textContent=url;}
  };
  $('trail-close').onclick=$('trail-go').onclick=()=>panel.close();
  $('trail-recover').onclick=recover;
  $('trail-open').onclick=show;
  panel.onclose=()=>{clearInput();$('world').focus({preventScroll:true});};

  function updateRoute(){
    const p=pose(),near=nearest(paths[route],p.x,p.z);
    const remaining=Math.max(0,Math.round(lengths[route]-near.along));
    const trial=sections.find(section=>Math.abs(section.x-p.x)<11&&p.z>=section.end-7&&p.z<section.start+10);
    const title=guide.mapTitle||(trophy?(trophy.finished?'Трофи · финиш':trial?.name??legInfo(p,trophy.leg)):
      trial?trial.name:tours[route]+' · '+(near.distance>25?Math.round(near.distance)+' м до пути':remaining+' м'));
    if($('map-title').textContent!==title)$('map-title').textContent=title;
    if(zone===1&&!trophy&&!arrived&&remaining<14&&near.distance<12){
      notify('У выезда · По асфальту можно вернуться на старт');arrived=true;
    }
  }
  function drawMap(ctx,dt){paintMap(ctx,false,dt)}
  function updateHud(now){
    const show=state.driving&&!state.photo&&!panel.open;
    if(show){
      scan.update(view.self,now);
      updateRoute();
    }else scan.reset();
    const info=$('trail-info');
    const danger=guide.key==='ford'||guide.key==='trophy'?'':scan.warning;
    const message=danger||faultName(state.damage);
    if(info.textContent!==message){info.textContent=message;info.hidden=!message}
    compass();
    const a=run.status,box=$('trail-trial'),s=view.self;
    const assisting=s.rope?.peer||s.assist||winch.aim?.peer;
    const start=!assisting&&sections.find(c=>Math.abs(s.x-c.x)<5&&s.z>c.markers[0]&&s.z<c.start+9);
    const result=now<showUntil;
    box.hidden=!result&&!a&&!start&&(!trophy||trophy.finished);
    if(trophy&&!(result&&cooperation)&&!box.hidden){
      box.firstElementChild.textContent='Трофи · '+trophy.gates+' / '+gateCount;
      box.lastElementChild.textContent=result?finish:trophy.started?
        splitTime(trophy.elapsed)+' · '+(a?.section===stages[trophy.leg]?a.section.name:legInfo(s,trophy.leg)):
        'Начни с брода между флагами';
    }else if(!box.hidden){
      box.firstElementChild.textContent=result?(cooperation?'Своих не бросаем':'5 / 5'):a?a.gate+' / 5':'СТАРТ';
      box.lastElementChild.textContent=result?finish:a?a.section.name+' · '+a.elapsed.toFixed(1)+' с':start.name+' · проедь между флагами';
    }
    const online=$('trail-online');
    online.hidden=!view.net;
    if(!online.hidden&&online.textContent!==status())online.textContent=status();
    $('trail-online').classList.toggle('connected',view.net?.status==='Онлайн');
    if(!panel.open)winch.update(now);
    else {paintMap(map,true);roster();forecast()}
  }
  const rallyLine=line(trophyLine);
  function guidedPath(n){
    route=n;
    const [,x,z]=stops[focused];
    return fromStop(paths[n],[x,z]);
  }
  function guideInfo(){
    const p=view.self,active=run.status;
    const trial=trophy?stages[trophy.leg]:sections.find(s=>s.id===guide.key);
    const gate=trial&&active?.section===trial?active.gate:0;
    const info={warning:scan.warning,aim:winch.aim,connected:view.net?.ready,waiting:!!view.net&&!view.net.ready,
      mates:view.peers,peat:ground.sample(p.x,p.z).peat>.61,changing:live.changing};
    if(trial){
      info.section=trial.id;info.gate=trophy?trophy.gates:gate;info.total=trophy?gateCount:5;
      const z=trial.markers[gate];
      info.target={x:gateX(trial,z),z};
      if(trophy&&!gate&&trophy.leg&&Math.hypot(p.x-trial.x,p.z-trial.start)>10){
        const q=nearest(trophyLine,p.x,p.z);
        const start=nearest(trophyLine,trial.x,trial.start);
        info.target=rallyLine.at(Math.min(start.along,q.along+(q.distance>12?0:10)));
        info.between=legInfo(p,trophy.leg);
      }
    }
    return info;
  }
  const peerSpin=new Map();
  const audio={water:0,mud:0,turning:false,tension:0};
  function frame(dt,camera,reel){
    const p=pose(),contact=rig.pose(state,dt);
    const focus=state.driving?p:camera.position;
    const streamed=load(focus.x,focus.z,false,Math.sin(p.yaw)*state.speed,Math.cos(p.yaw)*state.speed);
    materials.clock.value+=dt;materials.car.value.set(p.x,p.z,p.yaw);
    materials.wet.value=live.moisture;
    materials.refreshSoil();rain(camera);
    damage(view.self.damage||0);
    const objectsMoving=zone===1&&yard(focus.x,focus.z);
    lamp.intensity=state.evening?(view.self.damage&LIGHT?75:145):0;
    if(state.evening){
      const a=Math.sin(p.yaw),b=Math.cos(p.yaw);
      lamp.position.set(p.x+1.54*a,contact.y+.91+contact.grade*1.54,p.z+1.54*b);
      lamp.target.position.set(p.x+11*a,contact.y+contact.grade*9,p.z+11*b);
    }
    paint.set(view.self.coat);
    audio.mud=audio.water=0;
    for(const w of contact.wheels){
      if(w.gap>.005)continue;
      const depth=waterDepth(w.x,w.z,w,live.moisture);
      audio.water+=.25*clamp(depth*8)*(1-w.peat*.75);
      audio.mud+=.25*live.moisture*w.bog*(1-w.rock*.85);
    }
    const rope=view.self.rope;
    audio.turning=!!rope&&(reel||winch.pulling||rope.partnerReel);
    audio.tension=rope?.tension??0;
    materials.shadows.update(view.self,view.peers,peerSpin);
    peerSpin.clear();
    mud.render(dt,state,contact,p.yaw,live.moisture);
    const now=performance.now();
    if(now>uiTime){
      updateHud(now);
      if(guide.key)guide.ride(now,view.self,guideInfo());
      uiTime=now+70;
    }
    const moved=zone===1&&updateField(focus.x,focus.z,run.status,view.self,view.peers,dt);
    wayposts.visible=!!trophy;
    drawLines(view.self,view.peers,winch.aim,camera,!state.photo&&state.driving,materials.clock.value);
    return moved||streamed||objectsMoving;
  }
  function park(){
    if(!view.net)resetMotion(view.self);
    winch.reset();
  }
  return {get id(){return ground.region.id},selectZone,group,lamps:[],waterLines:[],colliders:[],
    get limits(){return ground.region.bounds},get mapTitle(){return ground.region.title},
    get title(){return ground.region.title},get spawn(){const [,x,z]=stops[1];return [[x,1,z]]},angles:[0],
    ground,live,step,frame,jump,show,recover,guidedPath,drawMap,track,enter,connect,receive,remoteRig,park,audio,
    key(e){
      if(e.code!=='KeyB')return winch.key(e);
      if(!e.repeat)scan.toggle();
      return true;
    },
    get pulling(){return winch.pulling;},
    get scouting(){return scan.enabled;},
    reflect(renderer,scene,camera){
      const p=camera.position;
      return materials.reflect(renderer,scene,camera,ground.sample(p.x,p.z).coast,car,bodies);
    },
    get paused(){return panel.open;},
    leave(){load.discard();target=null;pin.hidden=true;panel.close();rig.reset();paint.leave();damage(0);state.damage=0;winch.reset();scan.set(false);state.haul=0;$('club-solo').href='?online=0';}};
}
