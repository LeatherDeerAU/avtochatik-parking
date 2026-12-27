import {gateX} from './sections.js';
import {clamp,regionFor} from './ground.js';
import {itinerary,nextGate,stages} from './trophy.js';
export const colors=['#f5d477','#aff486','#ffac76'];
// One projection for painting and hit-testing. A marker on top of a start
// must never turn a click intended for a driver into a jump or lost attempt.
function fullScale(w,h,zone){
  const [,,width,height]=regionFor(zone).overview;
  return Math.min(w/width,h/height);
}
export function overviewPoint(w,h,x,z,zone=1){
  const scale=fullScale(w,h,zone),[u,v]=regionFor(zone).overview;
  return {x:w/2+(x-u)*scale,z:h/2+(z-v)*scale};
}
export function mapPick(w,h,x,z,markers,zone=1){
  const {stops}=regionFor(zone);
  // Use the last actually displayed positions, even between network ticks.
  let nearest,dist=22;
  for(const p of markers){
    if(p.label&&Math.abs(p.label.x-x)<p.label.w/2&&Math.abs(p.label.z-z)<16)return {id:p.id};
    const d=Math.hypot(p.x-x,p.z-z);
    if(d<=dist){nearest=p;dist=d;}
  }
  if(nearest)return {id:nearest.id};
  dist=fullScale(w,h,zone)*66;
  for(const [i,[,u,v]] of stops.entries()){
    const p=overviewPoint(w,h,u,v,zone),d=Math.hypot(p.x-x,p.z-z);
    if(d<dist){nearest={stop:i};dist=d;}
  }
  return nearest;
}
export function bearing(own,peer){
  const dx=peer.x-own.x,dz=peer.z-own.z;
  return {radians:own.yaw-Math.atan2(dx,dz),metres:Math.round(Math.hypot(dx,dz))};
}
// Try short leader lines on either side first. Stop names and other drivers
// reserve their rectangles. In a crowd the full roster stays available.
function caption(p,occupied,w,h,width){
  for(let n=0;n<6;n++)for(const dz of [0,-35,35,-70,70])for(const side of [-1,1]){
    const x=p.x+side*(width/2+26+n*38),z=p.z+dz;
    if(x-width/2<5||x+width/2>w-5||z<20||z>h-20)continue;
    if(occupied.some(q=>Math.abs(x-q.x)<(width+q.w)/2+5&&Math.abs(z-q.z)<32))continue;
    const box={x,z,w:width};
    occupied.push(box);return box;
  }
}
// Build world-space paths lazily once. Chart and mini-map share the data
// but not the projection, line weight, hit boxes or selected player.
const shapes=new WeakMap();
function shape(points){
  let entry=shapes.get(points);
  if(!entry){
    const path=new Path2D();
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
    for(const [x,z] of points){
      path.lineTo(x,z);
      x0=Math.min(x,x0);x1=Math.max(x,x1);z0=Math.min(z,z0);z1=Math.max(z,z1);
    }
    entry={path,x0,x1,z0,z1};shapes.set(points,entry);
  }
  return entry;
}
export function plot(ctx,route,pose,overview,peers,names,choice,trophy,run,target=null,zone=1,guide,center){
  const {map:shapki,stops,sections}=regionFor(zone);
  const w=ctx.canvas.width,h=ctx.canvas.height;
  const close=sections.some(s=>Math.abs(pose.x-s.x)<16&&Math.abs(pose.z-s.start+25)<52);
  const scale=overview?fullScale(w,h,zone):center?.scale??(close||pose.rope?3.2:1.47);
  const origin=overview?overviewPoint(w,h,0,0,zone):{x:w/2-(center??pose).x*scale,z:h/2-(center??pose).z*scale};
  const X=x=>origin.x+x*scale;
  const Z=z=>origin.z+z*scale;
  ctx.save();
  ctx.fillStyle='#213e36';ctx.fillRect(0,0,w,h);
  function stroke(p,color,width,fill){
    if(!overview&&p.length>2&&typeof Path2D!=='undefined'){
      const {path,x0,x1,z0,z1}=shape(p);
      if(X(x0)>w+width||X(x1)<-width||Z(z0)>h+width||Z(z1)<-width)return;
      ctx.save();
      ctx.translate(origin.x,origin.z);ctx.scale(scale,scale);
      if(fill){ctx.fillStyle=fill;ctx.fill(path)}
      const dash=ctx.getLineDash();
      if(dash.length)ctx.setLineDash(dash.map(d=>d/scale));
      ctx.strokeStyle=color;ctx.lineWidth=width/scale;ctx.stroke(path);ctx.restore();
      return;
    }
    ctx.beginPath();
    for(let i=0;i<p.length;i++){
      const [x,z]=p[i];if(i)ctx.lineTo(X(x),Z(z));else ctx.moveTo(X(x),Z(z));
    }
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  ctx.lineJoin=ctx.lineCap='round';
  if(overview)for(let i=-500;i<2300;i+=100){
    stroke([[i,-300],[i,2200]],'#c5e1bc15',1);
    stroke([[-500,i],[1900,i]],'#c5e1bc15',1);
  }
  for(const p of shapki.lake)stroke(p,'#71babf',1.8,'#255872');
  for(const p of shapki.island)stroke(p,'#7ca49a',1,'#213e36');
  for(const p of shapki.trail)stroke(p,'#557867',1.35);
  for(const p of shapki.track)stroke(p,'#96a18b',2.4);
  for(const p of shapki.road)stroke(p,'#c7c3ad',5.5);
  for(const i of trophy||guide?.touring?[0,1,2]:[0,1,2,route])for(const s of shapki.routes[i]){
    ctx.setLineDash(s.game?[9,7]:[]);
    const on=i===route&&!trophy&&!guide?.touring;
    stroke(s.p,on?colors[i]:'#d7dcc686',on?6:3);
  }
  ctx.setLineDash([]);
  for(const s of sections){
    stroke(s.path,'#271d14',overview?8:9);
    ctx.setLineDash([6,3]);stroke(s.path,s.color,overview?5:6);ctx.setLineDash([]);
    if(!overview)for(const z of s.markers)stroke([[gateX(s,z)-2.4,z],[gateX(s,z)+2.4,z]],'#fff9cb',2.4);
  }
  if(trophy){
    for(const {game,p} of itinerary){
      stroke(p,'#493318',overview?8:10);
      ctx.setLineDash(game?[9,3]:[]);
      stroke(p,'#ffb441',overview?5:6);
      ctx.setLineDash([]);
      for(let i=1;i<p.length;i++){
        const [x,z]=p[i-1],[u,v]=p[i],d=Math.hypot(u-x,v-z)*scale;
        if(d<18)continue;
        const a=Math.atan2(v-z,u-x);
        for(let l=13;l<d-5;l+=45){
          const cx=X(x)+Math.cos(a)*l,cz=Z(z)+Math.sin(a)*l;
          if(cx<0||cx>w||cz<0||cz>h)continue;
          ctx.save();ctx.translate(cx,cz);ctx.rotate(a);
          ctx.beginPath();ctx.moveTo(-3,-5);ctx.lineTo(3,0);ctx.lineTo(-3,5);
          ctx.lineWidth=2.3;ctx.strokeStyle='#fff9dd';ctx.stroke();ctx.restore();
        }
      }
    }
    const gate=nextGate(trophy.leg,run);
    if(gate){
      ctx.strokeStyle='#fff';ctx.lineWidth=2.5;
      ctx.beginPath();ctx.arc(X(gate.x),Z(gate.z),overview?12:9,0,Math.PI*2);ctx.stroke();
    }
  }
  guide?.map(ctx,X,Z,overview,Math.ceil(215/scale));
  const occupied=[],markers=[];
  if(overview){
    ctx.font='600 15px system-ui';ctx.textAlign='center';ctx.fillStyle='#b9e8ea';
    if(zone===2){
      ctx.fillText('Карьер 1',X(200),Z(274));
      ctx.fillStyle='#cee0bd';ctx.font='600 17px system-ui';ctx.fillText('41А-003',X(544),Z(546));
    }else{
      ctx.fillText('4-й карьер',X(172),Z(1400));ctx.fillText('5-й карьер',X(771),Z(1425));
    }
    ctx.textAlign='left';ctx.font='bold 17px system-ui';
    for(const [i,[name,x,z]] of stops.entries()){
      const left=zone===2?false:i===5||i===7||i===6||i===10,dy=zone===2?[26,4,-15,17,-12,28][i]:[12,19,21,-4,4,-10,20,-12,4,8,7][i]??0;
      const tx=X(x)+(left?-16:16),ty=Z(z)+dy;
      ctx.textAlign=left?'right':'left';
      ctx.fillStyle=sections[i-7]?.color??'#fffae5';ctx.beginPath();ctx.arc(X(x),Z(z),6,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#122720';ctx.lineWidth=5;
      const step=trophy&&i>=7?stages.indexOf(sections[i-7]):-1;
      const title=step<0?name:(step<trophy.leg?'✓ ':step+1+' · ')+name;
      const width=ctx.measureText(title).width;
      occupied.push({x:tx+(left?-1:1)*width/2,z:ty-6,w:width},{x:X(x),z:Z(z),w:16});
      ctx.strokeText(title,tx,ty);ctx.fillText(title,tx,ty);
    }
    ctx.textAlign='left';
    ctx.fillText('↑ С',20,32);
    ctx.font='14px system-ui';ctx.fillText('250 м',18,h-29);ctx.fillRect(18,h-21,250*scale,2);
  }
  if(!overview&&(pose.rope||choice)){
    const c=pose.rope||choice;
    ctx.setLineDash(pose.rope?[]:[4,4]);
    stroke([[pose.x,pose.z],[c.x,c.z]],'#ffca53',3);
    ctx.setLineDash([]);
    ctx.fillStyle='#ffca53';ctx.beginPath();ctx.arc(X(c.x),Z(c.z),6,0,Math.PI*2);ctx.fill();
  }
  // Pin distant drivers to the map rim with a bearing and range. Never
  // confuse their cyan markers with the amber winch target.
  const mate=peers.find(p=>p.id===target);
  for(const p of mate?[...peers.filter(p=>p!==mate),mate]:peers){
    const u=X(p.x)-w/2,v=Z(p.z)-h/2;
    const k=Math.max(1,Math.abs(u)/(w/2-13),Math.abs(v)/(h/2-14));
    const x=w/2+u/k,z=h/2+v/k;
    const name=names.get(p.id)||'#'+p.id;
    if(p===mate){
      ctx.save();
      ctx.setLineDash([5,6]);
      stroke([[pose.x,pose.z],[p.x,p.z]],'#93f6ffba',2.4);
      ctx.setLineDash([]);
      ctx.beginPath();ctx.arc(x,z,overview?21:13,0,Math.PI*2);
      ctx.lineWidth=6;ctx.strokeStyle='#102523';ctx.stroke();
      ctx.lineWidth=3.4;ctx.strokeStyle='#b9ffff';ctx.stroke();
      ctx.restore();
    }
    ctx.save();ctx.translate(x,z);ctx.rotate(k>1?Math.atan2(-u,v):-p.yaw);
    ctx.fillStyle=p.assist?'#c2ff76':'#61ecff';ctx.strokeStyle='#102523';ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(0,12);ctx.lineTo(-8,-9);ctx.lineTo(0,-6);ctx.lineTo(8,-9);ctx.closePath();
    ctx.stroke();ctx.fill();ctx.restore();
    if(overview){
      markers.push({id:p.id,x,z,name,assist:p.assist});
      occupied.push({x,z,w:31});
    }else if(!mate&&(k>1||peers.length<=3)||p.assist&&p!==mate){
      const d=Math.round(Math.hypot(pose.x-p.x,pose.z-p.z));
      const label=name.slice(0,11)+' · '+d+' м';
      ctx.font='bold 15px system-ui';ctx.textAlign='center';
      ctx.lineWidth=4;ctx.strokeStyle='#102421';ctx.fillStyle=p.assist?'#d7ffa2':'#9af2ff';
      const inset=ctx.measureText(label).width/2+4;
      const tx=clamp(x,inset,w-inset),tz=z<40?z+26:z-18;
      ctx.strokeText(label,tx,tz);ctx.fillText(label,tx,tz);
    }
  }
  if(overview){
    occupied.push({x:X(pose.x),z:Z(pose.z),w:30});
    ctx.font='bold 20px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    // Reserve room for the pinned driver before placing the rest.
    for(let i=markers.length-1;i>=0;i--){
      const p=markers[i];
      p.label=caption(p,occupied,w,h,Math.min(203,ctx.measureText(p.name).width)+22);
      if(!p.label)continue;
      const {x,z,w:width}=p.label;
      const tint=p.assist?'#dcff9e':'#b0f6ff';
      ctx.strokeStyle=tint;ctx.lineWidth=1.6;
      ctx.beginPath();ctx.moveTo(p.x,p.z);ctx.lineTo(x,z);ctx.stroke();
      ctx.fillStyle=target===p.id?tint:'#0b2126f0';
      ctx.beginPath();ctx.roundRect(x-width/2,z-14,width,28,7);ctx.fill();ctx.stroke();
      ctx.fillStyle=target===p.id?'#112725':tint;ctx.fillText(p.name,x,z,203);
    }
  }
  ctx.translate(X(pose.x),Z(pose.z));ctx.rotate(-pose.yaw);
  ctx.fillStyle='#081622';ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.moveTo(0,11);ctx.lineTo(-8,-9);ctx.lineTo(0,-6);ctx.lineTo(8,-9);ctx.closePath();
  ctx.fillStyle='#fffbe7';ctx.fill();ctx.restore();
  return markers;
}

