// A physical impulse gate with a refractory period. No damage is accumulated
// by driving against a wall at low speed. Deeper impacts add a bent apron,
// left front puncture and, in an exceptional crash, a rollover.
export const LIGHT=1,BUMPER=2,FLAT=4,ROLLED=8;
export function impact(s,speed,cause){
  if(s.grace>0||speed<4.4||cause==='Край карты'||cause==='Глубокая вода')return 0;
  const impulse=(s.model===7?980:1130)*Math.abs(speed);
  let bits=impulse>=4750?LIGHT:0;
  if(impulse>=7600)bits|=BUMPER;
  if(impulse>=10400||cause==='Валун'&&impulse>=7300)bits|=FLAT;
  if(impulse>16500&&cause!=='Машина')bits|=ROLLED;
  const added=bits&~(s.damage||0);
  if(bits){s.grace=.8;s.damage=(s.damage||0)|bits}
  return added;
}
export function repair(s){
  s.damage=0;s.grace=0;s.speed=s.lateral=s.yawRate=s.ax=s.ay=0;
}
export function faultName(n){
  if(n&ROLLED)return 'Переворот · R на дорогу';
  if(n&FLAT)return 'Прокол слева · G для ремонта';
  if(n&BUMPER)return 'Замят бампер · G для ремонта';
  return n&LIGHT?'Разбита фара · G для ремонта':'';
}
