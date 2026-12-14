import * as T from 'three';

function paint(width,height,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  draw(canvas.getContext('2d'),width,height);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

// Paint the guide only inside the current sector. Never bake race props
// into the campus or obstacle map.
export function raceLights(scene){
  const root=new T.Group();
  scene.add(root);
  root.visible=false;
  const plane=new T.PlaneGeometry(1,1);
  function card(parent,material,w,h,x,y,z,flat=false){
    const o=new T.Mesh(plane,material);
    o.position.set(x,y,z);
    o.scale.set(w,h,1);
    if(flat)o.rotation.x=-Math.PI/2;
    else o.rotation.y=Math.PI;
    parent.add(o);
    return o;
  }
  function ink(map,add=false){
    return new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide,
      toneMapped:false,blending:add?T.AdditiveBlending:T.NormalBlending});
  }
  const gradient=paint(192,192,(ctx)=>{
    const g=ctx.createRadialGradient(96,96,0,96,96,96);
    g.addColorStop(0,'#fff');g.addColorStop(.24,'#ffffff82');g.addColorStop(1,'#ffffff00');
    ctx.fillStyle=g;ctx.fillRect(0,0,192,192);
  });
  const arrow=ink(paint(192,144,ctx=>{
    ctx.shadowColor='white';ctx.shadowBlur=14;ctx.strokeStyle='white';ctx.lineWidth=15;
    for(const y of [65,110]){
      ctx.beginPath();ctx.moveTo(20,y-36);ctx.lineTo(96,y);ctx.lineTo(172,y-36);ctx.stroke();
    }
  }),true);
  const arrows=new T.InstancedMesh(plane,arrow,20);
  arrows.frustumCulled=false;
  const marker=new T.Object3D();
  root.add(arrows);
  const checker=ink(paint(512,64,ctx=>{
    for(let i=0;i<24;i++)for(let j=0;j<3;j++){
      ctx.fillStyle=(i+j)%2?'#ffffff':'#09101a';
      ctx.fillRect(i*512/24,j*64/3,22,22);
    }
  }));
  const start=card(root,checker,8,1,0,0,0,true);
  const glow=ink(gradient,true);
  const post=ink(paint(128,512,(ctx,w,h)=>{
    const g=ctx.createLinearGradient(0,0,w,0);
    for(const [x,a] of [[0,'00'],[.42,'60'],[.475,'ff'],[.525,'ff'],[.58,'60'],[1,'00']])g.addColorStop(x,'#ffffff'+a);
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation='destination-in';
    const vertical=ctx.createLinearGradient(0,0,0,h);
    vertical.addColorStop(0,'#ffffff00');vertical.addColorStop(.45,'#fff');
    ctx.fillStyle=vertical;ctx.fillRect(0,0,w,h);
  }),true);
  const group=new T.Group();
  root.add(group);
  for(const sign of [-1,1]){
    card(group,post,1.9,5.6,sign*4.4,2.8,0);
    card(group,glow,3.8,4,sign*4.4,.032,0,true);
  }
  const line=card(group,glow,13,.8,0,.026,0,true);
  const flag=card(group,checker,8.8,1.1,0,.034,0,true);
  const tile=paint(512,112,()=>{});
  const board=card(group,ink(tile),4.6,1,0,3.6,0);
  // Face the approaching car, with the caption legible from the chase view.
  function setGate(gate,index,color){
    group.position.set(gate.x,.105,gate.z);
    group.rotation.y=gate.yaw;
    glow.color.set(color);post.color.set(color);
    flag.visible=gate.lap;line.visible=!gate.lap;
    const ctx=tile.image.getContext('2d');
    ctx.clearRect(0,0,512,112);
    ctx.fillStyle='#06101eed';ctx.beginPath();
    ctx.moveTo(34,8);ctx.lineTo(510,8);ctx.lineTo(478,104);ctx.lineTo(2,104);ctx.fill();
    ctx.fillStyle=color;ctx.fillRect(110,100,290,5);
    ctx.font='italic 900 60px Arial';ctx.textAlign='center';
    ctx.fillText(gate.finish?'ФИНИШ':gate.lap?'КРУГ 2':'◆  '+String(index+1).padStart(2,'0'),256,78);
    tile.needsUpdate=true;
    board.visible=true;
  }
  const playerGlow=ink(gradient,true),rivalGlow=ink(gradient,true);
  rivalGlow.color.set('#ff5e30');
  const under=card(root,playerGlow,4.6,6,0,0,0,true);
  const other=card(root,rivalGlow,4.6,6,0,0,0,true);
  const badge=new T.Sprite(new T.SpriteMaterial({map:paint(128,64,ctx=>{
    ctx.fillStyle='#ff622c';ctx.beginPath();ctx.moveTo(20,5);ctx.lineTo(108,5);ctx.lineTo(64,58);ctx.fill();
  }),transparent:true,depthWrite:false,toneMapped:false}));
  badge.scale.set(1.05,.53,1);root.add(badge);
  let current=-1;
  function ground(item,pos,yaw){
    item.position.set(pos.x,.133,pos.z);
    item.rotation.set(-Math.PI/2,yaw,0,'YXZ');
  }
  return {
    hide(){root.visible=false;current=-1;},
    update(r,car,rival){
      const {track,index,d}=r,g=track.gates[index];
      if(!g)return;
      if(!root.visible){
        root.visible=true;
        const p=track.at(2.6);
        ground(start,p,p.yaw);
        arrow.color.set(track.color);playerGlow.color.set(track.color);
      }
      if(current!==index){current=index;setGate(g,index,g.finish?'#ffde31':track.color);}
      ground(under,car.position,car.rotation.y);
      ground(other,rival.position,rival.rotation.y);
      badge.position.copy(rival.position);badge.position.y+=2.35;
      other.visible=badge.visible=rival.visible;
      board.visible=g.d-d>4;
      start.visible=d<20;
      arrows.count=0;
      for(let j=Math.max(0,Math.ceil((d-4)/4)*4);j<Math.min(track.total,d+64);j+=4){
        const p=track.at(j);
        ground(marker,p,p.yaw);
        marker.scale.set(1.55,1.25,1);marker.updateMatrix();
        arrows.setMatrixAt(arrows.count++,marker.matrix);
      }
      arrows.instanceMatrix.needsUpdate=true;
    }
  };
}
