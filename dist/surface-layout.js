import polygonClipping from './assets/polygon-clipping.js';

const millimetres=coordinates=>typeof coordinates[0]==='number'?coordinates.map(v=>Math.round(v*1000)):coordinates.map(millimetres);
const metres=coordinates=>typeof coordinates[0]==='number'?coordinates.map(v=>v/1000):coordinates.map(metres);

// A single surface at every point: parking polygons and connecting road strips
// must not compete in the depth buffer, especially while the camera is moving.
export function mergeSurfaceRings(rings) {
  // OSM projections and perpendicular strip ends differ at floating-point
  // epsilon. Snap to a millimetre before the sweep so shared edges are exact.
  // Run the sweep in integer millimetres: decimal metres introduce rounding
  // disagreements at multi-way sidewalk intersections even after snapping.
  const polygons = rings.map(ring => [millimetres(ring)]);
  return polygons.length ? metres(polygonClipping.union(...polygons)) : [];
}

export function subtractSurfaceRegions(regions, exclusions) {
  return regions.length && exclusions.length ? metres(polygonClipping.difference(millimetres(regions), millimetres(exclusions))) : regions;
}

export function createCrossingMarkings(roads) {
  const markings=[];
  const lanes=roads.filter(road=>!road.walk).flatMap(road=>road.line.slice(1).map((b,i)=>({a:road.line[i],b,width:road.width,id:road.id})));
  for(const crossing of roads.filter(road=>road.crossing))for(let i=1;i<crossing.line.length;i++){
    const a=crossing.line[i-1],b=crossing.line[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(length<.5)continue;
    const dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length,count=Math.floor(length/1.1);
    for(let stripe=0;stripe<count;stripe++){
      const t=(stripe+.5)/count,p=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
      const lane=lanes.find(lane=>{
        const lx=lane.b[0]-lane.a[0],lz=lane.b[1]-lane.a[1],len=Math.hypot(lx,lz);
        if(len<.1||Math.abs((dx*lx+dz*lz)/len)>.7)return false;
        const along=Math.max(0,Math.min(1,((p[0]-lane.a[0])*lx+(p[1]-lane.a[1])*lz)/(len*len)));
        return Math.hypot(p[0]-lane.a[0]-along*lx,p[1]-lane.a[1]-along*lz)<lane.width/2-.25;
      });
      if(lane)markings.push({a:[p[0]-dx*.25,p[1]-dz*.25],b:[p[0]+dx*.25,p[1]+dz*.25],width:crossing.width,crossingId:crossing.id,roadId:lane.id});
    }
  }
  return markings;
}
