import {streets} from './assets/polustrovo.js';
import {extension} from './assets/feodosiyskaya.js';
import {createParkingLayout, distanceToSegment, pointInRing} from './parking-layout.js';

export const districtWays=new Set(extension.roads.map(r=>r.id));
// The last two transverse aisles connect rows. Keep their entire width open.
const roads=extension.roads.map(r=>({...r,tags:{service:r.aisle&&r.id<514898809?'parking_aisle':'driveway'}}));
// OSM has a 6 × 8 m building in the apron with no storey count.
export const apronBuilding='505659751';
export const blocks=extension.buildings.map(f=>String(f.properties.osmId)===apronBuilding?
  {...f,properties:{...f.properties,levels:1}}:f);
const outlines=extension.buildings.map(f=>f.geometry.coordinates[0]);
const axes=new Map([...streets,...roads].map(r=>[r.id,r.line]));
const quay=axes.get(31402901),turn=axes.get(31388399)[0];
const junction=quay.findIndex(p=>Math.hypot(p[0]-turn[0],p[1]-turn[1])<.2);
export const districtLoop=[31388399,516999335,362902853,663975588,362902844,242614490,33551634,118523899]
  .flatMap(id=>axes.get(id)).concat(quay.slice(0,junction+1));
const arterials=roads.filter(r=>r.lanes>1);
export function onAvenue(p,margin=0){
  return roads.some(r=>r.line.some((q,i)=>i&&distanceToSegment(p,r.line[i-1],q)<r.width/2+margin));
}

// Roads and forecourts enter the campus polygon union before triangulation.
// The outer car park is planned independently to preserve race and task bays.
export function layDistrict({polygon,flatStrip,asphalt,paving,markings,mapFeatures}){
  for(const ring of extension.parking){
    polygon(ring,asphalt);
    mapFeatures.push({kind:'parking',ring});
  }
  const forecourt=extension.parking[0];
  for(let i=3;i<forecourt.length;i++)flatStrip(forecourt[i-1],forecourt[i],2.65,paving,.18);
  for(const {id,line,width,lanes,aisle} of roads){
    mapFeatures.push({kind:'road',line,width});
    if(aisle)continue;
    let offset=0;
    for(let i=1;i<line.length;i++){
      const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z;
      const len=Math.hypot(dx,dz);
      if(len<.1)continue;
      const at=(d,u=0)=>[x+(d*dx+u*dz)/len,z+(d*dz-u*dx)/len];
      flatStrip(at(-1.25),at(len+1.25),width,asphalt);
      flatStrip(at(-.85),at(len+.85),width+(lanes>1?4:1),paving,lanes>1?.18:.09);
      if(lanes>1){
        // Keep the 8 m rhythm continuous even where OSM adds nodes at crossings.
        for(let l=1;l<lanes;l++){
          const side=width*(l/lanes-.5);
          for(let d=Math.ceil((offset-2.6)/8)*8-offset;d<len;d+=8){
            const start=Math.max(d,0),end=Math.min(d+2.6,len);
            if(start<end&&offset+start>5&&(i!==line.length-1||len-end>5))
              flatStrip(at(start,side),at(end,side),.125,markings,.11);
          }
        }
        if(id===31388399)for(const edge of [1,-1]){
          const side=edge*(width/2-.23);
          if(len>18)flatStrip(at(2,side),at(len-2,side),.105,markings,.11);
        }
      }
      offset+=len;
    }
  }
  const plan=createParkingLayout({roads,parkings:extension.parking,buildings:outlines});
  for(const [a,b] of plan.markings)flatStrip(a,b,.095,markings,.109);
  return plan;
}

