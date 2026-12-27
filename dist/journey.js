import {asset} from './asset-path.js';
import {carDescriptions} from './vehicles.js?v=drive1';
import {clockText} from './courses.js?v=poly1';
import {tasks,parked,limitKmh,holdSeconds,deadlineSeconds} from './net/tasks.js';
import {trip,trips,chapters,chapterFor,forChapter,nextTrip,archive,journalKeys,sprintGap,otherGoal} from './route-book.js';
import {checkpoints,bearing,parkingCue} from './directions.js';

const $=id=>document.getElementById(id);
const element=(name,value)=>{
  const el=document.createElement(name);el.textContent=value;return el;
};
const set=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value};
const touch=matchMedia('(pointer:coarse)');
const touchTips={
  parking:['Потяни джойстик вверх. На тренировке газ ограничен до 7 км/ч.',
    'По подсказке «Тормози» зажми «Тормоз». Для заднего хода потяни джойстик вниз.'],
  ferrum:['После отсчёта потяни джойстик вверх. Следуй за стрелкой и светящимися воротами.',
    'Замедляйся перед поворотом. Если пропустил ворота, нажми «На трассу».'],
  peat:['Езжай до пробуксовки. Кнопкой «Цель» выбери «Якорь · впереди» и нажми «Зацепить».',
    'Отпусти тормоз. Удерживай «Тянуть» и подай газ джойстиком. За ямой нажми «Отцепить».'],
  timber:['Подтолкни бревно на малом газу. Для подтяжки выбери его кнопкой «Цель» и нажми «Зацепить».',
    'Удерживай «Тормоз» и «Тянуть». Затем нажми «Отцепить» и двигайся по флагам.'],
  rescue:['Водитель у первых флагов едет в яму, отпускает педали и нажимает «Позвать».',
    'Второй ждёт у старта. Нажми «Цель», выбери напарника и нажми «Зацепить». Держи «Тормоз» и «Тянуть».'],
  benois:['Следуй линии на мини-карте. На прямой можно использовать нитро вместе с газом.',
    'Соперник не мешает проезду. Оба круга нужны для финиша.'],
  neva:['Следи за воротами. Сбавляй скорость перед крутыми поворотами.',
    'Тормози перед дугой, разгоняйся на выходе. После ошибки нажми «На трассу».']
};
const tourTips=['Веди машину по жёлтой линии на карте. Стрелка показывает следующую отметку.',
  'При пробуксовке остановись и выбери 4L на приборной панели. На развилке открой карту.'];
const parkingTips={
  brake:['Тормози · Пробел','Тормози · зажми «Тормоз»'],
  align:['Выровняй по рамке или J → «Сначала»','Выровняй по рамке или нажми здесь → «Сначала»'],
  reverse:['Сдай назад · S','Сдай назад · джойстик вниз'],
  creep:['Чуть вперёд · W','Чуть вперёд · джойстик вверх'],
  drive:['Держи W · жди «Тормози»','Джойстик вверх · жди «Тормози»'],
  stay:['Остановись на 2 секунды','Остановись на 2 секунды']
};
const levels=['','Легко','Средне','Сложно'];
const quantity=m=>m>=1000?(m/1000).toFixed(2).replace('.',',')+' км':m+' м';

