import {blocks as b} from '../assets/neighbourhood.js';

// Used unmodified by the offline server planner and by the browser. Collision
// policy is independent of loading state. Rails, kerbs and flowers are cosmetic.
export function districtCore(){
  const bays=b.bays.slice(4).concat(b.bays.slice(0,4));
  return {
    baked:true,replace:new Set(b.replace),bounds:b.bounds,
    parking:{spawn:bays.slice(0,8).map(p=>[p.x,.105,p.z]),angles:bays.slice(0,8).map(p=>p.yaw),entries:bays},
    plants(positions){
      for(const i of [...b.remove].reverse())positions.splice(i,1);
      positions.push(...b.trees);
    },
    populate({mapFeatures,colliders,lights}){
      for(const [id,ring,height,name] of b.buildings){
        colliders.push({polygon:ring});
        mapFeatures.push({id,kind:'building',ring,height,name});
      }
      for(const [id,line,width] of b.roads)mapFeatures.push({kind:'road',id,line,width});
      for(const [line,width] of b.paths)mapFeatures.push({kind:'path',line,width});
      for(const ring of b.parks)mapFeatures.push({kind:'park',ring});
      for(const ring of [...b.parking,b.apron])mapFeatures.push({kind:'parking',ring});
      for(const {ring} of b.shelters){
        const [a,c]=ring;
        colliders.push({polygon: [a,c,[c[0]+(ring[2][0]-c[0])*.48,c[1]+(ring[2][1]-c[1])*.48],
          [a[0]+(ring[3][0]-a[0])*.48,a[1]+(ring[3][1]-a[1])*.48]]});
      }
      for(const [x,z] of b.props)colliders.push({x,z,radius:.122});
      lights.push(...b.lights);
    }
  };
}
