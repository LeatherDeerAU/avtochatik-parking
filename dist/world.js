import {offroadDetail} from './jimny-detail.js';
import {missionSites} from './mission-sites.js';
import {showroom} from './showroom.js';
import {prepareFinishes,finishMaps} from './finish.js';
import {meet,radar} from './net/meet.js?v=meet1';
import {journey} from './journey.js';
import {trip} from './route-book.js';
import {parkingBay,speedStart} from './directions.js';
import {parkingTask} from './parking-task.js?v=tasks1';
import { club, clubStatus } from './net/club.js?v=slide3';
import { Session, online } from './net/session.js?v=slide3';
import { pose, remoteFleet } from './net/fleet.js?v=slide3';
import { createTrack } from './net/motion.js?v=slide3';
import { selfFields } from './net/protocol.js';
import { createRaces } from './races.js?v=slide3';
import {districtLoop} from './feodosiyskaya.js';
import {lanes} from './city/lanes.js';
const newLoops=[lanes.garden,lanes.metal].map(ids=>ids.flatMap(id=>lanes.edges[id]));
import {district,lights} from './district.js?v=poly1';
import {atmosphere,rainMirror} from './rain.js';
import {asset} from './asset-path.js';
import {avenue,loadMaple,vehicleLevels,swiftDetails,parkedMask} from './street-detail.js?v=meet1';
import * as THREE from 'three';
import { OrbitControls } from './assets/OrbitControls.js';
import { RoundedBoxGeometry } from './assets/RoundedBoxGeometry.js';
import { loadSwift, loadJimny, loadPassat, loadTriumph, loadGolf, loadCayman, loadUniv, loadPajero } from './imported-cars.js?v=20261214f';
import {navigatorView,cityBackground} from './minimap.js';
import { buildBenois, drawBenoisMap } from './benois.js?v=poly1';
import { contactShadows } from './parking-surfaces.js?v=race3';
import {parkedContact,slidePast} from './parked-contact.js';
import { hitsFootprint, hitsBox, vehicleHits } from './footprint-collision.js?v=20261213';
import { mergeSurfaceRings } from './surface-layout.js';
import { addCarLabel } from './car-labels.js?v=poly1';

import { carDescriptions } from './vehicles.js?v=drive1';
import { driverAudio } from './motor-audio.js?v=shapki2';
import { trailShadowChanged } from './net/detail.js';
import { roadEffects } from './road-effects.js';
import { profiles, driveLayout, resetMotion, stepMotion, stepTime, wheelAngle } from './handling.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha:true, powerPreference: 'high-performance' });
} catch (error) {
  $('loading').hidden = true;
  $('error').hidden = false;
  throw error;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.13;
$('world').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#dce5d5');
scene.fog = new THREE.Fog('#dce5d5', 48, 150);
function reportAssetError(error) {
  $('loading').hidden=true;
  $('error').hidden=false;
  $('error-message').textContent='Не удалось загрузить окружение. Проверь доступ к файлам сайта и обнови страницу.';
  throw error;
}
const entry=new URLSearchParams(location.search);
const firstPlace=entry.get('place');
const isWoods=id=>id==='shapki'||id==='north';
const directForest=isWoods(firstPlace);
prepareFinishes(renderer);
const weatherPending=atmosphere(renderer,scene);
// In the garage, fetch the district and its tree rig while the cars decode.
// A direct forest entry never requests those files.
function urbanAssets(){
  return Promise.all([weatherPending.then(w=>w.cityAssets()),
    import('./city/stream.js').then(m=>m.districtAssets()),import('./city/motorpool.js'),loadMaple()]);
}
const cityPending=directForest?null:urbanAssets();
let weather,sky;
const camera = new THREE.PerspectiveCamera(43, innerWidth / innerHeight, .3, 360);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = .09;
controls.enablePan = true;
controls.screenSpacePanning = true;
controls.minDistance = .35;
controls.maxDistance = 120;
controls.maxPolarAngle = Math.PI*.535;
controls.minPolarAngle = 0;
controls.rotateSpeed = .55;
controls.zoomSpeed = .8;

const sunlight = new THREE.DirectionalLight('#fff1c9', 3.1);
sunlight.position.set(-14, 24, 13);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(2048, 2048);
sunlight.shadow.camera.left = -33;
sunlight.shadow.camera.right = 33;
sunlight.shadow.camera.top = 32;
sunlight.shadow.camera.bottom = -32;
sunlight.shadow.camera.near = .5;
sunlight.shadow.camera.far = 95;
sunlight.shadow.bias = -.00018;
sunlight.shadow.normalBias = .035;
sunlight.shadow.radius = 3;
scene.add(sunlight);
scene.add(sunlight.target);
const skyLight = new THREE.HemisphereLight('#e1f1f4', '#a29991', 2.1);
skyLight.layers.enable(5);
scene.add(skyLight);
const fillLight = new THREE.DirectionalLight('#d9edf1', .65);
fillLight.position.set(15, 10, -18);
scene.add(fillLight);

const scenery = new THREE.Group();
scene.add(scenery);
let colliders = [];
let lamps = [];
let waterLines = [];
const materialCache = new Map();
function material(color, roughness = .8, metalness = 0) {
  const key = `${color}|${roughness}|${metalness}`;
  if (!materialCache.has(key)) materialCache.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  return materialCache.get(key);
}

// Reuse local geometry while building the static campus. The merge pass
// transforms copies. The temporary dictionary dies with construction.
function primitives(cache){
  function take(key,create){
    if(!cache)return create();
    if(!cache.has(key))cache.set(key,create());
    return cache.get(key);
  }
  function place(parent,geometry,color,x,y,z){
    const mesh=new THREE.Mesh(geometry,typeof color==='string'?material(color):color);
    mesh.position.set(x,y,z);
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
  function box(parent,w,h,d,color,x,y,z,r=0){
    const g=take(['b',w,h,d,r].join('/'),()=>r?
      new RoundedBoxGeometry(w,h,d,2,r):new THREE.BoxGeometry(w,h,d));
    return place(parent,g,color,x,y,z);
  }
  function cylinder(parent,top,bottom,h,color,x,y,z,n=12){
    const g=take(['c',top,bottom,h,n].join('/'),()=>new THREE.CylinderGeometry(top,bottom,h,n));
    return place(parent,g,color,x,y,z);
  }
  function sphere(parent,r,color,x,y,z,scale=[1,1,1]){
    const g=take('s/'+r,()=>new THREE.SphereGeometry(r,12,8));
    const mesh=place(parent,g,color,x,y,z);
    mesh.scale.set(...scale);
    return mesh;
  }
  return {box,cylinder,sphere};
}
const {box,cylinder,sphere}=primitives();

function textTexture(text, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = options.width || 512;
  canvas.height = options.height || 128;
  const context = canvas.getContext('2d');
  if (options.background) {
    context.fillStyle = options.background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.fillStyle = options.color || '#f0f3df';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `${options.weight || 700} ${options.size || 70}px Arial, sans-serif`;
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 3);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function sign(parent, text, width, height, x, y, z, options = {}) {
  const texture = textTexture(text, options);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

let randomSeed = 7319;
function random() {
  randomSeed = (randomSeed * 1664525 + 1013904223) >>> 0;
  return randomSeed / 4294967296;
}

function asphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#777d77';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 10000; i++) {
    const value = 80 + Math.floor(random() * 90);
    ctx.fillStyle = `rgba(${value},${value + 3},${value},0.18)`;
    ctx.fillRect(random() * 256, random() * 256, 1 + random(), 1 + random());
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function pine(x, z, height, tint = '#61784c') {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  cylinder(tree, .10, .19, height * .66, '#75604b', 0, height * .33, 0, 8);
  cylinder(tree, 0, height * .26, height * .55, tint, 0, height * .57, 0, 9);
  cylinder(tree, 0, height * .20, height * .47, tint, 0, height * .77, 0, 9);
  cylinder(tree, 0, height * .13, height * .36, '#809264', 0, height * .96, 0, 9);
  scenery.add(tree);
  colliders.push({ x, z, radius: .48 });
}

function shrub(x, z, size = 1) {
  sphere(scenery, size * .55, '#8d9c65', x, size * .45, z, [1.2, .95, 1]);
  sphere(scenery, size * .41, '#a5ae78', x + size * .4, size * .4, z + .1, [1, .9, 1]);
}

function bench(x, z, rotation = 0) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotation;
  for (let i = 0; i < 4; i++) {
    box(group, 1.9, .065, .11, '#b6936b', 0, .5, -.2 + i * .13, .02);
    box(group, 1.9, .11, .055, '#b6936b', 0, .72 + i * .13, -.28, .015);
  }
  for (const side of [-1, 1]) {
    box(group, .07, .52, .45, '#4e5b4c', side * .7, .25, 0);
    box(group, .07, .72, .06, '#4e5b4c', side * .7, .8, -.3);
  }
  scenery.add(group);
  colliders.push({ x, z, radius: 1.0 });
}

function streetLamp(x, z) {
  cylinder(scenery, .05, .09, 4.7, '#526256', x, 2.35, z, 10);
  cylinder(scenery, .15, .24, .12, '#526256', x, .06, z, 12);
  const cap = box(scenery, .65, .09, .36, '#4b5a4f', x, 4.7, z, .04);
  const glow = new THREE.MeshStandardMaterial({ color: '#fff2cd', emissive: '#ffd79b', emissiveIntensity: .15 });
  box(scenery, .48, .025, .25, glow, x, 4.64, z);
  const light = new THREE.PointLight('#ffd39b', 0, 9, 2);
  light.position.set(x, 4.3, z);
  scenery.add(light);
  lamps.push({ glow, light, cap });
  colliders.push({ x, z, radius: .3 });
}

function buildWorkshop() {
  const workshop = new THREE.Group();
  workshop.position.set(-6, 0, -12);
  box(workshop, 11, .2, 6.5, '#b8b7a0', 0, .1, 0, .07);
  box(workshop, 10.6, 3.3, 5.6, '#e6dfc6', 0, 1.78, -.1, .08);
  box(workshop, 11.1, .22, 6.2, '#596e56', 0, 3.52, -.1, .05);
  for (let i = -5; i <= 5; i++) box(workshop, .035, .035, 6.1, '#7e8a66', i, 3.65, -.1);
  box(workshop, 5.05, 2.38, .12, '#687567', -1.95, 1.43, 2.76, .03);
  for (let i = 0; i < 13; i++) box(workshop, 4.9, .025, .045, '#8d9886', -1.95, .35 + i * .17, 2.83);
  box(workshop, 1.5, 2.35, .09, '#40574d', 3.1, 1.42, 2.76, .03);
  box(workshop, 1.25, 1.7, .03, '#8ba7a0', 3.1, 1.65, 2.82, .015);
  box(workshop, .04, 1.72, .04, '#e9e5d0', 3.1, 1.65, 2.86);
  box(workshop, 1.25, .04, .04, '#e9e5d0', 3.1, 1.65, 2.86);
  box(workshop, .05, .28, .08, '#d4cfac', 3.65, 1.1, 2.87, .02);
  box(workshop, 5.0, .72, .16, '#2d493a', -.5, 3.04, 2.89, .05);
  sign(workshop, 'АВТОЧАТИК', 3.7, .57, -.5, 3.04, 2.98, { size: 69 });
  const awning = box(workshop, 3.3, .14, 1.5, '#c4c991', 3.2, 2.92, 3.1, .03);
  awning.rotation.x = .08;
  for (let i = 0; i < 7; i++) box(workshop, .2, .035, 1.47, '#e5e4bc', 1.8 + i * .46, 3, 3.1).rotation.x = .08;
  sign(workshop, 'MOTOR CLUB', 1.15, .2, 3.1, 2.48, 2.88, { size: 50 });
  box(workshop, .8, 1.75, .7, '#bf6d4f', 5.8, .88, 2.7, .08);
  box(workshop, .56, 1.05, .035, '#334c42', 5.8, 1.05, 3.065, .025);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) cylinder(workshop, .035, .035, .15, ['#e8d9a0', '#c1d5b2', '#e3b893'][col], 5.62 + col * .17, .75 + row * .24, 3.09, 8);
  sign(workshop, 'COFFEE', .6, .15, 5.8, 1.57, 3.075, { size: 48 });
  box(workshop, .4, .1, .02, '#1e352c', 5.8, .32, 3.07, .01);
  for (const x of [-5, 4.9]) {
    cylinder(workshop, .35, .27, .6, '#bd9a79', x, .3, 3.3);
    sphere(workshop, .5, '#8e9b5c', x, .8, 3.3, [.9, 1.2, .9]);
  }
  scenery.add(workshop);
  colliders.push({ x: -6, z: -12, halfX: 5.55, halfZ: 3.3 });
  colliders.push({ x: -.2, z: -9.3, radius: .65 });
  bench(-.7, -7.2);
}

function buildWorld() {
  box(scenery, 78, 1.4, 85, '#9ea77b', -10, -.79, -4, .6);
  box(scenery, 74, .16, 81, '#a2ad7c', -10, -.02, -4, .3);
  const asphalt = new THREE.MeshStandardMaterial({ color: '#a4ada5', map: asphaltTexture(), roughness: .98 });
  const roadRings=[[0,0,31,22],[-21,0,6,42],[21,0,6,42],[0,-21,42,6],[0,21,42,6],[0,9.5,37,7],[8,-9,6,30]]
    .map(([x,z,w,d])=>[[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]]);
  for(const [outer,...holes] of mergeSurfaceRings(roadRings)){
    const shape=new THREE.Shape(outer.map(([x,z])=>new THREE.Vector2(x,-z)));
    for(const ring of holes)shape.holes.push(new THREE.Path(ring.map(([x,z])=>new THREE.Vector2(x,-z))));
    const geometry=new THREE.ShapeGeometry(shape),position=geometry.attributes.position,uv=geometry.attributes.uv;
    for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)/32,position.getY(i)/32);
    const mesh=new THREE.Mesh(geometry,asphalt);mesh.rotation.x=-Math.PI/2;mesh.position.y=.105;mesh.receiveShadow=true;scenery.add(mesh);
  }
  const markings = material('#d9d8bb');
  for (let i = -3; i <= 4; i++) {
    box(scenery, .065, .012, 5.5, markings, i * 3.3 - 2.45, .115, -.1);
    if(i<4)box(scenery, 2.65, .012, .075, markings, i * 3.3 - .8, .115, -2.85);
  }
  for (let i = -18; i <= 18; i += 5) {
    box(scenery, .09, .01, 2.4, '#c5c7ab', -21, .113, i);
    box(scenery, .09, .01, 2.4, '#c5c7ab', 21, .113, i);
    box(scenery, 2.4, .01, .09, '#c5c7ab', i, .113, -21);
    box(scenery, 2.4, .01, .09, '#c5c7ab', i, .113, 21);
  }
  for (let i = -3; i <= 3; i++) {
    const stop = box(scenery, 1.7, .15, .23, '#d0cdb2', i * 3.3 - .8, .18, -2.45, .04);
    for (const side of [-1, 1]) box(stop, .19, .012, .235, '#9b9c79', side * .53, .08, 0);
  }
  box(scenery, 33, .18, 2.2, '#cecdb6', -1, .13, -6.3, .1);
  box(scenery, 2.5, .18, 54, '#ceccb2', 26, .13, 0, .1);
  for (let i = -25; i <= 25; i += 2.5) box(scenery, 2.4, .01, .022, '#b4b69e', 26, .225, i);
  const seaMaterial = new THREE.MeshStandardMaterial({ color: '#6fa8a4', roughness: .28, metalness: .18 });
  box(scenery, 135, .15, 240, seaMaterial, 95, -.35, -25);
  for (let i = 0; i < 45; i++) {
    const line = box(scenery, 1 + random() * 7, .008, .055, '#b4d5c7', 31 + random() * 90, -.263, -90 + random() * 150);
    line.material = new THREE.MeshBasicMaterial({ color: '#c4e1d1', transparent: true, opacity: .25 + random() * .15 });
    waterLines.push(line);
  }
  box(scenery, .45, 1.25, 82, '#c0bea5', 28.1, -.2, -4, .08);
  for (let z = -28; z <= 30; z += 3.2) {
    cylinder(scenery, .045, .045, .85, '#617568', 27.3, .62, z, 8);
    box(scenery, .055, .055, 3.25, '#617568', 27.3, 1, z + 1.6);
    box(scenery, .035, .035, 3.25, '#889580', 27.3, .65, z + 1.6);
  }
  for (let z = -15; z <= 20; z += 12) {
    bench(26, z, Math.PI / 2);
    streetLamp(25, z - 3);
  }
  buildWorkshop();
  streetLamp(-13.3, -5.3);
  streetLamp(13.5, -5.3);
  streetLamp(-14.5, 8);
  for (const [x, z, h] of [[-15,-11,6.8],[-17,-8,5.8],[-18,-16,7.6],[-14,-19,6],[-8,-18,6.7],[1,-15,5.7],[12,-15,6.8],[16,-12,5.3],[14,15,5.7],[-13,17,5.8],[-16,12,6.1],[-27,4,6.7],[-28,-11,7.6],[-31,12,8.2],[-25,25,7],[-12,28,6.5],[6,29,7.3],[20,29,6.3]]) pine(x, z, h);
  for (let i = 0; i < 34; i++) {
    const x = -37 + random() * 59;
    const z = -29 - random() * 12;
    pine(x, z, 4 + random() * 5, ['#536c4b', '#728559', '#8b985e'][i % 3]);
  }
  for (const [x,z,s] of [[-16,5,1.4],[-14,-8,1.5],[-11,14,1.3],[14,-12,1.4],[17,-15,1.5],[2,-8,1.0],[25,26,1.6],[-29,16,1.4]]) shrub(x,z,s);
  for (let i = 0; i < 18; i++) {
    const x = -70 + i * 9;
    const mountain = new THREE.Mesh(new THREE.ConeGeometry(16 + random() * 12, 18 + random() * 23, 5), material(['#84977f','#94a38a','#a6b296'][i % 3]));
    mountain.position.set(x, 5, -62 - random() * 28);
    mountain.rotation.y = random() * 6;
    mountain.scale.x = 1.2;
    scenery.add(mountain);
  }
  const island = new THREE.Mesh(new THREE.ConeGeometry(21, 16, 7), material('#9bada0'));
  island.position.set(76, 1, -76);
  island.scale.x = 1.8;
  scenery.add(island);
  for (let i = 0; i < 8; i++) {
    const cloud = new THREE.Group();
    cloud.position.set(-80 + i * 25, 35 + random() * 14, -85 - random() * 45);
    for (let j = 0; j < 4; j++) sphere(cloud, 4 + random() * 3, new THREE.MeshBasicMaterial({ color: '#f0f1de', transparent: true, opacity: .75 }), j * 5, random() * 2, 0, [1.3, .55, .8]);
    scenery.add(cloud);
  }
  const sailboat = new THREE.Group();
  sailboat.position.set(58, -.1, -14);
  box(sailboat, .75, .25, 2.7, '#ebe6cd', 0, 0, 0, .12);
  cylinder(sailboat, .025, .025, 3.5, '#9a8f73', 0, 1.7, 0, 6);
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute([0,3.35,0, 0,.4,0, 0,.4,1.9], 3));
  sail.computeVertexNormals();
  sailboat.add(new THREE.Mesh(sail, new THREE.MeshStandardMaterial({ color: '#faf3da', side: THREE.DoubleSide })));
  sailboat.rotation.y = -.4;
  scenery.add(sailboat);
  const parkingSign = new THREE.Group();
  parkingSign.position.set(14.7, 0, 4.5);
  cylinder(parkingSign, .045, .045, 2.8, '#7b8d78', 0, 1.4, 0, 8);
  box(parkingSign, .65, .65, .08, '#2c685b', 0, 2.5, 0, .06);
  sign(parkingSign, 'P', .48, .48, 0, 2.5, .045, { size: 100 });
  scenery.add(parkingSign);
  colliders.push({ x: 14.7, z: 4.5, radius: .25 });
}
const coast = {
  id: 'coast', group: scenery, colliders, lamps, waterLines,
  title: 'Приморская', subtitle: 'Парковка у воды', mapTitle: 'ПРИМОРСКАЯ',
  spawn: [0,2,-2,-3,-1,1,3,4].map(i=>[i*3.3-.8,.105,.2]),
  angles: carDescriptions.map(()=>0),
  limits: { minX: -31, maxX: 24.2, minZ: -26, maxZ: 26 },
};
// Identities are shared with the garage, races, invitation map and network
// fleet. The campus and model slots are populated once, never re-indexed.
const benois={id:'benois',group:new THREE.Group(),lamps:[],officeWindows:[],spawn:[],angles:[]};
const ferrum={},feodosiyskaya={},garden={};
const locations={benois,ferrum,feodosiyskaya,garden,coast};
let forest,loadingForest,previousDriver,selection=0,showRing=false,clubReady=false;
const inForest=()=>isWoods(currentLocation.id);
let currentLocation=benois;
scenery.visible=false;
let builtCoast=false;
function prepareCoast(){
  if(builtCoast)return;
  const previous=[colliders,lamps,waterLines];
  try{
    ({colliders,lamps,waterLines}=coast);
    buildWorld();
    builtCoast=true;
  }finally{[colliders,lamps,waterLines]=previous;}
}

