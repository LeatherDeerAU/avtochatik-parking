// Coordinates use the local Shapki grid. The optional trials are game
// connections. The surveyed road/shore layers in assets/shapki.js stay intact.
// One smooth S through the sand bar, with level tangents at each end.
export function fordLine(z){
  if(z>=1504||z<=1460)return 476;
  const a=(1504-z)*Math.PI/22;
  return 476+1.85*Math.sin(a)*Math.abs(Math.sin(a));
}
export const gateX=(s,z)=>s.id==='ford'?fordLine(z):s.x;
export const sections=[
  {id:'peat',name:'Торфяное окно',brief:'Яма после дождя и бревенчатая гать',
    path:[[547,928],[534,922],[519,914],[513,909],[512,903],[512,853],[515,844],[523,838],[533,833]],
    x:512,start:902,end:851,markers:[899,883,871,856,851],color:'#ffa060'},
  {id:'ridge',name:'Каменный гребень',brief:'Косогоры и диагональные ступени',
    path:[[619,637],[632,633],[653,641],[668,644],[675,640],[677,634],[677,583],[673,575],[665,569],[650,563]],
    x:677,start:632,end:584,markers:[630,616,606,595,584],color:'#ffc569'},
  {id:'ford',name:'Брод у косы',brief:'По отмели между флагами',
    path:[[446,1515],[461,1519],[469,1521],[474,1519],[476,1515],
      ...Array.from({length:23},(_,i)=>[fordLine(1504-2*i),1504-2*i]),[476,1450],[479,1444],
      [485,1442],[492,1445],[505,1461],[525,1481],[540,1490],[567,1491]],
    x:476,start:1509,end:1458,markers:[1506,1494,1483,1471,1458],color:'#62e0de'},
  {id:'timber',name:'Лесосека',brief:'Подвинь бревно · Q, F и L',
    path:[[522,993],[530,984],[531,978],[531,937],[535,933],[547,928]],
    x:531,start:973,end:938,markers:[970,961,954,945,938],color:'#dec480'}
];
export const anchors=[
  [509.74,893],[514.62,869.6],[509.65,862],[516.66,848],
  [679.21,627],[674.85,610],[679.2,592],[672.7,580],
  [fordLine(1501)+2.46,1501],[fordLine(1488)-2.61,1488],[fordLine(1469)+2.61,1469],[473.47,1455],
  [528.3,968],[533.6,960],[528.35,949],[534.1,940]
];
export const corduroy=[869,868.61,868.21,867.77,867.34,866.94,866.55,866.12,865.69,865.29,864.86,864.46];
export const peatLevel=6.86;
export const depthLimit=.29;
// This rectangle sits entirely below the earthen lip. The visible shoreline
// comes from the intersection with the terrain, never a polygon cut-out.
export const pool={x:512,z:884,halfWidth:3.3,halfLength:10};
export function waterDepth(x,z,s,wet){
  if(Number(wet)>.07&&abs(x-pool.x)<pool.halfWidth&&abs(z-pool.z)<pool.halfLength)
    return max(0,peatLevel-.29*(1-Number(wet))-s.y);
  return max(0,-s.y);
}
export const stops=[
  ['Въезд',483,1745],['Коса',424,1358],['Развилка',522,993],
  ['Грязь',547,928,1],['Подъём 4L',676,751,1],['Север',637,612,2],['Выезд',1268,1133],
  ...sections.map(s=>[s.name,s.x,s.start,1])
];
const {abs,sin,cos,max,min}=Math;
const weight=(d,full,edge)=>{
  const t=min(1,max(0,(edge-abs(d))/(edge-full)));
  return t*t*(3-2*t);
};
// The same contact function feeds all four tyres, terrain mesh, physics
// replays and recovery posts. Depth and mud drag are independent of the lake.
export function sectionSurface(x,z,out){
  out.peat=out.rock=out.logs=out.ford=0;
  // A game-only logging spur, graded across the former clearing.
  if(x>522&&x<540&&z>932&&z<978){
    const t=weight(x-531,4.9,8.5)*weight(z-954,13.8,21);
    out.y+=(2.91+.007*(z-954)+.016*sin(x*1.1+z*.55)-out.y)*t;
    out.bog*=1-.68*t;
  }
  if(x>505&&x<519&&z>861&&z<899){
    const d=x-512;
    const bank=sin(z*1.03+d*.76)*.23+.109*sin(z*3.4-d*2.52)+.088*cos(z*5.7+d);
    const t=weight(d+bank,1.45,3.63+.18*cos(z*2.17))*weight(z-884+.17*sin(d*6),6,12.5);
    out.peat=t;
    out.bog=max(out.bog,t);
    out.y+=(peatLevel-.153-.088*out.rut+.032*sin(x*3+z*.91)-out.y)*t;
    // The entrance is uphill, with a low rim retaining the rainwater.
    const lip=weight(z-893.95,.36,1.35)*weight(d,3.3,4.7);
    out.y+=max(0,peatLevel+.064-out.y)*lip;
    if(z<869.5&&z>864){
      out.logs=weight(x-512,1.46,1.98)*weight(z-866.7,2.4,2.83);
      out.y+=out.logs*(.082+.032*cos((z-869)*15.23));
    }
  }
  if(x>672&&x<682&&z>584&&z<630){
    const d=x-677,t=weight(d,1.55,3.5)*weight(z-607,15,22.5);
    out.rock=t;
    out.y+=t*(.22*sin(z*1.41)*sin(d*1.68)+.147*cos(z*.76+d*.32)+.054*sin(z*3.07-d*.81));
  }
  // Sand bar in the channel east of the spit. The rutted centre stays
  // passable, the eroded shoulders drop past the game's 29 cm depth limit.
  // Feather both ramps back to the original trail. No change to OSM data.
  if(x>467&&x<485&&z>1448&&z<1514){
    const d=x-fordLine(z),along=weight(z-1481,17,32);
    // Let runoff scallop the banks outside the tyre corridor. Both the
    // depth map and the terrain mesh sample this contour, including at dusk.
    const bank=1-weight(d,2.55,4.35);
    const wash=sin(1.37*z+.63*d)*.28+.17*cos(3.21*z-1.42*d)+.075*sin(6.6*z+1.9*d);
    const w=weight(d+bank*wash,2.52,6.6)*along;
    const edge=1-weight(d,1.19,2.07);
    const shelf=-.112-.046*sin(z*.44)-.021*cos(z*.97+d)-.028*out.rut;
    out.ford=w;
    out.y+=(shelf-.289*edge-out.y)*w;
    out.y+=bank*.117*wash*along*weight(d,5.6,6.9);
    out.bog*=1-.8*w;
    out.sand=max(out.sand,w);
  }
  return out;
}

