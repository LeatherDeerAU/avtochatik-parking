import * as T from 'three';
import {asset} from '../asset-path.js';
import {blocks} from '../assets/neighbourhood.js';
import {districtCore} from './core.js';
import {palettes} from './materials.js';
import {colourAt} from './signals.js';

async function fetchCell({id,bytes},signal,again=false){
  // An incomplete 200 response may have reached the immutable cache.
  const res=await fetch(asset('district/'+id+'.bin'),{signal,cache:again?'reload':'default'});
  if(!res.ok)throw Error('Missing district file '+id);
  const buffer=await res.arrayBuffer();
  if(bytes!==buffer.byteLength)throw Error('Outdated district file '+id);
  const length=new DataView(buffer).getUint32(0,true);
  const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length)));
  if(meta.version!==2)throw Error('Unknown district format');
  const start=(length+7)&~3;
  const array=(type,[off,n])=>new type(buffer,off+start,n);
  return {...meta,array};
}
function build(chunk,style,sign){
  const {layers,instances,array,labels}=chunk;
  const group=new T.Group();
  for(const [name,l] of Object.entries(layers)){
    const g=new T.BufferGeometry(),mat=style.materials[name];
    const pos=array(Float32Array,l.position);
    g.setAttribute('position',new T.BufferAttribute(pos,3));
    if(l.normal){
      g.setAttribute('normal',new T.BufferAttribute(array(Int8Array,l.normal),3,true));
      g.setAttribute('color',new T.BufferAttribute(array(Uint8Array,l.colour),3,true));
    }else{
      const data=new Int8Array(pos.length);
      for(let i=1;i<data.length;i+=3)data[i]=127;
      g.setAttribute('normal',new T.BufferAttribute(data,3,true));
    }
    if(l.uv)g.setAttribute('uv',new T.BufferAttribute(array(Float32Array,l.uv),2));
    g.setIndex(new T.BufferAttribute(array(l.large?Uint32Array:Uint16Array,l.index),1));
    const mesh=new T.Mesh(g,mat);
    mesh.name='Невский сад · '+name;
    mesh.receiveShadow=true;mesh.castShadow=name==='solid'||name.startsWith('wall');
    if(!l.normal)mesh.layers.set(2);
    group.add(mesh);
  }
  const m=new T.Matrix4(),scale=new T.Vector3();
  for(const [name,desc] of Object.entries(instances)){
    const data=array(Float32Array,desc);
    const mesh=new T.InstancedMesh(style.templates[name],style.materials.solid,data.length/7);
    for(let i=0;i<data.length;i+=7){
      m.makeRotationY(data[i+3]).scale(scale.fromArray(data,i+4)).setPosition(data[i],data[i+1],data[i+2]);
      mesh.setMatrixAt(i/7,m);
    }
    mesh.name=name;mesh.receiveShadow=true;mesh.castShadow=name==='entry'||name==='balcony';
    if(['opening','railing','kerb','storefront'].includes(name))mesh.layers.set(2);
    group.add(mesh);
  }
  for(const [text,p,yaw,w,h,mode] of labels){
    const tag=sign(group,text,w,h,...p,{background:mode==='stop'?'#32455a':'#154273',color:'#f9f8ed',size:mode==='stop'?57:70,
      width:mode==='stop'?1536:mode==='address'?320:1024});
    tag.rotation.y=yaw;tag.userData.localMap=true;
  }
  return group;
}
function dispose(group){
  group.removeFromParent();
  for(const mesh of group.children){
    if(mesh.isInstancedMesh)mesh.dispose();
    else mesh.geometry.dispose();
    if(mesh.userData.localMap){mesh.material.map.dispose();mesh.material.dispose()}
  }
}
function distance(x,z,b){
  return Math.hypot(Math.max(0,b[0]-x,x-b[2]),Math.max(0,b[1]-z,z-b[3]));
}
export async function districtAssets(){
  const chunk=await fetchCell({id:'ground',bytes:blocks.bytes});
  return {...districtCore(),render(params){
    const {group,sign}=params;
    const style=palettes(params),road=build(chunk,style,sign);
    road.name='Сад «Нева» · общая геометрия';
    group.add(road);
    const work=new Map(),loaded=new Map(),retry=new Map(),ready=new Map();
    const stats={fetched:0,bytes:0,failed:0,discarded:0,evicted:0,live:0,maxLive:0,peakBuild:0,loading:0,stale:0,queued:0};
    let previous=-Infinity,wanted=[],epoch=0,bulb=-1;
    const load=c=>{
      const control=new AbortController(),tag=epoch;
      work.set(c.id,control);
      fetchCell(c,control.signal,retry.has(c.id)).then(result=>{
        if(tag!==epoch||control.signal.aborted){stats.stale++;return}
        retry.delete(c.id);stats.fetched++;stats.bytes+=c.bytes;ready.set(c.id,result);
      }).catch(e=>{
        if(control.signal.aborted)return;
        retry.set(c.id,performance.now()+2400);stats.failed++;
        console.warn('Using base geometry for '+c.id,String(e));
      }).finally(()=>{if(work.get(c.id)===control)work.delete(c.id)});
    };
    function clear(){
      epoch++;previous=-Infinity;
      for(const ctrl of work.values())ctrl.abort();
      for(const mesh of loaded.values())dispose(mesh);
      work.clear();ready.clear();loaded.clear();wanted=[];
      stats.live=stats.queued=stats.loading=0;
    }
    function update(p,yaw,speed,time,signalTime){
      let dirty=false;
      const phase=colourAt(0,signalTime)*3+colourAt(1,signalTime);
      if(phase!==bulb){
        bulb=phase;
        for(const [j,l] of style.bulbs.entries()){
          const active=colourAt(Math.floor(j/3),signalTime);
          l.color.set(active===j%3?[0xff4234,0xffcb36,0x33f893][active]:0x1d2831);
        }
        dirty=true;
      }
      if(time-previous>90){
        previous=time;
        const ahead=Math.sign(speed)*Math.min(96,Math.abs(speed)*3.3);
        const x=p.x+Math.sin(yaw)*ahead,z=p.z+Math.cos(yaw)*ahead;
        wanted=[];
        for(const c of blocks.cells){
          const near=distance(p.x,p.z,c.bbox),d=Math.min(near,distance(x,z,c.bbox)+18);
          if(d<145)wanted.push({c,priority:d+(near<57?-48:0)});
          if(d>193){
            const ctrl=work.get(c.id);
            if(ctrl){ctrl.abort();work.delete(c.id);stats.discarded++}
            ready.delete(c.id);
            if(loaded.has(c.id)){dispose(loaded.get(c.id));loaded.delete(c.id);stats.evicted++;dirty=true}
          }
        }
        wanted.sort((a,b)=>a.priority-b.priority);
      }
      // Never build a burst of cells in a single frame, even on a cache hit.
      let built=false;
      for(const {c} of wanted){
        if(loaded.has(c.id)||work.has(c.id)||time<retry.get(c.id))continue;
        if(ready.has(c.id)){
          if(built)continue;
          const start=performance.now(),g=build(ready.get(c.id),style,sign);
          g.name=c.id;group.add(g);loaded.set(c.id,g);ready.delete(c.id);
          stats.peakBuild=Math.max(stats.peakBuild,performance.now()-start);
          built=dirty=true;
        }else if(work.size<3)load(c);
      }
      stats.live=loaded.size;stats.loading=work.size;stats.queued=ready.size;
      stats.maxLive=Math.max(stats.maxLive,loaded.size);
      return dirty;
    }
    return {stats,clear,update,loaded,road};
  }};
}