// Keep each model's authored maps and normals. Add a separate clear
// varnish lobe to the painted panels only, never tyres or interior plastics.
function finishPaint(car) {
  // H58A paint, glazing and lenses share the same finishMaps path as the review studio.
  const finishes=new Map();
  function finish(source) {
    if(!/^(New_Material|Color_F03|midsize_body|Golf white paint|Cayman red paint|UNI-V dark grey paint)$/.test(source.name))return source;
    if(!finishes.has(source)){
      const coat=new THREE.MeshPhysicalMaterial();
      THREE.MeshStandardMaterial.prototype.copy.call(coat,source);
      coat.defines={STANDARD:'',PHYSICAL:''};
      coat.clearcoat=1;
      coat.clearcoatRoughness=source.name==='Color_F03'?.05:.088;
      coat.roughness=source.name==='Color_F03'?.235:.29;
      if(source.name==='New_Material')coat.color.set('#ffda04');
      if(source.name==='Cayman red paint')coat.color.set('#be1014');
      finishes.set(source,coat);
    }
    return finishes.get(source);
  }
  car.group.traverse(o=>{
    if(o.isMesh)o.material=Array.isArray(o.material)?o.material.map(finish):finish(o.material);
  });
}
const loadModel=[loadSwift,loadJimny,loadPassat,loadTriumph,loadGolf,loadCayman,loadUniv,loadPajero];
const cars=new Array(loadModel.length),jobs=new Map();
const slots=carDescriptions.map(info=>{
  const group=new THREE.Group();group.visible=false;
  return {...info,group};
});
const updateContact=contactShadows(scene,slots,inForest);
const freePosition=new THREE.Vector3();
const parkedInFog=parkedMask();
let spawnPoints=[],swiftLED,lightSwitch=()=>{},treeLOD=()=>{},carLOD=()=>{},reflect=()=>0;
function provision(i){
  if(jobs.has(i))return jobs.get(i);
  const job=loadModel[i]().then(async car=>{
    finishPaint(car);
    if(i===0)swiftLED=swiftDetails(car);
    addCarLabel(car,carDescriptions[i].badge||carDescriptions[i].owner,carDescriptions[i].color);
    await Promise.all([vehicleLevels([car]),finishMaps(car)]);
    if(i===1||i===7)car.updateDetails=offroadDetail(scene,car);
    // Never stage an unfinished model. A failed transfer can be retried
    // while continuing to drive the current car in the previous scene.
    car.group.visible=false;
    cars[i]=car;slots[i].group=car.group;
    scene.add(car.group);
    return car;
  }).catch(error=>{jobs.delete(i);throw error});
  jobs.set(i,job);
  return job;
}
const requestedModels=directForest?[1,7]:loadModel.map((_,i)=>i);
const [readyWeather]=await Promise.all([weatherPending,cityPending,...requestedModels.map(provision)]).catch(reportAssetError);
weather=readyWeather;sky=weather.sky;
carLOD=await vehicleLevels(cars);
let cityReady=false,cityJob,architecture,drawCity;
const cityView=navigatorView();
function prepareCity(){
  if(cityJob)return cityJob;
  cityJob=(async()=>{
    const [[surfaces,neighbourhood,{cityTraffic},maple]]=await Promise.all([
      cityPending??urbanAssets(),...loadModel.map((_,i)=>provision(i))]);
    if(!architecture){
      architecture=buildBenois({neighbourhood,...primitives(new Map()),sign,material,asphaltTexture,vehicleCount:carDescriptions.length});
      architecture.group.visible=false;
      district(architecture);
      drawCity=cityBackground(architecture,drawBenoisMap);
      architecture.traffic=cityTraffic(architecture.group,cars,camera);
    }
    const [trees,details]=await Promise.all([avenue(architecture,renderer,scene,maple),vehicleLevels(cars)]);
    architecture.parking?.install(cars);
    Object.assign(benois,architecture,{id:'benois',title:'Бенуа',subtitle:'Полюстрово · Бенуа, Феррум и парк',mapTitle:'ПОЛЮСТРОВО · СПБ'});
    Object.assign(ferrum,benois,benois.landmarks.ferrum,{id:'ferrum',title:'Феррум',subtitle:'Полюстрово · корпуса I и II'});
    Object.assign(feodosiyskaya,benois,benois.landmarks.feodosiyskaya,{id:'feodosiyskaya',title:'Феодосийская',mapTitle:'ФЕОДОСИЙСКАЯ'});
    Object.assign(garden,benois,benois.landmarks.garden,{id:'garden',title:'Сад «Нева»',mapTitle:'САД «НЕВА»',subtitle:'У «Орловского» · шоссе Революции'});
    scene.add(benois.group);
    lightSwitch=lights(scene,benois,cars[0]);
    treeLOD=trees;carLOD=details;
    reflect=rainMirror(renderer,scene,camera,benois.wetMaterials,surfaces);
    for(const [i,img] of document.querySelectorAll('.participant img').entries())img.src=asset('thumb/'+i+'.webp');
    cityReady=true;
  })().catch(error=>{cityJob=null;throw error});
  return cityJob;
}

