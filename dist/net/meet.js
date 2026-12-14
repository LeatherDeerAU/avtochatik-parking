import {courses} from '../courses.js?v=poly1';
import {carDescriptions} from '../vehicles.js?v=drive1';
import {drawBenoisMap} from '../benois.js?v=poly1';

const $=id=>document.getElementById(id);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const text=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function meet(campus,clearInput,notify){
  const panel=$('meet-panel'),list=$('meet-list'),canvas=$('meet-map'),ctx=canvas.getContext('2d');
  const menu=$('meet-buttons'),invite=$('meet-invite'),pin=$('meet-pin');
  const rows=new Map();
  let session,own,peers=[],target=null,last=0,stamp='',points=[];
  const name=id=>session.names.get(id)||'Игрок '+id;
  function close(){
    panel.close();
    $('world').focus({preventScroll:true});
  }
  function reset(){
    if(panel.open)close();
    menu.hidden=invite.hidden=pin.hidden=true;
    session=own=target=null;
    peers=[];stamp='';last=0;
    rows.clear();list.replaceChildren();
  }
  function choose(id){
    target=target===id?null:id;
    close();
    if(!target)pin.hidden=true;
    else guide();
  }
  function guide(){
    const p=peers.find(v=>v.id===target);
    pin.hidden=!p;
    if(!p)return;
    const heading=own.yaw-Math.atan2(p.x-own.x,p.z-own.z);
    pin.firstElementChild.style.transform='rotate('+heading+'rad)';
    text(pin.querySelector('b'),name(p.id)+' · '+Math.round(distance(own,p))+' м');
  }
  function plot(){
    const all=[own,...peers],xs=all.map(p=>p.x),zs=all.map(p=>p.z);
    const x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
    const k=Math.min(5,600/(x1-x0||1),420/(z1-z0||1));
    const x=n=>360+(n-(x0+x1)/2)*k,y=n=>260+(n-(z0+z1)/2)*k;
    ctx.fillStyle='#d7decd';ctx.fillRect(0,0,720,520);
    drawBenoisMap(ctx,x,y,k,campus);
    points=[];
    for(const p of peers){
      const marked=p.id===target;
      const a=x(p.x),b=y(p.z);
      ctx.beginPath();ctx.arc(a,b,marked?16:12,0,2*Math.PI);
      ctx.fillStyle=marked?'#fff040':'#31ceff';ctx.fill();
      ctx.strokeStyle='#102436';ctx.lineWidth=5;ctx.stroke();

      points.push({id:p.id,x:a,y:b});
    }
    // A green ring remains visible even when two cars share a map pixel.
    const cx=x(own.x),cy=y(own.z);
    ctx.beginPath();ctx.arc(cx,cy,20,0,Math.PI*2);
    ctx.strokeStyle='#102436';ctx.lineWidth=10;ctx.stroke();
    ctx.strokeStyle='#b8ff57';ctx.lineWidth=6;ctx.stroke();
    const labels=[{x:cx,y:cy,w:45}];
    ctx.font='bold 22px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
    for(const p of points){
      const title=name(p.id),w=Math.min(230,ctx.measureText(title).width+24);
      const a=clamp(p.x,6+w/2,714-w/2);
      const b=Array.from({length:24},(_,i)=>p.y+(i%2?1:-1)*40*(1+(i>>1)))
        .find(v=>v>=22&&v<=498&&!labels.some(l=>Math.abs(l.x-a)<(l.w+w)/2+4&&Math.abs(l.y-v)<38));
      if(b===undefined)continue;
      labels.push({x:a,y:b,w});
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(a,b);ctx.strokeStyle='#152437';ctx.lineWidth=2;ctx.stroke();
      ctx.fillStyle='#112237f0';ctx.beginPath();ctx.roundRect(a-w/2,b-17,w,34,8);ctx.fill();
      ctx.fillStyle=p.id===target?'#ffdc24':'#fff';ctx.fillText(title,a,b,206);
      p.label={a,b,w};
    }
  }
  canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect();
    const x=(e.clientX-rect.left)*720/rect.width,y=(e.clientY-rect.top)*520/rect.height;
    const p=points.find(p=>p.label&&Math.abs(p.label.a-x)<p.label.w/2&&Math.abs(p.label.b-y)<18)
      ??points.filter(p=>Math.hypot(p.x-x,p.y-y)<21).sort((a,b)=>distance(a,{x,z:y})-distance(b,{x,z:y}))[0];
    if(p)choose(p.id);
  };
  function render(){
    plot();
    for(const [id,row] of rows)if(!peers.some(p=>p.id===id)){row.remove();rows.delete(id);}
    $('meet-empty').hidden=!!peers.length;
    for(const p of peers){
      let row=rows.get(p.id);
      if(!row){
        row=document.createElement('button');
        row.append(document.createElement('b'),document.createElement('span'));
        row.onclick=()=>choose(p.id);
        list.append(row);rows.set(p.id,row);
      }
      text(row.firstChild,name(p.id));
      text(row.lastChild,carDescriptions[p.model].name+' · '+Math.round(distance(own,p))+' м · '+(target===p.id?'Снять метку':'Отметить'));
      row.setAttribute('aria-pressed',String(target===p.id));
    }
  }
  function act(action){
    if(session?.client?.state)session.send(JSON.stringify({action,key:session.lobby?.key,course:$('meet-track').value}));
    close();
  }
  function lobby(){
    const l=session.lobby;
    const key=JSON.stringify(l);
    if(key===stamp)return;
    const old=stamp;
    stamp=key;
    invite.hidden=!l;
    $('meet-create').hidden=!!l;
    $('meet-current').hidden=!l;
    if(!l){
      if(old&&old!=='null')notify('Сбор закрыт');
      return;
    }
    const host=l.ids[0]===session.id,inRace=l.ids.includes(session.id);
    const track=courses.find(t=>t.id===l.course).title;
    const line=track+' · '+l.ids.length+'/'+l.limit;
    text(invite,(host?'Мой заезд':inRace?'В заявке':name(l.ids[0])+' зовёт')+' · '+line+'  ↗');
    text($('meet-title'),line);
    text($('meet-names'),l.ids.map(name).join(' · '));
    $('meet-join').hidden=inRace;
    $('meet-join').disabled=l.ids.length>=l.limit;
    $('meet-leave').hidden=!inRace;
    text($('meet-leave'),host?'Отменить сбор':'Выйти из заявки');
    $('meet-start').hidden=!host;
    $('meet-start').disabled=l.ids.length<2;
    text($('meet-start'),l.ids.length<2?'Ждём второго игрока':'Начать заезд');
  }
  function open(){
    if(!session||!own)return;
    clearInput();render();lobby();
    panel.showModal();
  }
  $('meet-open').onclick=invite.onclick=open;
  $('meet-close').onclick=close;
  pin.onclick=()=>choose(target);
  for(const t of courses)$('meet-track').add(new Option(t.title,t.id));
  $('meet-create-btn').onclick=()=>act('create');
  for(const action of ['join','leave','start'])$('meet-'+action).onclick=()=>act(action);
  function update(s,me,others,now){
    if(!s.driver)return;
    session=s;own=me;peers=others;
    menu.hidden=false;
    text($('meet-count'),String(peers.length+1));
    if(target&&!session.names.has(target)){target=null;notify('Игрок вышел с парковки');}
    guide();lobby();
    if(panel.open&&now-last>180){last=now;render();}
  }
  return {update,open,reset,get blocked(){return panel.open;},get target(){return target;}};
}

// Keep off-screen drivers on the edge of the local map.
export function radar(ctx,peers,x,z,target){
  const dot=(p,marked)=>{
    const dx=x(p.x)-148,dz=z(p.z)-100,k=Math.max(1,Math.abs(dx)/132,Math.abs(dz)/84);
    const radius=Math.hypot(dx,dz);
    const scale=radius<21?21/(radius||1):1/k;
    ctx.save();ctx.translate(148+(radius?dx*scale:21),100+dz*scale);
    ctx.rotate(k>1?Math.atan2(-dx,dz):-p.yaw);
    ctx.fillStyle=marked?'#ffe12d':'#3be5ff';
    ctx.strokeStyle='#102332';ctx.lineWidth=3;
    if(marked){
      ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.stroke();
    }
    ctx.beginPath();ctx.moveTo(0,10);ctx.lineTo(-7,-6);ctx.lineTo(0,-3);ctx.lineTo(7,-6);ctx.closePath();
    ctx.fill();ctx.stroke();ctx.restore();
  };
  for(const p of peers)if(p.id!==target)dot(p,false);
  const selected=peers.find(p=>p.id===target);
  if(selected)dot(selected,true);
}
