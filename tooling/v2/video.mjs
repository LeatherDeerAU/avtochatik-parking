// Shared silent capture and decoding checks for the drive and the roadside view.
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

export function startVideo(prefer){
  const formats=prefer?[prefer]:['video/mp4;codecs=avc1.4d4028','video/mp4;codecs=avc1.420028',
    'video/mp4;codecs=avc1','video/webm;codecs=vp9','video/webm;codecs=vp8'];
  const supported=formats.filter(f=>MediaRecorder.isTypeSupported(f));
  if(!supported.length)throw Error('No supported video format for this recording');
  const canvas=lab.renderer.domElement,stream=canvas.captureStream(30);
  const rec=new MediaRecorder(stream,{mimeType:supported[0],videoBitsPerSecond:13200000});
  const chunks=[],states=[],started=performance.now();
  const columns=['ms','x','z','speed','routeMetre','tension','damage','level','transitionTo','trafficCause','leadMetres','yaw'];
  lab.recording=new Promise((resolve,reject)=>{
    rec.addEventListener('dataavailable',e=>{if(e.data.size)chunks.push(e.data)});
    rec.addEventListener('stop',()=>{
      for(const track of stream.getTracks())track.stop();
      lab.video=new Blob(chunks,{type:rec.mimeType});
      resolve({mime:rec.mimeType,bytes:lab.video.size,states,elapsed:performance.now()-started,
        width:canvas.width,height:canvas.height,supported,sound:stream.getAudioTracks().length>0,columns});
    });
    rec.addEventListener('error',e=>reject(Error(e.error?.message||'Recording failed')));
  });
  const point=()=>{
    if(rec.state==='inactive')return;
    const g=lab.reelPose?.()??lab.selectedCar().group.position,s=lab.trail?.view.self;
    states.push([performance.now()-started,g.x,g.z,g.v??lab.state.speed,lab.driver?.d,s?.rope?.tension??0,s?.damage??0,g.detail,g.blend,
      lab.driver?.reason,g.lead,g.yaw??lab.selectedCar().group.rotation.y]);
    requestAnimationFrame(point);
  };
  lab.stopRecording=()=>{rec.stop();return lab.recording};
  rec.start(1000);point();
  return supported;
}

async function probe(){
  const url=URL.createObjectURL(lab.video),video=document.createElement('video');
  video.muted=true;video.preload='auto';
  const event=name=>new Promise((yes,no)=>{
    const timer=setTimeout(()=>no(Error('No '+name)),9500);
    video.addEventListener(name,()=>{clearTimeout(timer);yes()},{once:true});
    video.addEventListener('error',()=>{clearTimeout(timer);no(Error('Media error '+video.error?.message))},{once:true});
  });
  const ready=event('loadedmetadata');video.src=url;await ready;
  await video.play();
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Decoder delivered no frame')),8500);
    video.requestVideoFrameCallback(()=>{clearTimeout(timer);resolve()});
  });
  video.pause();
  async function seek(t){const ok=event('seeked');video.currentTime=t;await ok}
  if(!Number.isFinite(video.duration))await seek(1e6);
  const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
  c.width=160;c.height=90;
  const samples=[];let prev;
  for(const fraction of [.07,.24,.53,.78,.95]){
    await seek(video.duration*fraction);
    ctx.drawImage(video,0,0,c.width,c.height);
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    let min=255,max=0,sum=0,delta=0;
    for(let i=0;i<data.length;i+=4){
      const y=(data[i]+data[i+1]*2+data[i+2])/4;
      min=Math.min(min,y);max=Math.max(max,y);sum+=y;
      if(prev)delta+=Math.abs(data[i+1]-prev[i+1]);
    }
    const n=c.width*c.height;
    samples.push({t:video.currentTime,min,max,mean:sum/n,delta:delta/n});
    prev=data;
  }
  URL.revokeObjectURL(url);
  return {width:video.videoWidth,height:video.videoHeight,duration:video.duration,samples};
}
export async function finishVideo(p,out,report){
    const {key}=report;
    const video=report.video=await p.evaluate(()=>lab.stopRecording());
    report.file=key+(video.mime.startsWith('video/mp4')?'.mp4':'.webm');
    const parts=[];
    for(let offset=0;offset<video.bytes;offset+=1048576){
      const encoded=await p.evaluate(i=>new Promise((yes,no)=>{
        const reader=new FileReader();reader.onerror=()=>no(Error('Video read failed'));
        reader.onload=()=>yes(reader.result.split(',')[1]);reader.readAsDataURL(lab.video.slice(i,i+1048576));
      }),offset);
      parts.push(Buffer.from(encoded,'base64'));
    }
    const content=Buffer.concat(parts);
    assert.equal(content.length,video.bytes);
    report.sha256=createHash('sha256').update(content).digest('hex');
    writeFileSync(out+'/'+report.file,content);
    const verify=report.verify=await p.evaluate(probe);
    const xs=video.states;
    report.distance=xs.slice(1).reduce((sum,r,i)=>sum+Math.hypot(r[1]-xs[i][1],r[2]-xs[i][2]),0);
    report.kmh=3.6*Math.max(...xs.map(r=>r[3]));
    report.maxTension=Math.max(...xs.map(r=>r[5]));
    console.log(report.file,verify.duration,content.length,report.distance,report.kmh,report.maxTension);
    assert(Math.abs(verify.duration-video.elapsed/1000)<1.2);
    assert(verify.samples.every(s=>s.mean>10&&s.max-s.min>50));
    assert(verify.samples.slice(1).every(s=>s.delta>2));
    assert(verify.width===video.width&&verify.height===video.height);
}
