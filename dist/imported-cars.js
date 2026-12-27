export { loadPassat } from './passat.js?v=20261214f';
export { loadTriumph } from './triumph.js?v=20261113';
export { loadGolf, loadCayman, loadUniv } from './fleet-cars.js?v=20261214f';

import {loadFleetCar} from './fleet-cars.js?v=20261214f';

export async function loadSwift() {
  const car=await loadFleetCar('swift-zc33s');
  car.group.name='Suzuki Swift Sport ZC33S';
  car.wheelRadius=.3036;
  car.group.traverse(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    if(m.name==='Glass'){
      m.color.set('#243748');
      m.metalness=.15;
      m.roughness=.13;
      m.opacity=.43;
    }else if(m.name==='Chrome'){
      m.metalness=.85;
      m.roughness=.23;
    }else if(m.name==='ZC LED'){
      car.headlights.push(m);
      car.runningLight=m;
    }else if(m.name==='ZC stop'||m.name==='ZC rear lens'){
      car.brakeLights.push(m);
      if(m.name==='ZC rear lens')m.emissive.set('#ff3020');
    }else if(m.emissiveMap){
      m.emissiveIntensity=.19;
    }
  });
  return car;
}

export async function loadPajero(){
  const car=await loadFleetCar('pajero-h58a');
  car.group.name='Mitsubishi Pajero Mini H58A';
  car.wheelRadius=.3305;
  return car;
}

export async function loadJimny() {
  const car=await loadFleetCar('jimny-jb74');
  car.group.name='Suzuki Jimny Sierra JB74';
  car.wheelRadius=.354;
  car.group.traverse(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    if(m.name==='material_1'){
      m.color.set('#263944');
      m.metalness=.15;
      m.roughness=.16;
      m.opacity=.46;
    }else if(m.name==='Color_M08'||m.name==='Color_M04'){
      m.color.set(m.name==='Color_M08'?'#252a30':'#474d53');m.roughness=.74;
    }else if(m.name==='Pelle_Sedili'){
      m.color.set('#343c43');m.roughness=.83;
    }else if(m.name==='ZC LED'){
      car.headlights.push(m);
    }else if(m.name==='ZC stop'||m.name==='Color_A05'){
      m.emissive.set('#ef2212');
      car.brakeLights.push(m);
    }
  });
  return car;
}
