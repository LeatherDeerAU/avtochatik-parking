import {dropAhead} from './scout.js';

// B changes the camera only. A short warning belongs in the existing route
// cue, independent of the camera and without any markers over the water.
export function sounding(ground){
  const button=document.getElementById('trail-scan');
  let on=false,warning='',until=0;
  function set(value){
    on=value;
    button.setAttribute('aria-pressed',String(value));
  }
  function toggle(){set(!on)}
  button.onclick=()=>{toggle();document.getElementById('world').focus({preventScroll:true})};
  function reset(){warning='';until=0}
  function update(s,now){
    if(s.speed<-.15){reset();return}
    const drop=dropAhead(ground,s,Math.min(6,Math.max(3,Math.ceil(s.speed))));
    if(drop){
      warning=drop.side?'Глубоко · мель '+drop.side:'Глубоко · сбавь скорость';
      until=now+320;
    }else if(now>=until)warning='';
  }
  return {update,toggle,set,reset,get enabled(){return on},get warning(){return warning}};
}