const state = { participant: 0, driving: false, speed: 0, steering: 0, evening: true, photo: false, movementTime: 0 };
resetMotion(state);
const keys = new Set();
const joystick = { x: 0, y: 0, pointerId: null };
let brakePressed = false,slidePressed = false;
let cameraInteracting = false;
let lastCameraInteraction = -Infinity;
let lastProximityText = '';
let toastTimeout;
let lastFrame,time=0;
const tmpDirection = new THREE.Vector3();
const audio=driverAudio($('drive-audio'));
let chaseLead=0,wasHigh=false,lowerCamera=0;

let worldLimits = currentLocation.limits;

function notify(message) {
  $('toast').textContent = message;
  $('toast').classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => $('toast').classList.remove('visible'), 2800);
}

function selectedCar() { return cars[state.participant]; }

let overhead=false,view='detail',move=null,showcase=-1;
let dirtyScene=true;
// Display a car just in front of its bay, only while inspecting the garage.
// Never relocate a vehicle that has been driven away from its original bay.
function stageCar(mode){
  if(showcase>=0){
    cars[showcase].group.position.copy(spawnPoints[showcase]);
    updateContact(showcase);
    showcase=-1;
    dirtyScene=true;
  }
  if(mode!=='detail'||state.driving||inForest()||guide.key)return;
  const i=state.participant,car=cars[i].group;
  if(!car.position.equals(spawnPoints[i])||Math.abs(car.rotation.y-currentLocation.angles[i])>.001)return;
  const next=car.position.clone();
  for(let n=1;n<=19;n++){
    next.x+=.25*Math.sin(car.rotation.y);
    next.z+=.25*Math.cos(car.rotation.y);
    if(carCollidesAt(next,car.rotation.y))return;
  }
  car.position.copy(next);
  showcase=i;
  dirtyScene=true;
  updateContact(i);
}
function freeView(){
  move=null;
  if(view==='aerial'||view==='free'||state.driving)return;
  view=document.body.dataset.view='free';
  camera.clearViewOffset();
  document.querySelectorAll('[data-view-button]').forEach(b=>b.setAttribute('aria-pressed','false'));
}
function resetCamera(mode='detail',smooth=false) {
  overhead=false;
  chaseLead=0;
  soloDisplay.clear();
  const prior=camera.position.clone(),focus=controls.target.clone(),oldFov=camera.fov;
  const shift=camera.view?.enabled?camera.view.offsetX/innerWidth:0;
  const shiftY=camera.view?.enabled?camera.view.offsetY/innerHeight:0;
  move=null;
  camera.clearViewOffset();
  view=state.driving?'drive':mode;
  stageCar(view);
  const car=selectedCar().group;
  const target=car.position.clone(), yaw=car.rotation.y;
  // Flush any remaining orbit inertia before applying a preset.
  controls.enableDamping=false;
  controls.update();
  controls.enableDamping=true;
  let bearing=yaw, height, distance;
  const aspect=camera.aspect;
  camera.fov=view==='aerial'?52:aspect<1?58:46;
  const halfWidth=Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*aspect;
  if(view==='aerial'){
    target.copy(spawnPoints[0]);
    if(currentLocation===benois)target.set(3,2,18);
    if(currentLocation===ferrum)target.set(144,3,-90);
    bearing=currentLocation===ferrum ? .3:Math.PI;
    distance=currentLocation===coast?24:Math.max(94,94/halfWidth);
    height=distance*.47;
  } else if(view==='drive'){
    bearing+=Math.PI;
    const learn=guide.key==='parking';
    height=learn?7.4:inForest()?2.14:2.58;
    distance=(inForest()?6.12:6.55)+(aspect<.75?1.12:0);
    target.y+=inForest()?1.17:.86;
    camera.fov=aspect<.75?59:53;
    lastCameraInteraction=-Infinity;
  } else if(view==='detail'){
    const bike=carDescriptions[state.participant].motorcycle;
    const mobile=aspect<1.17;
    camera.fov=mobile?56:35;
    const angle=state.participant===0 ? .585:state.participant===1 ? .59:.65;
    bearing+=bike ? .81:[2,4,6].includes(state.participant)?-angle:angle;
    const width=bike?2.45:carDescriptions[state.participant].length*.95;
    distance=Math.max(bike?3.8:activeProfile().layout==='2H'?6.6:5.65,width/((mobile?1.56:.89)*aspect*Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))));
    target.y+=bike ? .58 : activeProfile().layout==='2H' ? .92:.74;
    height=mobile ? .66:.13;
    camera.setViewOffset(innerWidth,innerHeight,mobile?0:innerWidth*.011,mobile?innerHeight*.16:innerHeight*.046,innerWidth,innerHeight);
  } else {
    target.copy(spawnPoints[0]);
    if(currentLocation===benois)target.addScaledVector(new THREE.Vector3(Math.sin(currentLocation.angles[0]),0,Math.cos(currentLocation.angles[0])),1.5);
    target.y+=1.42;
    bearing=(currentLocation.angles?.[0]??0)+(currentLocation===coast?0:.11);
    const span=currentLocation===coast?14.1:13.2;
    distance=Math.max(12,(span+2.2)/halfWidth);
    height=1.77+distance*(aspect<1 ? .23 : .08);
  }
  camera.updateProjectionMatrix();
  camera.position.copy(target).add(new THREE.Vector3(Math.sin(bearing)*distance,height,Math.cos(bearing)*distance));
  controls.target.copy(target);
  controls.update();
  if(smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    move={prior,focus,oldFov,shift,shiftY,offsetY:camera.view?.enabled?camera.view.offsetY/innerHeight:0,start:performance.now(),end:camera.position.clone(),target:target.clone(),fov:camera.fov,offset:camera.view?.enabled?camera.view.offsetX/innerWidth:0};
  }
  document.body.dataset.view=view;
  document.querySelectorAll('[data-view-button]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.viewButton===view)));
  $('aerial').setAttribute('aria-pressed',String(view==='aerial'));
  $('aerial').disabled=state.driving;
  document.body.classList.toggle('aerial',view==='aerial');
  $('map-direction').textContent=currentLocation===coast?'СХЕМА':'РЯДОМ';
  if(view!=='aerial')drawMinimap();
}

function toggleAerial() {
  if(state.driving&&!races.active&&!state.photo){
    overhead=!overhead;
    if(!overhead)resetCamera('drive');
    return;
  }
  if(!state.driving&&!inForest())resetCamera(view==='aerial'?'lineup':'aerial',true);
}

function updateGarage() {
  const data = carDescriptions[state.participant];
  studio.describe(state.participant);
  $('car-name').textContent=data.name;
  $('car-name').classList.toggle('long',data.name.length>13);
  $('marque').textContent=data.brand;
  $('driver').textContent=data.badge||data.owner;
  $('engine-data').textContent=data.power?data.power+' л.с.  •  '+data.engine+' '+data.engineSuffix:data.colorName;
  $('car-year').textContent = data.year;
  document.querySelectorAll('.participant').forEach((button, index) => {
    button.classList.toggle('selected', index === state.participant);
    button.setAttribute('aria-pressed', String(index === state.participant));
  });
  lastProximityText = '';
  updateMode();
}

function updateMode() {
  setRideMotion(false);
  const description = carDescriptions[state.participant];
  document.body.classList.toggle('driving',state.driving);
  $('mode-label').textContent = state.driving ? description.name : 'Обзор';
  $('layout').disabled=activeProfile().layout!=='2H';
  $('layout').title=$('layout').disabled?'Тип привода':inForest()?'2H / 4H / 4L · H':'2H / 4H · H';
  updateInstruments();
  const home=!state.driving&&!inForest();
  const dest=home?$('launch-actions'):document.querySelector('.garage-actions');
  if($('enter-car').parentElement!==dest)dest.prepend($('enter-car'));
  $('enter-car').innerHTML = `${state.driving ? 'К обзору' : guide.key||inForest() ? 'За руль' : club.enabled&&!club.id&&(currentLocation===benois||currentLocation===garden) ? 'Войти в онлайн' : 'Просто покататься'} <kbd>E</kbd>`;
  const slideLabel=description.motorcycle?'Задний тормоз':'Ручник';
  $('touch-slide').textContent=description.motorcycle?'ЗАДНИЙ':'РУЧНИК';
  $('touch-slide').setAttribute('aria-label',slideLabel);
  $('control-hint').innerHTML = state.driving&&inForest()
    ? '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> ехать</span><span><kbd>Space</kbd> тормоз</span><span><kbd>H</kbd> привод на остановке</span><span><kbd>E</kbd> обзор</span>'
    : state.driving
    ? '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> ехать</span><span><kbd>S</kbd> тормоз</span><span><kbd>X</kbd> '+slideLabel.toLowerCase()+'</span><span><kbd>Space</kbd> экстренно</span><span><kbd>E</kbd> обзор</span>'
    : '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> полёт</span><span class="hint-divider"></span><span><kbd>Space</kbd><kbd>C</kbd> вверх / вниз</span><span class="hint-divider"></span><span><kbd>E</kbd> за руль</span>';
}

function collidesAt(position, radius) {
  if(cityReady&&currentLocation!==coast&&!inForest())return (track??=createTrack(benois)).blocked(position,radius)||
    (!races.active&&state.driving&&benois.traffic.blocked(position,radius));
  if (position.x - radius < worldLimits.minX || position.x + radius > worldLimits.maxX || position.z - radius < worldLimits.minZ || position.z + radius > worldLimits.maxZ) return true;
  for (const collider of colliders) {
    if (collider.polygon) {
      if(hitsFootprint([position.x,position.z],radius,collider.polygon,collider.holes))return true;
    } else if (collider.radius) {
      if (Math.hypot(position.x - collider.x, position.z - collider.z) < radius + collider.radius) return true;
    } else {
      if(hitsBox(position,radius,collider,collider.rotation||0,collider.halfX,collider.halfZ))return true;
    }
  }
  return false;
}

