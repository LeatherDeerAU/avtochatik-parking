import {courses} from './courses.js';
import {lanes} from './city/lanes.js';
import {speedStart,parkingBay} from './directions.js';
import {sections,stops} from './offroad/sections.js';

export function origins(parking){
  return {parking,brick:speedStart,...Object.fromEntries(courses.map(c=>[c.id,c.at(0)])),
    ...Object.fromEntries(sections.map(s=>[s.id,{x:s.x,z:s.start,yaw:Math.PI}])),
    sand:{x:stops[0][1],z:stops[0][2],yaw:Math.PI}};
}

const xy=({x,z})=>[x,z];
let generation=0,highlight=()=>{};
export const atlas={draw,highlight:key=>highlight(key)};

// Use the same centre lines and stops as the simulation. Separate marker
// labels from their anchors, especially where the trophy shares the ford.
function draw(root,rows,sites,pick){
  const parking=sites.parking;
  const token=++generation;
  let current,region;
  root.replaceChildren();
  highlight=async key=>{
    current=key;
    const selected=rows.find(t=>t.key===key);
    if(!selected)return;
    const place=selected.place||'city';
    if(region!==place){
      region=place;
      const subset=rows.filter(t=>(t.place||'city')===place);
      const lines=[],starts=origins(parking);
      let base=[],water=[];
      if(place==='city'){
        const {routes,garageRoute}=await import('./city/flow.js');
        base=Object.values(lanes.edges);
        if(subset.some(t=>t.key==='parking')){
          const start=parking||garageRoute().at(0);
          lines.push(['parking',[xy(start),xy(parkingBay(start))]]);
        }
        lines.push(['brick',[xy(speedStart),[speedStart.x+21,speedStart.z+350]]]);
        for(const t of subset){
          const c=t.race?courses.find(c=>c.id===t.race):t.key==='metal'?routes[1]:t.key==='garage'?garageRoute():null;
          if(c)lines.push([t.key,c.points.map(xy)]);
        }
      }else{
        const {regionFor}=await import('./offroad/ground.js');
        const z=regionFor(place==='north'?2:1);
        base=[...z.map.track,...z.map.road,...z.map.trail];water=z.map.lake;
        for(const t of subset){
          if(t.tour!=null){
            const [,x,z0]=z.stops[z.stopKeys.indexOf(t.stop)];
            starts[t.key]={x,z:z0};
            lines.push([t.key,z.paths[t.tour].slice(0,t.vertices)]);
          }else if(t.key==='trophy')lines.push([t.key,(await import('./offroad/trophy.js')).trophyLine]);
          else lines.push([t.key,sections.find(s=>s.id===(t.pair?'peat':t.key)).path]);
        }
      }
      if(token!==generation||region!==place)return;
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      const w=root.clientWidth||330,h=root.clientHeight||270;
      canvas.width=w*2;canvas.height=h*2;ctx.scale(2,2);
      const all=lines.flatMap(([,points])=>points);
      const bounds=i=>[Math.min(...all.map(p=>p[i])),Math.max(...all.map(p=>p[i]))];
      const [x0,x1]=bounds(0),[z0,z1]=bounds(1);
      const scale=Math.min((w-58)/Math.max(x1-x0,80),(h-58)/Math.max(z1-z0,80));
      const X=x=>w/2+(x-(x0+x1)/2)*scale,Z=z=>h/2+(z-(z0+z1)/2)*scale;
      const path=(p,c,size,fill=false)=>{
        ctx.beginPath();for(const [x,z] of p)ctx.lineTo(X(x),Z(z));
        ctx.lineWidth=size;ctx.strokeStyle=c;ctx.stroke();
        if(fill){ctx.fillStyle=c;ctx.fill()}
      };
      const pins=[];
      for(const t of subset){
        const line=lines.find(([id])=>id===t.key)?.[1];
        const [x,z]=starts[t.key]?xy(starts[t.key]):line?.[0]||[0,0];
        const a=X(x),b=Z(z);
        let u=a,v=b;
        for(let i=0;i<200&&pins.some(p=>Math.hypot(p.u-u,p.v-v)<35);i++){
          const r=37+Math.floor(i/12)*10;
          u=Math.max(18,Math.min(w-18,a+r*Math.cos(i*Math.PI/6)));
          v=Math.max(18,Math.min(h-18,b+r*Math.sin(i*Math.PI/6)));
        }
        const el=document.createElement('button');
        el.dataset.pin=t.key;el.title=t.title;el.setAttribute('aria-label',t.title);
        el.style.left=u/w*100+'%';el.style.top=v/h*100+'%';
        el.textContent=String(rows.indexOf(t)+1).padStart(2,'0');
        el.onclick=()=>pick(t.key);pins.push({el,a,b,u,v});
      }
      root.replaceChildren(canvas,...pins.map(p=>p.el));
      root.dataset.place=place==='city'?'Петербург':place==='north'?'Карьер 1':'Шапки';
      canvas.paint=id=>{
        ctx.clearRect(0,0,w,h);ctx.lineJoin='round';
        if(place==='city'){
          for(const f of sites.features){
            if(f.line)path(f.line,'#425365',Math.max(.7,f.width*scale));
            else if(f.ring)path(f.ring,({water:'#1b475d',park:'#233e3d',parking:'#283946'})[f.kind]||'#2e4356',.4,true);
          }
          ctx.font='bold 10px Manrope';ctx.fillStyle='#b4c5d8';
          for(const [name,x,z] of [['НЕВА',-285,-138],['БЕНУА',-48,-83],['ЖУКОВА',28,-363],['САД «НЕВА»',110,406]]){
            ctx.fillText(name,X(x),Z(z));
          }
        }
        for(const p of water)path(p,'#1b475d',1,true);
        for(const p of base)path(p,'#364654',1.6);
        for(const [k,p] of lines)if(k!==id)path(p,'#788999',2);
        for(const [k,p] of lines)if(k===id)path(p,'#ffdc24',3.5);
        for(const {el,a,b,u,v} of pins){
          const on=el.dataset.pin===id;
          el.setAttribute('aria-pressed',String(on));
          ctx.strokeStyle=on?'#ffdc24':'#b0c2d1';ctx.lineWidth=1.5;
          ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(u,v);ctx.stroke();
          ctx.beginPath();ctx.arc(a,b,3,0,Math.PI*2);ctx.stroke();
        }
      };
    }
    root.firstChild?.paint?.(current);
  };
}
