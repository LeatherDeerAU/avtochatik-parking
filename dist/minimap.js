// Follow the same interpolated pose as the car. Only magnification and
// look-ahead have inertia. Position is never low-pass filtered.
const clamp=t=>Math.max(0,Math.min(1,t));
function smooth(t){t=clamp(t);return t*t*(3-2*t)}
export function navigatorView(){
  let last,zone,px,pz,scale,dx,dz;
  function reset(){last=false}
  function follow({x,z,yaw},speed,dt,region='city',close=false){
    const road=region==='city',kmh=Math.abs(speed)*3.6;
    const run=smooth((kmh-5)/(road?69:56));
    const zoom=road?2.05-1.26*run:close?3.2-1.8*run:1.47-.58*run;
    const lead=Math.sign(speed)*smooth((kmh-5)/(road?54:42))*(close?16:30);
    const jump=!last||zone!==region||Math.hypot(x-px,z-pz)>15;
    const blend=jump?1:1-Math.exp(-Math.max(0,dt)/(zoom<scale ? .42 : .62));
    const pan=jump?1:1-Math.exp(-Math.max(0,dt)/.26);
    if(jump){scale=zoom;dx=0;dz=0}
    scale+=(zoom-scale)*blend;
    dx+=(Math.sin(yaw)*lead-dx)*pan;
    dz+=(Math.cos(yaw)*lead-dz)*pan;
    px=x;pz=z;last=true;zone=region;
    return {scale,x:x+dx/scale,z:z+dz/scale};
  }
  return {follow,reset};
}

// Rasterise the static city once. Use a fractional source window so slow
// movement stays continuous, even at parking speeds. Other drivers, route,
// gates and arrows stay in the coordinate system of the live car.
export function cityBackground(location,paint){
  const {minX,maxX,minZ,maxZ}=location.limits;
  const pad=48,x0=minX-pad,z0=minZ-pad,w=maxX-minX+pad*2,h=maxZ-minZ+pad*2;
  const density=Math.min(2.05,2304/Math.max(w,h));
  const image=document.createElement('canvas');
  image.width=Math.ceil(w*density);image.height=Math.ceil(h*density);
  const c=image.getContext('2d',{alpha:false});
  c.fillStyle='#e7ebd9';c.fillRect(0,0,image.width,image.height);
  const X=x=>(x-x0)*density,Z=z=>(z-z0)*density;
  paint(c,X,Z,density,location,false,{
    road:'#96aba7',path:'#e5e5d1',water:'#72b4bb',parking:'#bcc9ba',building:'#b1b8aa'
  });
  // Markings and the parked fleet do not move. Bake them into the same
  // layer instead of submitting dozens of off-screen strokes every frame.
  c.lineWidth=.85;c.strokeStyle='#fcfcf6';c.beginPath();
  for(const rows of [location.markings,location.outerParking.markings])for(const [a,b] of rows){
    c.moveTo(X(a[0]),Z(a[1]));c.lineTo(X(b[0]),Z(b[1]));
  }
  c.stroke();c.fillStyle='#89948c';
  for(const {group:g} of location.visitors){
    c.save();c.translate(X(g.position.x),Z(g.position.z));c.rotate(-g.rotation.y);
    c.fillRect(-.93*density,-1.98*density,1.86*density,3.96*density);c.restore();
  }
  return (ctx,center,scale)=>{
    const ratio=density/scale;
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(image,X(center.x)-150*ratio,Z(center.z)-100*ratio,300*ratio,200*ratio,0,0,300,200);
  };
}