function parkedHit(position,angle){
  const profile=carDescriptions[state.participant].profile;
  for(let i=0;i<cars.length;i++){
    const car=cars[i].group;
    if(i===state.participant||i===races.foe||!car.visible)continue;
    const hit=parkedContact(position,angle,profile,car.position,car.rotation.y,carDescriptions[i].profile);
    if(hit)return hit;
  }
}

function carCollidesAt(position,angle,from){
  const hit=parkedHit(position,angle);
  if(hit&&(!from||!slidePast(from,position,hit)||parkedHit(position,angle)))return true;
  return vehicleHits(position,angle,carDescriptions[state.participant],collidesAt);
}

let session, garage, track, remotes, peers=[];
const dailyDrive=parkingTask(scene,camera);
const meetup=meet(benois,clearInput,notify);
function startSession(launch){
  const car=selectedCar();
  garage={position:car.group.position.clone(),yaw:car.group.rotation.y,
    spins:car.wheels.map(w=>w.spin.rotation.x),fourHigh:state.fourHigh};
  const outdoors=isWoods(launch);
  if(!outdoors)track??=createTrack(benois);
  remotes??=remoteFleet(scene,cars,camera,inForest);
  if(!outdoors)dailyDrive.begin(launch);
  if(!outdoors)benois.traffic.reset();
  const activeTrack=outdoors?forest.track:{blocked:(p,r)=>track.blocked(p,r)||benois.traffic.blocked(p,r)};
  session=new Session(state.participant,activeTrack,(reason,code)=>{
    if(code===4003)club.denied();
    const resume=!!session?.connected;
    stopSession(resume);
    if(!resume)resetCamera('drive');
    notify(reason+' · одиночный режим');
  },club.id,launch,message=>{
    if(message.done)session.brickDone=message.done.includes('brick');
    if(message.completed==='brick')session.brickDone=true;
    dailyDrive.award(message);
  });
  if(outdoors){forest.connect(session);return;}
  session.onTraffic=benois.traffic.receive;
  if(launch==='garage')session.onRoadFrame=guide.snapshot;
  session.onTrafficReset=benois.traffic.lost;
  session.onLaunch=group=>{
    stopSession();
    if(state.photo)togglePhoto();
    guide.close();guide.stop();
    for(const id of ['help-dialog','club-panel'])$(id).close();
    state.driving=false;
    races.shared(group);
  };
  session.onContact=hit=>{
    const mine=hit.a===session.id||hit.b===session.id;
    if(mine&&!hit.b)sceneryImpact(hit.speed);
    else effects.impact(hit.x,hit.z,hit.speed,mine,hit.yaw);
  };
  cars.forEach((c,i)=>{c.group.visible=c===car;updateContact(i);});
  dirtyScene=true;
}

function stopSession(resume=false){
  if(!session)return;
  if(guide.convoy){
    if(resume)guide.offline();
    else guide.stop();
  }
  meetup.reset();
  session.close();
  dailyDrive.clear();
  clubStatus();
  session=null;
  peers=[];
  remotes(peers);
  if(inForest()){forest.connect(null,resume);resetMotion(state);return;}
  const car=selectedCar();
  resetMotion(state);
  restCar(car);
  if(resume){
    // A lost connection changes authority in place. Do not materialise a
    // parked car on top of the player if they stopped in someone else's bay.
    soloDisplay.clear();clearInput();benois.traffic.reset();
    cars.forEach((c,i)=>{
      c.group.visible=c===car||!parkedContact(car.group.position,car.group.rotation.y,carDescriptions[state.participant].profile,
        c.group.position,c.group.rotation.y,carDescriptions[i].profile);
      updateContact(i);
    });
    updateInstruments();
  }else{
    car.group.position.copy(garage.position);
    car.group.rotation.y=garage.yaw;
    car.wheels.forEach((w,i)=>w.spin.rotation.x=garage.spins[i]);
    state.fourHigh=garage.fourHigh;
    cars.forEach((c,i)=>{c.group.visible=true;updateContact(i);});
  }
  dirtyScene=true;
}

function joinForest(requested=false){
  if(!clubReady||!inForest()||session)return;
  if(club.enabled&&!club.id){club.signIn(joinForest);return;}
  if(online||club.enabled||requested===true)startSession(forest.id);
}
function trailOnline(delta,frameTime){
  const paused=forest.paused||guide.paused||club.blocked||!state.driving;
  const input=paused?{right:0,forward:0,brake:true}:drivingInput();
  if(!state.driving&&!forest.paused&&!guide.paused&&!club.blocked)updateFreeCamera(delta,movementInput());
  const requested=session.requestedRange;
  input.fourHigh=requested?.fourHigh??state.fourHigh;
  input.lowRange=requested?.lowRange??state.lowRange;
  const frame=session.frame(input,frameTime);
  if(!frame)return;
  const {own,others}=frame;
  forest.receive(own,others);
  if(requested){
    if(own.fourHigh===requested.fourHigh&&own.lowRange===requested.lowRange||Math.abs(own.speed)>.05)
      session.requestedRange=undefined;
    else Object.assign(state,requested);
  }
  pose(selectedCar(),own,delta,state.evening);
  if(trailShadowChanged(peers,others,state.driving?own:controls.target))dirtyScene=true;
  peers=others;
  remotes(peers,delta,state.evening,session.names,state.photo,session.titles,own,false,forest);
  updateInstruments();
}
function moveOnline(delta,frameTime){
  if(inForest())return trailOnline(delta,frameTime);
  const paused=$('help-dialog').open||guide.paused||club.blocked||meetup.blocked;
  const input=paused?{right:0,forward:0,brake:true}:drivingInput();
  input.fourHigh=session.requestedDrive??state.fourHigh;
  const result=session.frame(input,frameTime);
  if(!result)return;
  const {own,others}=result;
  dailyDrive.update(session,own);
  for(const k of selfFields)state[k]=own[k];
  state.reversing=own.reversing;
  if(own.fourHigh===session.requestedDrive||Math.abs(own.speed)>.05)session.requestedDrive=undefined;
  state.fourHigh=session.requestedDrive??own.fourHigh;
  pose(selectedCar(),own,delta,state.evening);
  if(peers.length!==others.length || others.some((p,i)=>{
    const old=peers[i];
    return old.id!==p.id || old.x!==p.x || old.z!==p.z;
  }))dirtyScene=true;
  peers=others;
  remotes(peers,delta,state.evening,session.names,state.photo,session.titles,own);
  meetup.update(session,own,others,frameTime);
  if(session.count!==session.client.latest.connected){
    session.count=session.client.latest.connected;
    clubStatus(session.count);
  }
  updateContact(state.participant);
  updateInstruments();
  if(!session.placed){
    session.placed=true;
    resetCamera('drive');
    if(session.launch==='neva')notify('Свердловская набережная · Впереди поворот к Бенуа');
    if(!session.launch)notify('Онлайн · Бенуа · '+(session.names.get(session.id)||'#'+session.id));
    else $('toast').classList.remove('visible');
  }

}

function toggleDriving(launch,practice=false) {
  // Looking around from a local lesson must not create an online car.
  if(guide.key&&!inForest()&&!races.active)practice=true;
  if(!practice&&!state.driving&&club.enabled&&(currentLocation===benois||currentLocation===garden)&&!races.active&&!club.allowed())return;
  const car = selectedCar();
  if (state.driving) {
    if (Math.abs(state.speed) > .8 && (!session||session.client?.state)) { notify('Сначала остановись · Space'); return; }
    if(inForest())forest.park();else stopSession();
    freePosition.copy(car.group.position);
    state.driving = false;
    resetMotion(state);
    restCar(car);
    notify('Свободный полёт · Space/C — высота');
  } else {
    state.driving = true;
    resetMotion(state);
    notify(inForest()?'H · 2H / 4H / 4L на остановке':activeProfile().layout==='2H'?'H · 2H / 4H на остановке':
      activeProfile()===profiles.bike?'W — газ · S — тормоз и откат ногами':'W — газ · S — тормоз и задний ход');
  }
  updateMode();
  resetCamera('detail');
  if(!practice&&(online||club.enabled)&&state.driving&&(currentLocation===benois||currentLocation===garden)&&!races.active)startSession(currentLocation===garden?'garden':launch);
  $('world').focus({ preventScroll: true });
}

function selectParticipant(index) {
  if(inForest())return;
  if (state.participant === index && state.driving) return;
  if(guide.key)guide.stop();
  if (state.driving) {
    state.speed = 0;
    toggleDriving();
    if (state.driving) return;
  }
  state.participant = index;
  freePosition.copy(selectedCar().group.position);
  keys.clear();
  updateGarage();
  resetCamera('detail',true);
  $('toast').classList.remove('visible');
}

function setEvening(evening) {
  state.evening = evening;
  dirtyScene=true;
  scene.background.set(evening ? '#bd8791' : '#d9e3ed');
  lightSwitch(evening);
  weather.dusk.value=Number(evening);
  scene.fog.color.set(evening?'#677790':'#aec6d9');
  scene.environmentIntensity=currentLocation===coast?(evening?.72:1.05):(evening?.68:.96);
  fillLight.intensity=evening ? .35:.48;

  sunlight.color.set(evening ? '#ffab6c' : '#ffebd4');
  sunlight.intensity = evening ? 2.45 : 3.45;
  sunlight.position.set(evening ? -35 : -14, evening ? 9 : 24, 13);
  skyLight.intensity = evening ? .86 : 1.65;
  skyLight.color.set(evening ? '#94baff' : '#d4e5ff');
  renderer.toneMappingExposure = currentLocation===coast?(evening?1:1.03):(evening?.96:.99);
  if(inForest()){
    sunlight.intensity=evening?3.7:4.15;
    skyLight.intensity=evening?1.52:1.88;
    scene.environmentIntensity=evening?.79:.86;
    renderer.toneMappingExposure=evening?1.14:1.04;
  }
  for (const lamp of [...coast.lamps, ...benois.lamps]) {
    lamp.glow.emissiveIntensity = evening ? 2 : .15;
    if(lamp.pools)lamp.pools.visible=evening;
    if(lamp.light)lamp.light.intensity = evening ? 13 : 0;
  }
  for (const car of cars) {
    if(!car)continue;
    for(const light of car.headlights||[])light.emissiveIntensity=evening?2.45:.15;
    for(const light of car.brakeLights||[])light.emissiveIntensity=evening ? .56:.15;
  }
  for(const window of benois.officeWindows)window.emissiveIntensity=evening?3.1:0;
  if(swiftLED)swiftLED.emissiveIntensity=evening?3.2:.69;
  $('time-label').textContent = evening ? 'Вечер' : 'День';
  $('time-icon').textContent = evening ? '☾' : '☀';
  $('time-toggle').setAttribute('aria-label', `Переключить на ${evening ? 'день' : 'вечер'}`);
}

function resetWorld(showToast = true) {
  if(guide.key)guide.stop();
  if(inForest()){forest.jump(0);return;}
  stopSession();
  clearInput();
  showcase=-1;
  dirtyScene=true;
  state.driving = false;
  resetMotion(state);
  for (let i = 0; i < cars.length; i++) {
    cars[i].group.position.copy(spawnPoints[i]);
    cars[i].group.rotation.set(0, currentLocation.angles?.[i] ?? -.1, 0);
    restCar(cars[i]);
    updateContact(i);
  }
  freePosition.copy(selectedCar().group.position);
  updateMode();
  resetCamera();
  if (showToast) notify('Все снова на парковке');
}

