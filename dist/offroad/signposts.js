import * as T from 'three';
import {seed,regionFor} from './ground.js';

// Two readable faces per plank. Pack the paint, fasteners, sawn ends and
// posts into a single opaque atlas. No floating transparent lettering.
const width=480,height=112,columns=4;
function atlas(signs){
  const c=document.createElement('canvas'),g=c.getContext('2d');
  const cells=new Map(),paint=[];
  function slot(text,tone){
    const key=tone+text;
    if(!cells.has(key)){
      cells.set(key,paint.length);
      paint.push({text,tone});
    }
    return cells.get(key);
  }
  const timber=slot('','#846548'),iron=slot('','#464b46'),stripe=slot('','#ff8a30');
  const faces=signs.map(([,,,lines,place])=>{
    const sector=lines[0].match(/^(0[1-3]) /)?.[1];
    const base=sector==='01'?'#135461':sector?'#84441d':'#204c37';
    const back=[place,sector?'ТРОФИ   /   '+sector+'  ИЗ  03':'ШАПКИ    4×4'];
    return lines.map((text,i)=>{
      const tone=i?'#293931':base;
      return [slot(text,tone),slot(back[i],tone)];
    });
  });
  c.width=columns*width;c.height=Math.ceil(paint.length/columns)*height;
  for(const [i,{text,tone}] of paint.entries()){
    g.save();g.translate(i%columns*width,Math.floor(i/columns)*height);
    g.fillStyle=tone;g.fillRect(0,0,width,height);
    const gradient=g.createLinearGradient(0,0,0,height);
    gradient.addColorStop(0,'#fffae440');gradient.addColorStop(.12,'#fff5cd08');
    gradient.addColorStop(.85,'#1a120509');gradient.addColorStop(1,'#0e0a0660');
    g.fillStyle=gradient;g.fillRect(0,0,width,height);
    if(text){
      g.lineWidth=3;g.strokeStyle='#ffedbece';g.strokeRect(11,10,width-22,height-20);
      g.fillStyle='#fff4d8';
      g.font='bold 51px Arial, sans-serif';g.textAlign='center';g.textBaseline='middle';
      g.fillText(text,width/2,height/2+2,width-76);
      for(const x of [25,width-25]){
        g.fillStyle='#130f08a8';g.beginPath();g.arc(x,57,6,0,Math.PI*2);g.fill();
        g.fillStyle='#c2baa4';g.beginPath();g.arc(x,55,4,0,Math.PI*2);g.fill();
      }
    }
    for(let n=0;n<275;n++){
      const x=seed(i,n,1)*width,y=seed(i,n,2)*height;
      g.fillStyle=n%2?'#100c071e':'#ffeba518';
      g.fillRect(x,y,Math.min(width-x,seed(i,n,3)**3*(text?44:176)),.45+seed(i,n,4));
    }
    g.restore();
  }
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return {map,faces,timber,iron,stripe};
}

export function directionBoards(group,ground,signs=regionFor(ground.zone).signs){
  const {map,faces,timber,iron,stripe}=atlas(signs);
  const cube=new T.BoxGeometry(),v=new T.Vector3(),n=new T.Vector3();
  const positions=[],normals=[],uv=[],indices=[];
  for(const [id,[x,z,yaw,lines]] of signs.entries()){
    const y=ground.sample(x,z).y,rotation=new T.Matrix4().makeRotationY(yaw);
    function box(mid,w,h,d,edge,front=edge,back=edge){
      const offset=positions.length/3,attr=cube.attributes;
      for(let j=0;j<attr.position.count;j++){
        v.fromBufferAttribute(attr.position,j);v.set(v.x*w,v.y*h,v.z*d).applyMatrix4(rotation);
        positions.push(x+v.x,y+mid+v.y,z+v.z);
        n.fromBufferAttribute(attr.normal,j);
        const cell=n.z===1?front:n.z===-1?back:edge;
        n.transformDirection(rotation);normals.push(n.x,n.y,n.z);
        const u=(cell%columns)*width+3+attr.uv.getX(j)*(width-6);
        const t=Math.floor(cell/columns)*height+3+(1-attr.uv.getY(j))*(height-6);
        uv.push(u/map.image.width,1-t/map.image.height);
      }
      for(const index of cube.index.array)indices.push(offset+index);
    }
    const under=1.88-(lines.length-1)*.48;
    box((under-.18)/2,.124,under+.18,.124,timber);
    box(under-.036,.15,.072,.15,iron);
    box(.87,.133,.125,.133,stripe);
    box(.72,.133,.054,.133,stripe);
    if(lines.length>1)box(1.86,.125,.04,.09,iron);
    for(const [i,[front,back]] of faces[id].entries())box(2.1-i*.48,1.93,.44,.1,timber,front,back);
  }
  cube.dispose();
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  const boards=new T.Mesh(geo,new T.MeshStandardMaterial({map,roughness:.83,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.13}));
  boards.castShadow=boards.receiveShadow=true;
  boards.layers.enable(5);
  group.add(boards);
  return boards;
}