export function furnishDistrict({group,box,cylinder,sign,material,colliders,lights,lampGlow,treePositions,clearOfObjects}){
  const steel=material('#555e63',.55,.46),caseMat=material('#2f3940',.38,.2);
  // The Jimny speed task starts on Zhukova. Its braking zone
  // extends across the inside shoulder just before Piskaryovsky.
  const clearance=([x,z])=>z>-395&&z<57&&Math.abs(x-(229+(z+377)*Math.tan(.059)))<3.2;
  const free=p=>!clearance(p)&&!onAvenue(p,.85)&&![...outlines,...extension.parking].some(r=>pointInRing(p,r));
  for(let i=treePositions.length-1;i>=0;i--){
    if(!free(treePositions[i]))treePositions.splice(i,1);
  }
  const poles=[];
  for(const {id,line,width} of arterials){
    if(![31388399,516999335,516999336,1409328916,1409328917,362902853,362902849].includes(id))continue;
    // The local right vector of a lane points to its outer pavement.
    let next=16,n=0;
    for(let i=1;i<line.length;i++){
      const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z;
      const len=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
      for(;next<len;next+=10,n++){
        const side=id===31388399?(n%2?1:-1):-1;
        const at=u=>[x+(dx*next+dz*side*u)/len,z+(dz*next-dx*side*u)/len];
        const p=at(width/2+1.35);
        if(n%3===0&&free(p)&&!poles.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<10)){
          const [a,b]=at(width/2-.13),[u,v]=at(width/2-1.42);
          cylinder(group,.066,.136,7.36,steel,p[0],3.82,p[1],8);
          cylinder(group,.169,.207,.89,caseMat,p[0],.57,p[1],8);
          box(group,3.15,.095,.105,steel,a,7.46,b).rotation.y=yaw;
          box(group,.98,.17,.4,caseMat,u,7.45,v).rotation.y=yaw;
          box(group,.93,.055,.35,lampGlow,u,7.345,v).rotation.y=yaw;
          poles.push(p);lights.push([u,v,7.32]);colliders.push({x:p[0],z:p[1],radius:.18});
        }
        const t=at(width/2+4.25+(n%3)*.65);
        if(free(t)&&clearOfObjects(t)&&treePositions.every(q=>Math.hypot(q[0]-t[0],q[1]-t[1])>5.8))treePositions.push(t);
      }
      next-=len;
    }
  }
  function board(text,x,z,yaw,w=4.8){
    if(onAvenue([x,z],.7))return;
    cylinder(group,.061,.086,3.73,steel,x,1.94,z,8);
    box(group,w+.12,1.22,.13,caseMat,x,3.35,z).rotation.y=yaw;
    sign(group,text,w,1.11,x+.071*Math.sin(yaw),3.35,z+.071*Math.cos(yaw),
      {background:'#19548a',color:'#ffffff',size:41}).rotation.y=yaw;
    colliders.push({x,z,radius:.1});
  }
  // Replace the default tall block with a low service pavilion and fascia.
  const fascia=material('#264b62',.44,.32);
  const yaw=.135;
  box(group,6.7,.48,8.48,fascia,155,3.55,-513.24).rotation.y=yaw;
  for(const edge of [1,-1]){
    const a=155+edge*4.29*Math.sin(yaw),b=-513.24+edge*4.29*Math.cos(yaw);
    sign(group,'P   /   ФЕОДОСИЙСКАЯ',5.38,.42,a,3.54,b,
      {background:'#264b62',color:'#ffffff',size:22}).rotation.y=yaw+(edge<0?Math.PI:0);
  }
  for(const [x,z] of [[115,-520],[145,-523.8],[184,-527.6],[142,-460],[178,-464],[210,-488]]){
    if(onAvenue([x,z],.6))continue;
    cylinder(group,.066,.136,6.48,steel,x,3.36,z,8);
    cylinder(group,.2,.26,.9,caseMat,x,.57,z,8);
    cylinder(group,.82,.6,.23,caseMat,x,6.52,z,16);
    cylinder(group,.54,.49,.09,lampGlow,x,6.36,z,16);
    lights.push([x,z,6.34]);colliders.push({x,z,radius:.26});
  }
  board('↑  ФЕОДОСИЙСКАЯ',255,-198,.06);
  board('←  СВЕРДЛОВСКАЯ',236,-517,.02);
  board('ПАРКОВКА  →',67,-526.6,-1.45);
  board('Р',109,-512,-1.58,1.1);
  board('←  ЖУКОВА',250,-560,1.69);
  board('→  ФЕОДОСИЙСКАЯ',-258,-459,.25);
  board('ПИСКАРЁВСКИЙ  →',451,-69,Math.PI);
  board('↑  ПОЛЮСТРОВСКИЙ',468,-127,.03);
  for(const x of [124,173,191])board('Р',x,-521-(x-106)*.111,0,1.15);
}
