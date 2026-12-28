// Desktop camera test, no production hooks. Each frame steps the original
// animation loop, including the regular 120 Hz simulation and interpolation.
import {launch,context,pageFor,go,target} from './browser.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {instrument} from './bridge.mjs';
import assert from 'node:assert/strict';
const [dir='../../work/ridge',angle='side',end='600',model='jimny']=process.argv.slice(2);
mkdirSync(dir,{recursive:true});
const browser=await launch();
try{
 const c=await context(browser,{viewport:{width:1600,height:900},deviceScaleFactor:1});
 const p=await pageFor(c);await instrument(p);
 await p.addInitScript(()=>{
   const frame=window.requestAnimationFrame.bind(window);
   window.requestAnimationFrame=cb=>frame(t=>{
      if(cb.name==='animate'&&window.hold){window.stepRender=cb;return}
      cb(t);
   });
 });
 await go(p,target('B','place=shapki&stop=ridge&car='+model));
 await p.waitForTimeout(1400);
 await p.evaluate(dusk=>lab.setEvening(dusk),process.argv.includes('--dusk'));
 await p.waitForTimeout(720);
 await p.evaluate(()=>{window.hold=true});
 await p.waitForFunction(()=>window.stepRender);
 const info=await p.evaluate(angle=>{
   const {THREE:T,state,camera,renderer}=lab,car=lab.selectedCar(),g=car.group;
   const body=car.modelParts[0];
   window.t0=performance.now();state.elapsed=0;state.photo=true;
   window.pos=0;
   lab.orient=()=>{
     const f=window.pos,theta=angle==='side'?.63*Math.cos(f/103)+.03:angle==='low'?.13+.29*Math.cos(f/74):-.24;
     const pivot=g.position,offset=new T.Vector3(-Math.cos(theta),0,Math.sin(theta)).applyAxisAngle(new T.Vector3(0,1,0),g.rotation.y);
     const rear=angle==='rear',low=angle==='low'||rear,d=low?2.24:4.89;
     const focus=pivot.clone();
     const targetWheel=low?car.wheels.find(w=>w.front!==rear&&w.pivot.position.x<0).pivot:null;
     if(low)focus.add(new T.Vector3(0,0,targetWheel.userData.restZ??targetWheel.position.z).applyAxisAngle(new T.Vector3(0,1,0),g.rotation.y));
     const eye=focus.clone().addScaledVector(offset,d);
     eye.y=Math.max(lab.trail.ground.sample(eye.x,eye.z).y+.24,pivot.y+(low?.54:1.04+.42*Math.cos(f/95)));
     const look=focus.clone();look.y+=low?targetWheel.position.y+.126:.748;
     // Clear the course posts and grass passing directly in front of
     // the inspection camera, then restore the near field on the rocks.
     if(low&&!rear){
       const pass=(start,end)=>T.MathUtils.smoothstep(f,start-8,start)*(1-T.MathUtils.smoothstep(f,end,end+8));
       camera.near=.08+.68*pass(108,134)+.9*pass(235,248);
     }
     if(!low)camera.near=2.79;
     camera.position.copy(eye);camera.fov=low?46:36;
     camera.lookAt(look);camera.updateProjectionMatrix();camera.updateMatrixWorld();
   };
   const rows=window.rows=[],ground=lab.trail.ground;
   const details=lab.scene.getObjectByName(car.assetName==='jimny-jb74'?'Jimny close detail':'Pajero close detail');
   const springs=details?.children.find(m=>m.geometry?.type==='TubeGeometry');
   const matrix=new T.Matrix4();
   lab.graphics=()=>{
     const wheels=car.wheels.map(w=>{
       const a=w.pivot.position,point=a.clone().applyAxisAngle(new T.Vector3(0,1,0),g.rotation.y).add(g.position);
       const y=ground.sample(point.x,point.z).y;
       return {name:w.corner,x:a.x,y:a.y,z:a.z,angle:w.pivot.rotation.z,steer:w.pivot.rotation.y,spin:w.spin.rotation.x,gap:point.y-y-car.wheelRadius,
         travel:a.clone().sub(body.position).applyQuaternion(body.quaternion.clone().invert()).y-car.wheelRadius};
     });
     const lengths=[];
     if(springs?.count===4&&details.visible)for(let i=0;i<4;i++){
       springs.getMatrixAt(i,matrix);
       lengths.push(new T.Vector3().setFromMatrixScale(matrix).y);
     }
     rows.push({f:window.pos,body:body.position.toArray(),lengths,z:g.position.z,speed:state.speed,roll:body.rotation.z,pitch:body.rotation.x,wheels});
   };
   window.draw=i=>{
     window.pos=i;window.stepRender(window.t0+i*1000/60);
     return renderer.domElement.toDataURL('image/jpeg',.965).split(',')[1];
   };
   const meshes=[];
   g.updateMatrixWorld(true);
   const inv=g.matrixWorld.clone().invert();
   g.traverse(o=>{
     if(!o.isMesh)return;
     const m=o.material;
     o.geometry.computeBoundingBox();
     const b=o.geometry.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld));
     const arr=p=>p.toArray().map(n=>Number(n.toFixed(3)));
     meshes.push([o.name,m.name,m.color?.getHexString(),m.metalness,m.roughness,m.opacity,arr(b.min),arr(b.max),o.geometry.attributes.position.count]);
   });
   return {meshes,info:lab.info(),wheels:car.wheels.map(w=>[w.corner,w.pivot.position.toArray()])};
 },angle);
 console.log(info.info,info.wheels);writeFileSync(dir+'/car.json',JSON.stringify(info,null,2));
 await p.keyboard.down('w');
 for(let i=0;i<Number(end);i++){
   const data=await p.evaluate(i=>window.draw(i),i);
   writeFileSync(dir+'/'+String(i).padStart(4,'0')+'.jpg',Buffer.from(data,'base64'));
   if(i%120===0)console.log(i,await p.evaluate(()=>lab.info().position));
 }
 await p.keyboard.up('w');
 const frames=await p.evaluate(()=>window.rows);
 writeFileSync(dir+'/poses.json',JSON.stringify(frames));
 assert.equal(frames.length,Number(end));
 if(frames.length>=240){
   const mini=model==='pajero',bump=mini?.093:.11,droop=mini?.128:.155;
   for(const {wheels} of frames)for(const w of wheels){
     assert(w.travel<=bump+.00001&&w.travel>=-droop-.00001,w.name+' suspension travel '+w.travel);
     assert(w.gap>-.005,w.name+' below ground '+w.gap);
   }
   for(let i=0;i<4;i++){
     const lengths=frames.map(row=>row.lengths[i]);
     assert.ok(lengths.every(v=>v>.08&&v<1));
     assert.ok(Math.max(...lengths)-Math.min(...lengths)>(model==='jimny'?.1:.07));
   }
 }
 assert.deepEqual(p.errors,[]);
}finally{await browser.close()}
