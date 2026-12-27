import * as T from 'three';
import {mergeGeometries} from '../assets/BufferGeometryUtils.js';

// Original, seamless four-by-four bay tiles. All lit rectangles have the
// same mullions in the base and emission maps. Brick bonds and contact
// shading are painted once and remain visible when the relief streams out.
function windowSheet(kind,officeWindows){
  const n=512,p=n/4,store=kind==='shop';
  const create=()=>{const c=document.createElement('canvas');c.width=c.height=n;return c.getContext('2d')};
  const day=create(),night=create();
  night.fillStyle='#000';night.fillRect(0,0,n,n);
  day.fillStyle=store?'#dce0db':'#e5e3dd';day.fillRect(0,0,n,n);
  if(kind==='brick'){
    day.fillStyle='#c2b5a7';day.fillRect(0,0,n,n);
    for(let i=0;i<128;i++)for(let j=-1;j<54;j++){
      const tone=211+(31*i+j*29+i*j)%34;
      day.fillStyle='rgb('+tone+','+(tone-6)+','+(tone-17)+')';
      day.fillRect(j*10+(i%2)*5,i*4,9.52,3.54);
    }
  }
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const x=i*p,y=j*p,k=17*i+j*71+7*i*j;
    if(kind==='panel'||store){
      day.fillStyle='#50494160';day.fillRect(x,y,1.8,p);day.fillRect(x,y,p,1.8);
      day.fillStyle='#ffffff7f';day.fillRect(x+2,y,1,p);day.fillRect(x,y+2,p,1);
    }
    const a=store?3:26,b=store?4:24,w=p-2*a,h=store?116:68;
    const shade=day.createLinearGradient(0,y+b+h,0,y+b+h+20);
    shade.addColorStop(0,'#2c221ab0');shade.addColorStop(1,'#48261400');
    day.fillStyle=shade;day.fillRect(x+a-2,y+b+h,w+4,20);
    day.fillStyle='#44393767';day.fillRect(x+a-4,y+b-4,w+8,h+8);
    day.fillStyle='#242732';day.fillRect(x+a-1,y+b-1,w+2,h+2);
    const glass=day.createLinearGradient(0,y+b,0,y+b+h);
    glass.addColorStop(0,['#7596aa','#7593a7','#96aaba','#527078'][k%4]);
    glass.addColorStop(.54,store?'#496578':'#354e68');
    glass.addColorStop(1,['#152432','#142937','#36414b'][(k+3)%3]);
    day.fillStyle=glass;day.fillRect(x+a,y+b,w,h);
    if(k%3===0){day.fillStyle='#cbd1c644';day.fillRect(x+a+1,y+b+1,w-2,11+k%31)}
    if(k%5===1||store&&j===3){
      const e=night.createLinearGradient(0,y+b,0,y+b+h);
      e.addColorStop(0,'#e6b37c');e.addColorStop(1,'#724634');
      night.fillStyle=e;night.fillRect(x+a,y+b,w,h);
      night.fillStyle='#2d211b';night.fillRect(x+a+7,y+b+h-16,w*.38,16);
    }
    for(const g of [day,night]){
      g.fillStyle=g===day?(store?'#4c565d':'#c8d0ce'):'#010103';
      g.fillRect(x+a+w*.44,y+b,2.4,h);
      g.fillRect(x+a,y+b+h*.31,w,2);
      g.fillRect(x+a,y+b+h-1,w,2);
    }
    day.fillStyle='#121d2f44';day.fillRect(x+a,y+b,w,6);day.fillRect(x+a,y+b,3,h);
    day.fillStyle='#f9ebce';day.fillRect(x+a-4,y+b+h+1,w+8,2);
  }
  const texture=g=>{
    const t=new T.CanvasTexture(g.canvas);
    t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;
  };
  const mat=new T.MeshStandardMaterial({map:texture(day),roughness:store?.23:.73,metalness:store?.33:.035,
    vertexColors:true,emissiveMap:texture(night),emissive:0xffe6bd,emissiveIntensity:0});
  officeWindows.add(mat);
  return mat;
}

