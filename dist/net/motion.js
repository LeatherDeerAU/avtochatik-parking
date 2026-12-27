// Shared by the authoritative server, local prediction and command replay.
// No renderer, wall clock, network sequence or player identity belongs here.
import { profiles, resetMotion, stepMotion, stepTime, wheelAngle } from '../handling.js';
import { hitsBox, hitsFootprint, vehicleHits } from '../footprint-collision.js?v=20261213';
import { carDescriptions } from '../vehicles.js?v=drive1';

// x, z, rolling radius in metres, in the wheel traversal order used by
// loadFleetCar / createTriumphModel. tooling/test-motion.mjs checks the GLBs.
// In particular, rear z is not generally -wheelbase / 2.
const rigs = {
  swift:  [[-.755, 1.1, .3036], [.755, 1.1, .3036], [-.76, -1.35, .3036], [.76, -1.35, .3036]],
  jimny:  [[-.698, 1.209101, .354], [.698, 1.209101, .354], [-.704, -1.040899, .354], [.704, -1.040899, .354]],
  pajero: [[.635, 1.145, .3305], [-.635, 1.145, .3305], [.635, -1.135, .3305], [-.635, -1.135, .3305]],
  passat: [[.764694, 1.400291, .321077], [-.762654, 1.400291, .321077], [.769719, -1.310753, .321077], [-.767679, -1.310753, .321077]],
  bike:   [[0, -.7, .3149], [0, .699, .2999]],
  golf:   [[-.729974, 1.230786, .345492], [.729678, 1.230785, .345492], [-.690069, -1.369922, .345492], [.688633, -1.369923, .345492]],
  cayman: [[-.709308, 1.157394, .317478], [.712074, 1.157185, .317478], [-.748554, -1.259245, .317233], [.745768, -1.259251, .317233]],
  univ:   [[-.772745, 1.440619, .331204], [.769040, 1.440619, .331204], [-.768695, -1.308336, .333583], [.763128, -1.310427, .333583]],
};

const vehicles = carDescriptions.map(car => {
  const profile = profiles[car.profile];
  const wheels = rigs[car.profile].map(([x, z, radius]) => ({ x, z, radius, front: z > 0 }));
  const offset = wheels.find(w => !w.front).z + profile.front * profile.base;
  return { car, profile, wheels, offset };
});

/** @param {number} model @param {{x:number,z:number,yaw:number}} pose */
export function createMotion(model, {x, z, yaw}) {
  if (!Number.isInteger(model) || !vehicles[model]) throw new RangeError('Unknown vehicle');
  const state = { model, x, z, yaw, speed:0, lateral:0, yawRate:0, reversing:false, fourHigh: false, spins: [0, 0, 0, 0] };
  resetMotion(state);
  return state;
}

// Insert each obstacle with a padding of one tyre-probe radius. Then each
// centre/end sample needs just one grid lookup, including near cell edges.
export function createTrack({colliders, limits}) {
  const {minX, minZ, maxX, maxZ} = limits;
  const cell = 8;
  const padding = Math.max(...carDescriptions.map(car => car.halfWidth));
  const nx = Math.floor((maxX - minX) / cell) + 1;
  const nz = Math.floor((maxZ - minZ) / cell) + 1;
  const ix = x => Math.floor((x - minX) / cell);
  const iz = z => Math.floor((z - minZ) / cell);
  const grid = new Array(nx * nz);
  for (const obstacle of colliders) {
    const {x, z, polygon, radius, halfX, halfZ} = obstacle;
    const r = polygon ? 0 : (radius ?? Math.hypot(halfX, halfZ));
    const xs = polygon ? polygon.map(p => p[0]) : [x - r, x + r];
    const zs = polygon ? polygon.map(p => p[1]) : [z - r, z + r];
    const left = Math.max(0, ix(Math.min(...xs) - padding));
    const right = Math.min(nx - 1, ix(Math.max(...xs) + padding));
    const bottom = Math.max(0, iz(Math.min(...zs) - padding));
    const top = Math.min(nz - 1, iz(Math.max(...zs) + padding));
    for (let j = bottom; j <= top; j++) {
      for (let i = left; i <= right; i++) (grid[j * nx + i] ??= []).push(obstacle);
    }
  }

  function blocked(point, r) {
    const {x, z} = point;
    if (x - r < minX || z - r < minZ || x + r > maxX || z + r > maxZ) return true;
    const list = grid[iz(z) * nx + ix(x)];
    if (!list) return false;
    for (const obstacle of list) {
      if (obstacle.polygon) {
        if (hitsFootprint([x,z], r, obstacle.polygon, obstacle.holes)) return true;
      } else if (obstacle.radius) {
        if (Math.hypot(x - obstacle.x, z - obstacle.z) < r + obstacle.radius) return true;
      } else if (hitsBox(point, r, obstacle, obstacle.rotation || 0, obstacle.halfX, obstacle.halfZ)) {
        return true;
      }
    }
    return false;
  }
  return {blocked};
}

// Exactly one 120 Hz step. Inputs must be validated and quantized identically
// before prediction and on the server. Yaw and wheel phases stay unwrapped.
export function advance(state, input, track) {
  const {car, profile, wheels, offset} = vehicles[state.model];
  if (track.step) return track.step(state,input,wheels);
  if (profile.layout === '2H' && Math.abs(state.speed) <= .05 && input.fourHigh !== undefined) {
    state.fourHigh = !!input.fourHigh;
  }
  stepMotion(state, profile, input);
  if (!state.speed && !state.lateral && !state.yawRate) return;

  // Mirror the solo midpoint integrator. stepMotion updates the centre of
  // mass, but collisions and rendering are relative to the model origin.
  const turn = state.yawRate * stepTime;
  const mid = state.yaw + turn * .5;
  const side = state.lateral - offset * state.yawRate;
  const next = {
    x: state.x + (Math.sin(mid) * state.speed + Math.cos(mid) * side) * stepTime,
    z: state.z + (Math.cos(mid) * state.speed - Math.sin(mid) * side) * stepTime,
  };
  if (vehicleHits(next, state.yaw + turn, car, track.blocked)) {
    resetMotion(state);
    return true; // Static collision, including a campus boundary.
  }
  state.x = next.x;
  state.z = next.z;
  state.yaw += turn;
  for (let i = 0; i < wheels.length; i++) {
    const w = wheels[i];
    const along = state.speed - w.x * state.yawRate;
    const across = side + w.z * state.yawRate;
    // On the Triumph the fork parent steers. As in solo, the wheel's own
    // pivot remains straight when rolling the tyre in its local frame.
    const angle = w.front && !car.motorcycle ? wheelAngle(state.steering, profile.base, w.x) : 0;
    const spin = w.front ? state.frontSpin : state.rearSpin;
    state.spins[i] += (along * Math.cos(angle) + across * Math.sin(angle)) * (1 + spin) * stepTime / w.radius;
  }
}
