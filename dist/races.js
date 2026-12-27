import {careerBoard} from './career.js?v=tasks1';
import {dailyBoard,previewTasks,raceAwards} from './daily.js?v=garage2';
import {challenge,ghostCar} from './ghost.js?v=slide3';
import {timeAttack} from './net/time-attack.js?v=slide3';
import {RULES,timeText,gapText} from './net/trial.js?v=slide3';
import {standings} from './standings.js?v=slide3';
import {courses,advancePacer,crosses,progress,previewInput,clockText,wrap} from './courses.js?v=poly1';
import {raceLights} from './race-lights.js';
import {carDescriptions} from './vehicles.js?v=drive1';

const $=id=>document.getElementById(id);
function routeMap(t){
  const line=t.points;
  const xs=line.map(p=>p.x),zs=line.map(p=>p.z);
  const midX=(Math.max(...xs)+Math.min(...xs))/2,midZ=(Math.max(...zs)+Math.min(...zs))/2;
  const k=Math.min(246/(Math.max(...xs)-Math.min(...xs)),90/(Math.max(...zs)-Math.min(...zs)));
  const xy=p=>[(136+(p.x-midX)*k).toFixed(1),(56+(p.z-midZ)*k).toFixed(1)];
  const dots=[line[0],line.at(-1)].map(p=>{
    const [x,y]=xy(p);return '<circle cx="'+x+'" cy="'+y+'" r="5"/>';
  }).join('');
  return '<svg viewBox="0 0 272 112" aria-hidden="true"><path d="M'+line.map(p=>xy(p).join(' ')).join(' L')+'"/>'+dots+'</svg>';
}

