import {targets,attach,fairlead} from './recovery.js';
import {species} from './grove.js';
const $=id=>document.getElementById(id);
const label=(el,text)=>{if(el.textContent!==text)el.textContent=text;};
export function winchControls(ground,view,notify){
  const next=$('winch-next'),toggle=$('winch-toggle'),reel=$('winch-reel'),assist=$('winch-assist');
  const force=$('winch-force'),hint=$('winch-hint'),touch=matchMedia('(pointer:coarse)');
  const box=$('recovery'),open=$('winch-open'),panel=$('winch-panel');
  let slow=true,manual=false;
  let chosen=null,aim=null,pulling=false,until=0,hadRope=false;
  function reset(){
    chosen=aim=null;pulling=hadRope=manual=false;slow=true;until=0;box.hidden=true;
  }
  function options(){
    const {self,peers}=view;
    const list=targets(ground,self,peers);
    aim=list.find(t=>t.id===chosen)??list[0]??null;
    if(aim?.id!==chosen)chosen=null;
    return list;
  }
  function cycle(){
    if(view.self.rope)return;
    manual=true;
    const list=options();
    if(!list.length){notify('Нет опоры в пределах 26 м');return;}
    aim=list[(list.indexOf(aim)+1)%list.length];chosen=aim.id;
    update(0);
  }
  function hook(){
    const {self,net}=view;
    if(net&&!net.ready){notify('Дождись подключения к Шапкам');return;}
    if(self.rope){
      if(net)net.send(JSON.stringify({trail:'detach'}));
      else self.rope=null;
      chosen=aim=null;until=0;pulling=false;return;
    }
    if(Math.abs(self.speed)>=2){notify('Сбавь скорость до 7 км/ч для зацепа');return;}
    options();
    if(!aim){notify('Подъедь ближе или развернись к опоре');return;}
    if(net)net.send(JSON.stringify({trail:'hook',id:aim.id}));
    else self.rope=attach(aim);
    chosen=aim=null;until=0;
  }
  function assistDriver(){
    const {self,net}=view;
    if(!net?.ready){notify('Трос между машинами доступен в онлайне');return;}
    net.send(JSON.stringify({trail:'assist',allow:!self.assist&&!self.rope}));
    until=0;
  }
  function update(now){
    const {self:s,net,names,peers}=view,r=s.rope;
    if(r&&!hadRope&&r.peer)notify('Трос · '+(names.get(r.peer)||'Напарник')+(touch.matches?' · «Отцепить»':' · F — отцепить'));
    if(!r&&hadRope){chosen=null;until=0;pulling=false;}
    hadRope=!!r;
    if(r||Math.abs(s.speed)>=2)aim=null;
    else if(!now||now>=until){options();until=now+145;}
    const speed=Math.abs(s.speed);
    const stuck=speed<.25&&s.rearSpin>.48;
    // The rope stays operable at any speed. Hide unused controls only
    // after leaving the hook range and wait for a real slowdown to return.
    if(speed>=2){slow=false;manual=false}
    else if(speed<1.38)slow=true;
    const peat=ground.sample(s.x,s.z).peat>.61;
    const useful=!!r||!!s.assist||stuck||peat||!!aim?.peer||peers.some(p=>p.assist)||
      Math.abs(s.x-512)<6&&s.z>=851&&s.z<912||Math.abs(s.x-531)<6&&s.z>=935&&s.z<979;
    box.hidden=!(r||s.assist||slow||manual);
    panel.hidden=!(manual||useful);
    open.hidden=useful;
    open.setAttribute('aria-expanded',String(!panel.hidden));
    if(box.hidden||panel.hidden){aim=null;return}
    const focus=r??aim;
    const eye=focus&&fairlead(s,focus.side);
    const dist=focus?Math.hypot(focus.x-eye.x,focus.z-eye.z):0;
    const name=focus?.peer?names.get(focus.peer)||'Напарник':
      focus?.kind==='log'?'Бревно':focus?.kind==='stone'?'Камень':focus?.kind==='tree'?['Ель','Сосна','Берёза'][species(focus.x,focus.z)]:'Якорь';
    label($('winch-target'),focus?name+' · '+(focus.side>0?'впереди':'сзади'):'Лебёдка');
    label($('winch-distance'),focus?dist.toFixed(1)+' м':Math.abs(s.speed)>=2?'На малой скорости':'Нет цели до 26 м');
    toggle.disabled=!focus;
    next.hidden=!!r;
    next.disabled=!aim;
    reel.hidden=!r;
    assist.hidden=!net||!!r;
    label(toggle.firstElementChild,r?'Отцепить':'Зацепить');
    label(assist.firstElementChild,s.assist?'Отменить':peat?'Позвать':'Дать трос');
    assist.setAttribute('aria-pressed',String(!!s.assist));
    force.hidden=!r;
    if(r){
      force.firstElementChild.style.transform='scaleX('+r.tension+')';
      force.classList.toggle('loaded',r.tension>.88);
    }
    let text='';
    if(r?.peer){
      if(peat)text=s.brake>.6?'Отпусти тормоз, чтобы тебя вытянули':'Отпусти тормоз · L поможет тянуть';
      else if(s.brake>.6)text='Машина на тормозе · держи L для тяги';
      else text='Пробел + L · удерживай машину и тяни';
    }else if(r?.body)text='Пробел + L · подтянуть к машине';
    else if(r)text=s.brake>.6?'Для тяги отпусти тормоз':'Удерживай L и помогай газом';
    else if(s.assist)text=peat?'Помощь запрошена · отпусти тормоз':'Зацеп разрешён · держи тормоз';
    else if(aim?.peer)text='Напарник в зоне зацепа · F для сцепки';
    else if(stuck)text=peat?(net?'Завязли · T позвать или F зацепить':'Завязли · F зацепить, L тянуть'):
      !s.lowRange?'Остановись и включи 4L клавишей H':'Выбери опору и нажми F';
    else if(peers.some(p=>p.assist))text='Напарник ждёт · G → К напарнику';
    if(touch.matches&&text){
      if(r?.peer)text=peat?'Отпусти тормоз · напарник тянет':'Зажми «Тормоз» и «Тянуть»';
      else if(r?.body)text='Зажми «Тормоз» и «Тянуть»';
      else if(r)text=s.brake>.6?'Для тяги отпусти тормоз':'Держи «Тянуть» и помогай газом';
      else if(aim?.peer&&!s.assist)text='Напарник рядом · нажми «Зацепить»';
      else if(stuck&&!s.assist)text=peat&&net?'«Позвать» или «Зацепить»':s.lowRange?'Выбери опору и нажми «Зацепить»':'На остановке включи 4L';
      else if(!s.assist)text='Карта → К напарнику';
    }
    hint.hidden=!text;label(hint,text);
  }
  open.onclick=()=>{manual=!manual;until=0;update(0);$('world').focus({preventScroll:true})};
  next.onclick=cycle;toggle.onclick=hook;assist.onclick=assistDriver;
  reel.onpointerdown=e=>{reel.setPointerCapture(e.pointerId);pulling=true;};
  for(const name of ['pointerup','pointercancel','lostpointercapture'])reel.addEventListener(name,()=>pulling=false);
  for(const el of [next,toggle,reel,assist])el.addEventListener('click',()=>$('world').focus({preventScroll:true}));
  window.addEventListener('blur',()=>pulling=false);
  function key(e){
    const act={KeyQ:cycle,KeyF:hook,KeyT:assistDriver}[e.code];
    if(!act)return false;
    if(!e.repeat)act();
    return true;
  }
  return {update,reset,key,get aim(){return aim;},get pulling(){return pulling;}};
}
