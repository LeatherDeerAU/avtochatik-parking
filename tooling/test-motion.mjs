import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../dist/assets/three.module.js';
import { createTriumphModel } from '../dist/triumph-model.js';
import { carDescriptions } from '../dist/vehicles.js';
import { profiles, stepMotion, resetMotion, stepTime, wheelAngle } from '../dist/handling.js';
import { hitsBox, hitsFootprint, vehicleHits } from '../dist/footprint-collision.js';
import { courses, crosses, progress, previewInput } from '../dist/courses.js';
import { createTrack, createMotion, advance } from '../dist/net/motion.js';
import { BLOCK, command, readCommand, quantize, snapshot, readSnapshot, MAX_PLAYERS } from '../dist/net/protocol.js';
import { track, spawns } from '../server/campus.mjs';

// Compare against the actual wheel positions in each asset, including the
// Triumph's steering hinge. A wheel rig change should break this test.
function loadWheels(profile) {
  if (profile === 'bike') return createTriumphModel(THREE, {batch: false});
  const names = {swift:'swift-zc33s', jimny:'jimny-jb74', passat:'passat-gt',
    golf:'golf-gt', cayman:'cayman-gt', univ:'univ-gt', pajero:'pajero-h58a'};
  const data = readFileSync(new URL('../dist/assets/models/'+names[profile]+'.glb', import.meta.url));
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
  const roots = gltf.scenes[gltf.scene ?? 0].nodes.map(i => gltf.nodes[i]);
  const wheels = roots.filter(n => n.extras?.wheel).map(n => {
    const pivot = new THREE.Object3D();
    pivot.position.fromArray(n.translation);
    return {pivot, ...n.extras};
  });
  assert.equal(wheels.length, 4);
  const bytes=readFileSync(new URL('../dist/assets/rain/'+names[profile]+'.glb',import.meta.url));
  const low=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const w of wheels){
    const part=low.nodes.find(n=>n.extras?.wheel&&n.extras.corner===w.corner);
    assert(part&&part.extras.front===w.front);
    assert(w.pivot.position.distanceTo(new THREE.Vector3().fromArray(part.translation))<.001,profile+' LOD wheel pivot');
  }
  return {wheels};
}

function soloStep(s, p, rig, input) {
  stepMotion(s, p, input);
  if (rig.setSteering) rig.setSteering(s.steering);
  else for (const w of rig.wheels) {
    if (w.front) w.pivot.rotation.y = wheelAngle(s.steering, p.base, w.pivot.position.x);
  }
  const offset = rig.wheels.find(w => !w.front).pivot.position.z + p.front * p.base;
  const lateral = s.lateral - offset * s.yawRate;
  const mid = s.yaw + s.yawRate * stepTime / 2;
  s.x += (Math.sin(mid)*s.speed + Math.cos(mid)*lateral) * stepTime;
  s.z += (Math.cos(mid)*s.speed - Math.sin(mid)*lateral) * stepTime;
  s.yaw += s.yawRate * stepTime;
  rig.wheels.forEach((w, i) => {
    const along = s.speed - w.pivot.position.x * s.yawRate;
    const across = lateral + w.pivot.position.z * s.yawRate;
    const a = w.front ? w.pivot.rotation.y : 0;
    const slip = w.front ? s.frontSpin : s.rearSpin;
    s.spins[i] += (along*Math.cos(a) + across*Math.sin(a)) * (1 + slip) * stepTime / w.radius;
  });
}

function encode(state) {
  const owner = {id: 1, queue: [], ack: 1, started: true, state};
  return snapshot(owner, [owner], 1, 0, 0);
}

