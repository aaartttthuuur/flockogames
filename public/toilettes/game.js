import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ============================================================
   Toilettes Flocko : fais caca, ton pote le mange, caresse-le.
   Le perso est un mesh statique : toute l'animation (pencher,
   mâcher, câlins, ventre qui gonfle) est faite dans un shader.
   ============================================================ */

const FRONT = 1;            // axe avant du modèle : +Z (1) ou -Z (-1)
const SAVE_KEY = 'flocko-toilettes-v1';
const BOWL = new THREE.Vector3(0, 0.2, 0.08);   // centre de l'eau
const CAPACITY = 6;

/* ---------------- état et sauvegarde ---------------- */
const UPS = [
  { id: 'fiber', icon: '🥦', name: 'Régime fibres', desc: '+2 pièces par caca', base: 15, mult: 1.6, max: 60 },
  { id: 'fork', icon: '🍴', name: 'Grosse faim', desc: 'Il mange plus vite', base: 30, mult: 1.7, max: 12 },
  { id: 'auto', icon: '🌀', name: 'Intestins turbo', desc: 'Du caca automatique', base: 60, mult: 1.8, max: 15 },
  { id: 'gold', icon: '🌟', name: 'Caca doré', desc: '+4 % de cacas dorés (pièces x10)', base: 50, mult: 1.7, max: 12 },
  { id: 'pet', icon: '✋', name: 'Mains douces', desc: 'Les câlins donnent plus de joie', base: 40, mult: 1.6, max: 12 },
  { id: 'skin', icon: '🚽', name: 'Toilettes en or', desc: 'Pour le style (+20 % de pièces)', base: 600, mult: 1, max: 1 },
];
const fresh = () => ({ coins: 0, eaten: 0, joy: 15, belly: 0, up: Object.fromEntries(UPS.map(u => [u.id, 0])), mute: false });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let S = fresh();
try {
  const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (raw && typeof raw === 'object') {
    S = { ...S, ...raw, up: { ...S.up, ...(raw.up || {}) } };
    for (const k of ['coins', 'eaten', 'joy', 'belly']) if (!Number.isFinite(S[k])) S[k] = 0;
    for (const u of UPS) { const l = Math.floor(Number(S.up[u.id])); S.up[u.id] = Number.isFinite(l) ? clamp(l, 0, u.max) : 0; }
  }
} catch { /* stockage indisponible */ }
let dirty = false;
const save = (force) => { if (!dirty && !force) return; dirty = false; try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch { /* ignore */ } };
setInterval(save, 4000);
addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });

const $ = (id) => document.getElementById(id);
const costOf = (u) => Math.round(u.base * Math.pow(u.mult, S.up[u.id]));
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------------- audio synthétisé ---------------- */
const A = { ctx: null, noiseBuf: null };
function ac() {
  if (!A.ctx) {
    try { A.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
    const len = A.ctx.sampleRate;
    A.noiseBuf = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
    const d = A.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  if (A.ctx.state === 'suspended') A.ctx.resume();
  return A.ctx;
}
function tone({ f = 440, f2, t = 0.15, type = 'sine', v = 0.2, delay = 0 }) {
  if (S.mute) return; const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + t);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + t + 0.05);
}
function noise({ t = 0.1, v = 0.2, fc = 1000, q = 1, delay = 0, type = 'lowpass', fc2 }) {
  if (S.mute) return; const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = A.noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(fc, t0);
  if (fc2) f.frequency.exponentialRampToValueAtTime(fc2, t0 + t);
  g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  s.connect(f).connect(g).connect(c.destination); s.start(t0, Math.random() * 0.5); s.stop(t0 + t + 0.05);
}
const sfx = {
  strain: () => tone({ f: 90, f2: 150, t: 0.28, type: 'sawtooth', v: 0.07 }),
  plop: () => { tone({ f: 240, f2: 70, t: 0.2, v: 0.4 }); noise({ t: 0.14, v: 0.25, fc: 700 }); },
  splash: () => noise({ t: 0.4, v: 0.3, fc: 900, fc2: 3200, type: 'bandpass', q: 0.8 }),
  munch: () => { noise({ t: 0.08, v: 0.38, fc: 900, q: 2 }); tone({ f: 150, f2: 80, t: 0.09, type: 'square', v: 0.07 }); },
  gulp: () => { tone({ f: 320, f2: 110, t: 0.2, v: 0.28 }); noise({ t: 0.12, v: 0.12, fc: 400, delay: 0.05 }); },
  burp: () => { tone({ f: 120, f2: 55, t: 0.8, type: 'sawtooth', v: 0.22 }); noise({ t: 0.7, v: 0.12, fc: 300, fc2: 120 }); },
  fart: () => { tone({ f: 110, f2: 60, t: 0.6, type: 'sawtooth', v: 0.18 }); tone({ f: 118, f2: 64, t: 0.6, type: 'square', v: 0.07, delay: 0.02 }); },
  coin: () => { tone({ f: 880, t: 0.07, type: 'square', v: 0.07 }); tone({ f: 1320, t: 0.14, type: 'square', v: 0.07, delay: 0.07 }); },
  happy: () => { tone({ f: 520, f2: 820, t: 0.18, v: 0.13 }); tone({ f: 700, f2: 1050, t: 0.18, v: 0.1, delay: 0.1 }); },
  buy: () => { tone({ f: 660, t: 0.08, type: 'triangle', v: 0.15 }); tone({ f: 990, t: 0.08, type: 'triangle', v: 0.15, delay: 0.08 }); tone({ f: 1320, t: 0.2, type: 'triangle', v: 0.15, delay: 0.16 }); },
  nope: () => tone({ f: 200, f2: 120, t: 0.18, type: 'square', v: 0.08 }),
};

/* ---------------- rendu ---------------- */
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2b1a10);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
const camBase = new THREE.Vector3(1.15, 1.45, 3.7);
const camLook = new THREE.Vector3(0.28, 0.78, 0);

