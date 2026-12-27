// Plans are in metres in the campus X/Z frame. Masses and exposed surfaces
// are decided before any Three.js geometry is emitted.
export const CAMPUS_GRADE = .105;
export const SIDEWALK_GRADE = .18;
const EPS = .06;
const area = ring => ring.reduce((s,a,i)=>{const b=ring[(i+1)%ring.length];return s+a[0]*b[1]-b[0]*a[1];},0)/2;
const distance = (a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mix = (a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
export function insideRing(p,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
function cleanRing(source){
  const points=source.slice(0,-1).filter((p,i,a)=>!i||distance(p,a[i-1])>.001);
  let changed=true;
  while(changed&&points.length>3){
    changed=false;
    for(let i=0;i<points.length;i++){
      const a=points[(i+points.length-1)%points.length],p=points[i],b=points[(i+1)%points.length],len=distance(a,b);
      const along=((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/(len*len);
      const deviation=Math.abs((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/len;
      if(along>0&&along<1&&deviation<.08){points.splice(i,1);changed=true;break;}
    }
  }
  return [...points,points[0]];
}
function edgesOf(ring,inner=false){
  const winding=area(ring)>0?1:-1;
  return ring.slice(0,-1).map((a,i)=>{
    const b=ring[i+1],length=distance(a,b),direction=[(b[0]-a[0])/length,(b[1]-a[1])/length];
    const normal=[direction[1]*winding*(inner?-1:1),-direction[0]*winding*(inner?-1:1)];
    return {a,b,length,direction,normal,yaw:Math.atan2(normal[0],normal[1]),inner};
  });
}
function subtract(intervals,cut){
  return intervals.flatMap(([a,b])=>{
    if(cut[1]<=a||cut[0]>=b)return [[a,b]];
    const remaining=[];
    if(cut[0]>a)remaining.push([a,cut[0]]);
    if(cut[1]<b)remaining.push([cut[1],b]);
    return remaining;
  });
}
function roofAnchor(outer,holes){
  const valid=p=>insideRing(p,outer)&&!holes.some(h=>insideRing(p,h));
  for(const edge of edgesOf(outer).sort((a,b)=>b.length-a.length)){
    const mid=mix(edge.a,edge.b,.5);
    for(const inset of [6,4,2]){
      const p=[mid[0]-edge.normal[0]*inset,mid[1]-edge.normal[1]*inset];
      if([p,...[[-4.5,-3],[4.5,-3],[4.5,3],[-4.5,3]].map(([x,z])=>[p[0]+x,p[1]+z])].every(valid))return p;
    }
  }
  return mix(outer[0],outer[1],.5);
}
export function createBuildingPlans(features){
  const plans=features.flatMap(feature=>{
    const tags=feature.properties.tags||{},id=String(feature.properties.osmId),name=feature.properties.name||'';
    const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.type==='MultiPolygon'?feature.geometry.coordinates:[];
    const kind=tags.building==='roof'?'canopy':/Бенуа/.test(name)||['7360389','7360393'].includes(id)?'benois':/Феррум/.test(name)?'ferrum':'building';
    const levels=Number.parseFloat(tags['building:levels'])||Number(feature.properties.levels)||3;
    const height=Number.parseFloat(tags.height)||levels*3.35;
    return polygons.map((polygon,index)=>{
      const [outer,...holes]=polygon.map(cleanRing);
      return {id:`${id}:${index}`,osmId:id,name,kind,tags,levels,height,base:CAMPUS_GRADE,outer,holes,roofAnchor:roofAnchor(outer,holes),sourceEdges:[...edgesOf(outer),...holes.flatMap(h=>edgesOf(h,true))]};
    });
  });
  for(const plan of plans){
    plan.facades=[];let hiddenLength=0;
    for(const [edgeIndex,edge] of plan.sourceEdges.entries()){
      let visible=[[0,edge.length]];
      if(!edge.inner)for(const other of plans){
        if(other===plan||other.kind==='canopy'||other.height<plan.height-EPS)continue;
        for(const peer of other.sourceEdges){
          if(peer.inner||edge.normal[0]*peer.normal[0]+edge.normal[1]*peer.normal[1]>-.995)continue;
          const lateral=p=>(p[0]-edge.a[0])*edge.normal[0]+(p[1]-edge.a[1])*edge.normal[1];
          if(Math.abs(lateral(peer.a))>EPS||Math.abs(lateral(peer.b))>EPS)continue;
          const along=p=>(p[0]-edge.a[0])*edge.direction[0]+(p[1]-edge.a[1])*edge.direction[1];
          visible=subtract(visible,[along(peer.a),along(peer.b)].sort((a,b)=>a-b));
        }
      }
      hiddenLength+=edge.length-visible.reduce((sum,[a,b])=>sum+b-a,0);
      for(const [part,[a,b]] of visible.entries())if(b-a>.25){
        // The broad parking-facing elevation of Ferrum II has about 26
        // bays across 68 m. Ferrum I has seven on its narrow 17 m return.
        const pitch=plan.kind==='benois'?2.35:plan.kind==='ferrum'?(plan.osmId==='864699989'?2.49:2.63):3.15;
        const length=b-a,bayCount=Math.max(1,Math.round(length/pitch));
        plan.facades.push({...edge,a:mix(edge.a,edge.b,a/edge.length),b:mix(edge.a,edge.b,b/edge.length),length,bayCount,bayWidth:length/bayCount,id:`${plan.id}/wall/${edgeIndex}/${part}`});
      }
    }
    plan.diagnostics={hiddenFacadeMetres:hiddenLength,facadeCount:plan.facades.length,roofHoleCount:plan.holes.length};
  }
  for(const plan of plans)delete plan.sourceEdges;
  return plans;
}
