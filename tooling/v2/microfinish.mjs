// Linear tangent normals. No stock or image-based textures. UV coordinates
// for the tread pad and the sidewall rings are shared with finish_v2.py.
export async function microfinish({sharp,output,noise,byte}){
  const n=1024,pi=Math.PI;
  const stamp=(str,angle,step,size,radius)=>Array.from(str,(letter,i)=>{
    const rotation=angle+step*(i-(str.length-1)*.5);
    return '<text transform="translate(512 512) rotate('+rotation+')" x="0" y="-'+radius+'" font-size="'+size+'" text-anchor="middle" font-family="Arial" font-weight="900">'+letter+'</text>';
  }).join('');
  const type='<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg"><g fill="white">'+
    stamp('ALL TERRAIN',0,6.45,51,346)+stamp('RADIAL   A/T',180,6.2,46,345)+
    stamp('M+S    R15',90,3.8,25,351)+stamp('TUBELESS',270,3.95,23,351)+
    '</g></svg>';
  const raised=await sharp(Buffer.from(type)).extractChannel('alpha').blur(.84).raw().toBuffer();
  const surface=new Float32Array(n*n),grain=Buffer.alloc(4*n*n);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=i+.5-n/2,y=j+.5-n/2,r=Math.hypot(x,y),az=Math.atan2(y,x);
    const rib=(c,w)=>Math.exp(-(((r-c)/w)**2));
    const k=j*n+i,stipple=noise(i,j)-.5;
    const bead=rib(299,2)+rib(312,1.3)+rib(328,1.8)+rib(406,2)+rib(414,1.6);
    const edge=r>420&&r<459?(.18+.82*Math.sin(pi*(r-420)/39))*(.5+.5*Math.cos(160*az+.29*r))**3:0;
    const lines=r>316&&r<327?.1*Math.cos(298*az):0;
    const lettering=raised[k]/255;
    surface[k]=r<245?.052*stipple:1.55*lettering+1.12*bead+.92*edge+lines+.055*stipple;
    const groove=Math.min(1,Math.max(0,(142-x)/245));
    const rough=r<245?.662+.175*groove:.758+.024*Math.cos(r*.16)-.076*lettering+.041*edge;
    const v=byte(Math.max(.65,Math.min(.85,rough+.039*stipple))/.85);
    grain.set([v,v,v,255],4*k);
  }
  function normals(h,w,amount){
    const rgba=Buffer.alloc(w*w*4);
    for(let j=0;j<w;j++)for(let i=0;i<w;i++){
      const u=(dx,dy)=>h[((j+dy+w)%w)*w+(i+dx+w)%w];
      const x=(u(-1,0)-u(1,0))*amount,y=(u(0,1)-u(0,-1))*amount;
      const scale=.5/Math.hypot(x,y,1);
      rgba.set([byte(.5+scale*x),byte(.5+scale*y),byte(.5+scale),255],4*(j*w+i));
    }
    return rgba;
  }
  await output('sidewall-normal',normals(surface,n,.62),n,n);
  await output('tyre-roughness',grain,n,n);
  const w=256,prism=new Float32Array(w*w);
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){
    const x=2*pi*i/w,y=2*pi*j/w;
    // Lenticular flutes crossed by a shallow array of refracting facets.
    prism[j*w+i]=.63*Math.cos(16*x)+.155*Math.cos(32*x)+.305*Math.cos(8*y)+.173*Math.cos(16*x+8*y);
  }
  await output('optic-normal',normals(prism,w,.72),w,w);
}