function forestReset(){
  resetMotion(state);
  soloDisplay.clear();
  state.driving=true;
  dirtyScene=true;
  applySteering(selectedCar(),0);
  updateGarage();
  resetCamera('drive');
  drawMinimap();
  $('world').focus({preventScroll:true});
  lastFrame=undefined;
}
async function selectLocation(id, announce = true, stop, guided) {
  if(!isWoods(id)&&!Object.hasOwn(locations,id))return;
  const request=++selection;
  if(inForest()&&id===currentLocation.id&&!stop){$('place').value=id;return;}
  if(!isWoods(id)&&!cityReady){
    if(announce)notify('Загружаю город и машины…');
    try{await prepareCity()}
    catch(error){
      if(request!==selection)return;
      if(!forest)throw error;
      $('place').value=currentLocation.id;
      notify('Не удалось загрузить город. Выбери локацию ещё раз');
      console.error(error);
      return;
    }
    if(request!==selection)return;
  }
  if(id==='coast')prepareCoast();
  if(isWoods(id)&&!forest){
    if(announce)notify('Шапки · Загружаю лес и карьеры…');
    try{
      loadingForest??=import('./offroad/trail.js').then(({makeTrail})=>makeTrail({
        weather,cars,state,notify,clearInput,reset:forestReset,guide,
        join(url){if(online||club.enabled)joinForest();else location.href=url;},
        switched(model){cars.forEach((car,i)=>{car.group.visible=i===model;updateContact(i);});}
      }));
      const result=await loadingForest;
      if(request!==selection||races.active)return;
      forest=locations.north=locations.shapki=result;
      scene.add(forest.group);
    }catch(error){
      loadingForest=null;
      if(request!==selection)return;
      if(!cityReady)throw error;
      console.error(error);
      $('place').value=currentLocation.id;
      notify('Не загрузились Шапки. Повтори выбор локации');
      return;
    }
  }
  const next = locations[id];
  if (!next) return;
  guide.stop();
  showRing=false;
  stopSession();
  const lastTrailModel=inForest()?state.participant:null;
  if(inForest()){
    forest.leave();
    state.participant=previousDriver.participant;
    state.fourHigh=previousDriver.fourHigh;
    state.lowRange=false;
    state.evening=previousDriver.evening;
    cars.forEach(c=>c.group.visible=true);
  }
  if(isWoods(id)){
    forest.selectZone(id);
    previousDriver={participant:state.participant,fourHigh:state.fourHigh,evening:state.evening};
    const requested=!announce?new URLSearchParams(location.search).get('car'):null;
    state.participant=guided?.model??lastTrailModel??(requested==='pajero'||requested!=='jimny'&&state.participant===7?7:1);
    state.fourHigh=true;
    state.lowRange=false;
    state.evening=false;
  }
  document.body.classList.toggle('forest',isWoods(id));
  if(isWoods(id)||id==='coast'){benois.stream?.clear();benois.traffic?.reset()}
  currentLocation.group.visible = false;
  currentLocation = next;
  weather.environment(inForest());
  if(!inForest())cars.forEach(c=>c.group.visible=true);
  // Keep the full-screen HDR sky behind all the opaque forest geometry.
  sky.renderOrder=isWoods(id)?10:-10;
  next.group.visible = true;
  colliders = next.colliders; lamps = next.lamps; waterLines = next.waterLines;
  worldLimits = next.limits;
  spawnPoints = next.spawn.map((p) => new THREE.Vector3(...p));
  controls.maxDistance = id === 'coast' ? 68 : 380;
  scene.fog.near = 48;
  scene.fog.far = id !== 'coast' ? 402 : 150;
  camera.far = 1100;
  camera.updateProjectionMatrix();
  $('place').value=id;
  $('map-title').textContent = next.mapTitle;

  document.querySelectorAll('[data-location]').forEach((button) => {
    const selected = button.dataset.location === id;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('selected', selected);
  });
  if(inForest()){
    showcase=-1;
    scene.fog.near=42;scene.fog.far=204;
    controls.maxDistance=78;
    setEvening(state.evening);
    forest.enter(state.participant,stop??(!announce?new URLSearchParams(location.search).get('stop'):null));
    // An explicit rescue joins just this trail. Keep the document alive
    // so the driver's log survives even without either browser store.
    if(!guided||guided.pair)joinForest(guided?.pair);
    if(id==='north')notify('Карьер 1 · Три кольца · G — карта');
    else if(forest.track.stop===1)notify('Шапки · Коса между карьерами · G — карта');
    return;
  }
  resetWorld(false);
  updateGarage();
  setEvening(state.evening);
  if (announce) notify(id==='garden'?'Сад «Нева» · выезд со стоянки к шоссе Революции':id==='feodosiyskaya'?'Феодосийская · выезд к Полюстровскому и Неве':id === 'ferrum' ? 'Феррум · кортен и стекло' : id === 'benois' ? 'Бенуа · встречаемся в Петербурге' : 'Приморская · снова у воды');
}

// Secondary controls tuck away at speed. Avoid flicker in stop-and-go
// traffic, and never take an open menu away while someone is using it.
const rideMenu=$('ride-menu');
let rolling=false,brakedAt=0;
function expandRideMenu(open){
  document.body.classList.toggle('ride-expanded',open);
  rideMenu.setAttribute('aria-expanded',String(open));
}
function setRideMotion(next){
  brakedAt=0;
  if(rolling===next)return;
  rolling=next;
  document.body.classList.toggle('on-road',rolling);
  rideMenu.hidden=!rolling;expandRideMenu(false);
}
function updateRideMenu(now){
  if(!state.driving||races.active||state.photo){setRideMotion(false);return}
  const speed=Math.abs(state.speed);
  if(!rolling&&speed>1.92){
    if(!document.activeElement?.matches('header select'))setRideMotion(true);
  }else if(rolling&&speed<.64){
    if(!brakedAt)brakedAt=now;
    if(now-brakedAt>480)setRideMotion(false);
  }else brakedAt=0;
}
rideMenu.onclick=()=>expandRideMenu(rideMenu.getAttribute('aria-expanded')!=='true');
document.addEventListener('pointerdown',e=>{
  if(rolling&&!e.target.closest('#ride-menu,header,#trail-tools,#garage,footer,#meet-buttons'))expandRideMenu(false);
},true);
document.addEventListener('keydown',e=>{
  if(!rolling||e.code!=='Escape'||!document.body.classList.contains('ride-expanded'))return;
  expandRideMenu(false);rideMenu.focus({preventScroll:true});
  e.preventDefault();e.stopPropagation();
},true);
function togglePhoto() {
  state.photo = !state.photo;
  document.body.classList.toggle('photo-mode', state.photo);
  $('photo-exit').hidden = !state.photo;
  cars.forEach(car=>car.label.visible=!state.photo);
  if(!state.photo)drawMinimap();
}

function clearInput() {
  keys.clear();
  joystick.x = joystick.y = 0;
  joystick.pointerId = null;
  brakePressed = false;
  slidePressed = false;
  $('joystick-knob').style.transform = '';
}