export function journey({state,club,online,clearInput,launch,garage,free,daily,marker,leaveConvoy}){
  const dialog=$('journey'),list=$('trip-list'),hud=$('trip-hud'),go=$('trip-go');
  const log=archive(()=>localStorage,()=>sessionStorage),done=log.completed;
  let active,choice,busy=false,nextUpdate=0,sessionTime=0,arrived;
  const count=()=>Object.keys(done).length;
  const upcoming=()=>nextTrip(done);
  const filters={all:'Все',left:'Осталось',done:'Пройдено'};
  const index=$('trip-index'),tabs=$('trip-tabs');
  let section='start',returnTo;
  const partnerLink=()=>{
    const url=new URL(location.pathname,location.origin);
    url.search=new URLSearchParams(choice?.convoy?{online:'1',guide:'garage',convoy:'1'}:
      {online:'1',place:'shapki',stop:'peat',car:'jimny',guide:'rescue'});
    return url.href;
  };
  function summary(){
    log.sync();
    set('trip-entry',count()?'Пройдено '+count()+' из '+trips.length:'С чего начать');
    set('trip-done',count()+' / '+trips.length);
    set('trip-store',log.scope==='page'?'ДО ПЕРЕЗАГРУЗКИ':log.scope==='tab'?'ДО ЗАКРЫТИЯ ВКЛАДКИ':
      Object.hasOwn(filters,section)?'В ЭТОМ БРАУЗЕРЕ':'ПУТЕВОДИТЕЛЬ');
    index.style.setProperty('--progress',count()/trips.length);
    index.title='Пройдено '+count()+' из '+trips.length+'. '+(log.persistent?'Сохранено в этом браузере.':
      log.scope==='tab'?'До закрытия вкладки.':'При обновлении страницы прогресс сбросится.');
    for(const button of tabs.querySelectorAll('[data-filter]')){
      const key=button.dataset.filter,n=journalKeys(done,key).length;
      button.textContent=filters[key]+' · '+n;
      button.disabled=!n;
    }
  }
  const currentTrip=t=>active?.t.key===t.key&&!!active.t.convoy===!!t.convoy&&!arrived;
  function display(t){
    choice=t;
    for(const row of list.children)row.setAttribute('aria-pressed',String(row.dataset.trip===t.key));
    const old=done[t.key];
    const current=currentTrip(t);
    const type=t.convoy?'КОЛОННОЙ':t.pair?'ВДВОЁМ':t.race?'ГОНКА':t.tour!=null||t.street?'ПРОГУЛКА':t.place?'ИСПЫТАНИЕ 4×4':'УПРАЖНЕНИЕ';
    $('trip-picture').src=asset('routes/'+(t.convoy?'convoy':t.key)+'.jpg');
    const chart=$('trip-map');
    chart.hidden=!t.street&&t.key!=='garden';
    if(!chart.hidden)chart.href='./route-map.html#'+t.key;
    $('trip-thumb').src=asset('thumb/'+t.model+'.webp');
    set('trip-type',old?'✓ ПРОЙДЕНО':type);
    set('trip-name',t.title);
    set('trip-start',t.start);
    const facts=[t.minutes,t.metres&&quantity(t.metres),t.gates&&('Ворот · '+t.gates),old&&!t.pair&&'Лучшее '+clockText(old),levels[t.level]];
    $('trip-facts').replaceChildren(...facts.filter(Boolean).map(s=>element('span',s)));
    const gap=t.key==='standup'&&!old&&sprintGap(done.ferrum);
    set('trip-goal',gap?t.goal+' Улучши личный результат на '+gap+'.':t.goal);
    const tips=touch.matches?(touchTips[t.key]??(t.tour!=null?tourTips:t.tips)):t.tips;
    $('trip-steps').replaceChildren(...tips.map(tip=>element('li',tip)));
    set('trip-model',carDescriptions[t.model].name);
    $('trip-share').hidden=!t.pair&&!t.convoy;
    if(t.convoy){
      set('trip-copy','Скопировать маршрут напарнику');
      set('trip-link-note','Здесь ссылка работает во втором окне этого компьютера.');
    }else if(t.pair){
      set('trip-copy','Скопировать ссылку для напарника');
      set('trip-link-note',online||club.enabled?'Отправь ссылку второму водителю. На локальном сервере она работает только на этом компьютере.':'Старт откроет совместный режим. Понадобится второй водитель.');
    }
    const label=current?'Сначала':t.convoy||t.pair?'В онлайн':old?'Повторить':'На старт';
    set('trip-go',label);
    set('trip-message',current?'Закрой окно, чтобы продолжить':t.convoy?'Машину можно сменить в гараже':t.pair?'Два водителя в одной комнате':log.scope==='tab'?'Журнал в этой вкладке':log.scope==='page'?'Обновление сбросит прогресс':'Тренировка без клубных SP');
    textBox.scrollTop=0;detailPage();
  }
  // A phone can show the title and start button while the second tip
  // or partner link is still below the fold. Make that area discoverable.
  const textBox=$('trip-text'),read=$('trip-read');
  function detailPage(){
    if(!dialog.open)return;
    const max=textBox.scrollHeight-textBox.clientHeight;
    read.hidden=max<2;
    if(read.hidden)return;
    const more=textBox.scrollTop<max-1,pair=!$('trip-share').hidden;
    set('trip-read',more?pair?'Ссылка ↓':'Советы ↓':'К цели ↑');
    read.setAttribute('aria-label',more?pair?'Показать ссылку для напарника':'Показать подсказки':'К началу описания');
  }
  read.onclick=()=>{
    textBox.scrollTop=textBox.scrollTop+textBox.clientHeight<textBox.scrollHeight-1?textBox.scrollHeight:0;
    detailPage();
  };
  textBox.addEventListener('scroll',detailPage,{passive:true});
  const detailSize=new ResizeObserver(detailPage);
  for(const node of [textBox,$('trip-goal'),$('trip-steps'),$('trip-share')])detailSize.observe(node);
  function heading(key){
    section=key;
    const journal=Object.hasOwn(filters,key);
    for(const el of tabs.children){
      el.hidden=journal!==!!el.dataset.filter;
      el.setAttribute('aria-pressed',String(!el.hidden&&(el.dataset.chapter||el.dataset.filter)===key));
    }
    tabs.setAttribute('aria-label',journal?'Показывать поездки':'Раздел маршрутов');
    index.setAttribute('aria-pressed',String(journal));
    set('trip-switch',journal?'← К разделам':'Все поездки →');
    set('trip-title',journal?'Все поездки':'Маршруты');
    summary();
  }
  function select(key,pick){
    const journal=Object.hasOwn(filters,key);
    let ids=journal?journalKeys(done,key):chapters.find(c=>c[0]===key)[2];
    if(!ids.length){key='all';ids=journalKeys(done)}
    heading(key);
    catalog.scrollTop=0;nav.hidden=true;
    const choiceFor=k=>forChapter(k,journal&&active?.t.convoy&&!arrived&&k==='garage'?'pair':key,state.participant);
    const next=upcoming()?.key;
    list.replaceChildren(...ids.map((k,i)=>{
      const t=choiceFor(k),row=document.createElement('button');
      row.dataset.trip=k;
      const number=journal?trips.indexOf(trip[k])+1:i+1;
      const num=element('b',done[k]?'✓':String(number).padStart(2,'0'));
      if(done[k])num.classList.add('check');
      const info=document.createElement('span');
      const caption=currentTrip(t)?'В пути':done[k]?'Пройдено':t.convoy?'Колонной':t.pair?'Вдвоём':journal&&k===next?'Дальше':levels[t.level];
      info.append(element('strong',t.title),element('small',caption+' · '+t.minutes));
      row.append(num,info);
      row.onclick=()=>{if(!busy){display(t);reveal()}};
      return row;
    }));
    display(choiceFor(ids.includes(pick)?pick:ids.find(k=>!done[k])||ids[0]));
    reveal();
  }
  const catalog=list.parentElement,nav=$('trip-catalog-nav');
  function pageInfo(){
    if(!dialog.open)return;
    nav.hidden=list.scrollHeight<=catalog.clientHeight+1;
    if(nav.hidden)return;
    const frame=catalog.getBoundingClientRect(),rows=Array.from(list.children);
    const end=frame.top+catalog.clientHeight-nav.offsetHeight;
    const before=rows.filter(el=>el.getBoundingClientRect().top<frame.top-1);
    const after=rows.filter(el=>el.getBoundingClientRect().bottom>end+1);
    $('trip-prev').hidden=!before.length;$('trip-more').hidden=!after.length;
    set('trip-more','Ещё '+after.length+' ↓');
    set('trip-prev','↑ Выше '+before.length);
  }
  function showRow(row){
    if(!row)return;
    const top=row.getBoundingClientRect().top-catalog.getBoundingClientRect().top;
    const end=top+row.offsetHeight-catalog.clientHeight+nav.offsetHeight;
    if(top<0)catalog.scrollTop+=top;
    else if(end>0)catalog.scrollTop+=end;
  }
  function reveal(){
    pageInfo();showRow(list.querySelector('[aria-pressed=true]'));pageInfo();
  }
  function page(dir){
    // Anchor a page on the first clipped row. A fixed overlap can skip
    // a two-line title on short screens, even after paging back and forth.
    const top=catalog.getBoundingClientRect().top;
    const end=top+catalog.clientHeight-nav.offsetHeight;
    const rows=Array.from(list.children);
    const row=dir>0?rows.find(r=>r.getBoundingClientRect().bottom>end+1):
      rows.reverse().find(r=>r.getBoundingClientRect().top<top-1);
    if(row){
      const rect=row.getBoundingClientRect();
      catalog.scrollTop+=dir>0?rect.top-top:rect.bottom-end;
      pageInfo();
    }
  }
  $('trip-prev').onclick=()=>page(-1);$('trip-more').onclick=()=>page(1);
  catalog.addEventListener('scroll',pageInfo,{passive:true});
  // A rotation can change both row heights and the space left by the
  // detail card. Keep the active row above the sticky navigation.
  new ResizeObserver(()=>{if(dialog.open)reveal()}).observe(catalog);
  function open(preferred,tab){
    if(state.photo||busy)return;
    clearInput();summary();
    const id=preferred||(arrived?arrived.next?.key:active?.t.key)||upcoming()?.key||'parking';
    if(!dialog.open)dialog.showModal();
    select(tab||(!arrived&&active?.t.convoy&&id==='garage'?'pair':chapterFor(id)),id);
    go.focus({preventScroll:true});reveal();
  }
  function close(){
    if(!dialog.open)return;
    dialog.close();clearInput();$('world').focus({preventScroll:true});
  }
  function stop(){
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
      else set('trip-message','Не удалось открыть старт. Попробуй ещё раз.');
    }catch(error){
      console.error(error);set('trip-message','Не удалось открыть старт. Попробуй ещё раз.');
    }finally{busy=go.disabled=false}
  }
  $('trip-tabs').replaceChildren(...[...chapters,['club','Клуб']].map(([key,title])=>{
    const button=element('button',title);
    button.dataset.chapter=key;
    button.onclick=()=>{
      if(busy)return;
      if(key!=='club'){select(key);return}
      if(!club.id){
        clubPreview();return;
      }
      perform(async()=>{if(!await garage())return false;close();daily()});
    };
    return button;
  }));
  for(const key of Object.keys(filters)){
    const el=element('button',filters[key]);el.hidden=true;el.dataset.filter=key;
    el.onclick=()=>{if(!busy)select(key,choice?.key)};
    tabs.append(el);
  }
  index.onclick=()=>{
    if(busy)return;
    if(!Object.hasOwn(filters,section)){
      returnTo={section,key:choice?.key,task:list.querySelector('[aria-pressed=true]')?.dataset.task};
      select('all',!arrived&&active?.t.key||upcoming()?.key);
    }else if(returnTo?.section==='club'){
      clubPreview();
      list.querySelector('[data-task="'+returnTo.task+'"]')?.click();reveal();
    }else select(returnTo?.section||'start',returnTo?.key);
  };
  function clubPreview(){
    heading('club');
    catalog.scrollTop=0;nav.hidden=true;
    list.replaceChildren(...tasks.map(t=>{
      const row=document.createElement('button'),info=document.createElement('span');
      row.dataset.task=t.id;
      info.append(element('strong',t.title),element('small','+'+t.sp+' SP · '+(t.cooperative?'Вдвоём':'Клуб')));
      row.append(element('b','+'+t.sp),info);
      row.onclick=()=>{
        if(busy)return;
        const owner=t.id==='owner';
        display(owner?trip.ferrum:trip[t.id]);
        for(const el of list.children)el.setAttribute('aria-pressed',String(el===row));
        set('trip-type','КЛУБ · +'+t.sp+' SP');
        set('trip-name',t.title);
        set('trip-goal',t.detail.replace(/[.]?$/,'.'));
        if(owner){
          $('trip-steps').replaceChildren(element('li','Нужен клубный пропуск и запись владельца. Он должен финишировать под своим ником на своей машине.'),
            element('li','В клубных заданиях выбери запись и нажми «Вызвать». Пока можно потренироваться на спринте.'));
        }
        set('trip-message',club.enabled?'Для SP войди по ссылке клуба':'На этом сервере доступна тренировка без SP');
        set('trip-go',owner?'К спринту':'Тренировка');detailPage();reveal();
      };
      return row;
    }));
    list.firstElementChild.click();reveal();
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
    if(row){row.click();reveal();go.focus({preventScroll:true})}
  });
  $('trip-from-map').onclick=()=>{$('trail-panel').close();open(active?.t.key||'ridge','forest')};
  $('trip-access').onclick=$('daily-open').onclick=hud.onclick=()=>open();
  window.addEventListener('storage',e=>{
    if(e.key!=='parking.journeys.1')return;
    summary();
    if(dialog.open&&!busy&&section!=='club')select(section,choice?.key);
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
    const next=upcoming();
    arrived={key,next};hud.classList.add('finished');
    if(active.bay)marker.clear();
    present(active.t.title+' · готово',next?'Дальше · '+next.title+' →':'Все маршруты пройдены · Выбрать ещё',1,0,'✓');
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
    }else if(!ranked)message=(bonus?'Также выполнено «'+trip[bonus].title+'»':'Маршрут пройден')+' · '+count()+' из '+trips.length;
    const next=upcoming();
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
  return {open,close,begin,stop,move,ride,report,raceResult,summary,snapshot,offline,
    get convoy(){return !!active?.t.convoy},
    get paused(){return dialog.open},get key(){return active?.t.key},get busy(){return busy},
    get touring(){return active?.t.tour!=null},
    get mapTitle(){const r=active?.route;return r?active.t.title+' · '+(arrived?'финиш':r.index+' / '+r.count):''},
    map(ctx,X,Z,overview,reach){if(!arrived)active?.route?.draw(ctx,X,Z,overview,reach)}
  };
}
