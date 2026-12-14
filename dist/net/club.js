const $=id=>document.getElementById(id);
const dialog=$('club-panel'),trigger=$('club-button'),error=$('club-error');
const storage='parking.club.driver';
function readInvite(link){
  const params=new URLSearchParams(link.split('#').at(-1));
  const room=params.has('room'),code=params.get(room?'room':'invite');
  return code?{code,room}:null;
}
let invitation=readInvite(location.hash);
if(invitation)history.replaceState(null,'',location.pathname+location.search);
const mode=new URLSearchParams(location.search).get('online');
let onChange=()=>{}, afterJoin=null;
let driver=null, enabled=false, lastPass=null, confirmId=null;

function remember(id){
  // The selector is public. The actual session secret is an HttpOnly cookie.
  try{
    sessionStorage.setItem(storage,String(id));
    localStorage.setItem(storage,String(id));
  }catch{}
}
function selected(){
  try{return Number(sessionStorage.getItem(storage)??localStorage.getItem(storage));}
  catch{return 0;}
}
async function request(action,data={}){
  const res=await fetch('/club/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:driver?.id,...data}),signal:AbortSignal.timeout(4500)});
  if(action==='me'&&[404,501].includes(res.status))return null;
  const result=await res.json();
  if(!res.ok)throw Error(result.error||'Попробуй ещё раз');
  return result;
}
function message(e){
  error.textContent=e.name==='Error'?e.message:'Сервер недоступен. Попробуй ещё раз.';
}
export function clubStatus(count){
  if(!enabled)return;
  trigger.hidden=!driver;
  $('scores-open').hidden=!driver;
  $('garage-mode').hidden=!!driver;
  $('daily-open').hidden=false;
  trigger.textContent=driver?driver.name+'  ·  '+(count?count+' в игре':driver.owner?'Приглашения':'Комната'):'Войти по ссылке';
  trigger.classList.toggle('joined',!!driver);
}
function show(){
  error.textContent='';
  const manager=driver?.owner&&!invitation;
  $('club-local').hidden=location.protocol==='https:';
  $('club-heading').textContent=invitation?'Выбери ник':manager?'Приглашения':driver?'Твой профиль':'Войти в онлайн';
  $('club-caption').textContent=invitation?'Коллеги увидят твой ник над машиной. Задания, титулы и рекорды сохраняются на сервере. Этот браузер запомнит вход на 30 дней.':manager?
    'Общая ссылка действует 30 дней или до 100 регистраций. Личная ссылка действует сутки до первого входа.':driver?
    'Твой ник — '+driver.name+'. Прогресс хранится на сервере. Вход в этом браузере действует до '+new Date(driver.until).toLocaleDateString('ru-RU')+'.':
    'Попроси у организатора ссылку, вставь её и выбери ник. Прогресс сохранится на сервере, а этот браузер запомнит вход на 30 дней.';
  $('club-entry').hidden=!!driver&&!invitation;
  $('club-link').hidden=!!invitation;
  $('club-link').required=!invitation;
  $('club-manage').hidden=!manager;
  $('club-solo').hidden=!!invitation;
  if(!dialog.open)dialog.showModal();
  if(!driver||invitation)$(invitation?'club-name':'club-link').focus();
  if(manager)refresh().catch(message);
}
function clearLink(){
  lastPass=null;
  $('club-output').hidden=true;
  $('club-url').value='';
}
async function refresh(){
  const {passes,room}=await request('list');
  $('room-create').textContent=room?'Заменить общую ссылку':'Общая ссылка для коллег';
  $('room-close').hidden=!room;
  $('room-status').textContent=room?'Осталось регистраций — '+room.remaining+'. Вход до '+new Date(room.expires).toLocaleDateString('ru-RU')+'.':'Общая ссылка отключена.';
  const list=$('club-list');
  list.replaceChildren();
  if(lastPass==='room'?!room:lastPass&&!passes.some(p=>p.id===lastPass&&!p.name))clearLink();
  for(const p of passes){
    const row=document.createElement('div'),detail=document.createElement('span');
    const expired=(p.until??p.expires)<=Date.now();
    detail.textContent=(p.name||'Ссылка №'+p.id)+' · '+(expired?'истекла':p.name?'в клубе':'ждёт входа');
    const btn=document.createElement('button');
    btn.type='button';
    btn.textContent=confirmId===p.id?'Подтвердить':'Отозвать';
    if(confirmId===p.id&&p.name)detail.textContent=p.name+' · Удалить пропуск, рекорды и SP?';
    btn.onclick=async()=>{
      if(confirmId!==p.id){confirmId=p.id;btn.textContent='Подтвердить';return;}
      btn.disabled=true;
      try{
        await request('revoke',{pass:p.id});
        confirmId=null;
        await refresh();
      }catch(e){message(e);btn.disabled=false;}
    };
    row.append(detail,btn);
    list.append(row);
  }
  if(!passes.length)list.textContent='Пока нет приглашений';
}
export const club={
  ghost(course,{name,model,ticks}){return request('ghost',{course,name,model,ticks});},
  profile(title){return request('profile',{title});},
  daily(){return request('daily');},
  scores(course,archive=false){return request('scores',{course,archive});},
  get enabled(){return enabled;},
  signIn(then){afterJoin=then;show();},
  get id(){return driver?.id;},
  get blocked(){return dialog.open;},
  allowed(){
    if(!enabled||driver)return true;
    show();return false;
  },
  denied(){
    driver=null;
    remember(0);
    enabled=true;
    clubStatus();
    onChange();
  },
  async init(refresh){
    onChange=refresh;
    if(mode==='0'&&!invitation){
      const back=$('garage-mode');
      back.href='./';back.textContent='К коллегам';back.hidden=false;
      $('daily-open').hidden=false;
      return;
    }
    const me=await request('me',{id:selected()}).catch(()=>null);
    if(!me)return;
    enabled=true;
    if(me.driver){
      driver=me.driver;
      if(invitation?.room)invitation=null;
      remember(driver.id);
    }
    clubStatus();
    window.addEventListener('hashchange',()=>{
      if(readInvite(location.hash))location.reload();
    });
    onChange();
    if(invitation||(mode==='1'&&!driver))show();
  }
};

trigger.onclick=show;
$('club-close').onclick=()=>dialog.close();
dialog.onclose=()=>{
  confirmId=null;
  if(invitation&&driver)invitation=null;
  $('club-link').value='';
  const next=afterJoin;
  afterJoin=null;
  if(driver&&next)next();
  else $('world').focus({preventScroll:true});
};
$('club-entry').onsubmit=async e=>{
  e.preventDefault();
  const btn=$('club-join');
  if(btn.disabled)return;
  btn.disabled=true;
  error.textContent='';
  try{
    const link=invitation||readInvite($('club-link').value.trim());
    if(!link)throw Error('Вставь ссылку целиком.');
    const result=await request('claim',{...link,name:$('club-name').value});
    driver=result.driver;
    remember(driver.id);
    invitation=null;
    $('club-link').value='';
    $('club-name').value='';
    clubStatus();
    onChange();
    dialog.close();
  }catch(e){
    message(e);
    if(e.message.startsWith('Ссылка')){
      invitation=null;
      $('club-link').hidden=false;
      $('club-link').required=true;
      $('club-solo').hidden=false;
    }
  }finally{btn.disabled=false;}
};
$('club-create').onclick=()=>createLink(false);
$('room-create').onclick=()=>createLink(true);
$('room-close').onclick=async()=>{
  if(!confirm('Закрыть вход по общей ссылке? Профили и рекорды останутся.'))return;
  try{await request('close-room');await refresh();}catch(e){message(e);}
};
async function createLink(room){
  if(room&&!$('room-close').hidden&&!confirm('Прежняя общая ссылка перестанет работать. Заменить её?'))return;
  const btn=$(room?'room-create':'club-create');
  btn.disabled=true;
  error.textContent='';
  try{
    const {id,code}=await request(room?'room':'create');
    lastPass=room?'room':id;
    $('club-output').hidden=false;
    $('club-url').value=location.origin+'/?online=1#'+(room?'room':'invite')+'='+code;
    $('club-copy').textContent='Копировать';
    await refresh();
  }catch(e){message(e);}
  finally{btn.disabled=false;}
}
$('club-copy').onclick=async()=>{
  const target=$('club-url');
  try{
    await navigator.clipboard.writeText(target.value);
    $('club-copy').textContent='Скопировано';
  }catch{
    target.select();
    $('club-copy').textContent='Скопируй вручную';
  }
};
