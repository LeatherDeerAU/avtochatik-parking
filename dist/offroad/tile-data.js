import {seed} from './ground.js';

export function species(x,z){
  const slot=(Math.floor(Math.fround(x))+3*Math.floor(Math.fround(z)))&7;
  return slot<3?0:slot<6?1:2;
}

export function terrain(i,j,ground,coarse=false){
  const base=ground.baseSample||ground.sample;
  const pts=[],blend=[],track=[],fine=[],indices=[],s={};
  const grid=new Uint16Array(97*97);
  function point(a,b){
    const key=a+97*b;
    if(grid[key])return grid[key]-1;
    const k=pts.length/3,x=(i*96+a)/3,z=(j*96+b)/3;
    base(x,z,s);
    pts.push(x,s.y,z);
    blend.push(s.road,s.sand,s.bog,s.asphalt);
    track.push(s.d,s.rut,s.rock||0,s.peat||0);
    fine.push(s.edge<1.6||Math.abs(s.y)<.22);
    grid[key]=k+1;
    return k;
  }
  function edge(a,b,c,d,x,z,dx,dz){
    if(fine[a]||fine[b]){
      const u=point(x+dx,z+dz),v=point(x+2*dx,z+2*dz);
      indices.push(a,u,c,u,v,c,c,v,d,d,v,b);
    }else indices.push(a,b,c,c,b,d);
  }
  if(coarse){
    for(let z=0;z<96;z+=12)for(let x=0;x<96;x+=12){
      const a=point(x,z),b=point(x,z+12),c=point(x+12,z+12),d=point(x+12,z);
      indices.push(a,b,d,b,c,d);
    }
  }else for(let z=0;z<96;z+=3)for(let x=0;x<96;x+=3){
    const a=point(x,z),b=point(x,z+3),c=point(x+3,z+3),d=point(x+3,z);
    if(!(fine[a]||fine[b]||fine[c]||fine[d])){
      indices.push(a,b,d,b,c,d);
      continue;
    }
    const p=point(x+1,z+1),q=point(x+1,z+2),r=point(x+2,z+2),t=point(x+2,z+1);
    indices.push(p,q,t,q,r,t);
    edge(a,b,p,q,x,z,0,1);
    edge(b,c,q,r,x,z+3,1,0);
    edge(c,d,r,t,x+3,z+3,0,-1);
    edge(d,a,t,p,x+3,z,-1,0);
  }

  // Split only the four tiles intersecting the editable peat strip.
  // Midpoints on a boundary inherit its plane, including neighbouring tiles.
  if(!coarse&&i>=15&&i<=16&&j>=27&&j<=28&&ground.zone!==2){
    const edges=new Map(),initial=indices.splice(0);
    function mid(a,b){
      const key=Math.min(a,b)*65536+Math.max(a,b);
      if(edges.has(key))return edges.get(key);
      const k=pts.length/3;
      edges.set(key,k);
      for(const [array,n] of [[pts,3],[blend,4],[track,4]])
        for(let l=0;l<n;l++)array.push((array[n*a+l]+array[n*b+l])/2);
      fine.push(true);return k;
    }
    for(let n=0;n<initial.length;n+=3){
      const a=initial[n],b=initial[n+1],c=initial[n+2],x=pts[3*a],z=pts[3*a+2];
      if(x<506||x>518||z<865||z>911){indices.push(a,b,c);continue}
      const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
      indices.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);
    }
  }
  const position=new Float32Array(pts),normal=new Float32Array(pts.length);
  for(let k=0;k<indices.length;k+=3){
    const a=3*indices[k],b=3*indices[k+1],c=3*indices[k+2];
    const ux=position[c]-position[b],uy=position[c+1]-position[b+1],uz=position[c+2]-position[b+2];
    const vx=position[a]-position[b],vy=position[a+1]-position[b+1],vz=position[a+2]-position[b+2];
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
    for(let n=0;n<3;n++){
      const index=3*indices[k+n];normal[index]+=x;normal[index+1]+=y;normal[index+2]+=z;
    }
  }
  // Sample identical derivatives on both sides of every tile boundary.
  const h=(x,z)=>base(x,z,s).y;
  for(let k=0;k<pts.length;k+=3){
    const px=pts[k],pz=pts[k+2];
    let x=normal[k],y=normal[k+1],z=normal[k+2];
    if(!coarse&&(!(px%32)||!(pz%32))){
      const e=fine[k/3]?1/3:1;
      x=h(px-e,pz)-h(px+e,pz);y=2*e;z=h(px,pz-e)-h(px,pz+e);
    }
    const inv=1/Math.sqrt(x*x+y*y+z*z);
    normal[k]=x*inv;normal[k+1]=y*inv;normal[k+2]=z*inv;
  }
  return {position,normal,surface:new Float32Array(blend),tracks:new Float32Array(track),index:new Uint16Array(indices)};
}

