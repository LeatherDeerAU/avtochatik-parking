import {courses} from './courses.js?v=poly1';
import {carDescriptions as cars} from './vehicles.js?v=drive1';
import {timeText,gapText} from './net/trial.js?v=slide3';

function element(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
export function standings({content,selected,change,chooseModel,fetchRows,fetchGhost,raceGhost}){
  const filters=element('div',''),list=element('div',''),note=element('p','');
  filters.className='score-filters';
  list.className='score-list';
  list.setAttribute('aria-live','polite');
  const select=element('select','');
  select.setAttribute('aria-label','Зачёт по машине');
  select.add(new Option('Все машины',''));
  cars.forEach((car,i)=>select.add(new Option(car.name,String(i))));
  const tabs=courses.map((course,i)=>{
    const tab=element('button',course.title);
    tab.style.setProperty('--track',course.color);
    tab.onclick=()=>load(i);
    return tab;
  });
  const archiveButton=element('button','Архив');
  archiveButton.style.setProperty('--track','#ffd077');
  archiveButton.onclick=()=>{archive=!archive;load(selected);};
  filters.append(...tabs,archiveButton,select);
  content.replaceChildren(filters,list,note);
  let rows=[],request=0,archive=false;
  function draw(){
    const shown=rows.filter(row=>!select.value||row.model===Number(select.value));
    list.replaceChildren();
    note.textContent=archive?'Места в архиве считаются отдельно для каждой версии физики. Новые заезды идут в текущий зачёт.':
      '«Побить» запускает заезд против призрака на той же машине. Прежние времена смотри в архиве.';
    if(!shown.length){
      list.append(element('p',archive?'В архиве нет результатов для этого выбора.':'Пока нет финишей. Задай первое время на этой трассе!'));
      return;
    }
    if(archive){
      for(const rule of new Set(shown.map(r=>r.rules))){
        list.append(element('h3',rule===2?'До появления ручника':rule===1?'Первый сезон':'Версия '+rule));
        drawTable(shown.filter(r=>r.rules===rule));
      }
    }else drawTable(shown);
    list.scrollTop=0;
  }
  function drawTable(shown){
    const table=element('table',''),head=table.createTHead().insertRow();
    for(const label of ['#','Водитель','Машина / владелец','Время','Отставание'])head.append(element('th',label));
    if(!archive)head.append(element('th','Призрак'));
    const body=table.createTBody();
    let rank=0;
    for(const [i,row] of shown.entries()){
      if(row.ticks!==shown[i-1]?.ticks)rank=i+1;
      const tr=body.insertRow(),car=cars[row.model];
      if(row.mine)tr.classList.add('mine');
      if(rank===1)tr.classList.add('leader');
      tr.insertCell().textContent=rank;
      const driver=tr.insertCell();
      driver.textContent=row.name;
      if(row.mine)driver.append(element('small','Мой результат'));
      const vehicle=tr.insertCell();
      vehicle.style.setProperty('--paint',car.color);
      vehicle.append(element('b',car.name),element('small',car.owner));
      const time=tr.insertCell();
      time.textContent=timeText(row.ticks);
      time.dataset.gap=rank===1?'Лидер':gapText(row.ticks,shown[0].ticks);
      tr.insertCell().textContent=time.dataset.gap;
      if(archive)continue;
      const cell=tr.insertCell();
      if(!row.ghost){
        cell.textContent='—';
        cell.title='Для этого времени ещё нет записи';
        continue;
      }
      const button=element('button','Побить');
      button.setAttribute('aria-label','Побить · '+row.name+' · '+car.name+' · '+timeText(row.ticks));
      button.onclick=async()=>{
        const id=++request;
        button.disabled=true;button.textContent='…';
        try{
          const data=await fetchGhost(courses[selected].id,row);
          if(request===id&&button.isConnected)raceGhost(row,data);
        }catch(e){
          if(id===request)note.textContent=e.name==='Error'?e.message:'Не удалось получить запись. Обнови таблицу.';
        }finally{
          button.disabled=false;button.textContent='Побить';
        }
      };
      cell.append(button);
    }
    list.append(table);
  }
  async function load(i){
    const id=++request;
    selected=i;change(i);
    archiveButton.setAttribute('aria-pressed',String(archive));
    tabs.forEach((tab,j)=>tab.setAttribute('aria-pressed',String(i===j)));
    list.textContent='Загружаем результаты…';
    note.textContent='';
    select.disabled=true;
    try{
      const data=await fetchRows(courses[i].id,archive);
      if(id!==request)return;
      rows=data.rows;
      select.disabled=false;
      draw();
    }catch{
      if(id===request)list.textContent='Не удалось получить результаты. Проверь подключение и пропуск в комнату.';
    }
  }
  select.onchange=()=>{chooseModel(select.value===''?null:Number(select.value));draw();};
  load(selected);
  return ()=>load(selected);
}