document.querySelectorAll('.participant').forEach((button) => button.addEventListener('click', () => selectParticipant(Number(button.dataset.person))));
$('enter-car').addEventListener('click', ()=>toggleDriving());
$('layout').addEventListener('click',toggleTransfer);
$('time-toggle').addEventListener('click', () => setEvening(!state.evening));
$('camera-reset').addEventListener('click', () => resetCamera('detail',true));
$('lineup').addEventListener('click',()=>resetCamera('lineup',true));
$('trail-enter').addEventListener('click',()=>selectLocation('shapki',true,'start'));
$('place').addEventListener('change',e=>selectLocation(e.target.value));
$('aerial').addEventListener('click',toggleAerial);
$('reset-world').addEventListener('click', () => resetWorld());
document.querySelectorAll('[data-location]').forEach((button) => button.addEventListener('click', () => selectLocation(button.dataset.location)));
$('photo-toggle').addEventListener('click', togglePhoto);
$('photo-exit').addEventListener('click', togglePhoto);
$('help-toggle').addEventListener('click', () => { if(inForest()){forest.show();return;}clearInput(); $('help-dialog').showModal(); });
$('help-close').addEventListener('click', () => $('help-dialog').close());
$('help-start').addEventListener('click', () => $('help-dialog').close());
$('help-dialog').addEventListener('click', (event) => { if (event.target === $('help-dialog')) { const r = event.target.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) event.target.close(); } });
window.addEventListener('keydown', (event) => {
  if (guide.paused || meetup.blocked || club.blocked || $('help-dialog').open || event.metaKey || event.ctrlKey || event.altKey) return;
  if(!event.repeat&&event.code==='Enter'&&sites.near&&!document.querySelector('dialog[open]')&&!event.target.closest('button,select,a')){
    event.preventDefault();guide.start(sites.near);return;
  }
  if(!state.driving&&!inForest()&&!state.photo&&!races.paused&&event.target.tagName!=='SELECT'&&['ArrowLeft','ArrowRight'].includes(event.code)){
    event.preventDefault();
    if(!event.repeat)selectParticipant((state.participant+(event.code==='ArrowRight'?1:-1)+cars.length)%cars.length);
    return;
  }
  if(event.code==='KeyJ'&&!races.active&&!races.paused&&!state.photo&&(!inForest()||!forest.paused)){
    if(!event.repeat)guide.open();
    event.preventDefault();return;
  }
  if(inForest()){
    if(forest.paused){
      if(event.code==='KeyG'&&!event.repeat)$('trail-panel').close();
      return;
    }
    if(state.photo&&['KeyB','KeyQ','KeyT','KeyF','KeyR','KeyG'].includes(event.code))return;
    if(state.driving&&forest.key(event))return;
    if(event.code==='KeyG'||event.code==='KeyR'){
      if(!event.repeat)(event.code==='KeyG'?forest.show:forest.recover)();
      return;
    }
  }
  if(session?.driver&&event.code==='KeyG'&&!state.photo){
    if(!event.repeat)meetup.open();
    return;
  }
  if (!inForest()&&(races.paused || (!event.repeat && races.key(event)))) return;
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.repeat) return;
  if (event.code === 'KeyB') toggleRing();
  if (event.code === 'KeyM' && state.driving) audio.toggle();
  if (event.code === 'KeyH') toggleTransfer();
  if (event.code === 'KeyE') toggleDriving();
  if (event.code === 'KeyV') toggleAerial();
  if (event.code === 'KeyP') togglePhoto();
  if (event.code === 'Escape' && state.photo) togglePhoto();
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', () => { if(!selectedCar())return; clearInput(); if(inForest())forest.park(); resetMotion(state); restCar(selectedCar()); lastFrame=undefined;soloDisplay.clear(); });
renderer.domElement.addEventListener('pointerdown', () => $('world').focus({ preventScroll: true }));
controls.addEventListener('start', () => { cameraInteracting = true; move=null; if(view==='lineup')freeView(); });
controls.addEventListener('end', () => { cameraInteracting = false; lastCameraInteraction = performance.now(); });

const joystickElement = $('joystick');
function updateJoystick(event) {
  const rect = joystickElement.getBoundingClientRect();
  const maxRadius = rect.width * .32;
  let x = event.clientX - rect.left - rect.width / 2;
  let y = event.clientY - rect.top - rect.height / 2;
  const length = Math.hypot(x,y);
  if (length > maxRadius) { x *= maxRadius / length; y *= maxRadius / length; }
  joystick.x = x / maxRadius;
  joystick.y = y / maxRadius;
  $('joystick-knob').style.transform = `translate(${x}px,${y}px)`;
}
joystickElement.addEventListener('pointerdown', (event) => {
  joystick.pointerId = event.pointerId;
  joystickElement.setPointerCapture(event.pointerId);
  updateJoystick(event);
});
joystickElement.addEventListener('pointermove', (event) => { if (event.pointerId === joystick.pointerId) updateJoystick(event); });
for (const eventName of ['pointerup','pointercancel','lostpointercapture']) joystickElement.addEventListener(eventName, () => { joystick.x = joystick.y = 0; joystick.pointerId = null; $('joystick-knob').style.transform = ''; });
function holdPedal(button,set){
  button.addEventListener('pointerdown',event=>{button.setPointerCapture(event.pointerId);set(true);});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(name,()=>set(false));
}
holdPedal($('touch-brake'),v=>brakePressed=v);
holdPedal($('touch-slide'),v=>slidePressed=v);

function movementInput() {
  return {
    forward: Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown')) - joystick.y,
    right: Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft')) + joystick.x,
  };
}

// Use one pedal policy for free drive, bot duels and validated races.
// Overlapping W and S must brake instead of cancelling to neutral.
function drivingInput(){
  const input=movementInput();
  const both=(keys.has('KeyW')||keys.has('ArrowUp'))&&(keys.has('KeyS')||keys.has('ArrowDown'));
  input.brake=both||keys.has('Space')||brakePressed;
  input.handbrake=keys.has('KeyX')||slidePressed;
  input.nitro=keys.has('ShiftLeft')||keys.has('ShiftRight');
  input.fourHigh=state.fourHigh;
  if(inForest()){
    input.lowRange=state.lowRange;
    input.reel=keys.has('KeyL')||forest.pulling;
  }
  return input;
}

function updateFreeCamera(delta, input) {
  const up = Number(keys.has('Space')) - Number(keys.has('KeyC'));
  if (Math.hypot(input.forward, input.right, up) <= .1) return;
  camera.getWorldDirection(tmpDirection).normalize();
  const right = new THREE.Vector3().crossVectors(tmpDirection,camera.up).normalize();
  tmpDirection.multiplyScalar(input.forward).addScaledVector(right,input.right).addScaledVector(camera.up,up);
  if (tmpDirection.length() > 1) tmpDirection.normalize();
  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 18 : 6;
  const step = tmpDirection.multiplyScalar(speed * delta);
  camera.position.add(step);
  controls.target.add(step);
  freeView();
}

function activeProfile() {
  return profiles[carDescriptions[state.participant].profile];
}

function applySteering(car,angle) {
  if(car.setSteering)car.setSteering(angle);
  else for(const wheel of car.wheels)if(wheel.front)
    wheel.pivot.rotation.y=wheelAngle(angle,activeProfile().base,wheel.pivot.position.x);
}

function restCar(car) {
  applySteering(car,0);
  car.group.rotation.z=0;
  if(car.modelParts)car.modelParts[0].rotation.set(0,0,0);
  for(const light of car.brakeLights)light.emissiveIntensity=state.evening? .56:.15;
}

function toggleTransfer() {
  if(!state.driving || activeProfile().layout!=='2H')return;
  if(Math.abs(state.speed)>.05){notify('Для смены привода остановись');return;}
  if(inForest()){
    if(state.lowRange){state.lowRange=false;state.fourHigh=false;}
    else if(state.fourHigh)state.lowRange=true;
    else state.fourHigh=true;
    if(session)session.requestedRange={lowRange:state.lowRange,fourHigh:state.fourHigh};
    notify(state.lowRange?'4L · пониженная передача':state.fourHigh?'4H · полный привод':'2H · задний привод');
    updateInstruments();
    return;
  }
  state.fourHigh=!state.fourHigh;
  if(session)session.requestedDrive=state.fourHigh;
  notify(state.fourHigh?'4H · полный привод':'2H · задний привод');
  updateInstruments();
}

const speedText=$('speed-value'), gearText=$('gear'), rpmBar=$('rpm-bar');
function updateInstruments(){
  const p=activeProfile();
  const speed=String(Math.round(Math.hypot(state.speed+(state.haul||0),state.lateral)*3.6));
  const gear=state.reversing?(p===profiles.bike?'N':'R'):String(state.gear);
  const layout=state.lowRange?'4L':driveLayout(p,state);
  if(speedText.textContent!==speed)speedText.textContent=speed;
  if(gearText.textContent!==gear)gearText.textContent=gear;
  if($('layout').textContent!==layout)$('layout').textContent=layout;
  rpmBar.style.transform='scaleX('+Math.min(1,state.rpm/p.limit).toFixed(3)+')';
  rpmBar.classList.toggle('redline',state.rpm>p.limit*.86);
}

const nextPosition=new THREE.Vector3();
// Solo driving uses the Three.js transforms for collision tests. Keep the
// interpolated pose strictly inside the render pass, including contact shadows.
import {RenderPose} from './net/render-pose.js';
const soloDisplay=new RenderPose();
function readSolo(car){
  const {position,rotation}=car.group;
  return {x:position.x,z:position.z,yaw:rotation.y,steering:state.steering,
    spins:car.wheels.map(w=>w.spin.rotation.x)};
}
function setSolo(car,s){
  car.group.position.x=s.x;
  car.group.position.z=s.z;
  car.group.rotation.y=s.yaw;
  applySteering(car,s.steering);
  car.wheels.forEach((w,i)=>w.spin.rotation.x=s.spins[i]);
}
function updateDriving(delta, input) {
  const car=selectedCar(), p=activeProfile();
  const rear=car.wheels.find(w=>!w.front);
  const offset=rear.pivot.position.z+p.front*p.base;
  state.elapsed+=delta;
  while(state.elapsed>=stepTime){
    state.elapsed-=stepTime;
    soloDisplay.capture(readSolo(car));
    if(inForest()){
      forest.step(input);
      applySteering(car,state.steering);
      soloDisplay.commit(readSolo(car));
      continue;
    }
    if(guide.key&&!races.active)guide.move(drivenPose(),stepTime);
    // Limit only the accelerator in the introductory bay. Braking and
    // reverse remain manual, with the same footprint and two-second hold.
    const learner=guide.key==='parking'&&state.driving;
    const demand=learner?Math.max(.0,Math.min(.48,(1.98-Math.abs(state.speed))*1.12)):1;
    const command=learner?{...input,forward:Math.max(-demand,Math.min(demand,input.forward))}:input;
    stepMotion(state,p,races.steer(command,car.group.position,car.group.rotation.y,stepTime));
    applySteering(car,state.steering);
    if(!state.speed && !state.lateral && !state.yawRate){soloDisplay.clear();continue;}
    const yaw=car.group.rotation.y;
    const turn=state.yawRate*stepTime;
    const mid=yaw+turn*.5;
    // The integrator follows the centre of mass. Move the model origin by
    // accounting for its longitudinal offset from that point.
    const lateral=state.lateral-offset*state.yawRate;
    nextPosition.copy(car.group.position);
    nextPosition.x+=(Math.sin(mid)*state.speed+Math.cos(mid)*lateral)*stepTime;
    nextPosition.z+=(Math.cos(mid)*state.speed-Math.sin(mid)*lateral)*stepTime;
    if(carCollidesAt(nextPosition,yaw+turn,car.group.position)){
      races.collision();
      sceneryImpact(Math.hypot(state.speed,state.lateral));
      resetMotion(state);
      soloDisplay.clear();
      applySteering(car,0);
      break;
    }
    const finished=races.moved(car.group.position,nextPosition);
    car.group.position.copy(nextPosition);
    car.group.rotation.y=yaw+turn;
    if(finished){soloDisplay.clear();break;}
    for(const w of car.wheels) {
      const along=state.speed-w.pivot.position.x*state.yawRate;
      const across=lateral+w.pivot.position.z*state.yawRate;
      const angle=w.front?w.pivot.rotation.y:0;
      const spin=w.front?state.frontSpin:state.rearSpin;
      w.spin.rotation.x+=(along*Math.cos(angle)+across*Math.sin(angle))*(1+spin)*stepTime/(w.radius||car.wheelRadius);
    }
    soloDisplay.commit(readSolo(car));
  }
  const damp=THREE.MathUtils.damp;
  // Forest suspension runs after pose interpolation, at render time.
  if(car.motorcycle){
    car.group.rotation.z=damp(car.group.rotation.z,-Math.atan(state.ay/9.81)*.72,8,delta);
  } else if(!inForest()){
    // Animate the sprung body only. Steering pivots and tyre contact stay level.
    const shell=car.modelParts[0].rotation;
    shell.x=damp(shell.x,-state.ax*p.height*.007,8,delta);
    shell.z=damp(shell.z,state.ay*p.height*.012,7,delta);
  }
  for(const lamp of car.brakeLights)lamp.emissiveIntensity=state.brake>.07||state.handbrake>.15?2:state.evening? .56:.15;
  updateInstruments();
}

const chaseOffset=new THREE.Vector3(),chaseOrbit=new THREE.Spherical();
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const effects=roadEffects(scene,camera,cars,audio,reducedMotion);
function sceneryImpact(speed){
  const {position,rotation}=selectedCar().group;
  const length=carDescriptions[state.participant].length*(state.reversing?-.47:.47);
  effects.impact(position.x+length*Math.sin(rotation.y),position.z+length*Math.cos(rotation.y),speed,true,rotation.y);
}
function chaseCamera(delta) {
  const car=selectedCar().group, yaw=car.rotation.y;
  const speed=Math.abs(state.speed);
  const automatic=!cameraInteracting && performance.now()-lastCameraInteraction>2200;
  const motion=reducedMotion.matches?0:1;
  const pace=THREE.MathUtils.smoothstep(speed,1,25)*motion;
  const thrust=THREE.MathUtils.clamp(state.ax/7,-1,1)*motion;
  const damp=THREE.MathUtils.damp;
  const learning=guide.key==='parking',parking=session?.launch==='reverse';
  // Dampen the relative framing, not the car's world-space displacement.
  const scouting=inForest()&&forest.scouting&&!state.photo;
  if(wasHigh&&!scouting&&inForest()&&!state.photo)lowerCamera=1.5;
  wasHigh=scouting;
  if(!inForest()||cameraInteracting||scouting||state.photo)lowerCamera=0;
  else if(automatic)lowerCamera=Math.max(0,lowerCamera-delta);
  const lead=learning?1.3:parking?-1.8:state.reversing?0:scouting?1.48:pace*1.5-.75*state.speed/(14+speed*1.4);
  chaseLead=damp(chaseLead,lead,9,delta);
  const offset=chaseOffset.copy(camera.position).sub(controls.target);
  controls.target.set(car.position.x+Math.sin(yaw)*chaseLead,
    car.position.y+(inForest()?1.17:.86)+.25*pace,car.position.z+Math.cos(yaw)*chaseLead);
  if(automatic && (learning || parking || speed>.15 || state.reversing || scouting || lowerCamera>0)){
    const orbit=chaseOrbit.setFromVector3(offset);
    const drift=Math.atan2(state.lateral,Math.max(4,speed));
    const diff=yaw+Math.PI+drift*(.38+.43*THREE.MathUtils.smoothstep(Math.abs(drift),.08,.38))-orbit.theta;
    orbit.theta+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-5.4*delta));
    const distance=(scouting?6.95:inForest()?6.12:6.55)+(camera.aspect<.75?1.12:0)+.6*pace+.35*thrust+(state.reversing?1:0);
    const height=learning?7.4:parking?9:inForest()?(scouting?4.7:2.14)+Math.max(-.1,selectedCar().modelParts[0].rotation.x)*5:2.58-1.1*pace-.3*thrust+(state.reversing?1.05:0);
    orbit.radius=damp(orbit.radius,Math.hypot(distance,height),4,delta);
    orbit.phi=damp(orbit.phi,Math.atan2(distance,height),4,delta);
    offset.setFromSpherical(orbit);
  }
  camera.position.copy(controls.target).add(offset);
  const fov=damp(camera.fov,(camera.aspect<.75?59:53)+pace*16+thrust*2.7+motion*races.boost*8,5,delta);
  if(Math.abs(fov-camera.fov)>.0001){
    camera.fov=fov;
    camera.updateProjectionMatrix();
  }
}


