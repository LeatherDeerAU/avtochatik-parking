import * as THREE from 'three';
import { buildBenoisCampus, drawCampusMap } from './benois-campus.js?v=poly1';

// A compact, original game reconstruction, based on the owner's photographs
// and the publicly linked Polustrovo panorama. No third-party photo textures.
export function buildBenois({ box, cylinder, sphere, sign, material, asphaltTexture, vehicleCount = 4, neighbourhood }) {
  // Original theatrical silhouettes: layered skirts, cloaks, hats and gold trim.
  function costume(ctx, x, y, size, variant, muted = false) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(size, size);
    const palette = muted ? ['#d5cdb9', '#b0a390', '#e0dfce', '#7b786b', '#b4a67d', '#b4c0b9']
      : ['#cc735e', '#c1ae66', '#b2b8a3', '#96a6a5', '#cda57e', '#a9a177'];
    const color = palette[variant % palette.length];
    const path = (points, fill) => {
      ctx.beginPath(); points.forEach(([a,b], i) => i ? ctx.lineTo(a,b) : ctx.moveTo(a,b));
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    };
    ctx.fillStyle = '#cbb895';
    ctx.beginPath(); ctx.ellipse(0,-.33,.047,.06,0,0,Math.PI*2); ctx.fill();
    path([[-.03,-.28],[.035,-.28],[.04,-.19],[-.04,-.19]], '#ceb993');
    if (variant % 3 === 0) {
      path([[-.06,-.23],[.07,-.23],[.14,.02],[.23,.32],[-.23,.32],[-.12,.03]],color);
      for (let r=0;r<4;r++) {
        const yy=.07+r*.07, w=.12+r*.035;
        path([[-w,yy],[w,yy],[w+.025,yy+.045],[-w-.025,yy+.045]], r%2 ? '#d8cbaa' : '#535b50');
      }
      for (let i=-3;i<=3;i++) { ctx.strokeStyle='#e8dcb8';ctx.lineWidth=.008;ctx.beginPath();ctx.moveTo(i*.013,-.14);ctx.lineTo(i*.06,.31);ctx.stroke(); }
      path([[-.065,-.38],[.045,-.42],[.08,-.36],[-.06,-.35]],color);
      path([[-.04,-.4],[0,-.52],[.02,-.39]],'#dbd8c3');
    } else if (variant % 3 === 1) {
      path([[-.07,-.24],[.08,-.24],[.13,.21],[.035,.25],[-.14,.19]],color);
      path([[-.075,-.22],[-.15,-.14],[-.20,.28],[-.06,.19]],'#7c806e');
      path([[.08,-.22],[.17,-.10],[.22,.20],[.12,.14]],'#dbd3b8');
      path([[-.07,.19],[0,.2],[-.015,.40],[-.065,.4]],'#d9caae');
      path([[.02,.19],[.08,.19],[.105,.4],[.055,.4]],'#b1a38b');
      path([[-.08,-.38],[.055,-.4],[.11,-.35],[-.10,-.35]],'#a79c79');
      path([[-.04,-.39],[.01,-.52],[.035,-.39]],'#d5ccab');
    } else {
      path([[-.07,-.24],[.07,-.24],[.12,-.01],[.08,.11],[-.09,.11],[-.13,-.01]],color);
      path([[-.08,.08],[-.005,.1],[-.04,.4],[-.11,.4]],color);
      path([[.015,.09],[.08,.08],[.13,.36],[.065,.40]],'#d4cab1');
      path([[-.055,-.37],[-.02,-.49],[.03,-.41],[.06,-.48],[.08,-.35]],color);
      path([[-.075,-.22],[-.18,-.10],[-.22,.05],[-.17,.07],[-.10,-.03]],color);
      path([[.075,-.22],[.18,-.31],[.22,-.45],[.25,-.43],[.22,-.25],[.13,-.12]],color);
      for (let j=0;j<5;j++) {ctx.fillStyle='#dfc789';ctx.beginPath();ctx.arc(0,-.17+j*.05,.012,0,Math.PI*2);ctx.fill();}
    }
    ctx.strokeStyle='#ddcfa7';ctx.lineWidth=.009;
    ctx.beginPath();ctx.moveTo(-.05,-.23);ctx.lineTo(0,-.11);ctx.lineTo(.05,-.23);ctx.stroke();
    ctx.restore();
  }

  function facadeTexture(rear, variant, columnCount = 40, atrium = false, start = 0) {
    const canvas = document.createElement('canvas'); canvas.width=2048; canvas.height=1024;
    const ctx=canvas.getContext('2d'), cols=columnCount, rows=8, cw=2048/cols, rh=1024/rows;
    ctx.fillStyle='#172b34';ctx.fillRect(0,0,2048,1024);
    const glass=['#698994','#86a1a8','#456773','#9eb2b4','#587985','#78949d','#3d5e6b'];
    for(let r=0;r<rows;r++) for(let c=0;c<cols;c++) {
      const x=c*cw,y=r*rh,tint=(c*3+r*5+variant)%glass.length;
      const grad=ctx.createLinearGradient(x,y,x+cw,y+rh);
      grad.addColorStop(0,glass[tint]);grad.addColorStop(.58,atrium?'#7697a1':'#4f707c');grad.addColorStop(1,'#263f4b');
      ctx.fillStyle=grad;ctx.fillRect(x+2,y+2,cw-4,rh-4);
      ctx.fillStyle='rgba(215,235,238,.13)';
      ctx.beginPath();ctx.moveTo(x+cw*.12,y+3);ctx.lineTo(x+cw*.52,y+3);ctx.lineTo(x+cw*.22,y+rh-3);ctx.lineTo(x+cw*.04,y+rh-3);ctx.closePath();ctx.fill();
      if(!rear&&!atrium&&c%2===variant%2&&r<7) {
        ctx.fillStyle='rgba(15,34,42,.78)';ctx.fillRect(x+3,y+3,cw-6,rh-6);
        costume(ctx,x+cw/2,y+rh*.53,rh*.88,(Math.floor(c/2)+r+variant)%6);
      }
    }
    let lightMap,lights;
    if(rear) {
      const night=document.createElement('canvas');
      night.width=1024;night.height=512;
      lights=night.getContext('2d');
      lights.fillStyle='#000';lights.fillRect(0,0,1024,512);
      lights.scale(.5,.5);
      lightMap=new THREE.CanvasTexture(night);
      lightMap.colorSpace=THREE.SRGBColorSpace;
      // Reflected wings and pale fritted panels, indexed by distance along
      // the facade so the motif continues through OSM edge boundaries.
      const silver=['#d5d9de','#b4c0ce','#a0afc4','#d4d7da'];
      const dark=['#162332','#2d3850','#37495a','#63768b','#596450'];
      for(let r=0;r<rows-1;r++) for(let c=0;c<cols;c++) {
        const col=Math.round(start/1.76)+c;
        const x=c*cw,y=r*rh;
        const phase=col+Math.round(1.7*Math.sin(col*.165));
        const wave=Math.abs((phase%23+23)%23-11);
        const shade=(col*col+7*r+Math.abs(col)*5+3*r*r)%11;
        if((Math.floor(col/2)*17+r*r*11+columnCount)%9===0||shade===5){
          const glow=lights.createLinearGradient(x,y,x,y+rh);
          glow.addColorStop(0,'#deb485');
          glow.addColorStop(.15,'#ae805b');
          glow.addColorStop(.9,'#432f21');
          lights.fillStyle=glow;
          lights.fillRect(x+4,y+4,cw-8,rh-11);
          lights.fillStyle='#1a1516';
          const edge=shade%2===0?cw*.26:cw*.73;
          lights.fillRect(x+edge,y+3,3,rh-8);
          lights.fillRect(x+4,y+rh*.79,cw*.37,rh*.15);
          lights.fillRect(x+cw*.6,y+rh*.67,cw*.31,rh*.27);
          lights.fillStyle='#ffcb88';
          lights.fillRect(x+cw*.16,y+rh*.2,cw*.68,4);
        }
        const band=Math.abs(wave-r*1.35-1);
        const clear=band>1.35 && (col%2===0||shade>4)
          && !(band<3.6&&shade%3===0);
        const tone=clear?silver[shade%4]:dark[(shade+r)%5];
        const g=ctx.createLinearGradient(x,y,x+cw*.24,y+rh);
        g.addColorStop(0,tone);
        g.addColorStop(1,clear?'#8397ac':'#101d2a');
        ctx.fillStyle=g;
        ctx.fillRect(x+1,y+1,cw-2,rh-2);
        if(clear) {
          ctx.fillStyle='rgba(186,201,222,.38)';
          for(let k=0;k<8;k++)ctx.fillRect(x+3,y+4+k*rh/8,cw-6,rh/9);
          ctx.strokeStyle='rgba(76,93,119,.44)';
          ctx.lineWidth=1.6;
          ctx.beginPath();
          for(let j=0;j<6;j++){
            ctx.moveTo(x+cw*.48,y+rh*.5);
            ctx.lineTo(x+cw*(.5+.43*Math.cos(j*1.047)),y+rh*(.5+.46*Math.sin(j*1.047)));
          }
          ctx.stroke();
        } else if (shade%3===0) {
          ctx.fillStyle='rgba(248,215,154,.48)';
          ctx.fillRect(x+cw*.2,y+rh*.23,cw*.61,3);
        }
        ctx.fillStyle='rgba(14,26,38,.68)';
        ctx.fillRect(x,y+rh-4,cw,4);
      }
    }
    if(atrium) {
      ctx.fillStyle='rgba(220,233,229,.22)';
      for(let r=1;r<rows;r++)ctx.fillRect(0,r*rh-8,2048,16);
      for(let c=0;c<cols;c+=2)ctx.fillRect(c*cw+5,0,7,1024);
    }
    const ground=Math.floor(1024-rh);
    ctx.fillStyle='#132a34';ctx.fillRect(0,ground,2048,1024-ground);
    for(let c=0;c<cols;c++) {
      const grad=ctx.createLinearGradient(c*cw,ground,c*cw+cw,1024);
      grad.addColorStop(0,c%4===0?'#9db3b6':'#466571');grad.addColorStop(1,'#1f3b47');
      ctx.fillStyle=grad;ctx.fillRect(c*cw+5,ground+10,cw-10,1024-ground-16);
    }
    if(rear) {
      for(let i=0;i<cols;i++){
        const x=i*cw;
        lights.fillStyle=i%4?'#36231c':'#76553a';
        lights.fillRect(x+5,ground+rh*.34,cw-10,rh*.57);
        lights.fillStyle='#ffbb66';
        lights.fillRect(x+6,ground+rh*.36,cw-12,3);
        lights.fillStyle='#15141b';
        lights.fillRect(x+cw*.48,ground+rh*.34,4,rh*.6);
      }
      ctx.fillStyle='#111b26';ctx.fillRect(0,ground,2048,rh*.32);
      ctx.fillStyle='#a1adbb';ctx.fillRect(0,ground+3,2048,5);
    }
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
    return {texture,lightMap};
  }

  return buildBenoisCampus({box,cylinder,sphere,sign,material,asphaltTexture,facadeTexture,vehicleCount,neighbourhood});
}

export const drawBenoisMap = drawCampusMap;
