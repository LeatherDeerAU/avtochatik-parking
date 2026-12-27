import * as T from 'three';
import {origins} from './mission-map.js';
import {trip,campaigns} from './route-book.js';
import {parkingBay} from './directions.js';

function label(title,color){
  const c=document.createElement('canvas');
  c.width=512;c.height=112;
  const g=c.getContext('2d');
  g.fillStyle='#07121feb';g.beginPath();g.roundRect(4,4,504,86,20);g.fill();
  g.lineWidth=6;g.strokeStyle=color;g.stroke();
  g.fillStyle=color;g.beginPath();g.moveTo(229,91);g.lineTo(283,91);g.lineTo(256,112);g.fill();
  g.font='800 44px Manrope,Arial';g.textAlign='center';g.fillStyle='white';g.fillText(title,256,61,456);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const sprite=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,toneMapped:false,fog:false}));
  sprite.position.y=3.35;return sprite;
}
export function missionSites(scene,benois){
  const button=document.getElementById('nearby');
  const box=new T.BoxGeometry(.105,2.4,.105),ring=new T.RingGeometry(2.23,2.38,48);
  let region,shown=[],near;
  const groups=new Map();
  function build(woods,ground){
    const points=origins(parking());
    if(!woods)points.parking=parkingBay(points.parking);
    const color=woods?'#92ffbb':'#ffdc24';
    const ink=new T.MeshBasicMaterial({color,toneMapped:false,side:T.DoubleSide});
    const halo=new T.MeshBasicMaterial({color,transparent:true,opacity:.18,depthWrite:false});
    const result=[];
    for(const key of campaigns[Number(woods)][2]){
      if(key==='trophy')continue; // shared start with the ford
      const {x,z,yaw}=points[key];
      const root=new T.Group();
      root.position.set(x,woods?ground.sample(x,z).y+.13:.18,z);
      root.rotation.y=yaw;
      const base=new T.Mesh(ring,ink);base.rotation.x=-Math.PI/2;root.add(base);
      for(const side of [-1,1]){
        const post=new T.Mesh(box,ink),glow=new T.Mesh(box,halo);
        post.position.set(side*2.35,1.15,0);glow.position.copy(post.position);
        glow.scale.set(3.2,1.05,3.2);root.add(post,glow);
      }
      const sign=label(key==='brick'?'Прямая Жукова':trip[key].title,color);
      root.add(sign);scene.add(root);
      result.push({root,sign,key,x,z});
    }
    return result;
  }
  function parking(){
    if(!benois.spawn.length)return;
    const [x,,z]=benois.spawn[0];
    return {x,z,yaw:benois.angles[0]};
  }
  function update(zone,p,speed,camera,ground,driving){
    if(region!==zone){
      for(const s of shown)s.root.visible=false;
      region=zone;
      if(zone&&!groups.has(zone))groups.set(zone,build(zone==='shapki',ground));
      shown=groups.get(zone)||[];
    }
    let distance=14,key;
    for(const s of shown){
      const d=camera.position.distanceTo(s.root.position);
      s.root.visible=d<185;
      if(s.root.visible){
        const size=Math.min(3.7,d*.245)+Math.max(0,d*.158-3.7);
        s.sign.scale.set(size,size*112/512,1);
      }
      if(!driving||Math.abs(speed)>2.35)continue;
      const gap=Math.hypot(s.x-p.x,s.z-p.z);
      if(gap<distance){distance=gap;key=s.key}
    }
    if(key===near)return;
    near=key;button.hidden=!key;
    if(key)button.innerHTML='<b>'+trip[key].title+'</b> ~'+trip[key].minutes+' <span><kbd>Enter</kbd> Старт →</span>';
  }
  function map(ctx,X,Z,overview){
    if(!shown.length)return;
    ctx.save();ctx.lineWidth=2;ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 12px Arial';
    for(const {x,z,key} of shown){
      const a=X(x),b=Z(z);
      ctx.beginPath();ctx.arc(a,b,overview?7:9,0,Math.PI*2);
      ctx.fillStyle=region==='shapki'?'#92ffbb':'#ffdc24';ctx.fill();
      ctx.strokeStyle='#091826';ctx.stroke();ctx.fillStyle='#091826';
      ctx.fillText(key==='parking'?'P':'▶',a,b);
    }
    ctx.restore();
  }
  return {update,map,get features(){return benois.mapFeatures||[]},get parking(){return parking()},get near(){return trip[near]}};
}
