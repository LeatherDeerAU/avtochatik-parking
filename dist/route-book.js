// The guide is a local driving log. Only the server can award SP or titles.
import {courses} from './courses.js?v=poly1';
import {carDescriptions} from './vehicles.js?v=drive1';
import {taskById,deadlineSeconds} from './net/tasks.js';

const route=(key,title,start,level,minutes,model,goal,tips,extra={})=>({
  key,title,start,level,minutes,model,goal,tips,...extra
});
const race=(id,level,minutes,model,goal,tips,challenge)=>{
  const t=courses.find(c=>c.id===id);
  return route(challenge||id,challenge?taskById[challenge].title:t.title,
    id==='garden'?'Полюстровский проспект':id==='neva'?'Феррум':'Парковка Бенуа',
    level,minutes,model,goal,tips,{race:id,metres:Math.round(t.total),gates:t.gates.length});
};
const trail=(key,title,level,minutes,model,goal,tips,metres)=>route(key,title,
  'Шапки · '+(key==='trophy'?'Брод у косы':title),level,minutes,model,goal,tips,
  {place:'shapki',stop:key,metres,gates:key==='trophy'?15:5});
const tour=(key,place,stop,n,title,start,metres,minutes,level)=>route(key,title,start,level,minutes,1,
  place==='north'?'Вернись к старту через все отметки на кольце.':'Доедь от въезда до восточного выезда через все отметки.',
  ['Следуй по жёлтой линии на карте. Стрелка показывает следующую отметку.',
   'Если буксуешь, остановись и выбери 4L кнопкой привода или H. На развилке сверься с картой G.'],
  {place,stop,tour:n,metres});
