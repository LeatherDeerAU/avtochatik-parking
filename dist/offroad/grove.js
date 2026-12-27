import * as T from 'three';
import {seed} from './ground.js';

// Each tree keeps its profile forever. The same calculation runs on the CPU
// for proportions and on the GPU for the UVs in colour, mirror and shadow.
export {species} from './tile-data.js';
const selector='float variety=mod(floor(instanceMatrix[3].x)+3.*floor(instanceMatrix[3].z),8.);';
export function atlasUV(material){
  const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-mixed-grove';
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      #ifdef USE_MAP
        ${selector}
        vMapUv.x=(clamp(vMapUv.x,.003,.997)+floor(variety/3.))/3.;
      #endif
    `);
  };
}
export function bole(material){
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 barkData;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      ${selector}
      barkData=vec3(variety,position.y,position.y*length(instanceMatrix[1].xyz));
    `);
    shader.fragmentShader='varying vec3 barkData;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 bark=diffuseColor.rgb;
      float grain=bark.r+bark.g*.32;
      float light=smoothstep(.22,2.1,barkData.z);
      if(barkData.x>=6.){
        // Pale, flaking bark and dark horizontal lenticels.
        vec2 st=vMapUv*vec2(.73,1.8);
        float streak=texture2D(map,st).g;
        float freckle=smoothstep(.029,.053,streak+.18*grain);
        float soot=smoothstep(.015,.083,grain);
        // Lenticels break up the white bark without tiling the same black
        // ring around the entire trunk. Fade fine detail before it aliases.
        float band=barkData.z*7.7+streak*.56+sin(vMapUv.x*8.)*.24;
        float groove=1.-smoothstep(.028,.16,abs(fract(band)-.5));
        float breaks=smoothstep(.03,.143,texture2D(map,vec2(vMapUv.x*.57,floor(band)*.13)).g);
        float mask=groove*breaks*(1.-smoothstep(.16,.67,fwidth(band)));
        vec3 paper=mix(vec3(.023,.018,.016),vec3(.409,.397,.337),freckle*(.68+.32*soot)*(1.-.94*mask));
        bark=mix(bark,paper,smoothstep(.23,1.63,barkData.z+2.6*grain));
      }else if(barkData.x>=3.){
        bark*=mix(vec3(1.13,1.16,1.24),vec3(3.21,2.04,1.4),smoothstep(.15,.55,barkData.y));
      }
      float growth=texture2D(map,vec2(vMapUv.x*1.52,vMapUv.y*.68)).r;
      float mossAmount=(1.-smoothstep(.23,1.54,barkData.z-growth*2.1))*smoothstep(.017,.118,growth+.38*grain);
      bark=mix(bark,vec3(.045,.067,.014)+vec3(.123,.15,.043)*growth,mossAmount*.88);
      diffuseColor.rgb=mix(vec3(.042,.051,.019),bark,.61+.39*light)*(.72+.28*light);
    `);
  };
}

// Three high-resolution silhouettes share one texture. The sparse, high
// crown of a Scots pine leaves a clear sight line between the trunks.
export function treeAtlas(){
  const c=document.createElement('canvas'),side=640;
  c.width=side*3;c.height=880;
  const g=c.getContext('2d');
  g.lineCap='round';
  let i=0;
  const rnd=()=>seed(++i,1337),signed=()=>2*rnd()-1;
  function line(x,y,u,v,w,color){
    g.strokeStyle=color;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
  }
  const spruce=['#162d21','#203822','#294431','#325238','#466536','#5d783e','#839951'];
  const pine=['#192e25','#263b2b','#324730','#45613d','#5f7342','#788953','#a2ae66'];
  const birch=['#283a1d','#334e22','#455f27','#537631','#749340','#95ac58','#bac96c'];
  function tuft(x,y,rx,ry,palette,tone,n,leaf=false){
    for(let k=0;k<n;k++){
      const a=rnd()*Math.PI*2,r=Math.sqrt(rnd());
      const u=x+Math.cos(a)*rx*r,v=y+Math.sin(a)*ry*r;
      const dy=leaf?rnd()*17-3:-3-rnd()*14;
      const dx=signed()*(leaf?8:15);
      const shade=Math.min(6,Math.max(0,Math.floor(tone+(y-v)/ry+signed()*1.7)));
      line(u,v,u+dx,v+dy,(leaf?2.2:1.55)+rnd()*3,palette[shade]);
    }
  }
  for(let type=0;type<3;type++){
    g.save();g.translate(side*(type+.5),0);
    g.beginPath();g.rect(-side*.49,0,side*.98,c.height);g.clip();
    line(0,46,0,827,6,type===2?'#a5987b':'#593e26');
    if(type===0){
      for(let j=0;j<52;j++){
        const ratio=j/52,y=34+ratio*658,dir=j%2?1:-1;
        const arm=(19+Math.pow(ratio,.73)*254)*(.56+rnd()*.44);
        const tilt=arm*(.19+ratio*.23+signed()*.27);
        line(0,y,dir*arm,y+tilt,2+ratio*4,'#423625');
        for(let k=0;k<14;k++){
          const t=rnd(),x=t*arm*dir,z=y+tilt*t;
          const len=12+ratio*45+rnd()*17;
          const u=x+(.32+rnd()*.58)*dir*len,v=z+signed()*len*.66;
          line(x,z,u,v,3,'#213720');
          tuft(u,v,13+len*.25,13+len*.45,spruce,2+rnd()*2,39);
        }
      }
    }else if(type===1){
      for(let j=0;j<24;j++){
        const t=j/24,y=164+t*643,dir=j%2?1:-1;
        const x=dir*(81+207*Math.sqrt(t))*(.57+rnd()*.45);
        const z=y-66-rnd()*159*t;
        const mid=x*.41,elbow=y-39+signed()*54;
        line(0,y,mid,elbow,4+10*t,'#59422b');
        line(mid,elbow,x,z,3+6*t,'#563d28');
        for(let k=0;k<9;k++){
          const r=rnd(),u=mid+(x-mid)*r,v=elbow+(z-elbow)*r;
          const tx=u+signed()*52,ty=v-19-rnd()*48;
          line(u,v,tx,ty,3,'#393323');
          tuft(tx,ty,33+rnd()*27,18+rnd()*22,pine,1.8+rnd()*2.2,116);
        }
      }
      tuft(0,63,38,34,pine,3.8,280);
    }else{
      for(let j=0;j<31;j++){
        const t=j/31,y=112+t*625,dir=j%2?1:-1;
        const x=dir*(47+186*Math.sin(.23+t*2.35))*(.61+rnd()*.5);
        const z=y-48-t*89+signed()*45;
        line(0,y,x,z,2+t*5,'#4e4c36');
        for(let k=0;k<11;k++){
          const r=rnd(),u=x*r,v=y+(z-y)*r;
          const tx=u+dir*(18+rnd()*58),ty=v-44+rnd()*79;
          line(u,v,tx,ty,2,'#3f492d');
          const drop=19+rnd()*121;
          line(tx,ty,tx+dir*11,ty+drop,1.2,'#435231');
          const tint=2.1+rnd()*2.4;
          tuft(tx,ty,31,34,birch,tint,72,true);
          tuft(tx+dir*7,ty+drop*.6,16,drop*.48,birch,tint-.42,45,true);
        }
      }
    }
    g.restore();
  }
  const tex=new T.CanvasTexture(c);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=2;
  return tex;
}
