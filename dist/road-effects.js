import * as T from 'three';
import {profiles} from './handling.js';
import {carDescriptions as fleet} from './vehicles.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const rnd=()=>Math.random()-.5;

// Fixed budgets shared by the driver and nearby cars. All marks are in
// world space. Keep the effects off the reflection pass and out of physics.
export function roadEffects(scene,camera,cars,audio,reducedMotion){
  camera.layers.enable(3);
  function batch(object,order){
    object.layers.set(3);
    object.renderOrder=order;
    object.frustumCulled=false;
    object.visible=false;
    scene.add(object);
    return object.geometry;
  }
  function attribute(geometry,name,n,size){
    const attr=new T.BufferAttribute(new Float32Array(n*size),size).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name,attr);
    return attr;
  }
  const translucent={transparent:true,depthWrite:false,toneMapped:false,vertexColors:true};
  const capacity=720,history=new Map();
  const rear=[];
  const strip=document.createElement('canvas');
  strip.width=64;strip.height=1;
  const g=strip.getContext('2d');
  for(let i=0;i<64;i++){
    const edge=clamp(Math.min(i,63-i)/6);
    const groove=i%13<3 ? .35 : 1;
    g.fillStyle='rgba(255,255,255,'+edge*groove*(.86+.25*rnd())+')';
    g.fillRect(i,0,1,1);
  }
  const rubber=new T.MeshBasicMaterial({...translucent,map:new T.CanvasTexture(strip),
    side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  rubber.forceSinglePass=true;
  const marks=new T.Mesh(new T.BufferGeometry(),rubber);
  const road=batch(marks,3),pos=attribute(road,'position',capacity*4,3);
  const tint=attribute(road,'color',capacity*4,4),uv=attribute(road,'uv',capacity*4,2);
  const born=new Float64Array(capacity).fill(-100),weight=new Float32Array(capacity),indices=[];
  let cursor=0,time=0,dirty=false;
  for(let i=0;i<capacity;i++){
    const j=i*4;
    indices.push(j,j+1,j+2,j+2,j+1,j+3);
    for(let n=0;n<4;n++)uv.setXY(j+n,n%2,n>>1);
  }
  road.setIndex(indices);
  function mark(a,b,strength){
    const i=cursor++%capacity;
    const j=i*4;
    for(const [offset,p] of [[j,a],[j+2,b]]){
      pos.setXYZ(offset,p.x-p.dx,.113,p.z-p.dz);
      pos.setXYZ(offset+1,p.x+p.dx,.113,p.z+p.dz);
    }
    born[i]=time;weight[i]=strength*.62;
    dirty=true;
  }

  // A soft broken edge and changing size let the smoke disperse in place.
  const smoke=new T.Points(new T.BufferGeometry(),new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{scale:{value:1}},
    vertexShader:`
      attribute vec2 puff;
      varying float strength;
      uniform float scale;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(puff.x*scale/max(1.,-mv.z),1.,200.);
        strength=puff.y;
      }`,
    fragmentShader:`
      varying float strength;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float dust=sin(p.x*7.+p.y*4.)*sin(p.y*9.-p.x*3.);
        float a=1.-smoothstep(.0,1.,length(p)+dust*.09);
        gl_FragColor=vec4(.76,.80,.85,a*a*strength);
      }`
  }));
  const cloud=batch(smoke,5),smokePos=attribute(cloud,'position',128,3),puff=attribute(cloud,'puff',128,2);
  // Thin camera-facing ribbons. Native WebGL lines are a single physical
  // pixel and disappear on high-DPI screens.
  const heat=new T.MeshBasicMaterial({...translucent,blending:T.AdditiveBlending,side:T.DoubleSide});
  heat.forceSinglePass=true;
  const sparks=new T.Mesh(new T.BufferGeometry(),heat);
  const lines=batch(sparks,6),ends=attribute(lines,'position',320,3),fire=attribute(lines,'color',320,4);
  lines.setIndex(indices.slice(0,80*6));
  const side=new T.Vector3(),eye=new T.Vector3();
  const clouds=[],embers=[];
  function haze(x,z,strength){
    if(clouds.length>=128)return;
    clouds.push({x:x+.17*rnd(),y:.22,z:z+.17*rnd(),life:0,max:.65+Math.random()*.55,strength,
      vx:.5+1.4*rnd(),vy:.45+Math.random()*.5,vz:1.5*rnd()});
  }
  const edge=document.getElementById('impact-edge');
  let kick=0,flash=0,lastImpact=-1;
  function impact(x,z,speed,mine=true,yaw=0){
    if(speed<1.6)return;
    const amount=clamp(speed/17);
    if(mine&&time-lastImpact>.24){
      lastImpact=time;
      if(!reducedMotion.matches){
        kick=Math.max(kick,amount);
        flash=Math.max(flash,amount);
        edge.hidden=false;
      }
      audio.impact(amount);
    }
    for(let i=0;i<5+8*amount;i++){
      const before=clouds.length;
      haze(x+rnd()*2.5,z+rnd()*2.5,.4+amount*.64);
      if(before<clouds.length){
        const cloud=clouds[before];
        cloud.y+=.4;cloud.vy+=1.3*amount;
        cloud.vx+=rnd()*5;cloud.vz+=rnd()*5;
      }
    }
    if(speed<4)return;
    for(let i=0;i<9+amount*34&&embers.length<80;i++){
      const sign=i%2?1:-1,c=Math.cos(yaw),s=Math.sin(yaw);
      const across=sign*(1.9+Math.random()*(3+amount*6)),along=rnd()*(4+amount*4);
      const corner=sign*(.25+Math.random()*.62);
      embers.push({x:x+c*corner,y:.55+.5*rnd(),z:z-s*corner,life:0,max:.31+Math.random()*.41,
        vx:c*across+s*along,vy:1.6+Math.random()*(1+5*amount),vz:c*along-s*across});
    }
  }
  function particles(dt){
    let n=0;
    for(let i=clouds.length-1;i>=0;i--){
      const p=clouds[i],age=(p.life+=dt)/p.max;
      if(age>=1){clouds.splice(i,1);continue;}
      p.x+=p.vx*dt;p.z+=p.vz*dt;p.y+=p.vy*dt;
      smokePos.setXYZ(n,p.x,p.y,p.z);
      puff.setXY(n++,.53+age*1.65,p.strength*(1-age)*.53);
    }
    smoke.visible=n>0;
    if(n){
      smoke.material.uniforms.scale.value=innerHeight*camera.projectionMatrix.elements[5]*.5*Math.min(devicePixelRatio,1.7);
      cloud.setDrawRange(0,n);smokePos.needsUpdate=puff.needsUpdate=true;
    }
    n=0;
    for(let i=embers.length-1;i>=0;i--){
      const p=embers[i],age=(p.life+=dt)/p.max;
      if(age>=1){embers.splice(i,1);continue;}
      p.x+=p.vx*dt;p.z+=p.vz*dt;p.vy-=15*dt;p.y+=p.vy*dt;
      if(p.y<.13){p.y=.13;p.vy=Math.abs(p.vy)*.38;}
      eye.set(camera.position.x-p.x,camera.position.y-p.y,camera.position.z-p.z);
      side.set(p.vx,p.vy,p.vz).cross(eye).normalize().multiplyScalar(.021*(1-age*.65));
      for(const tail of [0,.048])for(const sign of [-1,1]){
        ends.setXYZ(n,p.x-p.vx*tail+sign*side.x,p.y-p.vy*tail+sign*side.y,p.z-p.vz*tail+sign*side.z);
        if(tail)fire.setXYZW(n++,1,.13,.01,.05*(1-age));
        else fire.setXYZW(n++,1,.64,.19,1-age*age);
      }
    }
    sparks.visible=n>0;
    if(n){lines.setDrawRange(0,n/4*6);ends.needsUpdate=fire.needsUpdate=true;}
  }
  function trail(id,model,x,z,yaw,state){
    const car=fleet[model],profile=profiles[car.profile];
    const slip=Math.abs(Math.atan2(state.lateral-state.yawRate*profile.front*profile.base,Math.max(3,state.speed)));
    const strength=clamp(Math.max((slip-.16)*3.1,(state.handbrake||0)*.95))*clamp((state.speed-4)/4);
    if(car.motorcycle||strength<.05){history.delete(id);return;}
    const c=Math.cos(yaw),s=Math.sin(yaw),last=history.get(id);
    const dist=last?Math.hypot(last.x-x,last.z-z):0;
    if(last&&dist<.24&&time-last.at<.12)return;
    const hubs=rear[model]??=cars[model].wheels.filter(w=>!w.front).map(w=>w.pivot.position);
    const wheels=hubs.map(w=>({x:x+c*w.x+s*w.z,z:z+c*w.z-s*w.x,dx:c*.113,dz:-s*.113}));
    if(last&&last.model===model&&time-last.at<.2&&dist<3.6){
      for(const [index,w] of wheels.entries()){
        mark(last.wheels[index],w,strength);
        if(Math.random()<strength*.65)haze(w.x,w.z,strength);
      }
    }
    history.set(id,{x,z,model,wheels,at:time});
  }
  const meter=document.getElementById('drift-meter'),angle=document.getElementById('drift-angle');
  let lastSlide=-1,previousLocation;
  function update(dt,state,peers,location){
    time+=dt;
    if(previousLocation!==location){
      history.clear();born.fill(-100);tint.array.fill(0);clouds.length=embers.length=0;marks.visible=dirty=true;
      previousLocation=location;lastSlide=-1;kick=flash=0;edge.hidden=true;
    }
    if(state.driving&&location!=='shapki'){
      const car=cars[state.participant].group,{x,z}=car.position;
      trail(0,state.participant,x,z,car.rotation.y,state);
      for(const p of peers)if((x-p.x)**2+(z-p.z)**2<45*45)trail(p.id,p.model,p.x,p.z,p.yaw,p);
      const degrees=Math.round(Math.abs(Math.atan2(state.lateral,Math.max(3,state.speed)))*180/Math.PI);
      if(!fleet[state.participant].motorcycle&&state.speed>5&&state.rearSlip>.14&&degrees>=8){
        if(angle.textContent!==degrees+'°')angle.textContent=degrees+'°';
        meter.style.setProperty('--slip',clamp(degrees/42).toFixed(2));
        lastSlide=time;
      }
    }else lastSlide=-1;
    const hide=time-lastSlide>.32;
    if(meter.hidden!==hide)meter.hidden=hide;
    for(const [id,p] of history)if(time-p.at>.2)history.delete(id);
    if(marks.visible||dirty){
      let visible=false;
      for(let i=0;i<capacity;i++){
        if(born[i]<0)continue;
        const alpha=weight[i]*clamp((born[i]+11-time)/4);
        for(let j=0;j<4;j++)tint.setXYZW(i*4+j,.004,.006,.009,alpha);
        if(!alpha)born[i]=-100;
        else visible=true;
      }
      marks.visible=visible;
      tint.needsUpdate=true;
      if(dirty)pos.needsUpdate=true;
      dirty=false;
    }
    particles(dt);
    if(flash){
      flash=state.driving?Math.max(0,flash-dt*1.95):0;
      edge.style.opacity=String(flash);
      if(!flash)edge.hidden=true;
    }
    kick*=Math.exp(-dt*12);
    return kick>.005?kick:0;
  }
  return {update,impact};
}
