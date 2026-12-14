export function meter(renderer,readDrive) {
  if(!new URLSearchParams(location.search).has('bench')) return ()=>{};
  const out=document.createElement('output');
  out.style.cssText='position:fixed;left:8px;top:82px;z-index:70;padding:10px;background:#000d;color:#fff;font:12px monospace;white-space:pre';
  document.body.append(out);
  const gl=renderer.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'WebGL2';
  let last=0,start=0,times=[],summary='',frames=0,motion='';
  let prior,errors=[],cameraSteps=[],completed=false;
  const p95cm=a=>(100*([...a].sort((a,b)=>a-b)[Math.floor(a.length*.95)]??0)).toFixed(2);
  return (time,mode,extra=0)=>{
    if(mode!==summary){summary=mode;start=time;times=[];frames=0;prior=null;errors=[];cameraSteps=[];completed=false;}
    const dt=time-last;last=time;
    if(completed)return;
    const drive=readDrive();
    if(time-start>1250&&dt>0&&times.length<120){
      times.push(dt);
      if(prior&&mode.startsWith('motion')){
        const yaw=(drive.yaw+prior.yaw)*.5;
        const along=(drive.x-prior.x)*Math.sin(yaw)+(drive.z-prior.z)*Math.cos(yaw);
        errors.push(Math.abs(along-(drive.speed+prior.speed)*dt/2000));
        cameraSteps.push(Math.abs(drive.gap-prior.gap));
      }
    }
    prior=drive;
    if(frames++%10&&times.length<120)return;
    completed=times.length===120;
    out.dataset.done=times.length===120?mode:'';
    const total=times.reduce((a,b)=>a+b,0),p95=[...times].sort((a,b)=>a-b)[Math.floor(times.length*.95)];
    const {calls,triangles}=renderer.info.render;
    if(errors.length&&completed)motion='Последний заезд · '+(120000/total).toFixed(1)+' fps · p95 '+p95.toFixed(1)+' ms · шаг p95 '+p95cm(errors)+' см · камера p95 '+p95cm(cameraSteps)+' см';
    out.textContent=[gpu,renderer.domElement.width+'×'+renderer.domElement.height+' · '+mode+' · n='+times.length,
      (1000*times.length/total||0).toFixed(1)+' fps · p95 '+(p95||0).toFixed(1)+' ms',
      calls+' calls · '+triangles+' tris · '+extra+' reflection tris',motion].join('\n');
  };
}
