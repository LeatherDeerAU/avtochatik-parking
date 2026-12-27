import * as T from 'three';
import {seed} from './ground.js';
import {fadeFoliage} from '../tree-fade.js';

const {sin,cos,PI}=Math;
// Compact meshes in local metres. The same geometry is reused across tile
// lifetimes, and the same bases are used in the reflection and colour passes.
function surface(){
  const p=[],tint=[];
  function vertex(v,c){
    p.push(...v);tint.push(...c);
  }
  function triangle(a,b,c,pa,pb=pa,pc=pb){
    vertex(a,pa);vertex(b,pb);vertex(c,pc);
  }
  function limb(a,b,r,s,color,tip=color,n=5){
    const from=new T.Vector3(...a),to=new T.Vector3(...b);
    const axis=to.clone().sub(from).normalize();
    const u=new T.Vector3(.05,.993,.1).cross(axis).normalize(),v=axis.clone().cross(u);
    function ring(t,end){
      return (end?to:from).clone().addScaledVector(u,cos(t)*(end?s:r)).addScaledVector(v,sin(t)*(end?s:r)).toArray();
    }
    for(let i=0;i<n;i++){
      const lo=2*PI*i/n,hi=2*PI*(i+1)/n;
      const a=ring(lo,0),b=ring(hi,0),c=ring(hi,1),d=ring(lo,1);
      triangle(a,b,c,color,color,tip);triangle(a,c,d,color,tip,tip);
    }
  }
  function mesh(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(tint,3));
    g.computeVertexNormals();return g;
  }
  return {triangle,limb,mesh};
}
function crown(){
  const {triangle,limb,mesh}=surface();
  const brown=[.112,.067,.042],lichen=[.154,.159,.059],needle=[.048,.104,.052],light=[.125,.213,.079];
  for(let i=0;i<8;i++){
    const a=2.4*i,h=i*.34-.32;
    const reach=1.05+seed(i,12)*1.24;
    const pt=(t,s,y)=>[cos(a)*reach*t-sin(a)*s,h+y,sin(a)*reach*t+cos(a)*s];
    limb(pt(0,0,0),pt(.64,0,-.13),.044,.027,brown,lichen,4);
    limb(pt(.64,0,-.13),pt(1,0,.03),.028,.009,lichen,brown,4);
    if(i===2||i===5)continue;
    for(const dir of [-1,1])for(let n=0;n<4;n++){
      const t=.32+n*.17+seed(i+n,dir)*.074,w=dir*(.20+.11*seed(n,dir)-.032*n);
      const y=t<.64?-.203*t:-.13+(t-.64)*.444;
      const tip=t+.14+.06*seed(i,n),dy=.045+seed(n,i)*.065;
      const branch=(v,d,l)=>pt(t+(tip-t)*v+d,w*v+l,y+dy*v-.066*sin(PI*v));
      const end=branch(1,0,0);
      triangle(branch(0,0,0),branch(.55,-.024,.016),end,lichen,needle,light);
      for(let j=0;j<4;j++){
        const v=j*.20+.16;
        const start=branch(v,0,0),mid=branch(v+.23,.017,0);
        const offset=j%2?.052:-.054;
        const edge=branch(v+.38,.029+seed(i,j)*.058,offset);
        edge[1]+=.024*(j-1);
        triangle(start,edge,mid,needle,light,needle);
      }
    }
  }
  return mesh();
}
function fern(){
  const {triangle,mesh}=surface();
  for(let i=0;i<8;i++){
    const a=i*2.4,s=.66+seed(i,8)*.5,h=.46+seed(i,5)*.49;
    function pt(t,w,y){
      const f=s*(.11*t+.62*t*t),z=h*(1.59*t-1.11*t*t);
      return [cos(a)*f-sin(a)*w,z+y,sin(a)*f+cos(a)*w];
    }
    const shade=[.024,.056,.011],pale=[.223,.341,.061];
    const c=[.075+seed(i,87)*.066,.165+seed(i,4)*.123,.023];
    for(let j=0;j<7;j++){
      const t=j/7,u=(j+1)/7;
      const x=pt(t,-.007,0),y=pt(t,.007,0);
      triangle(x,y,pt(u,0,0),c,pale,pale);
      if(!j)continue;
      for(const d of [-1,1]){
        const w=s*d*.124*sin(PI*t);
        const mid=pt(t+.041,w*.76,.024),tip=pt(t+.16,w,-.013),vein=pt(t+.103,0,0);
        triangle(x,mid,tip,shade,c,pale);triangle(x,tip,vein,c,pale,c);
      }
    }
  }
  return mesh();
}
function fallen(){
  const {limb,triangle,mesh}=surface();
  const bark=[.109,.061,.039],rot=[.34,.192,.086],moss=[.114,.165,.035];
  limb([-1.46,0,.07],[-.06,.08,0],.134,.115,bark,moss,8);
  limb([-.06,.08,0],[1.27,-.015,.11],.115,.08,moss,bark,8);
  for(let i=0;i<8;i++){
    const x=(i/8-.5)*2.1,d=i%2?1:-1;
    limb([x,.049,.04],[x+.26,.15+seed(i,9)*.26,.27*d],.056,.016,bark,rot);
    const u=i*.7854,v=u+.7854;
    triangle([-1.463,0,.07],[-1.463,.13*cos(v),.07+.13*sin(v)],[-1.463,.13*cos(u),.07+.13*sin(u)],rot,rot,bark);
  }
  return mesh();
}
export function wind(material,clock,amount){
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-breeze'+amount;
  material.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer);
    shader.uniforms.breezeTime=clock;
    shader.vertexShader='uniform float breezeTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 patchXZ=instanceMatrix[3].xz;
      float gust=sin(dot(patchXZ,vec2(.73,.41))+breezeTime*2.25)
                 +.42*sin(dot(patchXZ,vec2(.23,.89))+breezeTime*3.93);
      transformed.x+=gust*position.y*position.y*${amount.toFixed(3)};
    `);
  };
}
export function understory(focus,clock){
  const batches={};
  for(const [name,geo] of [['bough',crown()],['frond',fern()],['log',fallen()]]){
    const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    if(name==='frond')wind(mat,clock,.125);
    fadeFoliage(mat,{focus,start:17,end:35});
    batches[name]=[geo,mat,false];
  }
  return batches;
}