scene.add(new THREE.HemisphereLight(0xdcecff, 0x9a8470, 1.1));
const sun = new THREE.DirectionalLight(0xfff0d2, 2.4);
sun.position.set(2.6, 4.2, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -3, near: 0.5, far: 14 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const warm = new THREE.PointLight(0xffc27a, 9, 7, 1.6);
warm.position.set(-0.3, 2.3, 1.0);
scene.add(warm);

function tileTexture(base, grout, step, rx, ry) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  const grad = g.createLinearGradient(0, 0, 256, 256); grad.addColorStop(0, 'rgba(255,255,255,.18)'); grad.addColorStop(1, 'rgba(0,0,0,.08)');
  for (let x = 0; x < 256; x += step) for (let y = 0; y < 256; y += step) { g.fillStyle = grad; g.fillRect(x + 3, y + 3, step - 6, step - 6); }
  g.strokeStyle = grout; g.lineWidth = 5;
  for (let i = 0; i <= 256; i += step) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const room = new THREE.Group(); scene.add(room);
const wallMat = new THREE.MeshStandardMaterial({ map: tileTexture('#cfe6ee', '#9db8c2', 128, 6, 3), roughness: 0.35 });
const floorMat = new THREE.MeshStandardMaterial({ map: tileTexture('#e8dcc4', '#8a7a62', 128, 6, 4), roughness: 0.5 });
const back = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.4), wallMat); back.position.set(1, 1.7, -0.85); back.receiveShadow = true;
const left = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.4), wallMat); left.rotation.y = Math.PI / 2; left.position.set(-2.4, 1.7, 1.8); left.receiveShadow = true;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(1, 0, 1.6); floor.receiveShadow = true;
room.add(back, left, floor);
// bande décorative
const stripe = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.16), new THREE.MeshStandardMaterial({ color: 0xff7aa8, roughness: 0.4 }));
stripe.position.set(1, 1.35, -0.845); room.add(stripe);
// tapis
const mat = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.02, 32), new THREE.MeshStandardMaterial({ color: 0xff8fb7, roughness: 0.95 }));
mat.scale.set(1.3, 1, 1); mat.position.set(0.35, 0.011, 0.45); mat.receiveShadow = true; room.add(mat);
// fenêtre qui brille
const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), new THREE.MeshBasicMaterial({ color: 0xcdeeff }));
win.position.set(-1.35, 1.9, -0.84); room.add(win);
const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.12, 0.05), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
winFrame.position.set(-1.35, 1.9, -0.87); room.add(winFrame);
// plante
const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.22, 16), new THREE.MeshStandardMaterial({ color: 0xc86b3c, roughness: 0.8 }));
pot.position.set(2.5, 0.11, -0.45); pot.castShadow = true; room.add(pot);
const leafMat = new THREE.MeshStandardMaterial({ color: 0x3fa34d, roughness: 0.7 });
for (let i = 0; i < 7; i++) {
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.55, 8), leafMat);
  leaf.position.set(2.5 + Math.cos(i) * 0.08, 0.5, -0.45 + Math.sin(i) * 0.08);
  leaf.rotation.set(Math.sin(i * 2) * 0.5, 0, Math.cos(i * 2) * 0.5); leaf.castShadow = true; room.add(leaf);
}
// dérouleur de papier
const holder = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.2), new THREE.MeshStandardMaterial({ color: 0xbfc7cc, metalness: 0.8, roughness: 0.3 }));
holder.position.set(-0.95, 0.75, -0.7); room.add(holder);
const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.13, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
roll.position.set(-0.95, 0.75, -0.7); roll.rotation.set(0, Math.PI / 2, Math.PI / 2); roll.castShadow = true; room.add(roll);

/* ---------------- toilettes ---------------- */
const toilet = new THREE.Group(); scene.add(toilet);
const porcelain = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.0 });
const goldPorcelain = new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.22, metalness: 0.9 });
const tPart = [];
function addP(geo, x, y, z, sx = 1, sy = 1, sz = 1) { const m = new THREE.Mesh(geo, porcelain); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true; toilet.add(m); tPart.push(m); return m; }
// cuvette (profil tourné)
const prof = [[0.0, 0.0], [0.16, 0.0], [0.19, 0.08], [0.26, 0.2], [0.31, 0.34], [0.325, 0.42], [0.285, 0.43], [0.27, 0.36], [0.2, 0.22], [0.1, 0.16], [0.0, 0.15]].map(p => new THREE.Vector2(p[0], p[1]));
const bowl = addP(new THREE.LatheGeometry(prof, 40), 0, 0, 0.0, 1, 1, 1.28);
bowl.material = porcelain;
addP(new THREE.CylinderGeometry(0.15, 0.2, 0.28, 24), 0, 0.14, -0.28, 1, 1, 1.1);
addP(new THREE.BoxGeometry(0.62, 0.5, 0.2), 0, 0.72, -0.56);
addP(new THREE.BoxGeometry(0.66, 0.05, 0.24), 0, 0.99, -0.56);
const btn = addP(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16), 0.2, 1.03, -0.56); btn.material = new THREE.MeshStandardMaterial({ color: 0xc9d2d8, metalness: 0.9, roughness: 0.25 });
// siège et abattant relevé
const seatMat = new THREE.MeshStandardMaterial({ color: 0xff6fa5, roughness: 0.35 });
const seat = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.032, 12, 40), seatMat);
seat.rotation.x = Math.PI / 2; seat.scale.set(1, 1.28, 1); seat.position.set(0, 0.435, 0.0); seat.castShadow = true; toilet.add(seat);
const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.035, 32), seatMat);
lid.scale.set(1, 1, 1.25); lid.position.set(0, 0.73, -0.31); lid.rotation.x = -Math.PI / 2 + 0.2; lid.castShadow = true; toilet.add(lid);
const water = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), new THREE.MeshStandardMaterial({ color: 0x78c7e6, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.82 }));
water.rotation.x = -Math.PI / 2; water.scale.set(1, 1.28, 1); water.position.set(0, 0.2, 0.0); toilet.add(water);
const bowlInside = new THREE.Mesh(new THREE.CircleGeometry(0.19, 24), new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.2 }));
bowlInside.rotation.x = -Math.PI / 2; bowlInside.scale.set(1, 1.28, 1); bowlInside.position.set(0, 0.17, 0); toilet.add(bowlInside);
toilet.position.set(0, 0, 0);
function setGoldToilet(on) { for (const m of tPart) m.material = (m === btn) ? m.material : (on ? goldPorcelain : porcelain); }

