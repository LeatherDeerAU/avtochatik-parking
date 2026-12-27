// Canvas-free planning for the server bake and the offline district generator.
import { registerHooks } from 'node:module';
import { carDescriptions } from '../dist/vehicles.js';

export async function planCampus(neighbourhood) {
  const threeURL = new URL('../dist/assets/three.module.js', import.meta.url).href;
  registerHooks({ resolve(specifier, context, next) {
    return specifier === 'three' ? {url: threeURL, shortCircuit: true} : next(specifier, context);
  }});
  const THREE = await import(threeURL);
  const { buildBenois } = await import('../dist/benois.js');
  const noop = () => {};
  const ctx = new Proxy({createLinearGradient: () => ({addColorStop: noop})}, {
    get: (target, key) => target[key] ?? noop,
  });
  globalThis.document = {createElement: () => ({getContext: () => ctx})};
  const materials = new Map();
  function material(color, roughness = .8, metalness = 0) {
    const key = [color, roughness, metalness].join('|');
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({color, roughness, metalness}));
    return materials.get(key);
  }
  // These callbacks create decorative objects. Collision shapes are authored
  // separately by the campus planner, independently of mesh tessellation.
  function decoration(surface, x, y, z) {
    const object = new THREE.Object3D();
    object.material = typeof surface === 'string' ? material(surface) : surface;
    object.position.set(x, y, z);
    return object;
  }
  return buildBenois({neighbourhood,
    material, vehicleCount: carDescriptions.length,
    box: (g, w, h, d, m, x, y, z) => decoration(m, x, y, z),
    cylinder: (g, a, b, h, m, x, y, z) => decoration(m, x, y, z),
    sphere: (g, r, m, x, y, z) => decoration(m, x, y, z),
    sign: (g, t, w, h, x, y, z) => decoration(material('#fff'), x, y, z),
    asphaltTexture: () => new THREE.Texture(),
  });

}