function updateCamera(delta) {
  if(move){
    const t=THREE.MathUtils.smoothstep((performance.now()-move.start)/650,0,1);
    camera.position.lerpVectors(move.prior,move.end,t);
    camera.position.y+=Math.sin(t*Math.PI)*Math.min(3,move.prior.distanceTo(move.end)*.19);
    controls.target.lerpVectors(move.focus,move.target,t);
    camera.fov=THREE.MathUtils.lerp(move.oldFov,move.fov,t);
    camera.setViewOffset(innerWidth,innerHeight,innerWidth*THREE.MathUtils.lerp(move.shift,move.offset,t),innerHeight*THREE.MathUtils.lerp(move.shiftY,move.offsetY,t),innerWidth,innerHeight);
    if(t===1)move=null;
  }
  if(state.driving&&overhead){
    controls.target.copy(selectedCar().group.position);
    camera.position.copy(controls.target);camera.position.y+=55;camera.position.z+=16;
  }else if(state.driving)chaseCamera(delta);
  controls.update();
  if(camera.position.y<.45){
    controls.target.y+=.45-camera.position.y;
    camera.position.y=.45;
  }
  if(inForest()){
    const x=camera.position.x,z=camera.position.z;
    camera.position.y=Math.max(camera.position.y,forest.ground.sample(x,z).y+.78);
    if(state.driving){
      // Push the chase camera in front of trunks when crossing a stand.
      const target=controls.target,dx=x-target.x,dz=z-target.z,ll=dx*dx+dz*dz;
      let fraction=1;
      if(ll>.3)for(let i=Math.floor((Math.min(x,target.x)-1)/32);i<=Math.floor((Math.max(x,target.x)+1)/32);i++)
        for(let j=Math.floor((Math.min(z,target.z)-1)/32);j<=Math.floor((Math.max(z,target.z)+1)/32);j++)
          for(const tree of forest.ground.obstacles(i,j)){
            if(tree.rock)continue;
            const tx=tree.x-target.x,tz=tree.z-target.z,t=(tx*dx+tz*dz)/ll;
            if(t>.2&&t<=1.05&&(tx-dx*t)**2+(tz-dz*t)**2<.42)fraction=Math.min(fraction,Math.max(.32,t-.12));
          }
      if(fraction<1)camera.position.lerp(target,1-fraction);
    }
    camera.lookAt(controls.target);
  }else if(currentLocation!==coast)scene.fog.far=402+337*THREE.MathUtils.smoothstep(-camera.position.x,150,260);
  sky.position.copy(camera.position);
  const px=2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))/innerHeight;
  for(const car of cars){
    if(!car?.group.visible)continue;
    const dist=camera.position.distanceTo(car.group.position);
    const w=Math.min(2.28,dist*px*98);
    const lineup=view==='lineup'&&dist<Math.max(34,17/(px*innerWidth/2));
    car.label.layers.set(2);
    car.label.visible=!races.active&&!state.photo&&view!=='detail'&&(lineup||dist<34)&&(!state.driving||car!==selectedCar());
    car.label.scale.set(w,w*.28125,1);
  }
}

const minimapContext = $('minimap').getContext('2d');
let minimapVisible=true;
new ResizeObserver(([entry])=>{minimapVisible=entry.contentRect.width>0&&entry.contentRect.height>0}).observe(minimapContext.canvas);
const ringButton=$('district-map');
function toggleRing(){
  if(!state.driving||currentLocation===coast||inForest()||races.active)return;
  showRing=!showRing;
  drawMinimap();
  $('world').focus({preventScroll:true});
}
ringButton.onclick=toggleRing;
function drawMinimap(dt=0) {
  const ctx = minimapContext;
  const unavailable=inForest()||currentLocation===coast||races.active;
  if(ringButton.hidden!==unavailable)ringButton.hidden=unavailable;
  if(unavailable)showRing=false;
  if(ringButton.getAttribute('aria-pressed')!==String(showRing)){
    ringButton.setAttribute('aria-pressed',String(showRing));
    ringButton.firstElementChild.textContent=showRing?'К машине':'Три кольца';
  }
  document.body.classList.toggle('ring-map',showRing&&!ringButton.hidden);
  if(inForest()){
    if(ctx.canvas.width!==300){ctx.canvas.width=300;ctx.canvas.height=200;}
    cityView.reset();forest.drawMap(ctx,dt);return;
  }
  const mapTitle=guide.mapTitle||currentLocation.mapTitle;
  if($('map-title').textContent!==mapTitle)$('map-title').textContent=mapTitle;
  const atCampus = currentLocation.id !== 'coast';
  const local=atCampus&&view!=='aerial'&&!showRing;
  const car=selectedCar().group;
  if(!local||!state.driving||!dt)cityView.reset();
  const center=local?cityView.follow({x:car.position.x,z:car.position.z,yaw:car.rotation.y},state.speed,dt):null;
  const scale = local ? center.scale : atCampus ? benois.map.scale : 3.65;
  const density=showRing?3:1;
  if(ctx.canvas.width!==300*density){
    ctx.canvas.width=300*density;
    ctx.canvas.height=200*density;
  }
  ctx.setTransform(density,0,0,density,0,0);
  const mapX = (x) => (local?150:148) + (x - (local ? center.x : atCampus ? benois.map.centerX : 0)) * scale;
  const mapY = (z) => 100 + (z - (local ? center.z : atCampus ? benois.map.centerZ : 0)) * scale;
  ctx.clearRect(0,0,300,200);
  ctx.fillStyle = '#e7ebd9';
  ctx.fillRect(0,0,300,200);
  if (atCampus) {
    if(local)drawCity(ctx,center,scale);
    else drawBenoisMap(ctx,mapX,mapY,scale,benois,!showRing);
    if(showRing){
      ctx.save();
      ctx.lineJoin=ctx.lineCap='round';
      for(const [path,color] of [[districtLoop,'#ffd663'],[newLoops[1],'#69cee1'],[newLoops[0],'#ec8a52']]){
        ctx.beginPath();
        for(const [x,z] of path)ctx.lineTo(mapX(x),mapY(z));
        ctx.strokeStyle='#172c31';ctx.lineWidth=3.15;ctx.stroke();
        ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.stroke();
      }
      ctx.font='bold 8px Arial';ctx.textAlign='left';
      for(const [name,x,z,dx,dz] of [
        ['Феодосийская',160,-485,-27,-10],['Бенуа',0,0,-25,-7],['Феррум',145,-50,-12,-7],
        ['Набережная',-215,-243,-28,11],['Полюстровский',448,-345,7,0],
        ['Сад «Нева»',260,447,-41,10],['Апрельская',675,320,0,13],['Металлистов',993,47,5,-4]
      ]){
        ctx.fillStyle='#192e36';ctx.beginPath();ctx.arc(mapX(x),mapY(z),3.7,0,TAU);ctx.fill();
        ctx.lineWidth=2;ctx.strokeStyle='#e7ebd9';ctx.strokeText(name,mapX(x)+dx,mapY(z)+dz);
        ctx.fillText(name,mapX(x)+dx,mapY(z)+dz);
      }
      ctx.restore();
    }
    if(local){
      ctx.fillStyle='#414b5c';
      for(const q of benois.traffic.cars){
        const x=mapX(q.x),z=mapY(q.z);
        if(x< -6||x>306||z< -6||z>206)continue;
        const size=Math.max(1.05,scale);
        ctx.save();ctx.translate(x,z);ctx.rotate(-q.yaw);ctx.fillRect(-.9*size,-1.96*size,1.8*size,3.92*size);ctx.restore();
      }
    }
  }
  else {
  ctx.fillStyle = '#b6cfbf';
  ctx.fillRect(mapX(28),0,100,200);
  ctx.strokeStyle = '#c7cebb';
  ctx.lineWidth = 18;
  ctx.lineJoin = 'round';
  ctx.strokeRect(mapX(-21),mapY(-21),42 * scale,42 * scale);
  ctx.fillStyle = '#d3d8c6';
  ctx.fillRect(mapX(-15.5),mapY(-11),31 * scale,22 * scale);
  ctx.fillRect(mapX(5),mapY(-21),6 * scale,21 * scale);
  ctx.fillStyle = '#a3b58f';
  ctx.fillRect(mapX(-11.5),mapY(-15),11 * scale,6 * scale);
  ctx.strokeStyle = '#f4f5e9';
  ctx.lineWidth = 1;
  for (let i = -3; i <= 4; i++) {
    ctx.beginPath(); ctx.moveTo(mapX(i * 3.3 - 2.45),mapY(-2.8)); ctx.lineTo(mapX(i * 3.3 - 2.45),mapY(2.7)); ctx.stroke();
  }
  }
  const reach=local?Math.ceil(215/scale):125;
  races.map(ctx,mapX,mapY,reach);
  guide.map(ctx,mapX,mapY,showRing,reach);
  dailyDrive.draw(ctx,mapX,mapY);
  for(let n=1;n<=cars.length;n++){
    const i=(state.participant+n)%cars.length;
    if(i===races.foe||!cars[i].group.visible||showRing&&i!==state.participant)continue;
    const car = cars[i].group;
    ctx.save();
    ctx.translate(mapX(car.position.x),mapY(car.position.z));
    ctx.rotate(-car.rotation.y);
    ctx.fillStyle = carDescriptions[i].color;
    ctx.strokeStyle = i === state.participant ? '#416b47' : '#fffef0';
    ctx.lineWidth = 1.4;
    if (i===state.participant){
      ctx.beginPath();ctx.arc(0,0,10,0,TAU);ctx.fillStyle='#203827';ctx.fill();
      ctx.fillStyle='#e3fa94';ctx.beginPath();ctx.moveTo(0,7);ctx.lineTo(-5,-5);ctx.lineTo(5,-5);ctx.closePath();ctx.fill();
      ctx.restore();continue;
    }
    ctx.beginPath(); ctx.roundRect(-2,-4,4,8,1); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if(peers.length)radar(ctx,peers,mapX,mapY,meetup.target);
}

function updateProximity() {
  const text = state.driving
    ? Math.abs(state.speed) > .8 ? 'Для обзора остановись' : 'К обзору · E'
    : 'Выбранной машиной можно управлять · E';
  if (text !== lastProximityText) {
    $('proximity-hint').textContent = text;
    $('enter-car').disabled = false;
    lastProximityText = text;
  }
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  if(view!=='free')resetCamera(view);
  dirtyScene=true;
});
renderer.domElement.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  $('error-message').textContent = 'Браузер приостановил 3D-графику. Обнови страницу, чтобы вернуться на парковку.';
  $('error').hidden = false;
});