/* ---------------- cacas ---------------- */
const poopMat = new THREE.MeshStandardMaterial({ color: 0x7a4a22, roughness: 0.35, metalness: 0.05 });
const poopGold = new THREE.MeshStandardMaterial({ color: 0xffcf3a, roughness: 0.2, metalness: 1, emissive: 0x6a4a00, emissiveIntensity: 0.6 });
const sph = new THREE.SphereGeometry(1, 18, 12), cone = new THREE.ConeGeometry(1, 1, 14);
const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }), eyeBlack = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 });
function makePoop(gold, size) {
  const g = new THREE.Group(), mt = gold ? poopGold : poopMat;
  [[0.11, 0.055, 0.045], [0.085, 0.05, 0.1], [0.06, 0.045, 0.15]].forEach(([r, h, y]) => { const m = new THREE.Mesh(sph, mt); m.scale.set(r, h, r); m.position.y = y; m.castShadow = true; g.add(m); });
  const tip = new THREE.Mesh(cone, mt); tip.scale.set(0.035, 0.08, 0.035); tip.position.set(0.012, 0.225, 0); tip.rotation.z = -0.35; tip.castShadow = true; g.add(tip);
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(sph, eyeWhite); e.scale.setScalar(0.026); e.position.set(sx * 0.033, 0.105, 0.07); g.add(e);
    const p = new THREE.Mesh(sph, eyeBlack); p.scale.setScalar(0.012); p.position.set(sx * 0.033, 0.105, 0.093); g.add(p);
  }
  g.scale.setScalar(size); g.userData = { gold, size, eaten: 0 };
  return g;
}

/* ---------------- éclaboussures ---------------- */
const dropGeo = new THREE.SphereGeometry(0.018, 8, 6), dropMat = new THREE.MeshStandardMaterial({ color: 0x9fdcf2, roughness: 0.1, transparent: true, opacity: 0.85 });
const drops = Array.from({ length: 18 }, () => { const m = new THREE.Mesh(dropGeo, dropMat); m.visible = false; scene.add(m); return { m, v: new THREE.Vector3(), life: 0 }; });
function splash(n = 10) {
  let k = 0;
  for (const d of drops) if (d.life <= 0 && k < n) { k++; d.m.visible = true; d.life = rnd(0.5, 0.9); d.m.position.set(BOWL.x + rnd(-0.06, 0.06), 0.24, BOWL.z + rnd(-0.06, 0.06)); d.v.set(rnd(-0.7, 0.7), rnd(1.4, 2.6), rnd(-0.7, 0.7)); }
}