export const trips=[
  route('parking','Первая парковка','Бенуа · первый ряд',1,'1 мин',0,
    'Заедь прямо в зелёную рамку и стой в ней 2 секунды.',
    ['Держи W или подай джойстик вверх. На тренировке газ ограничен до 7 км/ч.',
     'Когда появится «Тормози», зажми тормоз или Пробел. Для заднего хода используй S.'],{metres:11}),
  race('ferrum',1,'1 мин',0,'Пройди 16 ворот от парковки до Феррума. Обгонять соперника необязательно.',
    ['После отсчёта дай газ. Следуй за стрелкой и светящимися воротами.',
     'Сбавь скорость перед поворотом. Если пропустил ворота, нажми «На трассу» или R.']),
  trail('ridge','Каменный гребень',1,'1 мин',1,'Пройди пять пар флагов по гребню. Пониженная передача 4L уже включена.',
    ['Дай ровный газ и держись середины. На камнях колёса ходят вверх и вниз.',
     'Если ушёл мимо флагов, сдай назад и проедь створ заново.'],48),
  trail('ford','Брод у косы',2,'1–2 мин',7,'Пересеки воду через пять ворот. На краю отмели машина упрётся в глубину.',
    ['Для лучшего обзора камера приподнята. Держись между флагами.',
     'Веди Mini по изгибу отмели. При упоре сдай назад к светлой полосе песка.'],52),
  trail('peat','Торфяное окно',2,'1–2 мин',1,'Пройди яму и бревенчатую гать. В глубоком торфе понадобится лебёдка.',
    ['Езжай прямо до пробуксовки. Выбери «Якорь · впереди» кнопкой цели или Q и зацепись на F.',
     'Отпусти тормоз. Держи «Тянуть» или L вместе с газом. Выбравшись, отцепись на F.'],51),
  trail('timber','Лесосека',2,'1–2 мин',7,'Пройди пять ворот по просеке с брёвнами. Камни можно объехать.',
    ['Подтолкни бревно на малом газу. Для подтяжки выбери его как цель и зацепи трос.',
     'Держи тормоз и тяни на L. Отцепись на F и продолжай по флагам.'],35),
  route('brick','Аэродинамика кирпича','Улица Жукова',1,'1 мин',1,'Разгони Jimny до 100 км/ч на прямой.',
    ['Держи газ, пока не наберёшь 100 км/ч. На прямой достаточно лёгких подруливаний.',
     'После отметки затормози перед перекрёстком. Это тренировка без соперника.']),
  race('benois',2,'1–2 мин',4,'Проедь два круга у Бенуа и кортов. На каждом круге по 17 ворот.',
    ['Держись линии на мини-карте. На прямой можно использовать нитро с газом и Shift.',
     'Соперник не мешает проезду. Оба круга нужны для финиша.']),
  race('neva',2,'2 мин',5,'От Феррума доедь до Свердловской набережной через проходную.',
    ['Ориентируйся на ворота. Резкие повороты проходи на малом газу.',
     'Тормози перед дугой, разгоняйся на выходе. После ошибки вернись к последним воротам на R.']),
  race('garden',2,'2–3 мин',6,'Проедь кольцо через Среднеохтинский и шоссе Революции. В гонке городского потока нет.',
    ['Пройди все ворота по порядку. Обе машины могут проезжать друг сквозь друга.',
     'Смотри на стрелку перед поворотами. Время и пройденный путь видны над дорогой.']),
  route('metal','Апрельская','Полюстровский проспект',2,'3–5 мин',2,'Замкни кольцо через Металлистов и Апрельскую в городском потоке.',
    ['Следуй по жёлтой линии. Перед поворотом появится подсказка, а стрелка укажет на ближайшую отметку.',
     'Следи за светофорами и уступай другим машинам. Время не ограничено.'],{metres:2035,street:true}),
  route('garage','Из гаража и обратно','Бенуа · стоянка Swift',2,'4–6 мин',0,'Пройди 88 отметок через Феррум, сад «Нева» и набережную. Вернись на парковку Бенуа.',
    ['Выехав из ряда, поверни налево, а в конце проезда направо к кортам. Дальше следуй по жёлтой линии.',
     'В городе уступай потоку на перекрёстках. На обратном пути сверни за проходной к парковке.'],{metres:2454,street:true}),
  race('ferrum',3,'1 мин',5,'Пройди спринт до Феррума за 35 секунд или быстрее.',
    ['Жми газ сразу после отсчёта. Используй нитро на прямых до кортов.',
     'Личный результат появится на финише. Для зачёта SP начни заезд в разделе клуба.'],'standup'),
  race('benois',3,'2 мин',0,'Закончи оба круга Бенуа без столкновений и возврата на трассу.',
    ['Сбавляй скорость перед каждым поворотом. Важнее не задеть ограды и припаркованные машины.',
     'После контакта начни попытку заново. В этой тренировке SP не начисляются.'],'deploy'),
  tour('small','north','west',0,'Малое кольцо','Карьер 1 · Западный въезд',860,'2–4 мин',1),
  tour('large','north','neck',1,'Большое кольцо','Карьер 1 · Перешеек',1737,'4–7 мин',2),
  tour('shore','north','shore',2,'Вокруг карьера','Карьер 1 · Северный берег',573,'2–3 мин',2),
  tour('coastline','shapki','start',0,'По берегу','Шапки · Въезд',2025,'5–8 мин',1),
  tour('grove','shapki','start',1,'Лесная колея','Шапки · Въезд',2352,'6–10 мин',2),
  tour('northern','shapki','start',2,'Северные просеки','Шапки · Въезд',3227,'9–13 мин',3),
  {...tour('sand','shapki','start',0,'Вдоль косы','Шапки · Южный въезд',238,'1–2 мин',1),
    vertices:7,cover:'coastline',goal:'Пройди вдоль воды от въезда до поворота к броду.'},
  trail('trophy','Трофи «Шапки»',3,'5–9 мин',1,'Пройди брод, торф и гребень за один выезд. Всего 15 ворот.',
    ['Между этапами следуй по оранжевой линии. В торфе используй якорь впереди и лебёдку.',
     'Смена машины, погоды, перенос и возврат на дорогу сбрасывают попытку.'],1355),
  route('rescue','Своих не бросаем','Шапки · Торфяное окно',2,'2–4 мин',7,'Вдвоём вытащите машину из глубокой ямы на твёрдый грунт.',
    ['Водитель у первых флагов едет в яму, отпускает педали и нажимает T, чтобы позвать на помощь.',
     'Второй ждёт у старта. Выбери напарника на Q, зацепись на F и держи Пробел и L.'],
    {place:'shapki',stop:'peat',pair:true})
];
export const trip=Object.fromEntries(trips.map(t=>[t.key,t]));
export const chapters=[
  ['city','Петербург · Город',['parking','ferrum','brick','benois','neva','garden']],
  ['forest','Шапки · 4×4',['ridge','ford','timber','peat','sand','trophy']],
  ['free','Свободные маршруты',['metal','garage','small','large','shore','coastline','grove','northern']],
  ['pair','Вдвоём / Клуб',['rescue','garage','standup','deploy']]
];
export const campaigns=chapters.slice(0,2);
export function progress(id,done){
  const [,title,keys]=chapters.find(c=>c[0]===id);
  const count=keys.filter(k=>done[k]).length;
  return {title,count,total:keys.length,next:trip[keys.find(k=>!done[k])]};
}
export function followUp(key,done){
  const group=chapters.find(c=>c[2].includes(key));
  if(!group)return;
  const keys=group[2],i=keys.indexOf(key);
  const next=keys.slice(i+1).concat(keys.slice(0,i)).find(k=>!done[k]);
  if(next)return trip[next];
  if(campaigns.includes(group))return progress(group===chapters[0]?'forest':'city',done).next;
}
export function medal(t,time){
  if(!time||t.pair)return '';
  const targets={parking:9,ferrum:35,brick:14,benois:60,neva:75,garden:105,ridge:16,ford:22,
    timber:20,peat:28,sand:42,trophy:300,standup:32,deploy:60};
  const gold=targets[t.key]??parseInt(t.minutes)*60;
  return time<=gold?'Золото':time<=gold*1.5?'Серебро':'Бронза';
}
// This is an alternative way of driving the same 88 points. It does not
// add a second score, change the normal practice or require a club account.
export function forChapter(key,chapter,model){
  const t=trip[key];
  if(key!=='garage'||chapter!=='pair')return t;
  return {...t,model:carDescriptions[model]?model:t.model,convoy:true,start:'Бенуа · парковка',
    goal:'Через сад «Нева» к набережной и назад в гараж. Всего 88 отметок.',
    tips:['Выезжайте по очереди. На экране видно, как далеко напарник.',
          'Дождитесь своих на светофоре. На финише оставьте проезд.']};
}
export const chapterFor=key=>chapters.find(c=>c[2].includes(key))?.[0]??'city';
// Each activity has one stable number here, including the garage loop
// that can be launched as a convoy or as a solo drive.
export function journalKeys(completed,filter='all'){
  return trips.filter(t=>filter==='all'||(filter==='done')===!!completed[t.key]).map(t=>t.key);
}
export function nextTrip(completed,current){
  const remaining=trips.filter(t=>!completed[t.key]&&t.key!==current);
  return remaining.find(t=>!t.pair)??remaining[0];
}
// Round the time to save upwards. A miss shorter than a hundredth
// still requires improving the run, even if the clock shows 0:35.00.
export function sprintGap(seconds){
  if(!Number.isFinite(seconds)||seconds<=deadlineSeconds)return '';
  const required=Math.max(1,Math.ceil((seconds-deadlineSeconds)*100-1e-8));
  return (required/100).toFixed(2).replace('.',',')+' с';
}
export function otherGoal(race,done,selected,next,ranked){
  if(ranked)return;
  const key=race==='ferrum'?'standup':race==='benois'?'deploy':null;
  if(!key||done[key]||selected===key||next===key)return;
  return {key,title:trip[key].title,label:key==='standup'?'Спринт за 35 с':'Два чистых круга'};
}
export function archive(storage,session){
  const key='parking.journeys.1';
  const completed=Object.create(null);
  // A tab can outlive a page reload even if profile storage is blocked
  // or full. Never copy a tab-only result into a more durable store.
  const stores=[storage,session];
  let level=0;
  function merge(open){
    if(!open)return 'blocked';
    try{
      const raw=open().getItem(key);
      if(!raw)return 'empty';
      const data=JSON.parse(raw);
      for(const {key:k,pair} of trips){
        const value=data?.[k],timed=Number.isFinite(value)&&value>0;
        // A shared rescue is an event. Accept early journals that recorded
        // an elapsed time, but never invent a time for an unscheduled rescue.
        if(pair&&(value===true||timed))completed[k]=true;
        else if(timed)completed[k]=Math.min(completed[k]??Infinity,value);
      }
      return 'loaded';
    }catch{return 'blocked'}
  }
  function sync(){
    const profile=merge(storage),tab=merge(session);
    if(level===0&&(profile==='blocked'||tab==='loaded'))level=1;
    if(level===1&&tab==='blocked')level=2;
  }
  sync();
  // Preserve old personal bests when opening a v1 browser profile. These
  // records never imply a clean run or an authenticated club achievement.
  try{
    const old=storage();
    for(const t of trips){
      const ids=t.race===t.key?carDescriptions.map(c=>'parking.race.v3.'+t.key+'.'+c.profile):
        t.place==='shapki'&&t.gates?[1,7].flatMap(model=>['wet','dry'].map(s=>'shapki.2.'+t.key+'.'+model+'.'+s)):[];
      for(const id of ids){
        const seconds=Number(old.getItem(id));
        if(seconds>0&&Number.isFinite(seconds))completed[t.key]=Math.min(completed[t.key]??Infinity,seconds);
      }
    }
    if(completed.ferrum<=35)completed.standup=Math.min(completed.standup??Infinity,completed.ferrum);
  }catch{/* Old per-car records may also be inaccessible. */}
  return {completed,sync,get persistent(){return level===0},
    get scope(){return ['browser','tab','page'][level]},
    record(id,seconds){
    if(!Object.hasOwn(trip,id)||!trip[id].pair&&!(seconds>0&&Number.isFinite(seconds)))return;
    sync();completed[id]=trip[id].pair?true:Math.min(completed[id]??Infinity,seconds);
    const snapshot=JSON.stringify(completed);
    while(level<stores.length){
      try{stores[level]().setItem(key,snapshot);break}
      catch{level++}
    }
  }};
}
