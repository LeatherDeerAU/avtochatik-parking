import * as T from 'three';

// Hand-built landmarks for the approach from Benois. The bike, raised tree
// beds and bench positions are approximate. All solid footprints are shared
// by the server, the local practice circuit and the online prediction track.
export function campusLandmarks({group,box,cylinder,material,treePositions,colliders}){
  const stone=material('#b5b3ab',.82),cap=material('#d9d5cb',.72);
  const granite=material('#8d8e8a',.91),frame=material('#a3382a',.48,.46);
  const iron=material('#424747',.53,.39),board=material('#987154',.86);
  const bike=new T.Group();
  bike.name='Каменный велосипед у кортов';
  bike.position.set(5,.075,-75.5);bike.rotation.y=-.72;group.add(bike);
  colliders.push({x:5,z:-75.5,halfX:2.14,halfZ:.33,rotation:bike.rotation.y});
  const pipe=(a,b,r=.05,m=frame)=>{
    const start=new T.Vector3(...a),end=new T.Vector3(...b),dir=end.clone().sub(start);
    const mid=start.lerp(end,.5),rod=cylinder(bike,r,r,dir.length()+.017,m,...mid.toArray(),10);
    rod.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());
  };
  for(const x of [-1.34,1.34]){
    const disc=cylinder(bike,.765,.765,.38,stone,x,.775,0,40);
    disc.rotation.x=Math.PI/2;
    const ring=new T.Mesh(new T.TorusGeometry(.706,.082,8,36),granite);
    ring.position.set(x,.775,.155);ring.castShadow=ring.receiveShadow=true;bike.add(ring);
    pipe([x,.775,-.235],[x,.775,.245],.115,iron);
    pipe([x,.775,.245],[x,.775,.26],.072,cap);
  }
  const crank=[-.22,.68,.26],saddle=[-.56,1.73,.26],stem=[.97,1.64,.26];
  const rear=[-1.34,.775,.26],front=[1.34,.775,.26];
  for(const [a,b] of [[rear,crank],[crank,saddle],[rear,saddle],[saddle,stem],[crank,stem],[stem,front],[stem,[.85,2.035,.26]]])pipe(a,b,.067);
  pipe(saddle,[-.65,1.965,.26],.056,iron);
  pipe([.71,2.03,-.12],[1.04,2.03,.54],.058,iron);
  pipe([.71,2.03,-.12],[.45,2,-.12],.06,iron);
  pipe([1.04,2.03,.54],[.78,2,.54],.06,iron);
  box(bike,.55,.13,.275,iron,-.67,1.99,.26);
  pipe([-.22,.68,.19],[-.22,.68,.355],.195,granite);
  pipe([-.22,.68,.355],[-.38,.42,.355],.037,iron);
  box(bike,.22,.059,.145,iron,-.38,.42,.355);
  const edge=.0735;
  for(const z of [-124,-136,-161,-175]){
    const x=137.16+(z+124)*edge;
    const bed=new T.Group();bed.position.set(x,0,z);bed.rotation.y=edge;group.add(bed);
    treePositions.push([x,z]);
    colliders.push({x,z,halfX:1.88,halfZ:2.065,rotation:edge});
    box(bed,2.64,.43,4.14,stone,0,.26,0);
    box(bed,2.68,.083,4.17,cap,0,.51,0);
    box(bed,2.39,.025,3.86,material('#614635'),0,.562,0);
    for(const k of [-1.28,1.28])box(bed,.47,.41,.12,iron,-1.55,.29,k);
    for(let i=0;i<5;i++)box(bed,.11,.08,3.6,board,-1.98+i*.132,.528,0);
    for(let j=0;j<20;j++){
      const n=j*4.29;
      const shrub=new T.Mesh(new T.IcosahedronGeometry(.26+.083*Math.sin(n)),material(j%2?'#7b8942':'#616d32'));
      shrub.position.set(.9*Math.cos(n),.68,1.52*Math.sin(n));shrub.scale.y=.74;
      shrub.castShadow=shrub.receiveShadow=true;bed.add(shrub);
    }
  }
  // Twin pedestrian signs flank the existing mapped crossing, clear of the lane.
  const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
  const g=canvas.getContext('2d');
  for(const [inset,tone] of [[0,'#ddf049'],[20,'#ffffff'],[24,'#1a5698']]){
    g.fillStyle=tone;g.fillRect(inset,inset,192-2*inset,192-2*inset);
  }
  g.fillStyle='#fff';g.beginPath();g.moveTo(96,34);g.lineTo(156,148);g.lineTo(36,148);g.fill();
  g.lineWidth=7;g.strokeStyle=g.fillStyle='#183043';g.lineCap='round';
  g.beginPath();g.arc(104,76,7,0,Math.PI*2);g.fill();
  function stroke(...points){
    g.beginPath();for(const [x,y] of points)g.lineTo(x,y);g.stroke();
  }
  stroke([78,131],[96,108],[99,90],[85,94],[79,105]);
  stroke([97,109],[114,120],[117,131]);stroke([99,90],[112,104],[120,106]);
  for(let i=0;i<5;i++)g.fillRect(54+18*i,137,12,6);
  const signMap=new T.CanvasTexture(canvas);signMap.colorSpace=T.SRGBColorSpace;
  const panel=new T.MeshBasicMaterial({map:signMap});
  for(const [x,z,yaw] of [[125.66,-111.1,edge],[134.71,-116.83,edge+Math.PI]]){
    const pole=new T.Group();pole.position.set(x,0,z);pole.rotation.y=yaw;group.add(pole);
    colliders.push({x,z,radius:.089});
    cylinder(pole,.043,.058,3.24,granite,0,1.66,0);
    box(pole,.942,.942,.045,granite,0,2.84,.067);
    const tile=new T.Mesh(new T.PlaneGeometry(.936,.936),panel);
    tile.position.set(0,2.84,.093);pole.add(tile);
  }
}
