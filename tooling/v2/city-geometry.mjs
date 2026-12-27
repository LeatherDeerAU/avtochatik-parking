import * as T from '../../dist/assets/three.module.js';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';

// Indexed triangles, metre coordinates. Keep the same vertex precision on both
// sides of a cell border. A cell owns each prop exactly once, including straddlers.
const colors=new Map();
function linear(c){
  if(!colors.has(c))colors.set(c,new T.Color(c).toArray().map(x=>Math.max(1,Math.round(255*x))));
  return colors.get(c);
}
export function local(x,z,yaw){
  const u=Math.cos(yaw),v=Math.sin(yaw);
  return (a,y,b)=>[x+a*u+b*v,y,z-a*v+b*u];
}
const t=new T.Vector3(),v=new T.Vector3();
export class Layer{
  pos=[];normal=[];col=[];uv=[];ind=[];
  quad([a,b,c,d],color,uv=[0,0,1,1],shade=1){
    const i=this.pos.length/3,colour=linear(color);
    t.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).cross(v.set(d[0]-a[0],d[1]-a[1],d[2]-a[2])).normalize();
    assert(t.lengthSq()>.999,'Degenerate module');
    for(const [j,p] of [a,b,c,d].entries()){
      this.pos.push(...p);
      this.normal.push(Math.round(t.x*127),Math.round(t.y*127),Math.round(t.z*127));
      const ao=typeof shade==='number'?shade:shade[j];
      for(const k of colour)this.col.push(Math.round(k*ao));
    }
    const [x,y,w,h]=uv;
    this.uv.push(x,y,w,y,w,h,x,h);
    this.ind.push(i,i+1,i+2,i,i+2,i+3);
  }
  box(at,x,y,z,w,h,d,color,mode='all'){
    const a=at(x-w/2,y-h/2,z+d/2),b=at(x+w/2,y-h/2,z+d/2);
    const c=at(x+w/2,y+h/2,z+d/2),e=at(x-w/2,y+h/2,z+d/2);
    const f=at(x-w/2,y-h/2,z-d/2),g=at(x+w/2,y-h/2,z-d/2);
    const j=at(x+w/2,y+h/2,z-d/2),k=at(x-w/2,y+h/2,z-d/2);
    this.quad([a,b,c,e],color,undefined,[.77,.77,1,1]);
    this.quad([e,c,j,k],color);
    this.quad([f,a,e,k],color,undefined,.87);
    this.quad([b,g,j,c],color,undefined,.87);
    if(mode!=='open')this.quad([g,f,k,j],color,undefined,.82);
    if(mode==='all')this.quad([f,g,b,a],color,undefined,.48);
  }
  polygon(outer,holes,y,color='#ffffff',scale=1){
    const pts=r=>r.slice(0,r.length-(r.length>1&&r[0][0]===r.at(-1)[0]&&r[0][1]===r.at(-1)[1]?1:0)).map(([x,z])=>new T.Vector2(x,-z));
    const a=pts(outer),rest=holes.map(pts),i=this.pos.length/3;
    if(a.length<3)return;
    const faces=T.ShapeUtils.triangulateShape(a,rest);
    for(const p of a.concat(...rest)){
      this.pos.push(p.x,y,-p.y);this.col.push(...linear(color));this.uv.push(p.x/scale,p.y/scale);this.normal.push(0,127,0);
    }
    for(const [j,k,l] of faces)this.ind.push(i+j,i+k,i+l);
  }
}
export class Cell{
  layers={};instances={};ids=new Set();labels=[];bbox=[Infinity,Infinity,-Infinity,-Infinity];
  add(id,p,pad=0){
    this.ids.add(id);
    const b=this.bbox;
    b[0]=Math.min(b[0],p[0]-pad);b[1]=Math.min(b[1],p[1]-pad);
    b[2]=Math.max(b[2],p[0]+pad);b[3]=Math.max(b[3],p[1]+pad);
  }
  layer(key){return this.layers[key]??=new Layer()}
  instance(key,p,yaw,w=1,h=1,d=1){
    (this.instances[key]??=[]).push(...p,yaw,w,h,d);
  }
  write(file){
    const layers={},instances={},parts=[];
    let size=0;
    const array=(type,values)=>{
      assert(values.every(Number.isFinite));
      const bytes=Buffer.from(new type(values).buffer);
      const desc=[size,values.length];parts.push(bytes);size+=bytes.length;
      const pad=(4-size%4)%4;if(pad){parts.push(Buffer.alloc(pad));size+=pad}
      return desc;
    };
    for(const [key,g] of Object.entries(this.layers)){
      if(!g.ind.length)continue;
      assert(g.ind.every(i=>i<g.pos.length/3&&i>=0));
      const flat=['asphalt','paving','markings','lawn'].includes(key);
      const large=g.pos.length/3>=65536;
      const part=layers[key]={large,position:array(Float32Array,g.pos),index:array(large?Uint32Array:Uint16Array,g.ind)};
      if(!flat){
        part.normal=array(Int8Array,g.normal);
        part.colour=array(Uint8Array,g.col);
      }
      if(flat||key.startsWith('wall'))part.uv=array(Float32Array,g.uv);
    }
    for(const [key,list] of Object.entries(this.instances)){
      assert(list.length%7===0);
      instances[key]=array(Float32Array,list);
    }
    const meta=Buffer.from(JSON.stringify({version:2,layers,instances,labels:this.labels}));
    const start=Buffer.alloc(4);start.writeUInt32LE(meta.length);
    const data=Buffer.concat([start,meta,Buffer.alloc((4-meta.length%4)%4),...parts]);
    writeFileSync(file,data);
    return data.length;
  }
}
export function point(a,b,d,side=0){
  const x=b[0]-a[0],z=b[1]-a[1],L=Math.hypot(x,z);
  return [a[0]+(x*d+z*side)/L,a[1]+(z*d-x*side)/L];
}
export function strip(a,b,w,extra=0){
  const L=Math.hypot(b[0]-a[0],b[1]-a[1]);
  return [point(a,b,-extra,-w/2),point(a,b,L+extra,-w/2),point(a,b,L+extra,w/2),point(a,b,-extra,w/2)];
}
export function nearest(p,edges){
  let dist=Infinity,chosen;
  for(const seg of edges){
    const {a,b,L}=seg;
    const d=Math.min(L,Math.max(0,((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/L));
    const [x,z]=point(a,b,d),r=Math.hypot(x-p[0],z-p[1]);
    if(r>=dist)continue;
    const side=((p[0]-x)*(b[1]-a[1])-(p[1]-z)*(b[0]-a[0]))/L;
    dist=r;chosen={...seg,d,side,dist};
  }
  return chosen;
}
export function segments(roads){
  return roads.flatMap(road=>{
    let offset=0;
    return road.line.slice(1).map((b,i)=>{
      const a=road.line[i],x=b[0]-a[0],z=b[1]-a[1],L=Math.hypot(x,z);
      const seg={a,b,L,road,yaw:Math.atan2(x,z),offset};
      offset+=L;
      return seg;
    }).filter(e=>e.L>.01);
  });
}