/* ---------------- personnage ---------------- */
const rig = new THREE.Group(); scene.add(rig);
const frontDir = new THREE.Vector3(-0.9, 0, 0.435).normalize();
rig.rotation.y = Math.atan2(frontDir.x * FRONT, frontDir.z * FRONT);
rig.position.set(0.92, 0, 0.1);
const U = {
  uBend: { value: 0 }, uNeck: { value: 0 }, uYaw: { value: 0 }, uCrouch: { value: 0 },
  uBelly: { value: 0 }, uSquash: { value: 0 }, uTilt: { value: 0 },
};
const GLSL_COMMON = `
uniform float uBend, uNeck, uYaw, uCrouch, uBelly, uSquash, uTilt;
mat3 rX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0., 0.,c,s, 0.,-s,c);}
mat3 rY(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s, 0.,1.,0., s,0.,c);}
mat3 rZ(float a){float c=cos(a),s=sin(a);return mat3(c,s,0., -s,c,0., 0.,0.,1.);}
vec3 deformP(vec3 p){
  float y0 = p.y;
  float bw = smoothstep(0.78,1.0,y0)*(1.0-smoothstep(1.12,1.38,y0));
  p.xz *= 1.0 + uBelly*0.55*bw;
  p.y *= 1.0 - uSquash*0.06; p.xz *= 1.0 + uSquash*0.05;
  float wN = smoothstep(1.50,1.66,y0), wB = smoothstep(0.80,1.15,y0);
  vec3 N = vec3(0.,1.56,0.0); p = N + rY(uYaw*wN) * (rX(uNeck*wN) * (p - N));
  vec3 H = vec3(0.,0.95,0.0); p = H + rX(uBend*wB) * (p - H);
  p.y -= uCrouch * smoothstep(0.12,0.6,y0);
  p.z += uCrouch * 0.5 * smoothstep(0.2,0.6,y0) * ${FRONT.toFixed(1)};
  p = rZ(uTilt*smoothstep(0.1,1.3,y0)) * p;
  return p;
}
vec3 deformN(vec3 n, float y0){
  float wN = smoothstep(1.50,1.66,y0), wB = smoothstep(0.80,1.15,y0);
  n = rY(uYaw*wN) * (rX(uNeck*wN) * n);
  n = rX(uBend*wB) * n;
  return rZ(uTilt*smoothstep(0.1,1.3,y0)) * n;
}`;
function injectDeform(material, withNormal) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + GLSL_COMMON)
      .replace('#include <begin_vertex>', 'vec3 transformed = deformP(vec3(position));');
    if (withNormal) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = deformN(vec3(normal), position.y);');
  };
  material.customProgramCacheKey = () => 'flocko-deform' + (withNormal ? 'N' : 'D');
}
// copie CPU de la déformation (pour savoir où est la tête, les zones à caresser…)
const _v = new THREE.Vector3();
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function deformPoint(p, out) {
  const y0 = p.y; out.copy(p);
  const bw = sstep(0.78, 1.0, y0) * (1 - sstep(1.12, 1.38, y0));
  out.x *= 1 + U.uBelly.value * 0.55 * bw; out.z *= 1 + U.uBelly.value * 0.55 * bw;
  out.y *= 1 - U.uSquash.value * 0.06; out.x *= 1 + U.uSquash.value * 0.05; out.z *= 1 + U.uSquash.value * 0.05;
  const wN = sstep(1.5, 1.66, y0), wB = sstep(0.8, 1.15, y0);
  const rotX = (v, cy, a) => { const c = Math.cos(a), s = Math.sin(a), y = v.y - cy, z = v.z; v.y = cy + c * y - s * z; v.z = s * y + c * z; };
  const rotY = (v, a) => { const c = Math.cos(a), s = Math.sin(a), x = v.x, z = v.z; v.x = c * x + s * z; v.z = -s * x + c * z; };
  // cou : rX puis rY autour de (0,1.56,0)
  out.y -= 1.56; rotX(out, 0, U.uNeck.value * wN); rotY(out, U.uYaw.value * wN); out.y += 1.56;
  rotX(out, 0.95, U.uBend.value * wB);
  out.y -= U.uCrouch.value * sstep(0.12, 0.6, y0);
  out.z += U.uCrouch.value * 0.5 * sstep(0.2, 0.6, y0) * FRONT;
  const w = U.uTilt.value * sstep(0.1, 1.3, y0), c = Math.cos(w), s = Math.sin(w), x = out.x, y = out.y;
  out.x = c * x - s * y; out.y = s * x + c * y;
  return out;
}
const proxies = [
  { p: new THREE.Vector3(0, 1.74, 0.02), r: 0.17, tag: 'head' },
  { p: new THREE.Vector3(0, 1.36, 0.0), r: 0.26, tag: 'body' },
  { p: new THREE.Vector3(0, 1.05, 0.0), r: 0.23, tag: 'body' },
  { p: new THREE.Vector3(-0.5, 1.42, 0.0), r: 0.17, tag: 'arm' },
  { p: new THREE.Vector3(0.5, 1.42, 0.0), r: 0.17, tag: 'arm' },
  { p: new THREE.Vector3(0, 0.55, 0.0), r: 0.24, tag: 'legs' },
].map(d => { const m = new THREE.Mesh(new THREE.SphereGeometry(d.r, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); m.userData = d; rig.add(m); return m; });
function updateProxies() { rig.updateMatrixWorld(true); for (const m of proxies) { deformPoint(m.userData.p, _v); m.position.copy(_v); } }

let charMesh = null;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pickChar(clientX, clientY) {
  ndc.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  rig.updateMatrixWorld(true);
  const hit = ray.intersectObjects(proxies, false)[0];
  return hit ? hit.object.userData.tag : null;
}

/* ---------------- cerveau du perso ---------------- */
const ch = { state: 'idle', t: 0, bend: 0, neck: 0, crouch: 0, yaw: 0, tilt: 0, squash: 0, wig: 0, bites: 0 };
const bowlPoops = [];            // cacas dans la cuvette (file d'attente)
let flyPoops = [];               // cacas en chute
let lockUntil = 0, autoT = 0, lastPet = -9, time = 0, bubbleT = 0;
const look = { x: 0, y: 0 };

/* ---------------- mode balade (F) : à 4 pattes, 3e personne ---------------- */
const HOME = { pos: rig.position.clone(), h: rig.rotation.y };
const BOUNDS = { x0: -2.05, x1: 4.6, z0: -0.5, z1: 4.3 };
const OBST = [{ x: 0, z: -0.2, r: 0.62 }, { x: 2.5, z: -0.45, r: 0.32 }];   // toilettes, plante
const fw = { on: false, back: false, h: HOME.h, camYaw: 0, speed: 0, phase: 0, keys: new Set(), stick: null, drag: null };
const camPos = new THREE.Vector3(), camAim = new THREE.Vector3(), _ct = new THREE.Vector3(), _ca = new THREE.Vector3();
let camInit = false;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const approachA = (cur, tgt, k, dt) => cur + wrapA(tgt - cur) * (1 - Math.exp(-k * dt));
const behindYaw = (h) => Math.atan2(-Math.sin(h) * FRONT, -Math.cos(h) * FRONT);
function setFree(on) {
  if (on === fw.on) return;
  fw.on = on; fw.keys.clear(); fw.stick = null; fw.drag = null;
  if (on) {
    fw.back = false; fw.h = rig.rotation.y; fw.camYaw = behindYaw(fw.h);
    const top = bowlPoops[0]; if (top) top.scale.setScalar(top.userData.size);
    ch.state = 'idle'; ch.t = 0; ch.bites = 0; ch._first = false;
    endStroke(); say('🐾', 1);
  } else fw.back = true;   // il rentre tout seul à sa place
  $('freeBtn').setAttribute('aria-pressed', String(on)); $('fBtn').setAttribute('aria-pressed', String(on));
  document.body.classList.toggle('free', on); knob.style.transform = '';
  $('hint').textContent = on ? (document.body.classList.contains('touch') ? '🐾 Joystick pour avancer · glisse l’écran pour tourner la vue' : '🐾 ZQSD / flèches · Maj pour courir · glisse pour tourner la vue · F pour revenir') : '✋ Caresse-le avec ton doigt ou ta souris · F pour te balader';
}
function moveFree(dt) {
  let ix = 0, iz = 0; const k = fw.keys;
  if (k.has('KeyW') || k.has('ArrowUp')) iz += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) iz -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
  if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
  if (fw.stick) { ix += fw.stick.dx; iz -= fw.stick.dy; }
  const mag = Math.min(1, Math.hypot(ix, iz));
  const run = k.has('ShiftLeft') || k.has('ShiftRight') || (fw.stick && Math.hypot(fw.stick.dx, fw.stick.dy) > 0.95);
  fw.speed = approach(fw.speed, mag * (run ? 2.3 : 1.25), 8, dt);
  if (mag > 0.05) {
    const sy = Math.sin(fw.camYaw), cy = Math.cos(fw.camYaw);
    const mx = -sy * iz + cy * ix, mz = -cy * iz - sy * ix;
    fw.h = approachA(fw.h, Math.atan2(mx * FRONT, mz * FRONT), 10, dt);
    if (!fw.drag) fw.camYaw = approachA(fw.camYaw, behindYaw(fw.h), 1.3 * mag, dt);
  }
  const p = rig.position;
  p.x += Math.sin(fw.h) * FRONT * fw.speed * dt; p.z += Math.cos(fw.h) * FRONT * fw.speed * dt;
  p.x = clamp(p.x, BOUNDS.x0, BOUNDS.x1); p.z = clamp(p.z, BOUNDS.z0, BOUNDS.z1);
  for (const o of OBST) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz); if (d < o.r) { const s2 = o.r / (d || 1e-4); p.x = o.x + dx * s2; p.z = o.z + dz * s2; } }
  rig.rotation.y = fw.h;
  fw.phase += dt * fw.speed * 7;
}
function returnHome(dt) {
  const p = rig.position;
  p.x = approach(p.x, HOME.pos.x, 5, dt); p.z = approach(p.z, HOME.pos.z, 5, dt);
  fw.h = approachA(fw.h, HOME.h, 6, dt); rig.rotation.y = fw.h;
  fw.phase += dt * 6;
  if (Math.hypot(p.x - HOME.pos.x, p.z - HOME.pos.z) < 0.02 && Math.abs(wrapA(fw.h - HOME.h)) < 0.02) { p.copy(HOME.pos); rig.rotation.y = HOME.h; fw.back = false; }
}
const eatTime = () => Math.max(0.38, 1.5 * Math.pow(0.82, S.up.fork));
const joyMult = () => 1 + S.joy / 50;   // continu : x1 à 0, x3 à 100

