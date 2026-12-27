// Build the same deterministic campus as the browser in a short-lived subprocess.
// Only collision data and spawn poses survive startup. No meshes, renderer,
// canvas shim or module resolution hooks are retained in the server process.
import { fork } from 'node:child_process';
import { carDescriptions } from '../dist/vehicles.js';
import { vehicleHits } from '../dist/footprint-collision.js';
import { createTrack } from '../dist/net/motion.js';

async function bake() {
  const {planCampus}=await import('./campus-plan.mjs');
  const {districtCore}=await import('../dist/city/core.js');
  const {colliders, limits, spawn, angles, markings,landmarks}=await planCampus(districtCore());
  return {colliders, limits, spawn, angles, markings,garden:landmarks.garden};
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

// The existing row is seven bays. Find the remaining bays from the painted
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

export let track, spawns, dailyBay, reverseGrid, gardenGrid;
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
  gardenGrid=campus.garden.entries;
  if(gardenGrid.some(p=>carDescriptions.some(car=>vehicleHits(p,p.yaw,car,track.blocked))))
    throw Error('A bay at Orlovsky is blocked');
  const first=spawns[0];
  const across={x:first.x+10.7*Math.sin(first.yaw),z:first.z+10.7*Math.cos(first.yaw)};
  dailyBay=spawns.find(p=>Math.hypot(p.x-across.x,p.z-across.z)<.5);
  if(!dailyBay)throw Error('Missing daily parking bay');
  reverseGrid=spawns.filter(p=>p!==dailyBay&&Math.cos(p.yaw-first.yaw)>.99)
    .map(p=>({...p,yaw:p.yaw+Math.PI}));
}
