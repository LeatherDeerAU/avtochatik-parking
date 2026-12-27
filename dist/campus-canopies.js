import * as THREE from 'three';

// OSM way 1067792743 is the open bus shelter beside Ferrum I, not an office
// wing. Reference: Yandex panorama 2026, 30.404314,59.960867 looking south.
export function addCampusCanopy({group, ring, busStop, box, sign, material, colliders}) {
  const roofY = busStop ? 3.15 : 2.8, depth = .28;
  const corten = material(busStop ? '#955736' : '#5c6257', .78, .16);
  const frame = material('#3b4541', .56, .36);
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(ring.map(p => new THREE.Vector2(p[0], -p[1]))), {depth, bevelEnabled:false});
  const roof = new THREE.Mesh(geometry, corten);
  roof.name = busStop ? 'Ferrum bus shelter roof' : 'Open canopy roof';
  roof.rotation.x = -Math.PI/2; roof.position.y = roofY;
  roof.castShadow = roof.receiveShadow = true; group.add(roof);
  const edges = ring.slice(0,-1).map((a,i) => ({a,b:ring[i+1],length:Math.hypot(ring[i+1][0]-a[0],ring[i+1][1]-a[1])}));
  const longest = [...edges].sort((a,b)=>b.length-a.length)[0];
  const u = [(longest.b[0]-longest.a[0])/longest.length,(longest.b[1]-longest.a[1])/longest.length];
  const center = ring.slice(0,-1).reduce((c,p)=>[c[0]+p[0]/(ring.length-1),c[1]+p[1]/(ring.length-1)],[0,0]);
  const edgeCenter = [(longest.a[0]+longest.b[0])/2,(longest.a[1]+longest.b[1])/2];
  let n = [-u[1],u[0]];
  if(n[0]*(center[0]-edgeCenter[0])+n[1]*(center[1]-edgeCenter[1])<0)n=n.map(x=>-x);
  function wall(a,b,thickness,mat) {
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const mesh=box(group,len,roofY-.18,thickness,mat,(a[0]+b[0])/2,(roofY+.18)/2,(a[1]+b[1])/2);
    mesh.rotation.y=-Math.atan2(b[1]-a[1],b[0]-a[0]);
    const nx=-(b[1]-a[1])/len*thickness/2,nz=(b[0]-a[0])/len*thickness/2;
    colliders.push({polygon:[[a[0]+nx,a[1]+nz],[b[0]+nx,b[1]+nz],[b[0]-nx,b[1]-nz],[a[0]-nx,a[1]-nz]]});
  }
  if(busStop){
    // Corten end walls, glazed rear and an open side facing the bus lane.
    const seam=material('#582e21',.74,.22),cap=material('#b7764e',.51,.39);
    for(const {a,b,length} of edges)if(length>2&&length<8){
      wall(a,b,.18,corten);
      const side=new THREE.Group();
      side.rotation.y=-Math.atan2(b[1]-a[1],b[0]-a[0]);
      side.position.set((a[0]+b[0])*.5,0,(a[1]+b[1])*.5);
      group.add(side);
      box(side,length,.105,.198,frame,0,.225,0);
      box(side,length+.04,.063,.20,seam,0,roofY-.018,0);
      box(side,length+.05,.045,.205,cap,0,roofY+.27,0);
      for(let i=1;i<5;i++){
        const x=length*(i/5-.5);
        box(side,.018,roofY-.3,.186,seam,x,roofY*.5+.127,0);
        for(const y of [.39,roofY-.18])box(side,.04,.04,.197,cap,x-.06,y,0);
      }
    }
    const glazing=new THREE.MeshStandardMaterial({color:'#afc6c0',roughness:.2,metalness:.1,transparent:true,opacity:.22,depthWrite:false});
    wall(longest.a,longest.b,.05,glazing);
    for(let t=.2;t<longest.length;t+=2.8){
      const x=longest.a[0]+u[0]*t,z=longest.a[1]+u[1]*t;
      box(group,.065,roofY-.18,.065,frame,x,(roofY+.18)/2,z);
    }
    const benchCenter=[edgeCenter[0]+n[0]*.65,edgeCenter[1]+n[1]*.65];
    const bench=box(group,longest.length*.65,.12,.52,material('#645548',.87),benchCenter[0],.64,benchCenter[1]);
    bench.rotation.y=-Math.atan2(u[1],u[0]);
    for(const t of [-.27,0,.27]){
      const leg=box(group,.09,.40,.4,frame,benchCenter[0]+u[0]*longest.length*t,.38,benchCenter[1]+u[1]*longest.length*t);
      leg.rotation.y=bench.rotation.y;
    }
    const face=sign(group,'БИЗНЕС-ПАРК  «ПОЛЮСТРОВО»',5.9,.23,center[0]+n[0]*2.55,roofY+.135,center[1]+n[1]*2.55,{size:70,width:1536,height:96,color:'#f9eddb'});
    face.rotation.y=Math.atan2(n[0],n[1]);
  }else{
    for(const [x,z] of ring.slice(0,-1)){
      box(group,.12,roofY-.18,.12,frame,x,(roofY+.18)/2,z);
      colliders.push({x,z,radius:.1});
    }
  }
}
