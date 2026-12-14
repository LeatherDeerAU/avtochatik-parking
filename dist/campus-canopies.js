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
    for(const edge of edges)if(edge.length>2&&edge.length<8)wall(edge.a,edge.b,.18,corten);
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
    const face=sign(group,'ОСТАНОВКА',3.2,.29,center[0]+n[0]*2.4,roofY+.1,center[1]+n[1]*2.4,{size:60,color:'#e9e5d9'});
    face.rotation.y=Math.atan2(n[0],n[1]);
  }else{
    for(const [x,z] of ring.slice(0,-1)){
      box(group,.12,roofY-.18,.12,frame,x,(roofY+.18)/2,z);
      colliders.push({x,z,radius:.1});
    }
  }
}
