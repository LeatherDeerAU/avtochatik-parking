import {asset} from './asset-path.js';
import {carDescriptions} from './vehicles.js?v=drive1';
import {clockText} from './courses.js?v=poly1';
import {parked,limitKmh,holdSeconds,deadlineSeconds} from './net/tasks.js';
import {trip,trips,chapters,chapterFor,forChapter,archive,journalKeys,sprintGap,otherGoal,campaigns,progress,followUp,medal} from './route-book.js';
import {checkpoints,bearing,parkingCue} from './directions.js';
import {atlas} from './mission-map.js';

const $=id=>document.getElementById(id);
const set=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value};
const touch=matchMedia('(pointer:coarse)');
const type={parking:'Парковка',ferrum:'Спринт',brick:'0–100 км/ч',benois:'2 круга',neva:'Спринт',
  garden:'Кольцо',ridge:'Камни',ford:'Брод 4×4',peat:'Лебёдка',timber:'Брёвна',sand:'Песок',
  trophy:'Трофи',rescue:'Спасение',standup:'На время',deploy:'Без контактов'};
function cover(t){
  return asset('routes/'+(t.convoy?'convoy':t.cover||t.key)+'.jpg');
}
function result(t,value){
  return !value?'':t.pair?'✓ Пройдено':'✓ '+medal(t,value)+' · '+clockText(value);
}
function ribbon(n,total){
  return '<i class="meter" style="--pct:'+100*n/total+'%"></i>';
}
function cup(full){
  return '<svg class="cup '+(full?'won':'')+'" viewBox="0 0 24 24" aria-label="'+(full?'Кубок получен':'Кубок за 6 миссий')+'"><path d="M6 3h12v5a6 6 0 0 1-12 0ZM6 5H2q0 6 5 6m11-6h4q0 6-5 6m-5 3v6m-5 1h10"/></svg>';
}


const parkingTips={
  brake:['Тормози · Пробел','Тормози · зажми «Тормоз»'],
  align:['Выровняй по рамке или J → «Сначала»','Выровняй по рамке или нажми здесь → «Сначала»'],
  reverse:['Сдай назад · S','Сдай назад · джойстик вниз'],
  creep:['Чуть вперёд · W','Чуть вперёд · джойстик вверх'],
  drive:['Держи W · жди «Тормози»','Джойстик вверх · жди «Тормози»'],
  stay:['Остановись на 2 секунды','Остановись на 2 секунды']
};
const quantity=m=>m>=1000?(m/1000).toFixed(2).replace('.',',')+' км':m+' м';

