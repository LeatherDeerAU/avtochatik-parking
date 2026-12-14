import * as THREE from 'three';

const BASE = .18;
const fenceMaterial = new THREE.LineBasicMaterial({ color: '#29463f', transparent: true, opacity: .58 });
const netMaterial = new THREE.LineBasicMaterial({ color: '#202b29', transparent: true, opacity: .82 });
// Both courts use the same authored tennis layout. The 30 × 15 m
// recreation-court footprint is a game approximation, not a measured survey.
const COURT_LENGTH = 30;
const COURT_WIDTH = 15;

function box(parent, width, height, depth, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function post(parent, height, material, x, z, radius = .045, base = BASE) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.15, height, 8), material);
  mesh.position.set(x, base + height / 2, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function edges(width, depth) {
  return [
    [[-width / 2, -depth / 2], [width / 2, -depth / 2]],
    [[width / 2, -depth / 2], [width / 2, depth / 2]],
    [[width / 2, depth / 2], [-width / 2, depth / 2]],
    [[-width / 2, depth / 2], [-width / 2, -depth / 2]],
  ];
}

function grid(parent, a, b, height, base = BASE, material = fenceMaterial, spacing = .45) {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  const vertices = [];
  const columns = Math.max(1, Math.ceil(length / spacing));
  const rows = Math.max(1, Math.ceil(height / spacing));
  for (let i = 0; i <= columns; i++) {
    const t = i / columns, x = a[0] + dx * t, z = a[1] + dz * t;
    vertices.push(x, base, z, x, base + height, z);
  }
  for (let i = 0; i <= rows; i++) {
    const y = base + height * i / rows;
    vertices.push(a[0], y, a[1], b[0], y, b[1]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  parent.add(new THREE.LineSegments(geometry, material));
}

function rectangleMarking(parent, width, depth, material, x = 0, z = 0) {
  box(parent, width, .012, .055, material, x, BASE + .012, z - depth / 2);
  box(parent, width, .012, .055, material, x, BASE + .012, z + depth / 2);
  box(parent, .055, .012, depth, material, x - width / 2, BASE + .012, z);
  box(parent, .055, .012, depth, material, x + width / 2, BASE + .012, z);
}

function net(parent, width, height, material, tape) {
  grid(parent, [0, -width / 2], [0, width / 2], height, BASE, netMaterial, .16);
  box(parent, .065, .055, width + .08, tape, 0, BASE + height, 0);
  post(parent, height + .08, material, 0, -width / 2, .045);
  post(parent, height + .08, material, 0, width / 2, .045);
}

function fence(parent, width, depth, height, material, step = 3) {
  for (const [a, b] of edges(width, depth)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.ceil(length / step);
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      post(parent, height, material, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    }
    grid(parent, a, b, height);
  }
}

function lights(parent, positions, center, material, glow, colliders) {
  for (const [x, z] of positions) {
    const height = 6.4, direction = x > 0 ? -1 : 1;
    post(parent, height, material, x, z, .075, 0);
    box(parent, 1.25, .09, .12, material, x + direction * .58, height, z);
    box(parent, .7, .09, .32, material, x + direction * 1.12, height - .04, z);
    box(parent, .58, .018, .24, glow, x + direction * 1.12, height - .095, z);
    colliders.push({ x: center[0] + x, z: center[1] + z, radius: .16 });
  }
}

function mapRing(center, width, depth) {
  const [x, z] = center;
  return [
    [x - width / 2, z - depth / 2], [x + width / 2, z - depth / 2],
    [x + width / 2, z + depth / 2], [x - width / 2, z + depth / 2],
    [x - width / 2, z - depth / 2],
  ];
}

function tennisCourt(parent, center, material, glow, colliders) {
  const court = new THREE.Group();
  court.position.set(center[0], 0, center[1]);
  parent.add(court);
  const red = material('#9e5949', .96), white = material('#e8e6d9', .82);
  const dark = material('#29443d', .62, .28), tape = material('#dadfd5', .72);
  const shrub = material('#496d47', .94);
  court.name = 'Red tennis court';
  court.userData = { sport: 'tennis', footprint: [COURT_LENGTH, COURT_WIDTH] };
  box(court, COURT_LENGTH, .08, COURT_WIDTH, red, 0, BASE - .04, 0);
  rectangleMarking(court, 23.77, 10.97, white);
  for (const z of [-4.115, 4.115]) box(court, 23.77, .012, .055, white, 0, BASE + .012, z);
  for (const x of [-6.4, 6.4]) box(court, .05, .012, 8.23, white, x, BASE + .013, 0);
  box(court, 12.8, .012, .05, white, 0, BASE + .013, 0);
  for (const x of [-11.885, 11.885]) box(court, .22, .012, .05, white, x, BASE + .013, 0);
  net(court, 12.8, 1.02, dark, tape);
  fence(court, COURT_LENGTH - .4, COURT_WIDTH - .7, 4, dark);
  for (const [a, b] of edges(COURT_LENGTH - .4, COURT_WIDTH - .7)) grid(court, a, b, 2, BASE + 4, fenceMaterial, .55);
  lights(court, [[-12, -7.9], [12, -7.9], [-12, 7.9], [12, 7.9]], center, dark, glow, colliders);
  for (const x of [-12, 0, 12]) {
    box(court, 5, .48, .75, dark, x, BASE + .24, 7.7);
    for (let i = -2; i <= 2; i++) {
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(.55, 1), shrub);
      bush.position.set(x + i * .85, BASE + .72, 7.7);
      bush.scale.set(1, .85, .8);
      bush.castShadow = true;
      court.add(bush);
    }
  }
  // Include the 16.2 m lamp/planter envelope without reserving a wider strip
  // that would extend onto the surrounding paths.
  return mapRing(center, COURT_LENGTH, COURT_WIDTH + 1.4);
}

export function addSportsCourts({ group, center, material, colliders, mapFeatures }) {
  const glow = new THREE.MeshStandardMaterial({ color: '#eef1df', emissive: '#fff2c4', emissiveIntensity: .25 });
  // The two equal courts follow the narrowing parcel between the north
  // sidewalk and the diagonal path. Keep a clear gap instead of stretching
  // the old smaller court into its neighbour or into a driveway.
  for (const [dx, dz] of [[-22, 2], [9, -4.9]]) {
    const courtCenter = [center[0] + dx, center[1] + dz];
    mapFeatures.push({ kind: 'pitch', sport: 'tennis',
      ring: tennisCourt(group, courtCenter, material, glow, colliders) });
  }
}
