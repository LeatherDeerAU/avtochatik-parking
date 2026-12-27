import {test} from 'node:test';
import assert from 'node:assert/strict';
import {driverAudio} from '../dist/motor-audio.js';

test('forest audio is opt-in, responds to cable load and splash, mutes across modes and visibility',async t=>{
  const gains=[],osc=[];
  const param=()=>({value:0,setTargetAtTime(v){assert.ok(Number.isFinite(v));this.value=v;}});
  const node=props=>({connect(dest){return dest;},start(){},...props});
  let context;
  const oldDoc=globalThis.document,oldCtx=globalThis.AudioContext;
  t.after(()=>{
    if(oldDoc)globalThis.document=oldDoc;else delete globalThis.document;
    if(oldCtx)globalThis.AudioContext=oldCtx;else delete globalThis.AudioContext;
  });
  globalThis.document=new EventTarget();
  globalThis.AudioContext=class {
    constructor(){context=this;this.currentTime=0;this.sampleRate=44100;}
    resume(){}
    createGain(){const gain=param();gains.push(gain);return node({gain});}
    createOscillator(){
      const frequency=param();osc.push(frequency);return node({frequency,setPeriodicWave(){}});
    }
    createBiquadFilter(){return node({frequency:param(),Q:param()});}
    createBuffer(){return {getChannelData:()=>new Float32Array(128)};}
    createBufferSource(){return node();}
    createPeriodicWave(){}
  };
  const audio=driverAudio({addEventListener(){},setAttribute(){}});
  const s={driving:true,rpm:3000,speed:9,frontSlip:.4,rearSlip:.4,handbrake:1,load:.4};
  const p={cylinders:4,limit:6900};
  const tick=(field,paused=false)=>{context.currentTime+=.1;audio.update(s,p,paused,field);};
  audio.update(s,p,false);
  assert.equal(context,undefined);
  await audio.toggle();tick();
  assert.equal(osc.length,2);
  const [master,,,tyre]=gains;
  assert(tyre.value>0&&master.value>0);
  tick({turning:true,tension:0,mud:.2,water:1});
  const [,,,,motor,wash]=gains;
  const high=osc[2].value;
  assert.equal(tyre.value,0);assert(wash.value>0&&motor.value>0);
  tick({turning:true,tension:1,mud:0,water:0});
  assert(osc[2].value<high);
  tick({turning:false,tension:0,mud:.8,water:0});
  assert.equal(motor.value,0);assert(wash.value>0);
  tick();
  assert.equal(wash.value,0);assert(tyre.value>0);
  tick({turning:true},true);
  assert.equal(master.value,0);
  tick({turning:true});
  document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(master.value,0);assert.equal(motor.value,0);
  document.hidden=false;tick();
  await audio.toggle();tick();
  assert.equal(master.value,0);
});
