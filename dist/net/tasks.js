export const tasks=[
  {id:'standup',sp:3,title:'Опаздываю на дейли',detail:'До Феррума за 35 секунд или быстрее',action:'Спринт'},
  {id:'brick',sp:2,title:'Аэродинамика кирпича',detail:'Разгони Jimny до 100 км/ч на свободной дороге',action:'На Жукова'},
  {id:'owner',sp:5,title:'Сейчас покажу, как надо',detail:'Обгони призрака владельца на его машине',action:'Вызвать'},
  {id:'parking',sp:2,title:'Последнее свободное место',detail:'Припаркуйся в подсвеченном месте на 2 секунды',action:'К месту'},
  {id:'deploy',sp:5,title:'Вечерний деплой',detail:'Два круга Бенуа без столкновений',action:'Кольцо'},
  {id:'rescue',sp:3,title:'Своих не бросаем',detail:'Шапки · вытащите машину из торфа вдвоём. Очки получат оба.',action:'В Шапки',cooperative:true}
];
export const taskById=Object.fromEntries(tasks.map(task=>[task.id,task]));
export const limitKmh=100,holdSeconds=2,deadlineSeconds=35;
export const bayWidth=2.8,bayLength=5;

export function parked(s,car,bay){
  const dx=s.x-bay.x,dz=s.z-bay.z;
  const x=Math.abs(dx*Math.cos(bay.yaw)-dz*Math.sin(bay.yaw));
  const z=Math.abs(dx*Math.sin(bay.yaw)+dz*Math.cos(bay.yaw));
  const c=Math.abs(Math.cos(s.yaw-bay.yaw)),t=Math.abs(Math.sin(s.yaw-bay.yaw));
  return x+car.halfWidth*c+car.length/2*t<=bayWidth/2 &&
    z+car.halfWidth*t+car.length/2*c<=bayLength/2 &&
    Math.hypot(s.speed,s.lateral)*3.6<1;
}