export function journey({state,club,online,clearInput,launch,garage,free,daily,duels,marker,leaveConvoy,sites}){
  const dialog=$('journey'),list=$('trip-list'),hud=$('trip-hud'),go=$('trip-go'),finish=$('arrival');
  const log=archive(()=>localStorage,()=>sessionStorage),done=log.completed;
  let active,choice,busy=false,nextUpdate=0,sessionTime=0,arrived,section,returnTo;
  const count=()=>Object.keys(done).length;
  const upcoming=()=>campaigns.map(([id])=>progress(id,done).next).find(Boolean);
  const filters={all:'Все',left:'Осталось',done:'Пройдено'};
  const index=$('trip-index'),tabs=$('trip-tabs'),catalog=list.parentElement;
  const currentTrip=t=>active?.t.key===t.key&&!!active.t.convoy===!!t.convoy&&!arrived;
  const partnerLink=()=>{
    const url=new URL(location.pathname,location.origin);
    url.search=new URLSearchParams(choice?.convoy?{online:'1',guide:'garage',convoy:'1'}:
      {online:'1',place:'shapki',stop:'peat',car:'jimny',guide:'rescue'});
    return url.href;
  };
  // Keep the original controls and events for driving, club sign-in and keyboard access.
  $('launch-actions').append($('daily-open'));
  function summary(){
    log.sync();
    set('trip-entry',count()+' из '+trips.length);
    set('trip-done',count()+' / '+trips.length);
    $('branches').replaceChildren(...campaigns.map(([id,title,keys],i)=>{
      const {count,next}=progress(id,done),t=next||trip[keys[0]];
      const box=document.createElement('div');
      box.className='branch '+id;
      box.style.backgroundImage='url("'+cover(trip[i?'ford':'neva'])+'")';
      box.innerHTML='<button data-branch="'+id+'"><strong>'+title+'<b>'+(next?count+'/6':cup(true))+'</b></strong><small>'+
        (i?'Камни, брод, лебёдка, трофи':'Парковка, спринты, кольца')+'</small>'+ribbon(count,6)+'</button>'+
        '<button class="quick" data-quick="'+t.key+'"><span>▶</span> '+t.title+'<small>~'+t.minutes+'</small></button>';
      box.firstChild.onclick=()=>open(t.key,id);
      box.lastChild.onclick=()=>start(t);
      return box;
    }));
  }
  function display(t){
    if(busy)return;
    choice=t;
    for(const row of list.children)row.setAttribute('aria-pressed',String(row.dataset.trip===t.key));
    set('trip-name',t.title);
    set('trip-start',t.start+' · '+carDescriptions[t.model].name);
    set('trip-goal',t.goal);
    $('trip-goal').parentElement.scrollTop=0;
    $('trip-share').hidden=!t.pair&&!t.convoy;
    set('trip-link-note','Для совместной поездки нужен второй водитель.');
    set('trip-go',currentTrip(t)?'Сначала':done[t.key]?'Повторить':'Поехали →');
    atlas.highlight(t.key);
  }
  function showRow(row){
    if(!row)return;
    const top=row.getBoundingClientRect().top-catalog.getBoundingClientRect().top;
    if(top<0)catalog.scrollTop+=top;
    else if(top+row.offsetHeight>catalog.clientHeight)catalog.scrollTop+=top+row.offsetHeight-catalog.clientHeight;
  }
  function select(key,pick){
    if(busy)return;
    const journal=Object.hasOwn(filters,key);
    let ids=journal?journalKeys(done,key):chapters.find(c=>c[0]===key)[2];
    if(!ids.length){key='all';ids=journalKeys(done)}
    section=key;
    dialog.dataset.section=key;
    set('trip-switch',journal?'← Разделы':'Журнал');
    set('trip-message',log.scope==='browser'?'':log.scope==='tab'?'Прогресс до закрытия вкладки':'Прогресс до перезагрузки');
    tabs.replaceChildren(...(journal?Object.entries(filters):chapters).map(([k,title])=>{
      const b=document.createElement('button');
      b.setAttribute('aria-pressed',String(k===key));
      if(journal){
        const n=journalKeys(done,k).length;
        b.dataset.filter=k;b.disabled=!n;b.textContent=title+' · '+n;
      }else{
        b.dataset.chapter=k;b.className=k;b.textContent=title;
        if(campaigns.some(c=>c[0]===k)){
          const {count}=progress(k,done);
          b.innerHTML+=cup(count===6)+'<small>Соло · '+count+' из 6</small>'+ribbon(count,6);
        }
      }
      b.onclick=()=>select(k,choice?.key);
      return b;
    }));
    const rows=ids.map(k=>forChapter(k,key,state.participant));
    list.replaceChildren(...rows.map((t,i)=>{
      const row=document.createElement('article');
      row.dataset.trip=t.key;
      if(done[t.key])row.className='check';
      const label=t.convoy?'Колонна':type[t.key]||'Прогулка';
      row.innerHTML='<button class="pick"><img class="cover" src="'+cover(t)+'" alt="">'+
        '<small><b>'+String(i+1).padStart(2,'0')+'</b> '+label+'</small><time>~'+t.minutes+'</time>'+
        '<strong>'+t.title+'</strong></button><div class="card-base"><img src="'+asset('thumb/'+t.model+'.webp')+
        '" alt="'+carDescriptions[t.model].name+'"><span>'+(currentTrip(t)?'В пути':result(t,done[t.key])||carDescriptions[t.model].name)+'</span>'+
        '<button class="play" aria-label="Поехали · '+t.title+'">▶</button></div>';
      const pick=()=>display(t);
      row.onclick=pick;row.onfocusin=pick;
      row.onpointerenter=e=>{if(e.pointerType==='mouse')atlas.highlight(t.key)};
      row.onpointerleave=()=>{if(choice)atlas.highlight(choice.key)};
      row.querySelector('.play').onclick=e=>{e.stopPropagation();start(t)};
      return row;
    }));
    atlas.draw($('atlas'),rows,sites,k=>{
      display(rows.find(t=>t.key===k));showRow(list.children[ids.indexOf(k)]);
    });
    const wanted=ids.includes(pick)?pick:ids.find(k=>!done[k])||ids[0];
    display(rows[ids.indexOf(wanted)]);
    catalog.scrollTop=0;showRow(list.children[ids.indexOf(wanted)]);
  }
  function open(preferred,tab){
    if(state.photo||busy)return;
    finish.close();clearInput();summary();
    const id=preferred||(arrived?arrived.next?.key:active?.t.key)||(document.body.classList.contains('forest')?(progress('forest',done).next?.key||'ridge'):upcoming()?.key)||'parking';
    if(!dialog.open)dialog.showModal();
    select(tab||(!arrived&&active?.t.convoy&&id==='garage'?'pair':chapterFor(id)),id);
    go.focus({preventScroll:true});
  }
  function close(){
    if(!dialog.open)return;
    dialog.close();clearInput();$('world').focus({preventScroll:true});
  }
  index.onclick=()=>{
    if(!Object.hasOwn(filters,section)){
      returnTo={section,key:choice.key};select('all',choice.key);
    }else select(returnTo.section,returnTo.key);
  };
  $('club-tasks').onclick=()=>perform(async()=>{
    if(!await garage())return false;
    close();daily();
  });
  $('trial-menu').onclick=()=>perform(async()=>{
    if(!await garage())return false;
    close();duels();
  });
  function start(t){
    if(!t||busy)return;
    finish.close();
    return perform(()=>launch(t));
  }
  function resultLine(key){
    const id=chapterFor(key),p=progress(id,done);
    return p.count+'/'+p.total+' · '+p.title+(p.count===p.total&&['city','forest'].includes(id)?' · Кубок получен!':'');
  }
  function celebrate(t,seconds,next){
    set('arrival-progress',resultLine(t.key));
    set('arrival-title',t.title);
    set('arrival-destination',next?'Дальше · '+next.title:'');
    set('arrival-result',t.pair?'Спасение удалось!':clockText(seconds)+' · '+medal(t,seconds)+'   /   Лучшее '+clockText(done[t.key]));
    $('arrival-next').hidden=!next;
    $('arrival-next').onclick=()=>start(next);
    $('arrival-replay').onclick=()=>start(t);
    $('arrival-map').onclick=()=>open(next?.key||t.key);
    clearInput();finish.showModal();
  }

  function stop(){
    finish.close();
    if(active?.bay)marker.clear();
    if(active?.t.convoy)leaveConvoy?.();
    delete document.body.dataset.lesson;
    active=arrived=null;nextUpdate=sessionTime=0;
    hud.hidden=true;hud.classList.remove('finished');document.body.classList.remove('guided');
  }
  function begin(t,settings={}){
    stop();
    active={t,held:0,...settings};
    if(settings.path)active.route=checkpoints(settings.path,t.street);
    if(!t.race){document.body.classList.add('guided');document.body.dataset.lesson=t.key}
  }
  async function perform(task){
    if(busy)return;
    busy=go.disabled=true;clearInput();set('trip-message','Загружаем старт…');
    try{
      const ok=await task();
      if(ok!==false)close();
      else if(!dialog.open){busy=false;open();set('trip-message','Не удалось открыть старт. Попробуй ещё раз.')}
      else set('trip-message','Не удалось открыть старт. Попробуй ещё раз.');
    }catch(error){
      console.error(error);if(!dialog.open){busy=false;open()}set('trip-message','Не удалось открыть старт. Попробуй ещё раз.');
    }finally{busy=go.disabled=false}
  }
  go.onclick=()=>perform(()=>launch(choice));
  $('trip-close').onclick=()=>{if(!busy)close()};
  $('trip-garage').onclick=()=>perform(garage);
  $('trip-free').onclick=()=>perform(free);
  $('trip-copy').onclick=async()=>{
    const url=partnerLink();
    try{
      await navigator.clipboard.writeText(url);
      set('trip-link-note','Ссылка скопирована. На локальном сервере открой её во втором окне.');
    }catch{set('trip-link-note',url)}
  };
  dialog.oncancel=e=>{e.preventDefault();if(!busy)close()};
  dialog.addEventListener('keydown',e=>{
    if(busy||e.repeat)return;
    if(e.code==='KeyJ'){e.preventDefault();e.stopPropagation();close();return}
    if(!['ArrowDown','ArrowUp'].includes(e.code))return;
    e.preventDefault();
    const current=list.querySelector('[aria-pressed=true]'),row=e.code==='ArrowUp'?current?.previousElementSibling:current?.nextElementSibling;
    if(row){row.click();showRow(row);go.focus({preventScroll:true})}
  });
  $('trip-from-map').onclick=()=>{
    $('trail-panel').close();
    if(active)open(active.t.key);
    else if($('place').value==='north')open('small','free');
    else open(progress('forest',done).next?.key||'ridge','forest');
  };
  $('trip-access').onclick=$('daily-open').onclick=hud.onclick=()=>open();
  window.addEventListener('storage',e=>{
    if(e.key!=='parking.journeys.1')return;
    summary();
    if(dialog.open&&!busy)select(section,choice?.key);
  });
  summary();
  function present(title,tip,ratio,turn=0,symbol='↑'){
    hud.hidden=false;
    set('trip-status',title);set('trip-tip',tip);set('trip-turn',symbol);
    $('trip-turn').style.transform='rotate('+turn.toFixed(3)+'rad)';
    $('trip-fill').style.transform='scaleX('+Math.min(1,Math.max(0,ratio)).toFixed(3)+')';
  }
  function record(key,seconds){
    log.record(key,seconds);summary();
  }
  function complete(key,seconds){
    record(key,seconds);
    if(active?.t.key!==key||arrived)return;
    const next=followUp(key,done);
    arrived={key,next};hud.classList.add('finished');
    if(active.bay)marker.clear();
    celebrate(active.t,seconds,next);
    present(active.t.title+' · готово',next?'Дальше · '+next.title+' →':'Карта миссий →',1,0,'✓');
  }
  function raceResult({id,elapsed,clean,ranked}){
    const bonus=id==='ferrum'&&elapsed<=deadlineSeconds&&!done.standup?'standup':
      id==='benois'&&clean&&!done.deploy?'deploy':null;
    record(id,elapsed);
    if(id==='ferrum'&&elapsed<=deadlineSeconds)record('standup',elapsed);
    if(id==='benois'&&clean)record('deploy',elapsed);
    const challenge=active?.t.key,same=active?.t.race===id;
    let message='';
    if(same&&(challenge==='standup'||challenge==='deploy')){
      message=challenge==='standup'?(elapsed<=deadlineSeconds?'Задача выполнена · успел за 35 секунд':'До цели осталось снять '+sprintGap(elapsed)):
        clean?'Оба круга без контактов':'Для задания нужны два круга без контактов и возврата';
    }else if(!ranked)message=(bonus?'Также выполнено «'+trip[bonus].title+'»':'Маршрут пройден')+' · '+resultLine(id);
    if(same&&(challenge==='standup'||challenge==='deploy'))message+=' · '+resultLine(id);
    const next=followUp(same?challenge:id,done);
    return {message,next,extra:otherGoal(id,done,challenge,next?.key,ranked)};
  }
  // Parking is counted in simulation steps, independent of display FPS.
  function move(p,dt){
    if(!active||active.t.race||arrived||!state.driving||dt>.35)return;
    const {t,route,bay}=active;
    sessionTime+=dt;
    if(route&&route.update(p)){complete(t.key,sessionTime);return}
    if(t.key==='brick'&&p.speed*3.6>=limitKmh&&state.participant===1)complete(t.key,sessionTime);
    if(bay){
      active.held=parked(p,carDescriptions[state.participant],bay)?active.held+dt:0;
      if(active.held>=holdSeconds-1e-8)complete(t.key,sessionTime);
    }
  }
  // A social outing is measured from the first movement of this driver.
  // Never score local predictions, corrections, duplicate snapshots or peers.
  function snapshot(frame){
    if(!active?.t.convoy||arrived||frame.time<=(active.stamp??-Infinity))return;
    const dt=(frame.time-(active.stamp??frame.time))*.001;
    active.stamp=frame.time;
    if(!active.rolling&&Math.abs(frame.state.speed)<.25)return;
    active.rolling=true;
    move(frame.state,dt);
  }
  function offline(){
    if(active?.t.convoy)active.t={...active.t,convoy:false};
  }
  function report({id,elapsed}){
    complete(id,elapsed||sessionTime);
  }
  function ride(now,p,f){
    if(!active||active.t.race||arrived||now<nextUpdate||dialog.open)return;
    nextUpdate=now+70;
    const {t,bay,route}=active;
    if(!state.driving){present(t.title,touch.matches?'Нажми «За руль»':'Вернись за руль · E',0,0,'Ⅱ');return}
    if(f?.waiting){present(t.title,t.convoy?'Подключаемся к парковке…':'Подключаемся к экипажу…',0,0,'…');return}
    const speed=Math.abs(p.speed);
    if(t.pair){
      const {aim,mates,peat}=f,available=mates.find(q=>q.assist);
      let tip='Езжай до ямы, в торфе отпусти газ';
      if(!f.connected)tip='Нужен онлайн · открой карту и подключись';
      else if(!mates.length)tip='Нажми здесь и скопируй ссылку для напарника';
      else if(p.rope?.peer)tip=peat?'Отпусти тормоз и дай напарнику вытянуть тебя':touch.matches?'Удерживай «Тормоз» и «Тянуть»':'Удерживай Пробел + L';
      else if(p.assist)tip='Запрос отправлен · отпусти педали';
      else if(peat)tip=touch.matches?'Отпусти газ и нажми «Позвать»':'Отпусти газ и нажми «Позвать» · T';
      else if(available)tip=aim?.peer?(touch.matches?'Нажми «Зацепить»':'Зацепи машину напарника · F'):(touch.matches?'Кнопкой «Цель» выбери напарника':'Выбери напарника · Q или карта G');
      else if(mates.some(q=>q.z<901&&Math.abs(q.x-512)<4)||p.z>905)tip='Останься у старта. Жди сигнала от напарника';
      present(t.title,tip,p.rope?.peer?.8:p.assist||available?.5:mates.length?.25:0,0,'↔');
      return;
    }
    if(t.key==='brick'){
      const km=Math.max(0,Math.floor(p.speed*3.6));
      present('Жукова · '+km+' / '+limitKmh+' км/ч',touch.matches?'Держи джойстик вверх':'Держи газ по прямой · W',km/limitKmh);return;
    }
    if(bay){
      marker.preview(bay,p);
      const {metres,turn}=bearing(p,bay);
      const left=Math.hypot(p.x-bay.x,p.z-bay.z);
      const ready=active.held>0,remaining=Math.max(0,holdSeconds-active.held);
      const hint=ready?'Не двигайся ещё '+(Math.ceil(remaining*10)/10).toFixed(1).replace('.',',')+' с':
        parkingTips[parkingCue(p,carDescriptions[state.participant],bay)][touch.matches?1:0];
      present('Парковка · '+(left<2?Math.round(left*100)+' см':metres+' м'),hint,ready?active.held/holdSeconds:0,ready?0:turn,ready?'P':'↑');return;
    }
    if(route){
      const {metres,turn,missed,direction,until,left}=route.advice(p);
      const nextBend=until>(t.street?10:4)?'Через '+until+' м '+direction:'Поворот '+direction;
      let hint=missed?'Вернись к отметке · '+metres+' м':
        route.index===route.count-1?(t.place==='north'?'К старту · ':'Финиш · ')+metres+' м':
        direction?nextBend:'До отметки '+metres+' м · осталось '+quantity(left);
      if(f&&speed<.35&&p.rearSpin>.48)hint=p.lowRange?(touch.matches?'Нажми «Зацепить», затем «Тянуть»':'Подтянись к дереву · F, затем L'):(touch.matches?'Остановись и выбери 4L на приборной панели':'Остановись и включи 4L · H');
      let title=t.title+' · '+route.index+' / '+route.count;
      if(t.convoy){
        let near=Infinity;
        for(const other of f.others)if(f.members.has(other.id))near=Math.min(near,Math.hypot(p.x-other.x,p.z-other.z));
        title='Колонна · '+route.index+' / '+route.count+(Number.isFinite(near)?' · до своих '+Math.round(near)+' м':' · ты один');
        if(!active.rolling&&route.index===0&&speed<.2)hint=Number.isFinite(near)?
          'Выезжайте по очереди · сначала налево':'Нажми здесь и скопируй ссылку для напарника';
      }
      present(title,hint,route.index/route.count,turn);return;
    }
    if(!f)return;
    const {target,section,gate,total,aim}=f;
    if(!target){present(t.title,'Вернись на старт через «Маршруты»',0,0,'↻');return}
    const {metres,turn}=bearing(p,target);
    let hint=section==='ford'?'По отмели между флагами':section==='timber'?'Подтолкни бревно на малом газу':'Проедь между флагами';
    if(f.between)hint='По оранжевой линии · '+f.between;
    else if(f.changing)hint='Погода меняется · подожди у старта';
    else if(p.rope?.body)hint=touch.matches?'Держи «Тормоз» и «Тянуть»':'Тормоз + тяга · Пробел и L';
    else if(p.rope)hint=touch.matches?'Удерживай «Тянуть» и дай газ':'Тяни на L с газом · F снять трос';
    else if(section==='ford'&&f.warning)hint=f.warning;
    else if(f.peat&&speed<.6)hint=aim?.id==='p:1'?(touch.matches?'Якорь впереди · нажми «Зацепить»':'Якорь впереди · зацепись на F'):(touch.matches?'Нажимай «Цель» до «Якорь · впереди»':'Выбери передний якорь · Q');
    else if(Math.abs(turn)>2&&metres>2)hint='Ворота позади · сдай назад и зайди снова';
    else if(p.rearSpin>.52&&speed<.3&&!p.lowRange)hint=touch.matches?'На остановке выбери 4L':'Остановись и включи 4L · H';
    else if(!gate&&speed<.2)hint=(touch.matches?'Джойстик вверх':'Дай газ · W')+(section==='ford'?' · между флагами':' · прямо между флагами');
    present(t.title+' · '+gate+' / '+total+(f.between?'':' · '+metres+' м'),hint,gate/total,turn);
  }
  return {open,close,start,begin,stop,move,ride,report,raceResult,summary,snapshot,offline,
    get convoy(){return !!active?.t.convoy},
    get paused(){return dialog.open||finish.open},get key(){return active?.t.key},get busy(){return busy},
    get touring(){return active?.t.tour!=null},
    get mapTitle(){const r=active?.route;return r?active.t.title+' · '+(arrived?'финиш':r.index+' / '+r.count):''},
    map(ctx,X,Z,overview,reach){if(!active)sites.map(ctx,X,Z,overview);
      if(!arrived)active?.route?.draw(ctx,X,Z,overview,reach)}
  };
}