function kit(kind){
  const parts=[];
  function box(x,y,z,w,h,d,paint,tilt=0){
    const g=new T.BoxGeometry(w,h,d);
    if(tilt)g.rotateZ(tilt);
    g.translate(x,y,z);
    const c=new T.Color(paint),a=g.attributes.position,b=[];
    for(let i=0;i<a.count;i++){
      const ao=g.attributes.normal.getY(i)<-.3?.50:a.getY(i)<y?.8:1;
      b.push(c.r*ao,c.g*ao,c.b*ao);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(b,3));parts.push(g);
  }
  const steel='#4b595c',zinc='#929a99';
  if(kind==='opening'||kind==='balcony'){
    // Plaster reveals stand proud of the recessed reflective panel.
    for(const side of [-1,1])box(side*.951,1.832,.047,.061,1.885,.119,'#d7d1be');
    box(0,.914,.097,2.06,.087,.247,'#a4a8a1');
    box(0,2.73,.047,1.99,.067,.119,'#d4cdb9');
    if(kind==='balcony'){
      box(0,.17,.593,2.63,.18,1.26,'#adaa9e');
      box(0,.682,1.173,2.63,.91,.099,'#c89a80');
      for(const s of [-1,1])box(s*1.25,.693,.608,.096,.93,1.197,'#c8a188');
      box(0,1.161,1.17,2.65,.054,.121,steel);
      for(const x of [-.98,-.49,0,.49,.98])box(x,.68,1.23,.024,.87,.026,'#a37f71');
    }
  }else if(kind==='storefront'){
    box(-1.527,1.68,.083,.086,3.35,.174,zinc);
    box(0,.06,.113,3.14,.11,.21,'#c8c8c1');
  }else if(kind==='entry'){
    box(0,1.37,.069,2.43,2.75,.217,'#4e5557');
    box(0,1.25,.204,1.75,2.44,.1,'#343f48');
    for(const s of [-1,1]){
      box(s*.414,1.5,.272,.725,1.67,.033,'#6c8993');
      box(s*.096,1.08,.32,.034,.39,.07,'#d0cfc7');
    }
    box(0,2.79,.815,2.9,.155,1.73,steel);
    box(0,2.707,.651,.68,.04,.22,'#fde1a0');
    box(0,.112,.522,2.67,.227,1.07,'#868680');
  }else if(kind==='kerb'){
    box(0,0,0,.168,.104,1.98,'#8e8f8c');
  }else if(kind==='railing'){
    box(-1.24,.46,0,.041,.957,.049,zinc);
    for(const y of [.205,.877])box(0,y,0,2.52,.045,.045,zinc);
    for(const sign of [-1,1])box(0,.54,0,2.54,.034,.03,zinc,sign*.263);
  }else if(kind==='crossing'){
    box(0,0,0,.881,.881,.068,'#deff3d');
    box(0,0,.042,.717,.717,.028,'#1451c2');
    for(let i=0;i<11;i++)box(0,-.243+i*.048,.062,.61-.055*i,.051,.009,'#f5f4ed');
    for(const x of [-.17,-.085,0,.085,.17])box(x,-.207,.075,.05,.024,.01,'#18262f');
    box(0,.062,.074,.061,.071,.011,'#101c24');
    box(.009,-.043,.074,.052,.125,.01,'#111f28',.22);
    for(const s of [-1,1])box(s*.043,-.134,.075,.038,.115,.013,'#101c24',s*.7);
  }
  const merged=mergeGeometries(parts,false);
  for(const g of parts)g.dispose();
  return merged;
}
export function palettes({asphalt,markings,paving,lawn,lampGlow,officeWindows}){
  const solid=new T.MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:.055});
  const materials={asphalt,markings,paving,lawn,solid,glow:lampGlow,
    glass:new T.MeshStandardMaterial({color:'#b7d5d7',roughness:.15,metalness:.19,transparent:true,opacity:.32,depthWrite:false,side:T.DoubleSide})};
  for(const style of ['panel','plaster','brick','shop','civic'])materials['wall-'+style]=windowSheet(style,officeWindows);
  const bulbs=[];
  for(let axis=0;axis<2;axis++)for(let i=0;i<3;i++){
    const bulb=new T.MeshBasicMaterial({color:0x233440,toneMapped:false});
    materials['signal-'+axis+'-'+i]=bulb;bulbs.push(bulb);
  }
  const templates={};
  for(const name of ['opening','balcony','entry','storefront','crossing','railing','kerb'])templates[name]=kit(name);
  return {materials,templates,bulbs};
}
