import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildMap, MAP_NAME } from './map.js';
import { World, Player, PLAYER } from './physics.js';

// ---------- Rendu ----------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const SKY = 0xaecbe6;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 90, 260);

const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 400);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xe3eefa, 0x8c7b5e, 1.5));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
sun.position.set(40, 70, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 220 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun);

const map = buildMap();

// Variation légère de teinte par objet, stable d'une partie à l'autre
function shade(color, seed) {
  const c = new THREE.Color(color);
  const h = Math.sin(seed * 12.9898) * 43758.5453;
  const k = 0.95 + (h - Math.floor(h)) * 0.1;
  return c.multiplyScalar(k);
}
function paint(geo, color) {
  geo.deleteAttribute('uv');
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = color.r; a[i * 3 + 1] = color.g; a[i * 3 + 2] = color.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

const solidGeos = [];
for (const b of map.boxes) {
  if (!b.render) continue;
  const g = new THREE.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0);
  g.translate((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
  solidGeos.push(paint(g, shade(b.color, b.x0 * 3.1 + b.z0 * 1.7 + b.y0)));
}
for (const c of map.cyls) {
  const g = new THREE.CylinderGeometry(c.r, c.r, c.len, c.seg);
  if (c.axis === 'z') g.rotateX(Math.PI / 2);
  if (c.axis === 'x') g.rotateZ(Math.PI / 2);
  g.translate(c.x, c.y, c.z);
  solidGeos.push(paint(g, shade(c.color, c.x + c.z)));
}
for (const c of map.cones) {
  const g = new THREE.ConeGeometry(c.r, c.h, c.seg);
  g.translate(c.x, c.y + c.h / 2, c.z);
  solidGeos.push(paint(g, shade(c.color, c.x * 2 + c.z)));
}
const world3d = new THREE.Mesh(mergeGeometries(solidGeos), new THREE.MeshLambertMaterial({ vertexColors: true }));
world3d.castShadow = true;
world3d.receiveShadow = true;
scene.add(world3d);
solidGeos.forEach((g) => g.dispose());

const decalGeos = map.decals.map((d) => {
  const g = new THREE.PlaneGeometry(d.x1 - d.x0, d.z1 - d.z0);
  g.rotateX(-Math.PI / 2);
  g.translate((d.x0 + d.x1) / 2, 0.01 + d.layer * 0.01, (d.z0 + d.z1) / 2);
  return paint(g, new THREE.Color(d.color));
});
const decals = new THREE.Mesh(mergeGeometries(decalGeos), new THREE.MeshLambertMaterial({
  vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
}));
decals.receiveShadow = true;
scene.add(decals);

// Repère du joueur, visible seulement en vue du dessus
const marker = new THREE.Mesh(new THREE.ConeGeometry(1.2, 3, 3), new THREE.MeshBasicMaterial({ color: 0xff2d55 }));
marker.rotation.x = -Math.PI / 2;
const markerRoot = new THREE.Group();
markerRoot.add(marker);
markerRoot.visible = false;
scene.add(markerRoot);

// ---------- Joueur ----------
const world = new World(map.boxes);
const spawnsA = map.spawns.filter((s) => s.team === 'A');
const spawnsB = map.spawns.filter((s) => s.team === 'B');
const allSpawns = [...spawnsA, ...spawnsB];
let spawnIndex = 0;
const player = new Player(world, 0, 0, 0);
let yaw = 0, pitch = 0, eye = PLAYER.height - 0.12;
function respawn(i) {
  const s = allSpawns[i % allSpawns.length];
  player.teleport(s.x, 0.05, s.z);
  yaw = s.yaw;
  pitch = 0;
}
respawn(0);

// ---------- Entrées ----------
const keys = new Set();
const overlay = document.getElementById('overlay');
const hudInfo = document.getElementById('info');
const hudMode = document.getElementById('mode');
document.getElementById('mapName').textContent = MAP_NAME;
let topView = false;

function locked() { return document.pointerLockElement === canvas; }
overlay.addEventListener('click', () => canvas.requestPointerLock());
canvas.addEventListener('click', () => { if (!locked()) canvas.requestPointerLock(); });
document.addEventListener('pointerlockchange', () => {
  overlay.hidden = locked();
  if (!locked()) keys.clear();
});
document.addEventListener('mousemove', (e) => {
  if (!locked() || topView) return;
  yaw -= e.movementX * 0.0022;
  pitch = Math.max(-1.55, Math.min(1.55, pitch - e.movementY * 0.0022));
});
window.addEventListener('keydown', (e) => {
  if (!locked()) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyN') { player.fly = !player.fly; player.v.y = 0; }
  if (e.code === 'KeyM') topView = !topView;
  if (e.code === 'KeyR') respawn(++spawnIndex);
  updateMode();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function updateMode() {
  const modes = [];
  if (player.fly) modes.push('Vol libre');
  if (topView) modes.push('Vue du dessus');
  hudMode.textContent = modes.join(' · ');
  hudMode.hidden = modes.length === 0;
}

// ---------- Boucle ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
let fpsTime = 0, fpsFrames = 0, fps = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const k = (c) => keys.has(c);
  player.update(dt, {
    fwd: (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0),
    right: (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0),
    yaw, pitch,
    jump: k('Space'), up: k('Space'),
    sprint: k('ShiftLeft') || k('ShiftRight'),
    crouch: k('KeyC') || k('ControlLeft'), down: k('KeyC') || k('ControlLeft'),
  });

  eye += (player.h - 0.12 - eye) * Math.min(1, dt * 14);
  if (topView) {
    camera.position.set(0, 125, 0.01);
    camera.rotation.set(-Math.PI / 2, 0, 0);
    markerRoot.visible = true;
    markerRoot.position.set(player.p.x, player.p.y + 3, player.p.z);
    markerRoot.rotation.y = yaw;
  } else {
    camera.position.set(player.p.x, player.p.y + (player.fly ? 0 : eye), player.p.z);
    camera.rotation.set(pitch, yaw, 0);
    markerRoot.visible = false;
  }
  renderer.render(scene, camera);

  fpsFrames++;
  fpsTime += dt;
  if (fpsTime > 0.5) {
    fps = Math.round(fpsFrames / fpsTime);
    fpsFrames = 0;
    fpsTime = 0;
    hudInfo.textContent = `${fps} i/s · x ${player.p.x.toFixed(1)} · z ${player.p.z.toFixed(1)} · alt ${player.p.y.toFixed(1)}`;
  }
});

window.__fps = { player, respawn, setView: (v) => { topView = v; updateMode(); }, look: (y, p) => { yaw = y; pitch = p; } };