export function createRaces({scene,camera,cars,state,enter,leave,place,clearInput,contact,club,selectParticipant,startDriveTask,trialTrack,trialInput,renderTrial,renderPeers,guide}){
  let r=null,selected=0,mode='',lights,held=false;
  const dialog=$('race-dialog'),hud=$('race-hud'),actions=$('race-actions'),content=$('race-content');
  const recordKey=t=>'parking.race.v'+RULES+'.'+t.id+'.'+carDescriptions[state.participant].profile;
  function best(t){
    try{return Number(localStorage.getItem(recordKey(t)))||Infinity;}
    catch{return Infinity;}
  }
  function show(page,tag,heading,body,buttons){
    clearInput();held=false;mode=page;
    dialog.classList.toggle('daily',page==='daily');
    $('race-tag').textContent=tag;
    $('race-heading').textContent=heading;
    content.innerHTML=body;
    actions.replaceChildren();
    for(const [label,action] of buttons){
      const b=document.createElement('button');
      b.textContent=label;b.onclick=action;actions.append(b);
    }
    if(!dialog.open)dialog.showModal();
    actions.firstChild.focus({preventScroll:true});
  }
  function menu(){
    if(r || state.photo || state.driving)return;
    const model=state.participant,name=carDescriptions[model].name;
    const cards=courses.map((t,i)=>{
      const time=best(t);
      return '<button class="race-card" style="--track:'+t.color+'" aria-pressed="'+(i===selected)+'"><small>0'+(i+1)+'  /  '+
        (t.closed?'2 круга':t.id==='garden'?'1 круг':'Спринт')+' · '+Math.round(t.total)+' м</small>'+routeMap(t)+'<strong>'+t.title+
        '</strong><span>'+(club.id?'Загрузка времён…':'Дуэль · '+(isFinite(time)?clockText(time):'нет заездов'))+'</span></button>';
    }).join('');
    show('menu','Полюстрово   /   '+name,'Ночные гонки',
      '<div class="race-courses">'+cards+'</div><p id="race-description"></p><p>Проходи ворота по порядку. Shift с газом включает нитро. X — '+(carDescriptions[model].motorcycle?'задний тормоз. ':'ручник для заноса. ')+
      (club.id?'В зачёте на время R начинает новую попытку, Esc завершает заезд. В дуэли с ботом рекорды локальные.':
        'В дуэли R вернёт на трассу, Esc откроет паузу.')+'</p>',
      [...(club.id?[['На время',ranked],['Таблица лидеров',board]]:club.enabled?[['Войти в онлайн',()=>{close();club.signIn(menu);}]]:[]),
        [club.id?'Дуэль':club.enabled?'С ботом':'На старт',()=>start(false)],['Показать трассу',()=>start(true)],
        ...(club.id?[['К Неве · прогулка',()=>{close();startDriveTask('neva');}]]:[])]);
    function choose(i){
      selected=i;
      content.querySelectorAll('button').forEach((el,j)=>el.setAttribute('aria-pressed',String(i===j)));
      $('race-description').textContent=courses[i].description+' · Контрольных точек — '+courses[i].gates.length;
    }
    content.querySelectorAll('button').forEach((el,i)=>el.onclick=()=>choose(i));
    choose(selected);
    if(club.id)content.querySelectorAll('.race-card span').forEach(async(el,i)=>{
      try{
        const {rows}=await club.scores(courses[i].id);
        const best=rows.find(row=>row.model===model&&row.mine);
        const leader=rows.find(row=>row.model===model);
        el.textContent=best?'Мой рекорд · '+timeText(best.ticks):
          leader?'Лидер на этой модели · '+timeText(leader.ticks):'На этой модели ещё нет финишей';
      }catch{el.textContent='Результаты недоступны';}
    });
  }
  function close(){
    mode='';dialog.close();clearInput();$('world').focus({preventScroll:true});
  }
  function career(){
    show('daily','Авточатик   /   Профиль водителя','Титулы и достижения','',
      [['Задания',daily],['К гонкам',menu],['В гараж',close]]);
    careerBoard({club,content,reverse:()=>{close();startDriveTask('reverse');}});
  }
  function daily(){
    if(state.photo||state.driving&&!r)return;
    if(!club.id){
      if($('daily-open').hidden)return;
      show('daily','Авточатик   /   Офисная жизнь','Задания','',[
        ['Войти в онлайн',()=>{close();if(club.enabled)club.signIn(daily);else location.href='./?online=1';}],
        ['В гараж',close]]);
      previewTasks(content);
      return;
    }
    if(r)exit();
    let refresh;
    show('daily','Авточатик   /   Офисная жизнь','Задания','',
      [['Титулы',career],['В гараж',close],['Обновить',()=>refresh()],['К гонкам',menu]]);
    refresh=dailyBoard({club,content,start:key=>{
      if(key==='brick'||key==='parking'||key==='rescue'){
        close();startDriveTask(key);return;
      }
      selected=courses.findIndex(t=>t.id===(key==='standup'?'ferrum':'benois'));
      ranked();
    },ghost:(row,data)=>{
      selected=courses.findIndex(t=>t.id===row.course);
      raceGhost(row,data);
    }});
  }
  function raceGhost(row,data){
    if(mode!=='board'&&mode!=='daily')return;
    const target=challenge(row,data);
    if(row.model!==state.participant)selectParticipant(row.model);
    start(false,true,target);
  }
  function board(){
    if(r)exit();
    let model=state.participant,refresh;
    show('board','Авточатик   /   Заезды на время','Таблица лидеров','',
      [['Старт · '+carDescriptions[model].name,()=>{
        if(model!==state.participant)selectParticipant(model);
        ranked();
      }],['Обновить',()=>refresh()],['К гонкам',menu]]);
    refresh=standings({content,selected,change:i=>selected=i,fetchRows:club.scores,fetchGhost:club.ghost,
      raceGhost,
      chooseModel:i=>{
        model=i??state.participant;
        actions.firstChild.textContent='Старт · '+carDescriptions[model].name;
      }});
  }
  function ranked(){
    start(false,true,r?.target);
  }
  function standingsLive(rows,done){
    if(!r?.group)return;
    const g=r.group;
    g.rows=rows;g.names=new Map(rows.map(p=>[p.id,p.name]));
    const out=g.final??$('heat-ranks');
    const lines=rows.map((p,i)=>[(i+1)+'  '+p.name,p.out?'Сход':p.finish?timeText(p.finish):Math.round(p.distance)+' м']);
    const key=JSON.stringify([lines,done]);
    if(out.dataset.key===key&&out.dataset.self===String(g.id))return;
    out.dataset.key=key;out.dataset.self=String(g.id);
    out.replaceChildren();
    if(g.final){
      const heading=document.createElement('strong');
      heading.textContent=done?'Итоги заезда':'На финише';
      out.append(heading);
    }
    for(const [i,[name,result]] of lines.entries()){
      const line=document.createElement('div'),time=document.createElement('b');
      line.classList.toggle('mine',rows[i].id===g.id);
      time.textContent=result;
      line.append(name,time);out.append(line);
    }
  }
  function cleanHeat(){
    if(!r?.group)return;
    renderPeers([]);
    $('heat-ranks').hidden=true;
  }
  function wrapUp(id,elapsed,clean,ranked=false){
    const {message,next,extra}=guide.raceResult({id,elapsed,clean,ranked});
    if(message){
      const recap=document.createElement('p');recap.className='trip-recap';
      recap.textContent=message;
      if(extra){
        const goal=document.createElement('button');
        goal.type='button';goal.dataset.tripChallenge=extra.key;
        goal.textContent='Ещё цель · '+extra.label+' →';
        goal.setAttribute('aria-label',goal.textContent+' · '+extra.title);
        goal.onclick=()=>{exit();guide.open(extra.key)};
        recap.append(goal);
      }
      content.append(recap);
    }
    if(!next&&!ranked)return;
    const button=document.createElement('button');
    button.dataset.tripNext=next?.key||'';
    button.textContent=next?'Следующая миссия →':'Карта миссий';
    button.title=next?.title||'';
    button.onclick=()=>{exit();next?guide.start(next):guide.open(id)};
    if(next&&!ranked){actions.prepend(button);button.focus({preventScroll:true})}
    else actions.append(button);
  }
  function trialResult(result){
    const tag=r.track.title+'   /   '+carDescriptions[state.participant].name;
    const {improved,ticks,best,rank,modelRank,gap}=result;
    const title=improved?(rank===1?'Рекорд трассы!':'Личный рекорд!'):'Финиш';
    const target=r.target;
    show('result',tag,title,
      '<div class="race-results"><span>Заезд<b>'+timeText(ticks)+'</b></span><span>Личный рекорд<b>'+timeText(best)+
      '</b></span><span>По модели<b>№ '+modelRank+'</b></span></div><p>Твой лучший результат на этой машине занимает '+
      rank+'-е место в общем зачёте. '+(gap?'До лидера '+gapText(best,best-gap).slice(1)+' с.':'Ты на первом месте.')+'</p>',
      [[target?'Реванш':'Ещё заезд',ranked],['Таблица лидеров',board],['Задания',daily],['В гараж',exit]]);
    if(r.group){
      cleanHeat();
      const final=r.group.final=document.createElement('section');
      final.className='heat-final';
      content.prepend(final);
      if(r.group.rows)standingsLive(r.group.rows,false);
      actions.firstChild.textContent='Соло на время';
    }
    raceAwards(content,result,r.track.id);
    wrapUp(r.track.id,ticks/120,result.clean===true,true);
    if(target){
      const recap=document.createElement('p');
      recap.className='ghost-recap';
      const difference=gapText(ticks,target.ticks).slice(1);
      const verdict=ticks===target.ticks?'Точное совпадение!':ticks<target.ticks?
        'Быстрее на '+difference+' с!':'До победы не хватило '+difference+' с.';
      recap.textContent='Призрак · '+target.name+' · '+timeText(target.ticks)+' — '+verdict;
      content.querySelector('p').before(recap);
    }
  }
  function trialAbort(code){
    cleanHeat();
    if(code===4003)club.denied();
    const reason=code===4014?'Не удалось собрать двух водителей. Вернитесь на парковку и попробуйте снова.':code===4003?'Пропуск истёк или отозван. Войди по новой ссылке.':
      code===4009?'За этим пропуском уже закреплён заезд в другом окне.':
      code===4008?'Вышло время попытки или слишком надолго прервалась связь.':
      code===0?'Попытка прервана. В зачёт идут только полные заезды.':
      'Сервер не подтвердил финиш. Проверь соединение и таблицу.';
    show('result',r.track.title,'Заезд завершён','<p>'+reason+'</p>',
      [...(club.id?[['Заново',ranked],['Таблица лидеров',board]]:[]),['В гараж',exit]]);
  }
  function start(preview,timed=false,target=null,group=null){
    cleanHeat();
    r?.trial?.stop();
    r?.ghost?.dispose();
    close();
    if(!r)enter();
    const track=courses[selected],foe=state.participant===5?0:5;
    r={group,track,preview,foe,clean:true,time:0,d:0,index:0,count:3,rival:0,rivalSpeed:0,rivalTime:0,nitro:2.5,boost:0};
    document.body.classList.add('racing');
    hud.hidden=false;
    $('race-split').hidden=true;
    const goal=$('ghost-target');
    goal.hidden=!target;
    hud.classList.toggle('challenging',!!target);
    if(target){
      r.target=target;
      r.ghost=ghostCar(scene,camera,cars[target.model],target);
      goal.querySelector('span').textContent='Призрак';
      goal.querySelector('b').textContent=target.name;
      goal.querySelector('time').textContent=timeText(target.ticks);
    }
    $('race-back').hidden=preview||!!group;
    $('heat-ranks').hidden=!group;
    if(group){$('heat-ranks').textContent='Собираем участников…';delete $('heat-ranks').dataset.key;}
    $('race-back').textContent=timed?'↺ Заново':'↺ На трассу';
    $('race-back').title=timed?'Начать заново · R':'К последней отметке · R';
    const pauseButton=$('race-pause');
    pauseButton.textContent=timed?'×':'Ⅱ';
    pauseButton.title=timed?'Прервать заезд · Esc':'Пауза · Esc';
    pauseButton.setAttribute('aria-label',timed?'Прервать заезд':'Пауза');
    $('race-boost').hidden=preview;
    hud.style.setProperty('--accent',track.color);
    dialog.style.setProperty('--accent',track.color);
    lights??=raceLights(scene);
    lights.hide();
    if(timed){
      cars.forEach((car,i)=>{car.group.visible=i===state.participant;contact(i);});
      r.trial=timeAttack({driver:club.id,model:state.participant,course:track.id,
        track:trialTrack(),target,group,onHeat:standingsLive,finish:trialResult,fail:trialAbort});
      r.count=Infinity;
    }
    place(track.at(0,-1.3));
    update(0);
  }
  function exit(){
    cleanHeat();
    close();
    r.trial?.stop();
    r.ghost?.dispose();
    cars[r.foe].group.visible=true;
    r=null;guide.stop();
    lights.hide();hud.hidden=true;
    document.body.classList.remove('racing');
    leave();
  }
  function pause(){
    if(!r || mode)return;
    if(r.trial){
      if(!r.pending){r.trial.stop();trialAbort(0);}
      return;
    }
    show('pause',r.track.title+'   /   '+clockText(r.time),'Пауза',
      '<p>Ворота '+(r.index+1)+' из '+r.track.gates.length+' · '+carDescriptions[state.participant].name+'</p>',
      [['Продолжить',close],['Заново',()=>start(r.preview)],['Выйти из гонки',exit],['Маршруты',()=>{exit();guide.open()}]]);
  }
  function recover(){
    if(!r||mode||r.preview||r.pending||r.group)return;
    if(r.trial)return ranked();
    if(r.count>0)return;
    const d=r.index?r.track.gates[r.index-1].d:0;
    place(r.track.at(d));
    held=false;r.boost=0;r.clean=false;
    r.d=d;
    clearInput();
  }
  function finish(){
    const t=r.track,old=best(t),win=!r.rivalTime;
    const record=!r.preview&&r.time<old;
    let saved=false;
    if(record)try{localStorage.setItem(recordKey(t),String(r.time));saved=true;}catch{}
    const recordTime=best(t);
    const opponent=carDescriptions[r.foe].name;
    const text=r.preview?'Показ трассы завершён. Время показа не идёт в зачёт.':
      (win?'Ты опередил '+opponent+' на '+Math.round(t.total-r.rival)+' м.':opponent+' финишировал раньше на '+(r.time-r.rivalTime).toFixed(2)+' с.')+
      (saved?' Новый личный рекорд!':record?' В этом браузере рекорд не сохранился.':'');
    show('result',t.title+'   /   '+carDescriptions[state.participant].name,
      r.preview?'Финиш':win?'Победа!':'Второе место',
      '<div class="race-results"><span>Время<b>'+clockText(r.time)+'</b></span><span>Дистанция<b>'+
      Math.round(t.total)+' м</b></span><span>Рекорд<b>'+(isFinite(recordTime)?clockText(recordTime):'—')+'</b></span></div><p>'+text+'</p>',
      [[r.preview?'За руль':'Повторить',()=>start(false)],['Карта миссий',()=>{exit();guide.open(t.id)}],['В гараж',exit]]);
    if(!r.preview)wrapUp(t.id,r.time,r.clean);
  }
  function dismiss(){
    if(mode==='result')exit();
    else close();
  }
  function update(dt){
    if(!r||mode)return;
    const {track}=r;
    const player=cars[state.participant].group;
    const rival=cars[r.foe];
    const g=track.gates[r.index];
    const yaw=player.rotation.y;
    if(!r.trial){
      const p=track.at(r.rival,.75+.55*Math.max(0,1-r.rival/18));
      rival.group.position.set(p.x,.105,p.z);
      rival.group.rotation.y=p.yaw;
      // Keep the non-contact car out of the chase camera when being overtaken.
      const dx=p.x-player.position.x,dz=p.z-player.position.z;
      const ahead=dx*Math.sin(yaw)+dz*Math.cos(yaw);
      const across=dx*Math.cos(yaw)-dz*Math.sin(yaw);
      rival.group.visible=!(Math.abs(across)<2.06 && ahead<4.2 && ahead>-9);
      for(const w of rival.wheels){
        w.spin.rotation.x+=r.rivalSpeed*dt/w.radius;
        if(w.front)w.pivot.rotation.y=wrap(track.at(r.rival+2.4).yaw-p.yaw);
      }
      contact(r.foe);
    }
    lights.update(r,player,rival.group);
    const dist=Math.hypot(g.x-player.position.x,g.z-player.position.z);
    const bearing=wrap(Math.atan2(g.x-player.position.x,g.z-player.position.z)-yaw);
    const behind=Math.abs(bearing)>Math.PI*.65;
    const turn=wrap(track.at(Math.min(track.total,r.d+18)).yaw-yaw);
    const arrow=behind?-bearing:Math.abs(turn)>.32?-turn:-bearing;
    $('race-arrow').style.transform='rotate('+arrow+'rad)';
    $('race-arrow').textContent='↑';
    $('race-distance').textContent=Math.round(dist)+' м';
    const slow=!r.preview&&state.speed>track.pace[Math.min(track.pace.length-1,Math.round(r.d+4))]+1.5 && Math.abs(turn)>.25;
    $('race-gate').textContent=behind?(r.trial?'Развернись':'Вернись · R'):slow?'Тормози':g.finish?'Финиш':(r.index+1)+' / '+track.gates.length;
    $('race-gate').classList.toggle('warn',behind||slow);
    hud.classList.toggle('boosting',r.boost>.25);
    $('race-boost').style.setProperty('--charge',r.nitro/2.5);
    $('race-stage').textContent=r.preview?'Показ трассы':track.id==='garden'?'Сад «Нева»':track.closed?'Круг '+(1+Math.floor(r.index/track.count))+' / 2':'Спринт';
    $('race-time').textContent=r.trial?timeText(r.ticks||0):clockText(r.time);
    $('race-place').textContent=r.group?.rows?(1+r.group.rows.findIndex(p=>p.id===r.group.id))+'/'+r.group.rows.length:r.trial?'TT':r.preview?'▶':r.d>=r.rival?'1/2':'2/2';
    $('race-count').textContent=r.count===Infinity?'…':r.count>0?Math.ceil(r.count):r.time<.72?'ГАЗ!':'';
    hud.querySelector('.race-line i').style.transform='scaleX('+r.d/track.total+')';
  }
  function tick(dt,frameTime){
    if(!r)return true;
    if(mode)return false;
    if(r.trial){
      const input=trialInput();
      input.nitro||=held;
      const frame=r.trial.frame(input,frameTime);
      if(!frame)return false;
      const {run,count,previous}=frame;
      if(run.ticks)renderTrial(frame.view,dt,frame.impact);
      if(r.group)renderPeers(frame.peers,dt,r.group.names,frame.view);
      r.count=count;r.ticks=run.ticks;r.time=run.ticks/120;
      r.boost=run.boost;r.nitro=run.nitro;r.index=run.splits.length;
      r.d=progress(r.track,r.index,run.state);
      if(r.ghost){
        r.ghostPose=r.ghost.update(frame.viewTicks,frame.view,dt);
        if(!r.ghostFinished&&run.ticks>=r.target.ticks){
          r.ghostFinished=true;
          $('ghost-target').querySelector('span').textContent='Финиш';
        }
      }
      const split=$('race-split'),last=run.splits.at(-1),ref=(r.target?.splits??previous)[r.index-1];
      split.hidden=!last||!ref||run.ticks-last>240||run.done;
      if(!split.hidden){
        split.textContent=gapText(last,ref)+(r.target?' с к призраку':' с к личному');
        split.classList.toggle('slower',last>ref);
      }
      if(run.done){
        r.pending=true;
        $('race-count').textContent='…';
        $('race-time').textContent=timeText(run.ticks);
      }else update(dt);
      return false;
    }
    if(r.count>0){r.count=Math.max(0,r.count-dt);update(0);return false;}
    r.time+=dt;
    advancePacer(r,dt);
    return true;
  }
  function steer(input,pos,yaw,dt){
    if(!r)return input;
    if(r.preview)return previewInput(r.track,r.d,pos,yaw,state.speed);
    const boost=(held||input.nitro) && input.forward>.3 && !input.brake && !input.handbrake && state.speed>6 && r.nitro>0;
    r.boost+=((boost?1:0)-r.boost)*(1-Math.exp(-dt*12));
    if(boost)r.nitro=Math.max(0,r.nitro-dt);
    // Arcade boost is limited to races and leaves the garage profiles intact.
    if(boost)state.speed+=2.8*dt;
    return input;
  }
  function moved(a,b){
    if(!r)return false;
    if(crosses(r.track.gates[r.index],a,b)){
      r.index++;
      r.nitro=Math.min(2.5,r.nitro+.14);
    }
    r.d=progress(r.track,r.index,b);
    if(r.index===r.track.gates.length){finish();return true;}
    return false;
  }
  function map(ctx,x,z,reach=100){
    if(!r)return;
    ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
    ctx.beginPath();
    for(let d=Math.floor(r.d);d<=Math.min(r.track.total,r.d+reach);d++){
      const p=r.track.samples[d];ctx.lineTo(x(p.x),z(p.z));
    }
    for(const [color,width] of [['#061229',9],[r.track.color,5]]){
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    if(r.trial){
      if(r.ghostPose&&r.ticks<r.target.ticks){
        const p=r.ghostPose;
        ctx.beginPath();ctx.arc(x(p.x),z(p.z),6,0,Math.PI*2);
        ctx.fillStyle='#57faff';ctx.fill();
        ctx.lineWidth=2;ctx.strokeStyle='#071527';ctx.stroke();
      }
      ctx.restore();return;
    }
    const p=cars[r.foe].group.position;
    ctx.fillStyle='#ff591b';ctx.beginPath();ctx.arc(x(p.x),z(p.z),6,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  const nitro=$('race-boost');
  nitro.onpointerdown=e=>{nitro.setPointerCapture(e.pointerId);held=true;};
  for(const name of ['pointerup','pointercancel','lostpointercapture'])nitro.addEventListener(name,()=>held=false);
  window.addEventListener('blur',()=>held=false);

  $('scores-open').onclick=board;
  $('race-close').onclick=dismiss;
  dialog.oncancel=e=>{e.preventDefault();dismiss();};
  $('race-pause').onclick=pause;
  $('race-back').onclick=recover;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  return {
    daily,menu,
    collision(){if(r)r.clean=false},
    practice(id){
      if(r)return false;
      const i=courses.findIndex(t=>t.id===id);
      if(i<0)return false;
      selected=i;start(false);return true;
    },
    shared(group){
      selected=courses.findIndex(t=>t.id===group.course);
      start(false,true,null,group);
    },
    get timed(){return !!r?.trial;},
    get boost(){return r?.boost||0;},get active(){return !!r;},get paused(){return !!mode;},get foe(){return r?.foe;},
    tick,steer,moved,update,map,
    key(e){
      if(mode)return true;

      if(e.code==='KeyG' && !r){guide.open();return true;}
      if(!r)return false;
      if(e.code==='Escape'){e.preventDefault();pause();return true;}
      if(e.code==='KeyR'){recover();return true;}
      return ['KeyE','KeyP','KeyV'].includes(e.code);
    }
  };
}
