import * as T from 'three';
import {streets,quay} from './assets/polustrovo.js';

export const extendedWays=new Set(streets.map(r=>r.id));
const neva=[...quay,[-1150,400],[-1150,-900]];
function segments(line,visit){
  for(let i=1;i<line.length;i++){
    const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z;
    const length=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
    const point=(d,side=0)=>[x+(dx*d+dz*side)/length,z+(dz*d-dx*side)/length];
    visit(length,point,yaw);
  }
}

// Replace clipped OSM strips before the common asphalt / pavement union.
// Both ends are closed with turning aprons for free driving.
export function riverRoads({flatStrip,polygon,asphalt,paving,markings,mapFeatures}){
  for(const {id,line,lanes} of streets){
    const width=lanes===1?6.5:lanes*3.5;
    mapFeatures.push({kind:'road',line,width});
    segments(line,(length,at)=>{
      flatStrip(at(-.85),at(length+.85),width+.95,paving,.09);
      flatStrip(at(-.8),at(length+.8),width,asphalt);
      if(lanes===1)return;
      for(let j=1;j<lanes;j++){
        const side=j*3.5-width/2;
        for(let d=2;d+2.6<length;d+=8)flatStrip(at(d,side),at(d+2.6,side),.12,markings,.11);
      }
      if(id===31402901||id===44954287)for(const edge of [-1,1]){
        const side=edge*(width/2-.23);
        if(at(length/2)[1]<-138)flatStrip(at(.1,side),at(length-.1,side),.13,markings,.11);
      }
    });
  }
  for(const [x,z] of [[-361,-696],[-280,184]]){
    const ring=Array.from({length:36},(_,i)=>[x+18*Math.cos(i*Math.PI/18),z+18*Math.sin(i*Math.PI/18)]);
    polygon(ring,asphalt);mapFeatures.push({kind:'parking',ring});
  }
  segments(quay,(length,at)=>flatStrip(at(-.35,3),at(length+.35,3),6,paving,.18));
  mapFeatures.push({kind:'water',ring:neva});
}