function say(emoji, dur = 1.3) { const b = $('bubble'); b.textContent = emoji; b.hidden = false; bubbleT = dur; }
function floatText(txt, cls, x, y) {
  const el = document.createElement('span'); el.className = 'fl ' + cls; el.textContent = txt;
  el.style.left = x + 'px'; el.style.top = y + 'px'; $('fx').appendChild(el);
  el.addEventListener('animationend', () => el.remove());
  setTimeout(() => el.remove(), 2200);
}
function headScreen() {
  deformPoint(new THREE.Vector3(0, 1.72, 0.0), _v); const w = rig.localToWorld(_v.clone()).project(camera);
  return { x: (w.x * 0.5 + 0.5) * innerWidth, y: (-w.y * 0.5 + 0.5) * innerHeight };
}
function mouthWorld() { deformPoint(new THREE.Vector3(0, 1.66, 0.12 * FRONT), _v); return rig.localToWorld(_v.clone()); }

function spawnPoop(size, gold) {
  const p = makePoop(gold, size);
  p.position.set(BOWL.x + rnd(-0.04, 0.04), 3.4, BOWL.z + rnd(-0.03, 0.03));
  scene.add(p);
  flyPoops.push({ p, vy: 0, gold, size });
}
function pooped(size) {
  const now = performance.now();
  if (now < lockUntil) { sfx.nope(); return; }
  if (bowlPoops.length + flyPoops.length >= CAPACITY) {
    lockUntil = now + 1100; sfx.nope(); sfx.splash(); splash(18); say('💦', 1.2);
    toast('Débordement ! Laisse-le manger avant de recommencer.'); shake = 0.5; return;
  }
  sfx.strain();
  const gold = Math.random() < 0.02 + 0.04 * S.up.gold;
  setTimeout(() => spawnPoop(size, gold), 180);
}
function landed(f) {
  sfx.plop(); setTimeout(sfx.splash, 40); splash(8 + Math.round(f.size * 4)); shake = 0.15;
  f.p.userData.landed = true; bowlPoops.push(f.p);
  layoutBowl();
}
function layoutBowl() {
  bowlPoops.forEach((p, i) => { p.userData.tx = BOWL.x + (i % 2 ? 0.07 : -0.07) * (i > 0 ? 1 : 0); p.userData.tz = BOWL.z + (i % 3 - 1) * 0.07; p.userData.ty = 0.21 + Math.floor(i / 3) * 0.04; });
}
function eatOne() {
  const p = bowlPoops[0]; if (!p) return;
  const ud = p.userData, gold = ud.gold;
  let val = (3 + 2 * S.up.fiber) * ud.size * joyMult() * (gold ? 10 : 1) * (S.up.skin ? 1.2 : 1);
  val = Math.max(1, Math.round(val));
  S.coins += val; S.eaten++; S.belly = Math.min(100, S.belly + 6 + ud.size * 3); dirty = true;
  const hs = headScreen(); floatText('+' + val + ' 🪙', gold ? 'big' : 'coin', hs.x, hs.y - 30);
  sfx.coin(); bowlPoops.shift(); scene.remove(p); layoutBowl();
  say(gold ? '🤩' : ['😋', '🤢', '😍', '🥴', '😳', '🤪'][Math.floor(Math.random() * 6)], 1.1);
  milestone(); updateHud(true);
  if (S.belly >= 100) burp();
}
function burp() {
  S.belly = 0; const bonus = Math.round(40 * (1 + S.up.fiber) * joyMult()); S.coins += bonus; dirty = true;
  sfx.burp(); say('🤮', 1.6); ch.squash = 1; shake = 0.35;
  const hs = headScreen(); floatText('BURP ! +' + bonus + ' 🪙', 'big', hs.x, hs.y - 70);
  toast('BURP ! Ventre vidé : bonus de ' + bonus + ' pièces');
}
const MILES = [[1, 'Premier caca mangé. Miam ?'], [10, '10 cacas ! Il commence à aimer ça.'], [25, '25 cacas : gourmet confirmé 🧐'], [50, '50 cacas ! Michelin appelle.'], [100, '100 cacas : légende des toilettes 👑'], [250, '250 ! Il a une vraie passion.'], [500, '500 cacas : plus rien ne l’arrête 🚀'], [1000, '1000 cacas. Respect. (et inquiétude)']];
function milestone() { const m = MILES.find(x => x[0] === S.eaten); if (m) toast('🏆 ' + m[1]); }
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; toastT = 3.2; }

