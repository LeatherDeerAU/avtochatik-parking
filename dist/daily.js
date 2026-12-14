import {titleName} from './net/titles.js?v=tasks1';
import {tasks,taskById} from './net/tasks.js';
import {carDescriptions} from './vehicles.js?v=drive1';
import {courses} from './courses.js?v=poly1';
import {timeText} from './net/trial.js?v=slide3';
const date=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short'});
const total=tasks.reduce((sum,t)=>sum+t.sp,0);
function el(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  node.textContent=text;
  return node;
}
// The catalogue is public. Driver scores and recordings require a valid pass.
export function previewTasks(content){
  const root=el('div','daily-panel');
  const summary=el('div','daily-summary');
  summary.append(el('strong','',tasks.length+' заданий · '+total+' SP'),
    el('span','','Войди по приглашению, чтобы начать и сохранить прогресс.'));
  const list=el('div','daily-list');
  for(const task of tasks){
    const row=el('div','daily-task'),label=el('div','');
    label.append(el('strong','',task.title),el('small','',task.detail));
    row.append(el('b','', '+'+task.sp),label);
    list.append(row);
  }
  root.append(summary,list);
  content.replaceChildren(root);
}

export function dailyBoard({club,content,start,ghost}){
  const root=el('div','daily-panel','Загружаем задачи…');
  content.replaceChildren(root);
  let request=0,sprintOnly=false;
  function active(){return root.isConnected&&root.closest('dialog')?.open;}
  async function load(){
    const seq=++request;
    try{
      const data=await club.daily();
      if(!active()||seq!==request)return;
      render(data);
    }catch{
      if(seq===request)root.textContent='Не удалось загрузить задания. Проверь подключение и пропуск.';
    }
  }
  function render({done,rows,targets,sprint,ends}){
    root.replaceChildren();
    const completed=tasks.filter(task=>done.includes(task.id));
    const points=completed.reduce((sum,task)=>sum+task.sp,0);
    const summary=el('div','daily-summary');
    summary.append(el('strong','',points+' / '+total+' SP'),
      el('span','',completed.length===tasks.length?'Всё закрыто. Можно идти на обед.':
        'Выполнено '+completed.length+' из '+tasks.length+' · Без срока и повторов'));
    const layout=el('div','daily-layout'),list=el('div','daily-list'),top=el('div','daily-top');
    root.append(summary,layout);
    layout.append(list,top);
    const pending=tasks.filter(task=>!done.includes(task.id));
    for(const task of [...pending,...completed]){
      const isDone=done.includes(task.id);
      const item=el('div','daily-task'+(isDone?' complete':''));
      const label=el('div','');
      label.append(el('strong','',task.title),el('small','',task.detail));
      const button=el('button','',isDone?'✓ Готово':task.action);
      button.disabled=isDone;
      item.append(el('b','', '+'+task.sp),label,button);
      list.append(item);
      if(isDone)continue;
      if(task.id!=='owner'){
        button.onclick=()=>start(task.id);
        continue;
      }
      if(!targets.length){
        button.textContent='Как открыть';
        button.onclick=()=>{
          const info=label.querySelector('small');
          info.textContent='Пусть коллега финиширует под ником владельца своей машины. Например, Глеб на Passat CC. Затем обнови список.';
        };
        continue;
      }
      const select=el('select','');
      select.setAttribute('aria-label','Призрак владельца');
      targets.forEach((row,i)=>{
        const title=courses.find(t=>t.id===row.course).title;
        select.add(new Option(row.name+' · '+carDescriptions[row.model].name+' · '+title+' · '+timeText(row.ticks),i));
      });
      label.append(select);
      button.onclick=async()=>{
        const row=targets[Number(select.value)];
        button.disabled=select.disabled=true;
        try{
          const data=await club.ghost(row.course,row);
          if(active()&&button.isConnected)ghost(row,data);
        }catch{
          label.querySelector('small').textContent='Запись недоступна. Обнови список.';
        }finally{button.disabled=select.disabled=false;}
      };
    }
    const tabs=el('div','task-period'),ranking=el('div','');
    top.append(el('strong','','Продуктивность'),tabs,ranking);
    const overall=el('button','','За всё время'),current=el('button','','Спринт');
    tabs.append(overall,current);
    overall.onclick=()=>draw(false);
    current.onclick=()=>draw(true);
    function draw(filter){
      sprintOnly=filter;
      overall.setAttribute('aria-pressed',String(!filter));
      current.setAttribute('aria-pressed',String(filter));
      const key=filter?'sprintPoints':'points';
      const entries=rows.filter(row=>row[key]>0).sort((a,b)=>b[key]-a[key]);
      ranking.replaceChildren();
      if(filter)ranking.append(el('small','',date.format(sprint)+' — '+date.format(ends)+' · до 09:00 МСК'));
      if(!entries.length){
        ranking.append(el('p','',filter?'За этот спринт пока нет новых заданий с наградой.':'Первое место пока свободно.'));
        return;
      }
      const head=el('div','daily-row head');
      head.append(el('span','','#'),el('span','','Водитель'),el('span','','SP'));
      ranking.append(head);
      let rank=0;
      entries.forEach((row,i)=>{
        if(entries[i-1]?.[key]!==row[key])rank=i+1;
        const line=el('div','daily-row'+(row.mine?' mine':''));
        line.append(el('span','',rank),el('b','',row.name),el('strong','',row[key]));
        ranking.append(line);
      });
    }
    draw(sprintOnly);
  }
  load();
  return load;
}
export function raceAwards(content,result,course){
  for(const key of result.earned??[]){
    const task=taskById[key];
    content.prepend(el('div','daily-earned','✓ '+task.title+'  ·  +'+task.sp+' SP'));
  }
  for(const key of result.unlocked??[])content.prepend(el('div','daily-earned','★ Новый титул · '+titleName(key)));
  if(course==='benois'&&result.clean===false)
    content.append(el('p','','Был контакт. Для «Вечернего деплоя» нужны два чистых круга.'));
}