export function riverfront({group,box,cylinder,sign,material,colliders,lights,lampGlow,treePositions,drawPolygon}){
  colliders.push({polygon:neva});
  const water=new T.MeshStandardMaterial({color:'#3c7183',metalness:.37,roughness:.27,envMapIntensity:1.55});
  const t={value:0};
  water.onBeforeCompile=shader=>{
    shader.uniforms.riverTime=t;
    shader.fragmentShader='uniform float riverTime;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 p = (vec4(-vViewPosition,0.) * viewMatrix).xz+cameraPosition.xz;
      float waves = sin(p.y*6.+sin(p.x*1.7+riverTime)+riverTime*1.3)
                  + .45*sin(p.x*4.+p.y*14.-riverTime*2.);
      normal = normalize(normal + mat3(viewMatrix)*vec3(.047*waves,0.,.11*waves));
    `);
  };
  const river=drawPolygon(neva,water,-.04);
  river.onBeforeRender=()=>{t.value=performance.now()/1000;};
  const stone=material('#98817a',.77),cap=material('#ccbbb0'),iron=material('#334044',.47,.5);
  const post=material('#5d6970',.38,.68);
  segments(quay,(length,at,yaw)=>{
    const [x,z]=at(length/2);
    box(group,.62,.65,length+.04,stone,x,.24,z).rotation.y=yaw;
    box(group,.7,.13,length+.05,cap,x,.6,z).rotation.y=yaw;
    for(const y of [.8,1.12])box(group,.07,.06,length,iron,x,y,z).rotation.y=yaw;
    const n=Math.ceil(length/2.5);
    for(let i=0;i<n;i++){
      const [x,z]=at(i*length/n);
      box(group,.096,.52,.096,iron,x,.9,z).rotation.y=yaw;
    }
  });
  // Street furniture follows the actual tangent, even around the quay steps.
  const wood=material('#a26139',.65);
  segments(quay,(length,at,yaw)=>{
    for(let d=15;d<length-3;d+=36){
      const [x,z]=at(d,5.25);
      colliders.push({x,z,halfX:.36,halfZ:1.04,rotation:yaw});
      for(let j=0;j<4;j++){
        const [u,v]=at(d,5.05+j*.14);
        box(group,.124,.08,2.08,wood,u,.64,v).rotation.y=yaw;
      }
      for(const y of [.89,1.09]){
        const [u,v]=at(d,5.49);
        box(group,.07,.155,2.08,wood,u,y,v).rotation.y=yaw;
      }
      for(const delta of [-.78,.78]){
        const [u,v]=at(d+delta,5.25),[a,b]=at(d+delta,5.54);
        box(group,.44,.47,.12,iron,u,.41,v).rotation.y=yaw;
        box(group,.08,.56,.08,iron,a,.9,b).rotation.y=yaw;
      }
    }
  });
  // Sightseeing boat off the promenade. All dimensions in metres.
  const boat=new T.Group();
  boat.position.set(-322,0,-244);boat.rotation.y=.27;group.add(boat);
  const enamel=material('#eae2ca',.33,.18),glass=material('#253f51',.16,.52);
  const hull=new T.Shape();
  hull.moveTo(-2.45,-11);hull.lineTo(2.45,-11);hull.lineTo(2.45,7);
  hull.quadraticCurveTo(2.4,11,0,13);hull.quadraticCurveTo(-2.4,11,-2.45,7);hull.closePath();
  const body=new T.Mesh(new T.ExtrudeGeometry(hull,{depth:1.15,bevelSize:.08,bevelThickness:.13,bevelSegments:2}),material('#942d24'));
  body.rotation.x=-Math.PI/2;boat.add(body);
  box(boat,4.52,.68,18,enamel,0,1.41,.4);
  box(boat,4.19,1.18,15,glass,0,2.29,1);
  box(boat,4.55,.18,15.7,enamel,0,2.94,1);
  box(boat,3.8,1,3.4,glass,0,3.54,-4.4);
  box(boat,4,.18,3.7,enamel,0,4.11,-4.4);
  cylinder(boat,.045,.086,2.7,enamel,0,5.3,-4.4,8);
  for(const side of [-1,1])for(let i=0;i<=10;i++){
    box(boat,.1,1.16,.09,enamel,side*2.1,2.33,-6.5+i*1.5);
    box(boat,.045,.08,1.25,lampGlow,side*2.11,2.71,-5.8+i*1.45);
  }
  const avenue=streets.find(r=>r.id===31402901).line;
  const returnWay=streets.find(r=>r.id===44954287).line;
  for(const [line,side] of [[avenue,-1],[returnWay,-1]]){
    segments(line,(length,at,yaw)=>{
      const count=Math.round(length/29);
      for(let i=0;i<count;i++){
        const d=length*(i+.5)/count;
        const [x,z]=at(d,side*7.4);
        if(z>-140||z<-670)continue;
        const [a,b]=at(d,side*5.9),[u,v]=at(d,side*4.3);
        cylinder(group,.066,.14,8,post,x,4.1,z,8);
        cylinder(group,.17,.22,.85,iron,x,.53,z,8);
        box(group,3.2,.09,.11,post,a,8.05,b).rotation.y=yaw;
        box(group,1.2,.18,.46,iron,u,8.02,v).rotation.y=yaw;
        box(group,1,.045,.4,lampGlow,u,7.91,v).rotation.y=yaw;
        lights.push([u,v,7.88]);
        colliders.push({x,z,radius:.2});
      }
      if(line===avenue)for(let d=5;d<length;d+=11){
        const p=at(d,-12.5);
        if(p[1]<-275&&p[1]>-660)treePositions.push(p);
      }
    });
  }
  // Blue direction boards face the incoming traffic on the service roads.
  function board(text,x,z,yaw){
    cylinder(group,.055,.075,3.3,post,x,1.75,z,8);
    box(group,4.35,1.04,.1,iron,x,3.36,z).rotation.y=yaw;
    sign(group,text,4.3,1,x+.06*Math.sin(yaw),3.36,z+.06*Math.cos(yaw),
      {background:'#165085',color:'#ffffff',size:45}).rotation.y=yaw;
    colliders.push({x,z,radius:.1});
  }
  board('←  БЕНУА  200 м',-247.7,-283,Math.PI+.22);
  board('↑  НАБЕРЕЖНАЯ',-104,-72.6,Math.PI/2);
  board('←  БЕНУА',-199,-85,Math.PI);
  board('↑  ФЕРРУМ',-70,-63.7,-Math.PI/2);
  for(const [x,z,angle] of [[-369,-710,.38],[-286,198,-.45]]){
    const obstacle={x,z,rotation:angle,halfX:13,halfZ:.45};
    colliders.push(obstacle);
    box(group,26,.84,.9,cap,x,.51,z).rotation.y=angle;
    for(let j=-12;j<=12;j+=2){
      box(group,.95,.55,.92,material('#cd533f'),x+j*Math.cos(angle),.57,z-j*Math.sin(angle)).rotation.y=angle;
    }
  }
}