/* ---------------- câlins ---------------- */
let stroking = false, lastPtr = null, accum = 0;
function onPointer(e) {
  if (!charMesh) return;
  if (fw.on) {
    if (fw.drag && e.pointerId === fw.drag.id) { fw.camYaw -= (e.clientX - fw.drag.x) * 0.006; fw.drag.x = e.clientX; }
    return;
  }
  const x = e.clientX, y = e.clientY;
  look.x = (x / innerWidth) * 2 - 1; look.y = (y / innerHeight) * 2 - 1;
  const tag = pickChar(x, y);
  canvas.classList.toggle('over', !!tag);
  if (tag && lastPtr) {
    const d = Math.hypot(x - lastPtr.x, y - lastPtr.y);
    if (d > 0.5 && (e.buttons || e.pointerType === 'touch')) {
      stroking = true; canvas.classList.add('stroking');
      const gain = Math.min(d, 60) * 0.03 * (1 + S.up.pet * 0.4);
      S.joy = clamp(S.joy + gain, 0, 100); dirty = true; lastPet = time;
      ch.wig = Math.min(1, ch.wig + d * 0.01);
      accum += d;
      if (accum > 85) { accum = 0; floatText(Math.random() < 0.2 ? '💕' : '💖', 'heart', x + rnd(-20, 20), y - 10); if (S.joy > 50 && Math.random() < 0.5) sfx.happy(); }
    }
  } else { stroking = false; canvas.classList.remove('stroking'); }
  lastPtr = { x, y };
}
canvas.addEventListener('pointermove', onPointer);
canvas.addEventListener('pointerdown', (e) => {
  ac();
  if (fw.on) {
    canvas.setPointerCapture?.(e.pointerId);
    fw.drag = { id: e.pointerId, x: e.clientX };   // glisser = tourner la caméra
    return;
  }
  lastPtr = { x: e.clientX, y: e.clientY }; onPointer(e);
  const tag = pickChar(e.clientX, e.clientY);
  if (tag === 'head') { ch.squash = 1; S.joy = clamp(S.joy + 2, 0, 100); dirty = true; sfx.happy(); say(['😊', '🥰', '😆'][Math.floor(Math.random() * 3)], 1); floatText('boop !', 'coin', e.clientX, e.clientY - 20); }
});
const endFree = (e) => { if (fw.drag?.id === e.pointerId) fw.drag = null; };
// joystick tactile (visible en mode balade sur écran tactile)
const joyEl = $('joy'), knob = joyEl.querySelector('i');
function joyMove(e) {
  if (!fw.stick || e.pointerId !== fw.stick.id) return;
  const r = joyEl.getBoundingClientRect(), R = r.width / 2;
  let dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R; const m = Math.hypot(dx, dy);
  if (m > 1) { dx /= m; dy /= m; }
  fw.stick.dx = dx; fw.stick.dy = dy; knob.style.transform = `translate(${dx * R * 0.6}px,${dy * R * 0.6}px)`;
}
function joyEnd(e) { if (fw.stick?.id !== e.pointerId) return; fw.stick = null; knob.style.transform = ''; joyEl.classList.remove('on'); }
joyEl.addEventListener('pointerdown', (e) => { e.preventDefault(); ac(); joyEl.setPointerCapture?.(e.pointerId); fw.stick = { id: e.pointerId, dx: 0, dy: 0 }; joyEl.classList.add('on'); joyMove(e); });
joyEl.addEventListener('pointermove', joyMove);
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) joyEl.addEventListener(ev, joyEnd);
// tactile : détection large (pointer:coarse peu fiable selon les navigateurs)
const isTouch = () => matchMedia('(pointer: coarse), (hover: none)').matches || navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
if (isTouch()) document.body.classList.add('touch');
addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
$('fBtn').addEventListener('click', () => { ac(); setFree(!fw.on); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(ev, endFree);
const endStroke = () => { stroking = false; lastPtr = null; canvas.classList.remove('stroking'); };
canvas.addEventListener('pointerup', endStroke); canvas.addEventListener('pointerleave', endStroke); canvas.addEventListener('pointercancel', endStroke);

/* ---------------- bouton caca (maintenir = pousser) ---------------- */
let holding = false, holdT = 0;
const pooBtn = $('pooBtn'), chargeEl = document.querySelector('.charge'), chargeFill = $('chargeFill');
function holdStart() { if (holding) return; ac(); holding = true; holdT = 0; pooBtn.classList.add('held'); chargeEl.classList.add('on'); }
function holdEnd() {
  if (!holding) return; holding = false; pooBtn.classList.remove('held'); chargeEl.classList.remove('on', 'danger'); chargeFill.style.width = '0';
  if (holdT > 1.6) { sfx.fart(); say('💨', 1.2); floatText('Pfrrrt…', 'coin', innerWidth / 2, innerHeight - 160); S.joy = clamp(S.joy - 4, 0, 100); pooped(1); return; }
  pooped(holdT < 0.34 ? 1 : holdT < 0.9 ? 1.5 : 2.1);
}
pooBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); pooBtn.setPointerCapture?.(e.pointerId); holdStart(); });
pooBtn.addEventListener('pointerup', holdEnd); pooBtn.addEventListener('pointercancel', holdEnd); pooBtn.addEventListener('lostpointercapture', holdEnd);
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space' && !e.repeat) { e.preventDefault(); holdStart(); }
  else if (e.code === 'KeyF' && !e.repeat) { e.preventDefault(); ac(); setFree(!fw.on); }
  else if (fw.on) { fw.keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); }
});
addEventListener('keyup', (e) => { if (e.code === 'Space') { e.preventDefault(); holdEnd(); } fw.keys.delete(e.code); });
$('freeBtn').addEventListener('click', () => { ac(); setFree(!fw.on); $('freeBtn').blur(); });
addEventListener('blur', () => { fw.keys.clear(); fw.stick = null; fw.drag = null; });
addEventListener('blur', () => { if (holding) { holding = false; pooBtn.classList.remove('held'); chargeEl.classList.remove('on'); } });

