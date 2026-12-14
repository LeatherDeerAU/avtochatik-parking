import * as THREE from 'three';
import { GLTFLoader } from './assets/GLTFLoader.js';
import { MeshoptDecoder } from './assets/meshopt_decoder.module.js';

export async function loadFleetCar(filename) {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(new URL(`./assets/models/${filename}.glb`, import.meta.url).href);
  const group = new THREE.Group();
  group.name = scene.name;
  group.add(scene);
  const materials = new Set(), wheelParts = [], calipers = [];
  scene.traverse(object => {
    if (object.userData.wheel) wheelParts.push(object);
    if (object.userData.caliperFor) calipers.push(object);
    if (!object.isMesh) return;
    const surfaces = Array.isArray(object.material) ? object.material : [object.material];
    object.castShadow = surfaces.every(surface => !surface.transparent);
    object.receiveShadow = true;
    for (const surface of surfaces) {
      if (surface.transparent) surface.depthWrite = false;
      materials.add(surface);
    }
  });
  const headlights = [], brakeLights = [];
  for (const surface of materials) {
    if (surface.userData.lightRole === 'headlight') {
      surface.emissive.set('#e9eff0');
      surface.emissiveIntensity = .15;
      headlights.push(surface);
    } else if (surface.userData.lightRole === 'brake') {
      surface.emissive.set('#e72319');
      surface.emissiveIntensity = .15;
      brakeLights.push(surface);
    }
  }
  const wheels=rigWheels(group,scene,wheelParts,calipers);
  return { group, assetName: filename, modelParts: [...group.children], wheels, headlights, brakeLights, wheelRadius: scene.userData.wheelRadius || .32 };
}

export const loadGolf = () => loadFleetCar('golf-gt');
export const loadCayman = () => loadFleetCar('cayman-gt');
export const loadUniv = () => loadFleetCar('univ-gt');
export const loadA4 = () => loadFleetCar('a4-b8');

export function rigWheels(group,scene,wheelParts,calipers){
  group.updateMatrixWorld(true);
  if (wheelParts.length !== 4 || wheelParts.filter(w => w.userData.front).length !== 2) {
    throw new Error('Invalid axles for ' + scene.name);
  }
  const wheels = wheelParts.map(part => {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.name = `${part.name} steering`;
    spin.name = `${part.name} rotation`;
    pivot.position.copy(part.getWorldPosition(new THREE.Vector3()));
    group.add(pivot);
    pivot.add(spin);
    group.updateMatrixWorld(true);
    spin.attach(part);
    return { pivot, spin, front: part.userData.front, radius: part.userData.radius, corner: part.userData.corner };
  });
  for (const caliper of calipers) {
    const wheel = wheels.find(wheel => wheel.corner === caliper.userData.caliperFor);
    if (wheel) wheel.pivot.attach(caliper);
  }
  return wheels;
}
