import {depthLimit,waterDepth} from './sections.js';

// The depth limit is shared with the actual collision probes.
export function classify(x,z,g,wet){
  if(g.y < -depthLimit||wet*g.peat>.72)return 'danger';
  if(wet*g.bog>.53||g.rock>.28||g.logs>.23)return 'rough';
  return waterDepth(x,z,g,wet)>.01?'water':'ground';
}

// Compare the two tyre tracks on each side of the projected drop. This
// hints at a shoal, never promises that the route to it is obstacle-free.
function shoal(ground,x,z,sn,cs,half){
  const g={};
  for(let n=1;n<=6;n++){
    let best=0;
    for(const dir of [-1,1]){
      const offset=dir*n*.48;
      let pass=true;
      for(const d of [offset,offset+half,offset-half]){
        ground.sample(x+cs*d,z-sn*d,g);
        if(g.y<.025-depthLimit||g.y>.12){pass=false;break;}
      }
      if(pass){
        if(best)return '';
        best=dir;
      }
    }
    if(best)return best>0?'слева':'справа';
  }
  return '';
}

// Look down the actual centre line of the car. Only estimate a way
// around a drop when one is present and just one side is shallower.
export function dropAhead(ground,s,range=19){
  const sn=Math.sin(s.yaw),cs=Math.cos(s.yaw),half=s.model===7?.635:.7;
  const probe={};
  for(let n=1;n<=range;n++){
    const x=s.x+sn*(n+1),z=s.z+cs*(n+1);
    ground.sample(x,z,probe);
    if(probe.y < -depthLimit)return {metres:n,side:shoal(ground,x,z,sn,cs,half)};
  }
  return null;
}