/* ---------------- boutique ---------------- */
const shopList = $('shopList');
function buildShop() {
  shopList.innerHTML = '';
  for (const u of UPS) {
    const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.dataset.id = u.id;
    b.innerHTML = `<span class="ico">${u.icon}</span><span class="nm"></span><span class="pr"></span><span class="ds">${u.desc}</span>`;
    b.addEventListener('click', () => buy(u)); li.appendChild(b); shopList.appendChild(li);
  }
  refreshShop();
}
function refreshShop() {
  for (const b of shopList.querySelectorAll('button')) {
    const u = UPS.find(x => x.id === b.dataset.id), lvl = S.up[u.id], maxed = lvl >= u.max, c = costOf(u);
    b.querySelector('.nm').textContent = u.name + (u.max > 1 ? ' · niv. ' + lvl : (maxed ? ' ✓' : ''));
    b.querySelector('.pr').textContent = maxed ? 'MAX' : c.toLocaleString('fr-FR') + ' 🪙';
    b.disabled = maxed || S.coins < c;
  }
}
function buy(u) {
  const c = costOf(u);
  if (S.up[u.id] >= u.max || S.coins < c) { sfx.nope(); return; }
  S.coins -= c; S.up[u.id]++; dirty = true; sfx.buy();
  if (u.id === 'skin') setGoldToilet(true);
  updateHud(true); refreshShop();
}
function setShop(open) { $('shop').hidden = !open; $('shopBtn').setAttribute('aria-expanded', String(open)); if (open) refreshShop(); }
$('shopBtn').addEventListener('click', () => setShop($('shop').hidden));
$('shopClose').addEventListener('click', () => setShop(false));
$('resetBtn').addEventListener('click', () => { if (confirm('Tout effacer et recommencer à zéro ?')) { S = fresh(); dirty = true; save(); location.reload(); } });
$('muteBtn').addEventListener('click', () => { S.mute = !S.mute; dirty = true; $('muteBtn').textContent = S.mute ? '🔇' : '🔊'; if (!S.mute) sfx.happy(); });

/* ---------------- HUD ---------------- */
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function updateHud(force) {
  setText('coins', Math.floor(S.coins).toLocaleString('fr-FR'));
  setText('eaten', S.eaten.toLocaleString('fr-FR'));
  setText('joyMult', 'x' + joyMult().toFixed(1).replace('.0', ''));
  $('joyFill').style.width = S.joy + '%'; $('bellyFill').style.width = S.belly + '%';
  if (force) refreshShop();
}