let frame = 0;
const oldShadow=new THREE.Vector3(Infinity,0,0);
const shadowCenter = new THREE.Vector3(), shadowOffset = new THREE.Vector3();
const shadowRight = new THREE.Vector3(), shadowUp = new THREE.Vector3(), shadowBack = new THREE.Vector3();
function updateSunShadow(target) {
  shadowOffset.set(state.evening ? -40 : -26,state.evening ? 14 : 38,-26);
  shadowBack.copy(shadowOffset).normalize();
  shadowRight.crossVectors(THREE.Object3D.DEFAULT_UP,shadowBack).normalize();
  shadowUp.crossVectors(shadowBack,shadowRight);
  const texel=(sunlight.shadow.camera.right-sunlight.shadow.camera.left)/sunlight.shadow.mapSize.x;
  // Keep the following shadow camera on its texel grid: static facades and
  // asphalt must not shimmer when the vehicle moves between shadow samples.
  shadowCenter.set(0,0,0);
  for(const axis of [shadowRight,shadowUp,shadowBack])shadowCenter.addScaledVector(axis,Math.round(target.dot(axis)/texel)*texel);
  if(!oldShadow.equals(shadowCenter)){
    oldShadow.copy(shadowCenter);
    dirtyScene=true;
  }
  sunlight.target.position.copy(shadowCenter);
  sunlight.position.copy(shadowCenter).add(shadowOffset);
}
import {meter} from './perf.js?v=room3';
const measure=meter(renderer,()=>{
  const {position,rotation}=selectedCar().group;
  return {x:position.x,z:position.z,yaw:rotation.y,speed:state.speed,gap:position.distanceTo(controls.target)};
});
const lastPose=new THREE.Matrix4();
function animate(frameTime=performance.now()) {
  requestAnimationFrame(animate);
  const delta=Math.min(.045,Math.max(0,(frameTime-(lastFrame??frameTime))/1000));
  lastFrame=frameTime;
  time+=delta;
  if(session)moveOnline(delta,frameTime);
  else if (!guide.paused && !club.blocked && !$('help-dialog').open && (inForest()?!forest.paused:races.tick(delta,frameTime))) {
    if (state.driving) {updateDriving(delta,drivingInput());if(!inForest())races.update(delta);}
    else updateFreeCamera(delta,movementInput());
  }
  if(!session&&state.driving&&!races.timed){
    const car=selectedCar(),physical=readSolo(car);
    try{
      setSolo(car,soloDisplay.sample(physical,state.elapsed/stepTime));
      updateContact(state.participant);
      renderFrame(delta,frameTime);
    }finally{setSolo(car,physical);}
  }else renderFrame(delta,frameTime);
}
const unshaken=new THREE.Quaternion();
let refreshWetShadow=false;
function renderFrame(delta,frameTime){
  if(inForest()&&forest.frame(forest.paused||guide.paused?0:delta,camera,keys.has('KeyL')))dirtyScene=true;
  if(guide.key&&!inForest()&&!races.active)guide.ride(frameTime,drivenPose(),
    guide.convoy?{waiting:!session?.ready,members:session?.convoy,others:peers}:undefined);
  const motor=studio.update(frameTime,selectedCar(),carDescriptions[state.participant],state,activeProfile(),Number(state.evening),
    !state.driving&&!inForest()&&!state.photo&&!guide.paused);
  audio.update(motor,activeProfile(),guide.paused||club.blocked||$('help-dialog').open||(inForest()?forest.paused:races.paused),inForest()?forest.audio:null);
  updateCamera(delta);
  const explore=(state.driving||view==='aerial')&&!state.photo&&!guide.key&&!guide.busy&&!races.active&&!club.blocked&&!meetup.blocked;
  const zone=explore&&currentLocation!==coast&&currentLocation.id!=='north'?(inForest()?'shapki':'city'):null;
  sites.update(zone,selectedCar().group.position,state.speed,camera,forest?.ground,state.driving);
  const kick=effects.update(delta,state,peers,currentLocation.id);
  if (!state.driving) freePosition.set(controls.target.x,0,controls.target.z);
  const lightTarget = state.driving ? selectedCar().group.position : freePosition;
  updateSunShadow(lightTarget);
  for (let i = 0; i < waterLines.length; i++) waterLines[i].material.opacity = .18 + Math.sin(time * .7 + i) * .09;
  const hudTick=frame++ % 5===0;
  if(hudTick){updateProximity();updateRideMenu(frameTime)}
  const controlsChanged=!lastPose.equals(camera.matrixWorld);
  lastPose.copy(camera.matrixWorld);
  if(!inForest()&&currentLocation!==coast){
    const focus=state.driving?selectedCar().group.position:controls.target;
    if(benois.traffic.update({x:focus.x,z:focus.z,yaw:selectedCar().group.rotation.y,model:state.participant},
       !session&&(guide.paused||club.blocked||$('help-dialog').open)?0:delta,session,state.driving&&!races.active,state.evening))dirtyScene=true;
    if(benois.stream.update(focus,selectedCar().group.rotation.y,state.speed,frameTime,races.active?time:benois.traffic.time))dirtyScene=true;
    lightSwitch.follow();
    treeLOD(camera,state.evening,shadowCenter);
  }
  if(state.driving&&!state.photo&&minimapVisible&&(!showRing||hudTick))drawMinimap(delta);
  if(carLOD(camera,inForest()||state.driving||view==='detail'?state.participant:-1,races.foe))dirtyScene=true;
  for(const i of [1,7])cars[i]?.updateDetails(camera,state.participant===i&&(state.driving||inForest()));
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=inForest()?
    dirtyScene||Math.abs(state.speed)>.01||Math.abs(state.haul)>.01||
      cameraInteracting||controlsChanged||Math.abs(state.steering)>.01:
    dirtyScene||Math.abs(state.speed)>.01||Math.abs(state.steering)>.01||races.active||cameraInteracting||!!move||controlsChanged;
  if(!kick&&!inForest()&&currentLocation!==coast&&!session)parkedInFog.apply(cars,state.participant,races.foe,camera,scene.fog.far);
  const extra=inForest()?forest.reflect(renderer,scene,camera):reflect(currentLocation!==coast,refreshWetShadow||dirtyScene||state.driving&&Math.abs(state.speed)>.01,frameTime,state.driving&&!state.photo&&Math.abs(state.speed)>.8);
  // The planar mirror borrows the previous shadow texture. The main pass
  // below replaces it. Refresh the mirror once after the last change, even
  // if the camera and traffic have stopped, then resume reusing the result.
  refreshWetShadow=!inForest()&&!!extra&&renderer.shadowMap.needsUpdate;
  dirtyScene=false;
  if(kick){
    unshaken.copy(camera.quaternion);
    camera.rotateX(kick*.032*Math.sin(time*94));
    camera.rotateZ(kick*.019*Math.cos(time*63));
  }
  if(studio.shaking)studio.render(selectedCar(),frameTime,renderer,scene,camera);
  else renderer.render(scene,camera);
  parkedInFog.restore();
  if(kick)camera.quaternion.copy(unshaken);
  const mode=state.driving&&Math.abs(state.speed)>.3?'motion':view;
  measure(frameTime,session?mode+' online ×'+(1+peers.length):mode,extra);
}

// Races temporarily stage two garage vehicles on the Benois campus. Restore
// every parked pose, location and light setting when the event ends.
function drivenPose(){
  const {position,rotation}=selectedCar().group;
  return {x:position.x,z:position.z,yaw:rotation.y,speed:state.speed,lateral:state.lateral};
}
async function backToGarage(){
  await selectLocation('benois',false);
  return currentLocation===benois&&!state.driving;
}
async function guidedLaunch(t){
  if(t.convoy&&club.enabled&&!club.id){
    guide.close();club.signIn(()=>guide.open(t.key,'pair'));return true;
  }
  if(t.place){
    await selectLocation(t.place,true,t.stop,t);
    if(currentLocation.id!==t.place)return false;
    guide.begin(t,t.tour!=null?{path:forest.guidedPath(t.tour).slice(0,t.vertices)}:{});
  }else{
    if(!await backToGarage())return false;
    selectParticipant(t.model);
    if(t.race){
      if(!races.practice(t.race))return false;
      guide.begin(t);
    }else{
      // The guide uses the same handling and obstacles in an isolated
      // practice drive. A local parking marker never creates a club award.
      toggleDriving(undefined,true);
      setEvening(false);
      const car=selectedCar(),settings={};
      if(t.key==='parking')settings.bay=parkingBay(drivenPose());
      if(t.key==='garage'){
        const road=(await import('./city/flow.js')).garageRoute();
        settings.path=road.points.map(q=>[q.x,q.z]);
        benois.traffic.reset();
      }else if(t.key==='metal'||t.key==='brick'){
        const road=t.key==='metal'?(await import('./city/flow.js')).routes[1]:null;
        const p=road?road.at(0,-1.3):speedStart;
        car.group.position.set(p.x,.105,p.z);car.group.rotation.y=p.yaw;
        if(road)settings.path=road.points.map(q=>[q.x,q.z]);
        benois.traffic.reset();
        updateContact(t.model);resetCamera('drive');
      }
      guide.begin(t,settings);
      if(t.convoy)startSession('garage');
      if(settings.bay)resetCamera('drive');
    }
  }
  $('toast').classList.remove('visible');clearInput();lastFrame=undefined;
  return true;
}
const sites=missionSites(scene,benois),studio=showroom(audio,reducedMotion);
$('nearby').onclick=()=>{if(sites.near&&!guide.paused)guide.start(sites.near)};
const guide=journey({sites,state,club,online,clearInput,marker:dailyDrive,launch:guidedLaunch,
  garage:backToGarage,daily:()=>races.daily(),duels:()=>races.menu(),leaveConvoy:()=>session?.leaveConvoy(),
  free(){
    guide.stop();
    if(!state.driving)toggleDriving();
    return true;
  }
});
let parked;
const races=createRaces({
  guide,
  scene,camera,cars,state,clearInput,contact:updateContact,club,selectParticipant,
  startDriveTask(key){
    if(key==='rescue'){selectLocation('shapki',true,'peat');return;}
    if(currentLocation!==benois)selectLocation('benois',false);
    if(key==='brick')selectParticipant(carDescriptions.findIndex(car=>car.profile==='jimny'));
    toggleDriving(key);
  },
  trialTrack(){return track??=createTrack(benois);},
  trialInput:drivingInput,
  renderPeers(others,dt,names,own){
    peers=others;
    remotes?.(peers,dt,state.evening,names,state.photo,null,own,true);
  },
  renderTrial(own,dt,impact){
    if(impact)sceneryImpact(impact);
    for(const k of selfFields)state[k]=own[k];
    state.reversing=own.reversing;
    state.fourHigh=own.fourHigh;
    pose(selectedCar(),own,dt,state.evening);
    updateContact(state.participant);
    updateInstruments();
  },
  enter(){
    stageCar('drive');
    parked={location:currentLocation.id,evening:state.evening,fourHigh:state.fourHigh,
      cars:cars.map(({group,wheels})=>({position:group.position.clone(),yaw:group.rotation.y,
        spin:wheels.map(w=>w.spin.rotation.x)}))};
    selectLocation('benois',false);
    stageCar('drive');
    setEvening(true);
    state.driving=true;
    updateMode();
    scene.environmentIntensity=.61;
    renderer.toneMappingExposure=.89;
    sunlight.intensity=1.75;
    skyLight.intensity=.72;
  },
  place(p){
    clearInput();
    resetMotion(state);
    const car=selectedCar();
    restCar(car);
    car.group.position.set(p.x,.105,p.z);
    car.group.rotation.y=p.yaw;
    updateContact(state.participant);
    resetCamera('drive');
    updateInstruments();
    dirtyScene=true;
  },
  leave(){
    clearInput();
    state.driving=false;
    selectLocation(parked.location,false);
    stageCar('drive');
    for(const [i,saved] of parked.cars.entries()){
      const car=cars[i];
      car.group.visible=true;
      car.group.position.copy(saved.position);
      car.group.rotation.y=saved.yaw;
      car.wheels.forEach((w,j)=>w.spin.rotation.x=saved.spin[j]);
      updateContact(i);
    }
    state.fourHigh=parked.fourHigh;
    setEvening(parked.evening);
    parked=null;
    updateGarage();
    resetCamera('detail');
  }
});

async function start() {
  const requestedCar=entry.get('car');
  const model=carDescriptions.findIndex(car=>car.profile===requestedCar);
  if(!directForest&&model>=0)state.participant=model;
  updateGarage();
  const place=firstPlace;
  await selectLocation(Object.hasOwn(locations,place)||isWoods(place)?place:'benois', false);
  await club.init(updateMode);
  clubReady=true;
  joinForest();
  if(inForest()&&forest.id==='shapki'&&forest.track.stop===7&&entry.get('guide')==='rescue')guide.begin(trip.rescue);
  renderer.compile(scene,camera);
  // The garage looks back from the road. Queue its largest static blocks
  // with the initial frame, before a quick press of E turns the camera.
  // Normal clip planes still apply. Restore CPU culling after this draw.
  const entrance=currentLocation===benois?benois.entryMeshes??[]:[];
  for(const block of entrance)block.frustumCulled=false;
  try{
    animate();
  }finally{
    for(const block of entrance)block.frustumCulled=true;
  }
  $('loading').classList.add('done');
  const requested=entry.get('guide');
  if(!guide.key&&(requested==='start'||Object.hasOwn(trip,requested))){
    const open=()=>guide.open(requested==='start'?undefined:requested,
      requested==='garage'&&entry.get('convoy')==='1'?'pair':undefined);
    if(!club.blocked)open();
    else $('club-panel').addEventListener('close',open,{once:true});
  }
  setTimeout(() => { $('loading').hidden = true; },600);
}

start().catch((error) => {
  console.error('World could not start',error);
  $('loading').hidden = true;
  $('error-message').textContent = 'Не получилось загрузить мир. Обнови страницу и попробуй ещё раз.';
  $('error').hidden = false;
});
