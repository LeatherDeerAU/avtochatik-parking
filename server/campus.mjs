// Build the same deterministic campus as the browser in a short-lived subprocess.
// Only collision data and spawn poses survive startup. No meshes, renderer,
// canvas shim or module resolution hooks are retained in the server process.
import { fork } from 'node:child_process';
import { registerHooks } from 'node:module';
import { carDescriptions } from '../dist/vehicles.js';
import { vehicleHits } from '../dist/footprint-collision.js';
import { createTrack } from '../dist/net/motion.js';

async function bake() {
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
  const {colliders, limits, spawn, angles, markings} = buildBenois({
    material, vehicleCount: carDescriptions.length,
    box: (g, w, h, d, m, x, y, z) => decoration(m, x, y, z),
    cylinder: (g, a, b, h, m, x, y, z) => decoration(m, x, y, z),
    sphere: (g, r, m, x, y, z) => decoration(m, x, y, z),
    sign: (g, t, w, h, x, y, z) => decoration(material('#fff'), x, y, z),
    asphaltTexture: () => new THREE.Texture(),
  });
  return {colliders, limits, spawn, angles, markings};
}

function loadCampus() {
  return new Promise((resolve, reject) => {
    const child = fork(new URL(import.meta.url), ['--bake-benois'], {execArgv: []});
    let geometry;
    child.once('message', data => { geometry = data; });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0 && geometry) resolve(geometry);
      else reject(new Error('Could not build Benois collision geometry (' + code + ')'));
    });
  });
}

// The existing row has one bay per fleet model. Find the remaining bays from the painted
// dividers, without changing vehicleCount (which would move parked visitors).
function spawnBays({spawn, angles, markings}, track) {
  const slots = spawn.map(([x, , z], i) => ({x, z, yaw: angles[i]}));
  const origin = slots[0];
  const distance = p => Math.hypot(p.x - origin.x, p.z - origin.z);
  const sides = markings.map(([a, b]) => ({
    x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2,
    yaw: Math.atan2(a[0] - b[0], a[1] - b[1]),
    depth: Math.hypot(a[0] - b[0], a[1] - b[1]),
  })).filter(p => p.depth >= 4.8 && distance(p) < 30);
  const candidates = [];
  for (const a of sides) for (const b of sides) {
    if (b.x <= a.x || Math.abs(a.yaw - b.yaw) > .001) continue;
    const dx = a.x - b.x, dz = a.z - b.z;
    if (Math.abs(Math.hypot(dx, dz) - 2.8) > .001) continue;
    if (Math.abs(dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) > .001) continue;
    candidates.push({x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, yaw: a.yaw});
  }
  candidates.sort((a, b) => distance(a) - distance(b));
  for (const p of candidates) {
    if (slots.some(s => Math.hypot(s.x - p.x, s.z - p.z) < 2.7)) continue;
    if (carDescriptions.some(car => vehicleHits(p, p.yaw, car, track.blocked))) continue;
    slots.push(p);
  }
  if (slots.length < 20) throw new Error('Insufficient free bays on the Benois lot');
  return slots;
}

export let track, spawns, dailyBay, reverseGrid;
export const riverGrid=Array.from({length:20},(_,i)=>{
  const z=-448+i*5;
  return {x:-246.84+(z+314.9)*.226,z,yaw:Math.atan(.226)};
});
export const speedStart={x:229,z:-377,yaw:.059};
export const speedGrid=Array.from({length:20},(_,i)=>{
  const d=i*5;
  return {x:speedStart.x+d*Math.sin(speedStart.yaw),z:speedStart.z+d*Math.cos(speedStart.yaw),yaw:speedStart.yaw};
});
if (process.send && process.argv[2] === '--bake-benois') {
  process.send(await bake());
} else {
  const campus = await loadCampus();
  track = createTrack(campus);
  spawns = spawnBays(campus, track);
  const first=spawns[0];
  const across={x:first.x+10.7*Math.sin(first.yaw),z:first.z+10.7*Math.cos(first.yaw)};
  dailyBay=spawns.find(p=>Math.hypot(p.x-across.x,p.z-across.z)<.5);
  if(!dailyBay)throw Error('Missing daily parking bay');
  reverseGrid=spawns.filter(p=>p!==dailyBay&&Math.cos(p.yaw-first.yaw)>.99)
    .map(p=>({...p,yaw:p.yaw+Math.PI}));
}
