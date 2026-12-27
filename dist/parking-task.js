import {titleName} from './net/titles.js?v=tasks1';
import * as THREE from 'three';
import {bayLength,bayWidth,parked,taskById} from './net/tasks.js';
import {carDescriptions} from './vehicles.js?v=drive1';

export function parkingTask(scene,camera){
  const group=new THREE.Group(),panel=document.getElementById('task-hud');
  const paint=new THREE.MeshBasicMaterial({color:0xbaff57,toneMapped:false});
  const wash=new THREE.MeshBasicMaterial({color:0x93f647,transparent:true,opacity:.22,depthWrite:false});
  function strip(x,z,w,d,mat,y=.148){
    const part=new THREE.Mesh(new THREE.PlaneGeometry(w,d),mat);
    part.rotation.x=-Math.PI/2;part.position.set(x,y,z);
    group.add(part);
  }
  strip(0,0,bayWidth,bayLength,wash,.143);
  for(const sign of [-1,1]){
    strip(sign*bayWidth/2,0,.09,bayLength,paint);
    strip(0,sign*bayLength/2,bayWidth,.09,paint);
  }
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#13262f';ctx.strokeStyle='#bcff61';ctx.lineWidth=7;
  ctx.beginPath();ctx.roundRect(16,6,96,92,19);ctx.fill();ctx.stroke();
  ctx.fillStyle='#bcff61';ctx.font='bold 80px Arial';ctx.textAlign='center';ctx.fillText('P',64,81);
  ctx.beginPath();ctx.moveTo(48,103);ctx.lineTo(80,103);ctx.lineTo(64,124);ctx.fill();
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const sign=new THREE.Sprite(new THREE.SpriteMaterial({map,depthWrite:false,toneMapped:false}));
  group.add(sign);
  group.traverse(o=>o.layers.set(3));
  camera.layers.enable(3);
  group.visible=false;
  scene.add(group);
  let reverse=false,bay,completed=false,until=0;
  function clear(){
    reverse=false;
    group.visible=false;panel.hidden=true;completed=false;bay=null;until=0;
  }
  function award({earned,completed:key,done,unlocked}){
    if(done){completed=done.includes('parking')&&!reverse;return;}
    const task=taskById[key];
    panel.textContent=unlocked?.length?'★ '+unlocked.map(titleName).join(' · '):earned.length?'✓ '+task.title+' · +'+task.sp+' SP':'✓ '+task.title+' · Уже выполнено';
    panel.hidden=false;
    until=performance.now()+4500;
    if((key==='parking'&&!reverse)||unlocked?.includes('reverse')){reverse=false;group.visible=false;completed=true;}
  }
  function preview(place,own){
    bay=place;
    const distance=Math.hypot(own.x-place.x,own.z-place.z);
    group.visible=distance<75;
    if(group.visible){
      group.position.set(bay.x,0,bay.z);
      group.rotation.y=bay.yaw;
      sign.visible=distance>3;
      sign.scale.setScalar(Math.max(.9,distance*.065));
      sign.position.y=2.65+.08*Math.sin(performance.now()*.004);
    }
  }
  function update(session,own){
    if(!session.driver||!session.bay)return;
    const now=performance.now();
    if(session.launch==='garage'){
      group.visible=false;
      if(now>=until)panel.hidden=true;
      return;
    }
    bay=session.bay;
    const distance=Math.hypot(own.x-bay.x,own.z-bay.z);
    if(!completed)preview(bay,own);else group.visible=false;
    if(now<until)return;
    panel.hidden=true;
    if(session.launch==='brick'&&!session.brickDone){
      panel.textContent='Аэродинамика кирпича · '+Math.floor(own.speed*3.6)+' / 100 км/ч';
      panel.hidden=false;
    }else if(!completed&&(reverse||session.launch==='parking'||distance<4)){
      panel.hidden=false;
      const angle=Math.atan2(bay.x-own.x,bay.z-own.z)-own.yaw;
      const dir=['↑','↖','←','↙','↓','↘','→','↗'][(Math.round(angle*4/Math.PI)%8+8)%8];
      const speed=Math.hypot(own.speed,own.lateral);
      const car=carDescriptions[own.model];
      if(reverse&&distance<2&&speed<.27){
        const angle=Math.asin(Math.abs(Math.sin(own.yaw-bay.yaw)))*180/Math.PI;
        panel.textContent=parked(own,car,bay)&&angle<=6&&distance<=.25?'Стой 2 секунды · Задний ход':
          'До центра '+Math.round(distance*100)+' см · Угол '+angle.toFixed(1)+'°';
      }else if(parked(own,car,bay))panel.textContent='На месте · Стой 2 секунды';
      else if(distance<2&&speed>.27)panel.textContent='Тормози · До центра '+Math.round(distance*100)+' см';
      else if(distance<2){
        const ahead=(bay.x-own.x)*Math.sin(own.yaw)+(bay.z-own.z)*Math.cos(own.yaw);
        const turn=Math.abs(Math.sin(own.yaw-bay.yaw));
        const side=Math.abs((own.x-bay.x)*Math.cos(bay.yaw)-(own.z-bay.z)*Math.sin(bay.yaw));
        panel.textContent=side+car.length/2*turn+car.halfWidth>bayWidth/2||turn>.32?
          'Выровняй машину · Центр '+dir+' '+Math.round(distance*100)+' см':
          (ahead>0?'Вперёд':'Назад')+' на '+Math.round(Math.abs(ahead)*100)+' см до центра';
      }else panel.textContent=(reverse?'Задним ходом · ':'Последнее место · ')+dir+' '+Math.round(distance)+' м';
    }
  }
  function draw(ctx,x,z){
    if(!group.visible)return;
    ctx.save();ctx.translate(x(bay.x),z(bay.z));
    ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.fillStyle='#122634';ctx.fill();
    ctx.fillStyle='#c2ff59';ctx.font='bold 15px Arial';ctx.textAlign='center';ctx.fillText('P',0,5);
    ctx.restore();
  }
  return {update,award,preview,clear,draw,begin(key){reverse=key==='reverse';}};
}