/* ---------------- boucle ---------------- */
let shake = 0;
function approach(cur, target, k, dt) { return cur + (target - cur) * (1 - Math.exp(-k * dt)); }
const clock = new THREE.Clock();
let shopTick = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05); time += dt;
  // charge du bouton
  if (holding) { holdT += dt; chargeFill.style.width = Math.min(100, holdT / 1.6 * 100) + '%'; chargeEl.classList.toggle('danger', holdT > 1.2); }
  // caca automatique
  if (S.up.auto > 0) { autoT += dt; if (autoT >= 5.5 / (0.6 + S.up.auto * 0.45)) { autoT = 0; if (performance.now() >= lockUntil && bowlPoops.length + flyPoops.length < CAPACITY - 1) pooped(1); } }
  // chute des cacas
  for (const f of flyPoops) {
    f.vy -= 11 * dt; f.p.position.y += f.vy * dt; f.p.rotation.y += dt * 3;
    if (f.p.position.y <= 0.34 + bowlPoops.length * 0.03) { f.done = true; f.p.rotation.set(0, 0, 0); landed(f); }
  }
  flyPoops = flyPoops.filter(f => !f.done);
  for (const p of bowlPoops) { const u = p.userData; p.position.x = approach(p.position.x, u.tx, 10, dt); p.position.z = approach(p.position.z, u.tz, 10, dt); p.position.y = approach(p.position.y, u.ty + Math.sin(time * 2 + u.tx * 9) * 0.004, 10, dt); }
  // gouttes
  for (const d of drops) if (d.life > 0) { d.life -= dt; d.v.y -= 9 * dt; d.m.position.addScaledVector(d.v, dt); if (d.life <= 0 || d.m.position.y < 0.2) { d.life = 0; d.m.visible = false; } }

  // machine à états du perso
  ch.t += dt;
  if (fw.on) moveFree(dt); else if (fw.back) returnHome(dt);
  if (fw.on || fw.back) { /* en balade : il ne mange pas */ }
  else if (ch.state === 'idle') {
    if (bowlPoops.length) { ch.state = 'lunge'; ch.t = 0; ch.bites = 0; }
  } else if (ch.state === 'lunge') {
    if (ch.t > 0.32) { ch.state = 'eat'; ch.t = 0; ch.bites = 0; }
  } else if (ch.state === 'eat') {
    const total = eatTime(), top = bowlPoops[0];
    const bite = Math.floor(ch.t / total * 3);
    if (bite > ch.bites) { ch.bites = bite; sfx.munch(); if (top) top.userData.eaten = bite / 3; }
    if (ch.bites === 0 && !ch._first) { ch._first = true; sfx.munch(); }
    if (top) { const k = 1 - clamp(ch.t / total, 0, 1) * 0.85; top.scale.setScalar(top.userData.size * k); }
    if (ch.t >= total) { ch.state = 'gulp'; ch.t = 0; ch._first = false; sfx.gulp(); }
  } else if (ch.state === 'gulp') {
    if (ch.t > 0.22) { eatOne(); ch.state = bowlPoops.length ? 'eat' : 'rise'; ch.t = 0; ch.bites = 0; ch._first = false; }
  } else if (ch.state === 'rise') {
    if (ch.t > 0.35) { ch.state = 'idle'; ch.t = 0; }
    if (bowlPoops.length) { ch.state = 'lunge'; ch.t = 0; }
  }
  const eating = ch.state === 'lunge' || ch.state === 'eat';
  const idleSway = Math.sin(time * 1.6) * 0.012;
  let tb = 0.06 + idleSway, tn = 0, tc = 0, ty = clamp(look.x * 0.75 * FRONT, -0.75, 0.75) * (look.x < 0 ? 0.4 : 1), kb = 9;
  if (eating) { tb = 1.4 * FRONT; tn = 0.7 * FRONT + (ch.state === 'eat' ? Math.sin(ch.t * 24) * 0.1 * FRONT : 0); tc = 0.44; ty = 0; kb = 14; }
  else if (ch.state === 'gulp') { tb = 1.3 * FRONT; tn = -0.25 * FRONT; tc = 0.44; ty = 0; kb = 20; }
  if (fw.on || fw.back) {   // à 4 pattes : buste penché, jambes pliées, tête relevée
    const g = Math.min(1, fw.speed / 1.2) + (fw.back ? 0.6 : 0);
    tb = (1.35 + Math.sin(fw.phase * 2) * 0.05 * g) * FRONT; tn = (-0.85 + Math.sin(fw.phase * 2 + 1) * 0.06 * g) * FRONT; tc = 0.52; ty = 0; kb = 10;
  }
  ch.bend = approach(ch.bend, tb, kb, dt); ch.neck = approach(ch.neck, tn, 16, dt); ch.crouch = approach(ch.crouch, tc, 10, dt); ch.yaw = approach(ch.yaw, ty, 6, dt);
  // balancement de bonheur
  ch.wig = approach(ch.wig, 0, 2.2, dt);
  const happy = S.joy > 70 ? (S.joy - 70) / 30 : 0;
  ch.tilt = Math.sin(time * 11) * ch.wig * 0.1 + Math.sin(time * 3) * happy * 0.03 + ((fw.on || fw.back) ? Math.sin(fw.phase) * 0.07 * Math.min(1, fw.speed + (fw.back ? 0.6 : 0)) : 0);
  ch.squash = approach(ch.squash, 0, 5, dt);
  U.uBend.value = ch.bend; U.uNeck.value = ch.neck; U.uYaw.value = ch.yaw; U.uCrouch.value = ch.crouch;
  U.uTilt.value = ch.tilt; U.uSquash.value = ch.squash * Math.sin(ch.squash * 9) * 0.9 + Math.sin(time * 1.7) * 0.05;
  U.uBelly.value = approach(U.uBelly.value, S.belly / 100, 4, dt);

  // joie : décroissance lente, cœurs quand elle est haute
  if (time - lastPet > 2.5) { S.joy = Math.max(0, S.joy - dt * 1.4); }   // sauvé avec le reste, ou à la sortie
  if (S.joy >= 90 && Math.random() < dt * 0.9) { const h = headScreen(); floatText('💖', 'heart', h.x + rnd(-50, 50), h.y); }
  if (S.joy >= 90 && ch.state === 'idle' && bubbleT <= 0 && Math.random() < dt * 0.4) say('😍', 1.4);

  // bulle
  if (bubbleT > 0) { bubbleT -= dt; const h = headScreen(); const b = $('bubble'); b.style.left = h.x + 'px'; b.style.top = (h.y - 50) + 'px'; if (bubbleT <= 0) b.hidden = true; }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').hidden = true; }

  // caméra : léger mouvement + tremblement
  shake = Math.max(0, shake - dt * 2);
  if (fw.on) {
    const p = rig.position, d = 2.3;
    _ct.set(p.x + Math.sin(fw.camYaw) * d, 1.35, p.z + Math.cos(fw.camYaw) * d);
    _ct.x = Math.max(_ct.x, -2.25); _ct.z = Math.max(_ct.z, -0.7);   // pas derrière les murs
    _ca.set(p.x, 0.62, p.z);
  } else { _ct.set(camBase.x + look.x * 0.18, camBase.y - look.y * 0.08, camBase.z); _ca.copy(camLook); }
  if (!camInit) { camInit = true; camPos.copy(_ct); camAim.copy(_ca); }
  const kc = fw.on ? 7 : 4;
  camPos.x = approach(camPos.x, _ct.x, kc, dt); camPos.y = approach(camPos.y, _ct.y, kc, dt); camPos.z = approach(camPos.z, _ct.z, kc, dt);
  camAim.x = approach(camAim.x, _ca.x, kc + 3, dt); camAim.y = approach(camAim.y, _ca.y, kc + 3, dt); camAim.z = approach(camAim.z, _ca.z, kc + 3, dt);
  camera.position.set(camPos.x + (Math.random() - 0.5) * shake * 0.06, camPos.y + (Math.random() - 0.5) * shake * 0.06, camPos.z);
  camera.lookAt(camAim);
  toilet.position.x = (Math.random() - 0.5) * shake * 0.01;

  updateProxies();
  shopTick += dt; if (shopTick > 0.5) { shopTick = 0; if (!$('shop').hidden) refreshShop(); }
  updateHud(false);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // cadrage : sur écran étroit on recule pour garder toilettes + perso dans le champ
  const portrait = w / h < 1;
  camera.fov = portrait ? 58 : 42; camBase.z = portrait ? 4.1 : 3.7;
  camLook.set(portrait ? 0.35 : 0.28, portrait ? 0.9 : 0.78, 0);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* ---------------- chargement du perso ---------------- */
new GLTFLoader().load('/toilettes/models/perso.glb?v=1', (gltf) => {
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    charMesh = o; o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
    const m = o.material; m.roughness = 0.8; m.metalness = 0; injectDeform(m, true); m.needsUpdate = true;
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); injectDeform(dm, false); o.customDepthMaterial = dm;
  });
  rig.add(gltf.scene);
  $('loading').classList.add('done'); setTimeout(() => $('loading').remove(), 600);
  setTimeout(() => say('👋', 1.6), 500);
}, undefined, () => { $('loading').querySelector('p').textContent = 'Impossible de charger le perso. Recharge la page.'; });

$('muteBtn').textContent = S.mute ? '🔇' : '🔊';
setGoldToilet(!!S.up.skin);
buildShop(); updateHud(true);
requestAnimationFrame(frame);

if (location.search.includes('debug')) window.__g = { fw, setFree, S, U, ch, rig, camera, pooped, say, bowlPoops, spawnPoop, setShop, set(o) { Object.assign(ch, o); } };