function instances(items){
  const matrix=new Float32Array(16*items.length),color=new Float32Array(3*items.length);
  for(let k=0;k<items.length;k++){
    const [x,y,z,w,h,d,yaw,tint]=items[k],c=Math.cos(yaw),s=Math.sin(yaw);
    matrix.set([c*w,0,-s*w,0,0,h,0,0,s*d,0,c*d,0,x,y,z,1],16*k);
    color.fill(tint,k*3,k*3+3);
  }
  return {matrix,color};
}
export function stand(i,j,ground){
    const trees=[],trunks=[],boulders=[];
    for(const o of ground.obstacles(i,j)){
      const {x,y,z,h,s,r}=o;
      if(o.rock){boulders.push([x,y-.08,z,h,h*.73,h*.86,s*6,.51+s*.48]);continue;}
      const style=species(x,z),tint=.76+s*.76;
      const reach=h*((style===1?.36:style===2?.32:.29)+s*.115);
      const base=y+h*((style===1?.43:style===2?.25:.07)+s*.18);
      trunks.push([x,y-.39,z,r,h+.32,r,s*6,.78+s*.46]);
      for(let m=0;m<3;m++){
        const height=(y+h-base)*(1-m*.041);
        trees.push([x,base,z,reach*(1-m*.055),height,reach,s*6+m*Math.PI/3,tint*(1-m*.076)]);
      }
    }
  return {bark:instances(trunks),crowns:instances(trees),stone:instances(boulders)};
}
export function floor(i,j,ground){
    const trees=[],pebbles=[],grass=[],boughs=[],ferns=[],fallen=[];
    for(const o of ground.obstacles(i,j)){
      if(o.rock)continue;
      const style=species(o.x,o.z),size=.59+.51*o.s;
      const base=o.y+o.h*((style===1?.43:style===2?.25:.07)+o.s*.18);
      boughs.push([o.x,base+.43,o.z,size,.75+.37*o.s,size,o.s*6,.83+.4*o.s]);
      if(o.s<.15&&o.h<14)fallen.push([o.x+.48,o.y+.06,o.z,.71+o.s,.87,.82,1.31+o.s*31,1.04]);
    }
    const g={};
    for(let a=0;a<1560;a++){
      const t=i*851+a,u=j*947-a,x=i*32+seed(t,u,4)*32,z=j*32+seed(t,u,12)*32;
      ground.sample(x,z,g);
      if(g.edge<.01||g.asphalt||g.y<.14||g.sand>.48&&seed(t,u,17)<.88)continue;
      const h=(.17+.37*seed(t,u,5))*(.7+.3*Math.sin(x*1.33-z*.6))+.058;
      const angle=seed(t,u,8)*6.28,shade=.26+seed(t,u,23)*.4;
      if(a%23===0&&g.edge>.32&&g.sand<.19){
        const scale=.41+seed(t,u,61)*.92;
        ferns.push([x,g.y-.016,z,scale,scale,scale,angle,shade*2.03]);
      }
      if(a%14===0&&g.edge>1.4&&g.sand<.28){
        const size=.39+seed(t,u,38)**1.43*1.58;
        const height=species(x,z)===0?1.82:1.04;
        for(let l=0;l<3;l++)trees.push([x,g.y-.085,z,size*1.09,size*height,1,angle+l*1.05,shade*2.26]);
      }
      if(a%12===0&&g.edge<3){
        const size=.04+seed(t,u,9)*.13;
        pebbles.push([x,g.y-.013,z,size,size*.52,size*.76,angle,shade]);
      }
      for(let l=0;l<2;l++)grass.push([x,g.y-.043,z,h*2.1,h,1,angle+l*1.57,shade]);
    }
  return {shrub:instances(trees),pebble:instances(pebbles),grass:instances(grass),
    bough:instances(boughs),frond:instances(ferns),log:instances(fallen)};
}

export function prepareTile({i,j,near,base,stocked=false},ground){
  return {
    mesh:base?terrain(i,j,ground):null,
    stand:base&&!stocked?stand(i,j,ground):null,
    floor:near?floor(i,j,ground):null
  };
}
