import {titles,titleName} from './net/titles.js?v=tasks1';

const date=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short'});
function el(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  node.textContent=text;
  return node;
}
function review(panel,stats,final){
  const {sprint,points,rank,completed,days}=stats;
  const promoted=rank===1&&points>0;
  panel.append(el('small','',final?'ИТОГИ СПРИНТА':'ПРОГНОЗ · В РАБОТЕ'),
    el('strong','','Performance Review'),
    el('small','',date.format(sprint)+' — '+date.format(sprint+14*86400000)+' · 09:00 МСК'),
    el('div','review-score',points+' SP'),
    el('b','',rank?'Место в команде · '+rank:'Место ещё свободно'),
    el('small','',completed+' заданий за '+days+' дн.'));
  const verdict=promoted?'Повысить до тимлида':points>=14?'Повысить до Senior':points>=7?'Повысить до Middle':'Продлить испытательный срок';
  const comment=promoted?'Команда просит перенести дейли в машину. Ты всё равно приезжаешь первым.':
    points>=14?'Успеваешь закрыть спринт, пока остальные ищут парковку. Выдать именное место.':
    points>=7?'Стабильно доставляешь задачи в прод. Иногда даже с пассажирами.':
    'На созвонах слышно двигатель. Хотелось бы ещё услышать статус по задачам.';
  panel.append(el('p','verdict',verdict),el('p','',comment));
}

export function careerBoard({club,content,reverse}){
  const root=el('div','daily-panel','Загружаем достижения…');
  content.replaceChildren(root);
  let busy=false;
  async function load(title){
    if(busy)return;
    busy=true;
    try{
      const data=await club.profile(title);
      if(root.isConnected)render(data);
    }catch{
      root.replaceChildren(el('p','','Не удалось обновить титулы. Проверь подключение.'));
    }finally{busy=false;}
  }
  function render({owned,active,last,current}){
    const summary=el('div','daily-summary');
    summary.append(el('strong','',owned.length+' / '+titles.length),
      el('span','',active?'Над машиной · '+titleName(active):'Коллеги видят только ник'));
    const layout=el('div','daily-layout'),list=el('div','daily-list'),panel=el('div','daily-top review');
    root.replaceChildren(summary,layout);
    layout.append(list,panel);
    for(const entry of titles){
      const got=owned.includes(entry.id),worn=active===entry.id;
      const item=el('div','daily-task badge'+(got?' earned':'')+(worn?' equipped':''));
      const label=el('div','');
      label.append(el('strong','',entry.name),el('small','',entry.goal));
      item.append(el('b','',got?'★':'☆'),label);
      if(got||entry.id==='reverse'){
        const button=el('button','',worn?'Снять':got?'Выбрать':'К месту');
        button.onclick=got?()=>load(worn?null:entry.id):reverse;
        item.append(button);
      }else label.style.gridColumn='2 / -1';
      list.append(item);
    }
    function draw(final){
      panel.replaceChildren();
      review(panel,final?last:current,final);
      if(last){
        const toggle=el('button','review-toggle',final?'Текущий спринт →':'← Итоги прошлого спринта');
        toggle.onclick=()=>draw(!final);
        panel.append(toggle);
      }else panel.append(el('small','','Итог появится после спринта, в котором ты заработал SP.'));
    }
    draw(!!last);
  }
  load();
}