const open = {blocked: () => false};
const origin = {x: 0, z: 0, yaw: 0};
const gas = {forward: 1, right: 0, brake: false};
const reverse = {...gas, forward: -1};
assert.throws(() => createMotion(-1, origin), RangeError);
for (const [model, car] of carDescriptions.entries()) {
  const rig = loadWheels(car.profile);
  const state = createMotion(model, origin);
  const solo = {...origin, spins: [0,0,0,0], fourHigh: profiles[car.profile].layout === '2H'};
  resetMotion(solo);
  let replay = createMotion(model, origin);
  let shifted = false, braked = false;
  for (let seq = 0; seq < 12 / (stepTime * BLOCK); seq++) {
    const steps = Array.from({length: BLOCK}, (_, i) => {
      const t = (seq * BLOCK + i) * stepTime;
      return quantize({forward: t < 5 ? 1 : -1, right: .38*Math.sin(t*2),
        fourHigh: t < 1 || t >= 5, brake: t >= 5 && t < 6});
    });
    const wire = readCommand(new DataView(command(seq, steps)));
    for (let i = 0; i < BLOCK; i++) {
      advance(state, steps[i], open);
      advance(replay, wire.steps[i], open);
      soloStep(solo, profiles[car.profile], rig, steps[i]);
      assert.equal(state.fourHigh, solo.fourHigh);
      assert.equal(state.yaw, solo.yaw);
      assert.ok(Math.hypot(solo.x-state.x, solo.z-state.z) < 2e-6, car.profile+' pose');
      assert.ok(solo.spins.every((spin, j) => Math.abs(spin-state.spins[j]) < .002), car.profile+' spins');
      shifted ||= state.gear > 1;
      braked ||= state.brake > .5;
    }
    const packet = encode(state);
    assert.deepEqual(encode(replay), packet, car.profile+' owner replay '+seq);
    if (seq % 7 === 0) replay = readSnapshot(packet, model).state;
  }
  assert.ok(shifted && braked && state.reversing && state.speed < -1, car.profile+' drivetrain');
  assert.ok(state.spins[0] > 1 && state.spins[1] > 1);
}

// Check both sides of grid boundaries against an exhaustive obstacle test.
const limits = {minX:-16, minZ:-16, maxX:16, maxZ:16};
const pole = {x:8.25, z:-8.15, radius:.2};
const wall = {x:0, z:4, halfX:3, halfZ:.25, rotation:.63};
const building = {polygon:[[-14,-10],[-3,-10],[-3,1],[-14,1]],
  holes:[[[-12,-8],[-5,-8],[-5,-1],[-12,-1]]]};
const grid = createTrack({limits, colliders:[pole, wall, building]});
for (const r of [.39, 1.04]) for (let x=-16; x<=16; x+=.25) for (let z=-16; z<=16; z+=.25) {
  const expected = Math.abs(x)+r>16 || Math.abs(z)+r>16 ||
    Math.hypot(x-pole.x, z-pole.z)<r+pole.radius ||
    hitsBox({x,z}, r, wall, wall.rotation, wall.halfX, wall.halfZ) ||
    hitsFootprint([x,z], r, building.polygon, building.holes);
  assert.equal(grid.blocked({x,z},r), expected, 'grid at '+[x,z,r]);
}
const car = createMotion(0, origin);
for (let i=0; i<360; i++) advance(car, gas, grid);
assert.ok(car.speed === 0 && car.z > 0 && car.z < wall.z);
assert.ok(!vehicleHits(car, car.yaw, carDescriptions[0], grid.blocked));
for (let i=0; i<240; i++) advance(car, reverse, grid);
assert.ok(car.z < 0 && car.reversing);

// Every bay can receive any profile and drive out into its aisle.
assert.ok(spawns.length >= MAX_PLAYERS);
for (const [i, pose] of spawns.entries()) {
  assert.ok(spawns.slice(0,i).every(p => Math.hypot(pose.x-p.x,pose.z-p.z) >= 2.7));
  for (const vehicle of carDescriptions) for (let j=0; j<=40; j++) {
    const p = {x: pose.x + Math.sin(pose.yaw)*j/10, z: pose.z + Math.cos(pose.yaw)*j/10};
    assert.ok(!vehicleHits(p, pose.yaw, vehicle, track.blocked), 'bay '+i+' '+vehicle.profile);
  }
}

// Reuse the two solo routes as long driving traces through the live campus.
let steps = 0;
for (const route of courses) for (const [model, vehicle] of carDescriptions.entries()) {
  const state = createMotion(model, route.at(0, -1.3));
  let gate = 0, d = 0;
  for (let n=0; n*stepTime < 130 && gate < route.gates.length; n++) {
    const before = {x: state.x, z: state.z};
    const input = previewInput(route,d,state,state.yaw,state.speed);
    advance(state,quantize(input),track);
    steps++;
    if (crosses(route.gates[gate], before, state)) gate++;
    d = progress(route,gate,state);
  }
  assert.equal(gate,route.gates.length,route.id+' / '+vehicle.profile+' at '+d+' m');
}
console.log('Motion OK:', carDescriptions.length, 'rigs + owner replay, grid, collision/reverse,',
  spawns.length, 'bays,', courses.length*carDescriptions.length, 'campus traces,', steps, 'steps');
