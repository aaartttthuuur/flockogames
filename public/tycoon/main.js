import * as THREE from 'three';
import { clock, loadAssets, Perso, Dog, Car, makeToilet, makePoop } from './chars.js';
import * as D from './data.js';
import { fetchBoard, submitScore } from './net.js';

const $ = (id) => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SAVE_KEY = 'flocko-tycoon-v1';

/* ============ état et sauvegarde ============ */
let S;
try { S = D.loadState(JSON.parse(localStorage.getItem(SAVE_KEY) || 'null')); } catch { S = D.freshState(); }
let dirty = false;
const mark = () => { dirty = true; };
function save() { S.lastSeen = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch { /* stockage indisponible */ } dirty = false; }
setInterval(() => { if (dirty) save(); }, 3000);
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
function ensureQuests() { while (S.quests.length < 3) S.quests.push(D.newQuest(S)); }

/* ============ audio ============ */
const AU = { ctx: null, buf: null };
function ac() {
  if (!AU.ctx) {
    try { AU.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
    AU.buf = AU.ctx.createBuffer(1, AU.ctx.sampleRate, AU.ctx.sampleRate);
    const d = AU.buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (AU.ctx.state === 'suspended') AU.ctx.resume();
  return AU.ctx;
}
function tone({ f = 440, f2, t = 0.15, type = 'sine', v = 0.15, delay = 0 }) {
  if (S.mute) return; const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + t);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + t + 0.05);
}
function noise({ t = 0.1, v = 0.2, fc = 1000, q = 1, delay = 0, type = 'lowpass', fc2 }) {
  if (S.mute) return; const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = AU.buf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(fc, t0); if (fc2) f.frequency.exponentialRampToValueAtTime(fc2, t0 + t);
  g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  s.connect(f).connect(g).connect(c.destination); s.start(t0, Math.random() * 0.5); s.stop(t0 + t + 0.05);
}
const sfx = {
  plop: () => { tone({ f: 240, f2: 70, t: 0.2, v: 0.3 }); noise({ t: 0.14, v: 0.2, fc: 700 }); },
  munch: () => { noise({ t: 0.08, v: 0.25, fc: 900, q: 2 }); tone({ f: 150, f2: 80, t: 0.09, type: 'square', v: 0.05 }); },
  gulp: () => tone({ f: 320, f2: 110, t: 0.18, v: 0.2 }),
  coin: () => { tone({ f: 880, t: 0.07, type: 'square', v: 0.05 }); tone({ f: 1320, t: 0.14, type: 'square', v: 0.05, delay: 0.07 }); },
  cash: () => { for (let i = 0; i < 5; i++) tone({ f: 800 + i * 160, t: 0.09, type: 'triangle', v: 0.09, delay: i * 0.06 }); },
  buy: () => { tone({ f: 660, t: 0.08, type: 'triangle', v: 0.14 }); tone({ f: 990, t: 0.08, type: 'triangle', v: 0.14, delay: 0.08 }); tone({ f: 1320, t: 0.2, type: 'triangle', v: 0.14, delay: 0.16 }); },
  nope: () => tone({ f: 200, f2: 120, t: 0.18, type: 'square', v: 0.06 }),
  happy: () => { tone({ f: 520, f2: 820, t: 0.18, v: 0.1 }); tone({ f: 700, f2: 1050, t: 0.18, v: 0.08, delay: 0.1 }); },
  bark: () => { tone({ f: 380, f2: 220, t: 0.12, type: 'sawtooth', v: 0.1 }); },
  fanfare: () => { [523, 659, 784, 1047].forEach((f, i) => tone({ f, t: 0.22, type: 'triangle', v: 0.14, delay: i * 0.12 })); },
};

/* ============ rendu et scène ============ */
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87c9ee); scene.fog = new THREE.Fog(0x87c9ee, 40, 90);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 160);
scene.add(new THREE.HemisphereLight(0xdcecff, 0x7a6a50, 1.25));
const sun = new THREE.DirectionalLight(0xfff0d2, 2.6);
sun.position.set(10, 22, 14); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 16, bottom: -16, near: 1, far: 60 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; scene.add(sun, sun.target);

function tileTex(base, grout, step, rx, ry) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256); g.strokeStyle = grout; g.lineWidth = 4;
  for (let i = 0; i <= 256; i += step) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const PX = 14.5, PZ = 11;                                      // demi-dimensions du terrain
const grass = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ color: 0x5fae4a, roughness: 1 }));
grass.rotation.x = -Math.PI / 2; grass.position.y = -0.02; grass.receiveShadow = true; scene.add(grass);
const plot = new THREE.Mesh(new THREE.PlaneGeometry(PX * 2, PZ * 2), new THREE.MeshStandardMaterial({ map: tileTex('#d9d4c8', '#a39d8e', 64, 14, 11), roughness: 0.85 }));
plot.rotation.x = -Math.PI / 2; plot.receiveShadow = true; scene.add(plot);
const stripeMat = new THREE.MeshStandardMaterial({ color: 0xff7aa8, roughness: 0.6 });
for (const [w, d, x, z] of [[PX * 2, 0.5, 0, -PZ + 0.25], [PX * 2, 0.5, 0, PZ - 0.25], [0.5, PZ * 2, -PX + 0.25, 0], [0.5, PZ * 2, PX - 0.25, 0]]) { const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), stripeMat); s.position.set(x, 0.02, z); scene.add(s); }
// clôture
{
  const rail = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 1.3, 0.2), rail, 80);
  let n = 0; const m = new THREE.Matrix4();
  const add = (x, z) => { m.makeTranslation(x, 0.65, z); post.setMatrixAt(n++, m); };
  for (let x = -PX; x <= PX; x += 2) { add(x, -PZ); if (Math.abs(x) > 3.2) add(x, PZ); }
  for (let z = -PZ + 2; z < PZ; z += 2) { add(-PX, z); add(PX, z); }
  post.count = n; post.castShadow = true; scene.add(post);
  const r = (w, d, x, z, y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), rail); b.position.set(x, y, z); scene.add(b); };
  for (const y of [0.45, 0.95]) { r(PX * 2, 0.08, 0, -PZ, y); r(PX - 3.2, 0.08, -(PX + 3.2) / 2, PZ, y); r(PX - 3.2, 0.08, (PX + 3.2) / 2, PZ, y); r(0.08, PZ * 2, -PX, 0, y); r(0.08, PZ * 2, PX, 0, y); }
}
// arbres décoratifs autour
{
  const trunk = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 }), leaf = new THREE.MeshStandardMaterial({ color: 0x3d9a3d, roughness: 0.9 });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2, rx = 24 + rnd(0, 14), rz = 20 + rnd(0, 12), h = rnd(2.2, 3.6);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, h, 8), trunk), c = new THREE.Mesh(new THREE.SphereGeometry(rnd(1.4, 2.2), 10, 8), leaf);
    t.position.set(Math.cos(a) * rx, h / 2, Math.sin(a) * rz); c.position.set(t.position.x, h + 0.6, t.position.z); c.castShadow = t.castShadow = true; scene.add(t, c);
  }
}

/* ---------- étiquettes (sprites) ---------- */
function makeLabel(w = 1.9, h = 0.95) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 160;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(w, h, 1); sp.userData = { c, tex, key: '' }; sp.renderOrder = 10; return sp;
}
function setLabel(sp, title, sub, color = '#ffd54a', bar = -1) {
  const u = sp.userData, key = title + '|' + sub + '|' + color + '|' + (bar < 0 ? '' : bar.toFixed(2)); if (u.key === key) return; u.key = key;
  const g = u.c.getContext('2d'); g.clearRect(0, 0, 320, 160);
  g.fillStyle = 'rgba(24,14,8,.82)'; g.beginPath(); g.roundRect(6, 14, 308, 132, 26); g.fill();
  g.textAlign = 'center'; g.fillStyle = '#fff4dc'; g.font = '800 34px Outfit, system-ui, sans-serif'; g.fillText(title, 160, 62, 290);
  if (bar >= 0) { g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.roundRect(30, 88, 260, 26, 13); g.fill(); g.fillStyle = color; g.beginPath(); g.roundRect(30, 88, Math.max(26, 260 * bar), 26, 13); g.fill(); g.fillStyle = '#fff'; g.font = '700 22px Outfit, sans-serif'; g.fillText(sub, 160, 109, 250); }
  else { g.fillStyle = color; g.font = '800 40px Outfit, system-ui, sans-serif'; g.fillText(sub, 160, 112, 290); }
  u.tex.needsUpdate = true;
}

/* ============ colliders et joueur ============ */
const colliders = [];                                          // { x, z, r } cercles
const boxes = [];                                              // { x0, x1, z0, z1 }
function resolve(p, r) {
  for (const c of colliders) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r; if (d < m && d > 1e-4) { p.x = c.x + (dx / d) * m; p.z = c.z + (dz / d) * m; } }
  for (const b of boxes) {
    if (p.x > b.x0 - r && p.x < b.x1 + r && p.z > b.z0 - r && p.z < b.z1 + r) {
      const l = p.x - (b.x0 - r), rr = (b.x1 + r) - p.x, t = p.z - (b.z0 - r), bt = (b.z1 + r) - p.z, m = Math.min(l, rr, t, bt);
      if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
    }
  }
  p.x = clamp(p.x, -PX + 0.6, PX - 0.6); p.z = clamp(p.z, -PZ + 0.6, PZ - 0.6);
}

/* ============ monde : stations, usines, caisse, pads ============ */
let A;                                                         // ressources chargées
const FRONT = new THREE.Vector3(-0.9, 0, 0.435).normalize(), FACE_YAW = Math.atan2(FRONT.x, FRONT.z);
const SZ = -8, SX = (k) => -11.9 + k * 3.4;
const EATER_POS = { perso: [0.92, 0.1], gold: [0.92, 0.1], dog: [0.98, 0.05], mega: [1.3, 0.0], car: [1.56, -0.16] };
const pads = [], stations = [];
const dropPool = [];

function makePad(id, x, z, size = 1.0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(size, size, 0.14, 24), new THREE.MeshStandardMaterial({ color: 0x41d36b, roughness: 0.4, emissive: 0x0a3a14, emissiveIntensity: 0.6 }));
  disc.position.y = 0.07; disc.receiveShadow = true; g.add(disc);
  const label = makeLabel(); label.position.y = 1.7; g.add(label);
  const pad = { id, x, z, r: size * 0.95, g, disc, label, inside: false, tick: 0, enter: () => {}, refresh: () => {}, size };
  pads.push(pad); return pad;
}
function padColor(pad, ok, special) { pad.disc.material.color.set(special || (ok ? 0x41d36b : 0xe5484d)); pad.disc.material.emissive.set(special ? 0x3a2a00 : ok ? 0x0a3a14 : 0x3a0a0a); }

/* ---- stations de toilettes ---- */
function makeEater(tier) {
  const id = D.TIERS[tier].id, [px, pz] = EATER_POS[id];
  let obj, upd;
  if (id === 'perso' || id === 'gold') { obj = new Perso(A, { gold: id === 'gold', shadow: true }); upd = (dt, t, m) => obj.update(dt, t, { move: 0, eat: m.eat, chewing: m.chewing }); }
  else if (id === 'dog' || id === 'mega') { obj = new Dog(A, { scale: id === 'mega' ? 1.5 : 1, tongues: id === 'mega' ? 9 : 7, shadow: true }); upd = (dt, t, m) => obj.update(dt, t, { move: 0, eat: m.eat, excited: m.chewing ? 0.7 : 0.15 }); }
  else { obj = new Car(A, { shadow: true }); upd = (dt, t, m) => obj.update(dt, t, { move: 0, eat: m.eat }); }
  obj.group.position.set(px, 0, pz); obj.group.rotation.y = FACE_YAW;
  return { obj, group: obj.group, upd, wx: 0, wz: 0 };
}
function buildStation(k) {
  const g = new THREE.Group(); g.position.set(SX(k), 0, SZ); scene.add(g);
  const real = makeToilet(false), gold = makeToilet(true), ghost = makeToilet(false);
  ghost.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.22; o.material.depthWrite = false; o.castShadow = false; } });
  g.add(real, gold, ghost);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xb9c4cf, metalness: 0.4, roughness: 0.4, side: THREE.DoubleSide }));
  tube.position.set(0, 3.0, 0.08); g.add(tube);
  const st = { k, g, real, gold, ghost, tube, eater: null, eaterTier: -2, state: 'wait', timer: rnd(0, 1.5), poop: null, vy: 0, eatT: 0, bites: 0, manual: false, lead: 0, chewing: false };
  const pad = makePad('st' + k, SX(k), SZ + 3.1, 0.95); st.pad = pad;
  pad.enter = () => {
    const tier = S.stations[k];
    if (tier < 0) { const c = D.STATION_COST[k]; if (S.cash >= c) { S.cash -= c; S.stations[k] = 0; sfx.buy(); burstAt(g.position, '🚽 Nouveau !'); mark(); refreshAll(); } else if (!pad.inside) sfx.nope(); }
    else if (tier < D.TIERS.length - 1) { const c = D.tierCost(tier + 1, k); if (S.cash >= c) { S.cash -= c; S.stations[k] = tier + 1; sfx.buy(); sfx.bark(); burstAt(g.position, D.TIERS[tier + 1].icon + ' ' + D.TIERS[tier + 1].name); mark(); refreshAll(); } else if (!pad.inside) sfx.nope(); }
  };
  pad.refresh = () => {
    const tier = S.stations[k];
    if (tier < 0) { const c = D.STATION_COST[k]; setLabel(pad.label, `🚽 Toilette n°${k + 1}`, '$' + D.fmt(c), S.cash >= c ? '#b6ffb0' : '#ff9c9c'); padColor(pad, S.cash >= c); pad.g.visible = true; }
    else if (tier < D.TIERS.length - 1) { const n = D.TIERS[tier + 1], c = D.tierCost(tier + 1, k); setLabel(pad.label, `${n.icon} ${n.name}  ×${n.mult}`, '$' + D.fmt(c), S.cash >= c ? '#b6ffb0' : '#ff9c9c'); padColor(pad, S.cash >= c, S.cash >= c ? 0x41d36b : 0xe5484d); pad.g.visible = true; }
    else pad.g.visible = false;
  };
  stations.push(st); return st;
}
function syncStation(st) {
  const tier = S.stations[st.k], owned = tier >= 0;
  st.real.visible = owned && tier < 3; st.gold.visible = owned && tier >= 3; st.ghost.visible = !owned; st.tube.visible = owned;
  if (st.eaterTier !== tier) {
    if (st.eater) { st.g.remove(st.eater.group); }
    st.eater = owned ? makeEater(tier) : null; if (st.eater) st.g.add(st.eater.group);
    st.eaterTier = tier;
  }
}
function stationUpdate(st, dt, t) {
  const tier = S.stations[st.k]; if (tier < 0 || !st.eater) return;
  const eatTime = D.TIERS[tier].eat;
  if (st.state === 'wait') {
    st.timer += dt;
    if (st.timer >= Math.max(0.1, D.stationCycle(S, tier) - 0.55 - eatTime)) dropPoop(st, false);
  } else if (st.state === 'fall') {
    st.vy -= 11 * dt; st.poop.position.y += st.vy * dt; st.poop.rotation.y += dt * 3;
    if (st.poop.position.y < 1.5) st.lead = 1;
    if (st.poop.position.y <= 0.26) { st.poop.position.y = 0.26; st.state = 'eat'; st.eatT = 0; st.bites = 0; sfx.plop(); splash(st); }
  } else if (st.state === 'eat') {
    st.eatT += dt; st.chewing = true; st.lead = 1;
    const bite = Math.floor((st.eatT / eatTime) * 3);
    if (bite > st.bites) { st.bites = bite; sfx.munch(); }
    st.poop.scale.setScalar(Math.max(0.05, 1 - (st.eatT / eatTime) * 0.9));
    if (st.eatT >= eatTime) { sfx.gulp(); eaten(st, tier); scene.remove(st.poop); st.poop = null; st.state = 'wait'; st.timer = 0; st.chewing = false; st.lead = 0; }
  }
  st.eater.upd(dt, t, { eat: st.state === 'fall' && st.poop.position.y > 1.5 ? 0 : st.lead, chewing: st.chewing });
}
function dropPoop(st, manual) {
  const tier = S.stations[st.k], gold = Math.random() < 0.04;
  st.poop = makePoop(gold, 1.3); st.poop.userData = { gold }; st.poop.position.set(SX(st.k), 3.5, SZ + 0.08); scene.add(st.poop);
  st.state = 'fall'; st.vy = 0; st.manual = manual; st.timer = 0;
  if (manual) tone({ f: 90, f2: 150, t: 0.2, type: 'sawtooth', v: 0.06 });
}
function eaten(st, tier) {
  const gold = st.poop.userData.gold; let v = D.poopValue(S, tier) * (gold ? 10 : 1);
  if (st.manual) v *= D.manualMult(S);
  v = Math.max(1, Math.round(v));
  S.stats.eaten++; if (gold) S.stats.golden++;
  if (st.manual || S.up.magnet) addCash(v); else addRegister(v);
  popAt(new THREE.Vector3(SX(st.k) + 0.6, 1.9, SZ + 0.2), '+' + D.fmt(v) + (st.manual ? ' ⚡' : ''), gold ? 'big' : 'coin');
  if (gold) sfx.fanfare(); else sfx.coin();
  questEvent('eat', 1); mark();
}
function splash(st) {
  let n = 0;
  for (const d of dropPool) if (d.life <= 0 && n < 8) { n++; d.life = rnd(0.5, 0.9); d.m.visible = true; d.m.position.set(SX(st.k) + rnd(-0.08, 0.08), 0.26, SZ + 0.08 + rnd(-0.08, 0.08)); d.v.set(rnd(-0.7, 0.7), rnd(1.4, 2.5), rnd(-0.7, 0.7)); }
}

/* ---- caisse, usines, renaissance ---- */
let regLabel, regPad;
function buildRegister() {
  const x = 11.5, z = 6.2, g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 1.4), new THREE.MeshStandardMaterial({ color: 0x3a8dde, roughness: 0.4 })); body.position.y = 0.65; body.castShadow = body.receiveShadow = true; g.add(body);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 0.2), new THREE.MeshStandardMaterial({ color: 0x1b2a3a, emissive: 0x1d6f3a, emissiveIntensity: 0.9 })); top.position.set(0, 1.6, -0.3); top.rotation.x = -0.3; g.add(top);
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 20), new THREE.MeshStandardMaterial({ color: 0xffd54a, metalness: 0.9, roughness: 0.25 })); coin.rotation.x = Math.PI / 2; coin.position.set(0, 2.5, 0); coin.userData.spin = true; g.add(coin); regSpin = coin;
  boxes.push({ x0: x - 1.2, x1: x + 1.2, z0: z - 0.8, z1: z + 0.8 });
  regLabel = makeLabel(2.4, 1.2); regLabel.position.set(0, 3.5, 0); g.add(regLabel);
  regPad = makePad('reg', x, z - 2.5, 1.0);
  regPad.enter = () => { if (S.register >= 1) { const v = S.register; S.register = 0; addCash(v, true); sfx.cash(); popAt(new THREE.Vector3(x, 3, z), '+$' + D.fmt(v), 'big'); mark(); } };
  regPad.refresh = () => { const cap = D.registerCap(S); setLabel(regPad.label, '🧾 Encaisser', '$' + D.fmt(S.register), '#b6ffb0'); padColor(regPad, true, 0x3aa0ff); setLabel(regLabel, 'Caisse', `${D.fmt(S.register)} / ${D.fmt(cap)}`, S.register >= cap ? '#ff9c9c' : '#ffd54a', clamp(S.register / cap, 0, 1)); };
}
let regSpin;
const machines = [];
function buildFactory() {
  D.LINES.forEach((line, i) => {
    const z = 0.2 + i * 3.4, x = -12.6, g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    const col = [0xff7aa8, 0x3aa0ff, 0xffa63a][i];
    const body = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 2.6), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })); body.position.y = 1.2; body.castShadow = body.receiveShadow = true; g.add(body);
    const chim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.35, 1.2, 10), new THREE.MeshStandardMaterial({ color: 0x555b61, roughness: 0.7 })); chim.position.set(-0.8, 3, 0); chim.castShadow = true; g.add(chim);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0x000000 })); lamp.position.set(1.1, 2.6, 0); g.add(lamp);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 1.1), new THREE.MeshStandardMaterial({ map: stripeTex(), roughness: 0.9 })); belt.position.set(3.2, 0.32, 0); g.add(belt);
    const label = makeLabel(2.6, 1.3); label.position.set(0, 4.3, 0); g.add(label);
    boxes.push({ x0: x - 1.5, x1: x + 1.5, z0: z - 1.3, z1: z + 1.3 });
    const pad = makePad('ln' + i, -7.4, z, 0.95);
    pad.enter = () => { const L = S.lines[line.id]; if (L.owned) return; if (S.cash >= line.unlock) { S.cash -= line.unlock; L.owned = true; sfx.buy(); sfx.fanfare(); burstAt(g.position, line.icon + ' ' + line.name); mark(); refreshAll(); } else if (!pad.inside) sfx.nope(); };
    pad.refresh = () => { const L = S.lines[line.id]; if (L.owned) { pad.g.visible = false; return; } pad.g.visible = true; setLabel(pad.label, `${line.icon} ${line.name}`, '$' + D.fmt(line.unlock), S.cash >= line.unlock ? '#b6ffb0' : '#ff9c9c'); padColor(pad, S.cash >= line.unlock); };
    machines.push({ line, i, z, g, lamp, label, belt, progress: 0, pad });
  });
}
let _stripe;
function stripeTex() {
  if (_stripe) return _stripe;
  const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#2d3035'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#ffd54a';
  for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 12, 32);
  _stripe = new THREE.CanvasTexture(c); _stripe.wrapS = _stripe.wrapT = THREE.RepeatWrapping; _stripe.repeat.set(6, 1); _stripe.colorSpace = THREE.SRGBColorSpace; return _stripe;
}
let rebPad;
function buildRebirth() {
  const x = 11.5, z = 0.5, g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.5, 20), new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.6 })); base.position.y = 0.25; g.add(base);
  const trophy = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.3, 12), new THREE.MeshStandardMaterial({ color: 0xffd54a, metalness: 1, roughness: 0.2 })); trophy.position.y = 1.2; trophy.rotation.x = Math.PI; g.add(trophy); trophy.userData.spin = true; rebSpin = trophy;
  colliders.push({ x, z, r: 1.1 });
  rebPad = makePad('reb', x, z + 2.7, 1.0);
  rebPad.enter = () => {
    const c = D.rebirthCost(S.rebirths);
    if (S.cash < c) { if (!rebPad.inside) sfx.nope(); return; }
    if (rebPad.busy) return; rebPad.busy = true;
    const ok = confirm(`Renaissance : tu perds ton argent, tes toilettes et tes usines, mais tu gagnes un bonus permanent de +50 % (×${(1 + 0.5 * (S.rebirths + 1)).toFixed(1)}). Continuer ?`);
    rebPad.busy = false; if (!ok) { rebPad.inside = true; return; }
    doRebirth();
  };
  rebPad.refresh = () => { const c = D.rebirthCost(S.rebirths); setLabel(rebPad.label, `⭐ Renaissance ×${(1 + 0.5 * (S.rebirths + 1)).toFixed(1)}`, '$' + D.fmt(c), S.cash >= c ? '#ffe27a' : '#ff9c9c'); padColor(rebPad, S.cash >= c, 0xffc83a); };
}
let rebSpin;

/* ============ unités (le parc) ============ */
const units = [];                                              // visuels : { id, obj, g, x, z, tx, tz, wait, spd, excited, petCd }
const VISIBLE_MAX = 36, PARK = { x0: -5.5, x1: 9, z0: -3.2, z1: 8.8 };
function unitOf(id) {
  if (id === 'perso') { const o = new Perso(A, { scale: 0.6 }); return { obj: o, upd: (dt, t, m) => o.update(dt, t, { move: m.move, wiggle: m.excited, squash: m.excited * 0.5 }), g: o.group }; }
  if (id === 'car') { const o = new Car(A, { scale: 0.62 }); return { obj: o, upd: (dt, t, m) => o.update(dt, t, { move: m.move, eat: 0 }), g: o.group }; }
  const o = new Dog(A, { scale: 0.7, tongues: 8 }); return { obj: o, upd: (dt, t, m) => o.update(dt, t, { move: m.move, eat: 0, excited: Math.max(0.25, m.excited) }), g: o.group };
}
function spawnUnit(id, atBelt) {
  const u = unitOf(id), m = machines[D.LINES.findIndex((l) => l.id === id)];
  Object.assign(u, { id, x: atBelt ? -10.2 : rnd(PARK.x0, PARK.x1), z: atBelt ? m.z : rnd(PARK.z0, PARK.z1), wait: 0, spd: id === 'car' ? rnd(2.6, 3.4) : id === 'dog' ? rnd(3, 4.2) : rnd(1.6, 2.4), excited: 0, petCd: 0 });
  u.tx = rnd(PARK.x0, PARK.x1); u.tz = rnd(PARK.z0, PARK.z1);
  u.g.position.set(u.x, 0, u.z); scene.add(u.g); units.push(u); return u;
}
function updateUnit(u, dt, t) {
  u.excited = Math.max(0, u.excited - dt * 0.7); u.petCd = Math.max(0, u.petCd - dt);
  let move = 0;
  if (u.wait > 0) u.wait -= dt;
  else {
    const dx = u.tx - u.x, dz = u.tz - u.z, d = Math.hypot(dx, dz);
    if (d < 0.3) { u.wait = rnd(0.4, 2.8); u.tx = rnd(PARK.x0, PARK.x1); u.tz = rnd(PARK.z0, PARK.z1); }
    else { const sp = u.spd * (1 + u.excited * 0.6) * dt; u.x += (dx / d) * sp; u.z += (dz / d) * sp; move = 1; u.g.rotation.y = Math.atan2(dx, dz); }
  }
  u.g.position.set(u.x, u.excited > 0.3 ? Math.abs(Math.sin(t * 9)) * 0.25 : 0, u.z);
  u.upd(dt, t, { move, excited: u.excited });
}
function resetUnits() {
  for (const u of units) scene.remove(u.g); units.length = 0;
  let left = VISIBLE_MAX;
  for (const l of D.LINES) { const n = Math.min(S.lines[l.id].units, Math.floor(left)); for (let i = 0; i < n; i++) spawnUnit(l.id, false); left -= n; }
}

/* ============ économie : encaissement, quêtes ============ */
function addCash(v, fromRegister) {
  S.cash += v; S.runEarned += v; S.lifetime += v; questEvent('earn', v);
}
function addRegister(v) { const cap = D.registerCap(S); S.register = Math.min(cap, S.register + v); }
function questEvent(type, amount) {
  const done = D.progressQuests(S, type, amount);
  for (const r of done) { addCash(r); sfx.fanfare(); toast('📜 Quête terminée : +$' + D.fmt(r)); }
  if (done.length) renderQuests();
}
function doRebirth() {
  const wasLife = S.lifetime;
  S = D.rebirth(S); ensureQuests(); save();
  sfx.fanfare(); toast(`⭐ Renaissance n°${S.rebirths} ! Tous tes gains sont ×${(1 + 0.5 * S.rebirths).toFixed(1)}`);
  for (const st of stations) { if (st.poop) { scene.remove(st.poop); st.poop = null; } st.state = 'wait'; st.timer = 0; st.eaterTier = -2; }
  player.x = 0; player.z = 8.5; resetUnits(); refreshAll(); renderUpgrades(); renderQuests(); pushScore(true);
  void wasLife;
}

/* ============ joueur, compagnon, caméra ============ */
const player = { x: 0, z: 8.5, yaw: 0, heading: Math.PI, speed: 0, obj: null, g: null };
const pet = { obj: null, x: 1.5, z: 9.5 };
const cam = { yaw: 0, pitch: 0.55, dist: 9.5, tx: 0, tz: 8.5 };
function buildPlayer() {
  if (player.g) scene.remove(player.g);
  if (S.avatar === 'dog') { player.obj = new Dog(A, { scale: 1, tongues: 9, shadow: true }); player.upd = (dt, t, m) => player.obj.update(dt, t, { move: m.move, eat: 0, excited: 0.5 }); }
  else { player.obj = new Perso(A, { scale: 0.85, shadow: true }); player.upd = (dt, t, m) => player.obj.update(dt, t, { move: m.move, wiggle: 0 }); }
  player.g = player.obj.group; player.g.position.set(player.x, 0, player.z); scene.add(player.g);
  if (pet.obj) { scene.remove(pet.obj.group); pet.obj = null; }
  if (S.up.pet && S.avatar !== 'dog') { pet.obj = new Dog(A, { scale: 0.65, tongues: 9, shadow: true }); scene.add(pet.obj.group); }
}
const keys = new Set(); const joy = { x: 0, y: 0 };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (k === 'e' && !e.repeat) interact();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
const down = (...ks) => ks.some((k) => keys.has(k));
function inputVec() {
  let fx = (down('z', 'w', 'arrowup') ? 1 : 0) - (down('s', 'arrowdown') ? 1 : 0), rx = (down('d', 'arrowright') ? 1 : 0) - (down('q', 'a', 'arrowleft') ? 1 : 0);
  fx += -joy.y; rx += joy.x; const l = Math.hypot(fx, rx); if (l > 1) { fx /= l; rx /= l; } return [fx, rx];
}
// orbite caméra : glisser sur la scène
let dragging = null;
canvas.addEventListener('pointerdown', (e) => { ac(); if (e.target === canvas && !(touchUI && e.clientX < 190 && e.clientY > innerHeight - 220)) { dragging = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.classList.add('drag'); canvas.setPointerCapture?.(e.pointerId); } });
canvas.addEventListener('pointermove', (e) => { if (!dragging || e.pointerId !== dragging.id) return; cam.yaw -= (e.clientX - dragging.x) * 0.006; cam.pitch = clamp(cam.pitch + (e.clientY - dragging.y) * 0.004, 0.18, 1.15); dragging.x = e.clientX; dragging.y = e.clientY; });
const endDrag = (e) => { if (dragging && e.pointerId === dragging.id) { dragging = null; canvas.classList.remove('drag'); } };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.dist = clamp(cam.dist + e.deltaY * 0.01, 5, 16); }, { passive: false });

/* ---------- interaction (E) ---------- */
function nearestUnit() { let best = null, bd = 2.6; for (const u of units) { const d = Math.hypot(u.x - player.x, u.z - player.z); if (d < bd) { bd = d; best = u; } } return best; }
function nearestStation() { let best = null, bd = 2.4; for (const st of stations) { if (S.stations[st.k] < 0) continue; const d = Math.hypot(SX(st.k) + 0.4 - player.x, SZ + 0.6 - player.z); if (d < bd) { bd = d; best = st; } } return best; }
function interact() {
  ac();
  const u = nearestUnit();
  if (u && u.petCd <= 0) {
    u.petCd = 8; u.excited = 1.2; u.wait = 0.8;
    const tip = Math.max(1, Math.round(D.petTip(S, u.id))); addCash(tip); S.stats.pets++; mark();
    popAt(new THREE.Vector3(u.x, 1.6, u.z), '💖 +' + D.fmt(tip), 'heart'); sfx.happy(); if (u.id === 'dog') sfx.bark();
    questEvent('pet', 1); return;
  }
  const st = nearestStation();
  if (st && st.state === 'wait') { dropPoop(st, true); return; }
  sfx.nope();
}
$('actBtn')?.addEventListener('pointerdown', (e) => { e.preventDefault(); interact(); });

/* ---------- joystick tactile ---------- */
const touchUI = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (touchUI) {
  $('touch').hidden = false; $('hud').classList.add('is-touch');
  const stick = $('stick'), knob = $('knob'); let sid = null;
  const set = (e) => { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2); const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } joy.x = dx; joy.y = dy; knob.style.transform = `translate(${dx * 36}px,${dy * 36}px)`; };
  stick.addEventListener('pointerdown', (e) => { e.preventDefault(); sid = e.pointerId; stick.setPointerCapture(sid); set(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) set(e); });
  const rel = (e) => { if (e.pointerId === sid) { sid = null; joy.x = joy.y = 0; knob.style.transform = ''; } };
  stick.addEventListener('pointerup', rel); stick.addEventListener('pointercancel', rel);
}

/* ============ effets 2D ============ */
const _p = new THREE.Vector3();
function screenOf(v) { _p.copy(v).project(camera); return [(_p.x * 0.5 + 0.5) * innerWidth, (-_p.y * 0.5 + 0.5) * innerHeight, _p.z < 1]; }
function popAt(v, txt, cls) {
  const [x, y, ok] = screenOf(v); if (!ok) return;
  const el = document.createElement('span'); el.className = 'fl ' + cls; el.textContent = txt; el.style.left = x + 'px'; el.style.top = y + 'px'; $('fx').appendChild(el);
  el.addEventListener('animationend', () => el.remove()); setTimeout(() => el.remove(), 2400);
}
const burstAt = (v, txt) => popAt(new THREE.Vector3(v.x, 2.4, v.z), txt, 'big');
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; toastT = 3.4; }

/* ============ interface ============ */
const hc = {}; const setText = (id, v) => { if (hc[id] !== v) { hc[id] = v; $(id).textContent = v; } };
function updateHud() {
  setText('cash', D.fmt(S.cash)); setText('rate', D.fmt(D.incomePerSec(S)) + ' $/s');
  const cap = D.registerCap(S), full = S.register >= cap && !S.up.magnet;
  const r = $('regTxt'); const txt = S.up.magnet ? '🧲 Aimant actif' : `Caisse ${D.fmt(S.register)}${full ? ' PLEINE' : ''}`; if (hc.reg !== txt) { hc.reg = txt; r.textContent = txt; r.className = full ? 'full' : ''; }
}
let tab = 'up';
function renderUpgrades() {
  const ul = $('upList'); ul.innerHTML = '';
  for (const u of D.UPGRADES) {
    const lvl = S.up[u.id], maxed = lvl >= u.max, c = D.upgradeCost(u, lvl);
    const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.disabled = maxed || S.cash < c;
    b.innerHTML = `<span class="ico">${u.icon}</span><span class="nm"></span><span class="pr"></span><span class="ds"></span>`;
    b.querySelector('.nm').textContent = u.name + (u.max > 1 ? ` · niv. ${lvl}` : maxed ? ' ✓' : '');
    b.querySelector('.pr').textContent = maxed ? 'MAX' : '$' + D.fmt(c); b.querySelector('.ds').textContent = u.desc;
    b.addEventListener('click', () => buyUpgrade(u)); li.appendChild(b); ul.appendChild(li);
  }
}
function buyUpgrade(u) {
  const lvl = S.up[u.id], c = D.upgradeCost(u, lvl);
  if (lvl >= u.max || S.cash < c) { sfx.nope(); return; }
  S.cash -= c; S.up[u.id]++; sfx.buy(); mark();
  if (u.id === 'pet') { buildPlayer(); toast('🐕 Ton chien fou te suit partout !'); }
  refreshAll(); renderUpgrades(); renderOpts();
}
function renderQuests() {
  const ul = $('questList'); ul.innerHTML = '';
  for (const q of S.quests) {
    const li = document.createElement('li'), d = document.createElement('div'); d.className = 'q';
    d.innerHTML = '<span class="ico">📜</span><span class="nm"></span><span class="pr"></span><div class="bar"><i></i></div>';
    d.querySelector('.nm').textContent = D.questText(q); d.querySelector('.pr').textContent = '+$' + D.fmt(q.reward);
    d.querySelector('i').style.width = Math.min(100, (q.p / q.target) * 100) + '%'; li.appendChild(d); ul.appendChild(li);
  }
}
function renderOpts() { $('nameInput').value = S.name; $('avatarBtn').hidden = !S.up.pet; $('avatarBtn').textContent = S.avatar === 'dog' ? '🧑 Jouer en perso' : '🐶 Jouer en chien fou'; }
function openTab(t) {
  tab = t; for (const b of document.querySelectorAll('.tabs [role=tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === t));
  for (const s of document.querySelectorAll('.drawer section')) s.hidden = s.dataset.pane !== t;
  if (t === 'up') renderUpgrades(); if (t === 'quests') renderQuests(); if (t === 'opts') renderOpts(); if (t === 'board') loadBoard();
}
function setDrawer(open) { $('drawer').hidden = !open; $('menuBtn').setAttribute('aria-expanded', String(open)); if (open) openTab(tab); }
$('menuBtn').addEventListener('click', () => setDrawer($('drawer').hidden));
$('drawerClose').addEventListener('click', () => setDrawer(false));
for (const b of document.querySelectorAll('.tabs [role=tab]')) b.addEventListener('click', () => openTab(b.dataset.tab));
$('muteBtn').addEventListener('click', () => { S.mute = !S.mute; $('muteBtn').textContent = S.mute ? '🔇' : '🔊'; mark(); if (!S.mute) sfx.happy(); });
$('resetBtn').addEventListener('click', () => { if (confirm('Tout effacer (y compris ta progression) et recommencer à zéro ?')) { const name = S.name; S = D.freshState(); S.name = name; ensureQuests(); save(); location.reload(); } });
$('avatarBtn').addEventListener('click', () => { S.avatar = S.avatar === 'dog' ? 'perso' : 'dog'; mark(); buildPlayer(); renderOpts(); });
function setName(n) { n = String(n || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 16); if (n.length < 2) { toast('Pseudo trop court (2 caractères minimum).'); return false; } S.name = n; mark(); save(); pushScore(true); return true; }
$('nameSave').addEventListener('click', () => { if (setName($('nameInput').value)) toast('Pseudo enregistré ✓'); });
$('nameForm').addEventListener('submit', (e) => { e.preventDefault(); if (setName($('nameFirst').value)) $('nameModal').hidden = true; });

/* ---------- classement ---------- */
let boardBusy = false, lastBoard = 0;
async function loadBoard() {
  if (boardBusy) return; boardBusy = true; $('boardNote').textContent = 'Chargement…';
  try {
    if (S.name) await submitScore(S, D.totalUnits(S)).catch(() => {});
    const r = await fetchBoard(50), ol = $('boardList'); ol.innerHTML = '';
    for (const p of r.list) {
      const li = document.createElement('li'); if (p.me) li.className = 'me';
      const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = p.rank <= 3 ? ['🥇', '🥈', '🥉'][p.rank - 1] : '#' + p.rank;
      const nm = document.createElement('span'); nm.textContent = p.name; if (p.rebirths) { const s = document.createElement('small'); s.textContent = ' ⭐' + p.rebirths; nm.appendChild(s); }
      const sc = document.createElement('span'); sc.className = 'sc'; sc.textContent = '$' + D.fmt(p.earned);
      li.append(rk, nm, sc); ol.appendChild(li);
    }
    $('boardMe').textContent = r.me ? `Ton rang : #${r.me.rank} sur ${r.total} · $${D.fmt(r.me.earned)}` : `${r.total} joueur${r.total > 1 ? 's' : ''} au classement`;
    $('boardNote').textContent = 'Classé selon l’argent gagné au total (toutes renaissances confondues). Mis à jour toutes les 20 s.';
  } catch { $('boardNote').textContent = 'Classement indisponible pour le moment.'; }
  boardBusy = false; lastBoard = performance.now();
}
let lastSent = -1;
async function pushScore(force) {
  if (!S.name) return; const life = Math.floor(S.lifetime);
  if (!force && life === lastSent) return; lastSent = life;
  try { await submitScore(S, D.totalUnits(S)); } catch { lastSent = -1; }
}
setInterval(() => { pushScore(false); if (!$('drawer').hidden && tab === 'board' && performance.now() - lastBoard > 18000) loadBoard(); }, 20000);

function refreshAll() {
  for (const st of stations) { syncStation(st); st.pad.refresh(); }
  for (const m of machines) m.pad.refresh();
  regPad.refresh(); rebPad.refresh(); updateHud();
  if (!$('drawer').hidden && tab === 'up') { for (const [i, b] of [...document.querySelectorAll('#upList button')].entries()) { const u = D.UPGRADES[i], lvl = S.up[u.id]; b.disabled = lvl >= u.max || S.cash < D.upgradeCost(u, lvl); } }
}

/* ============ monde : or tombé du ciel ============ */
let goldPoop = null, goldT = rnd(40, 70);
function spawnGolden() {
  const g = makePoop(true, 3.2); g.position.set(rnd(-4, 9), 0.4, rnd(-2, 8)); const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.5, 16, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.3, depthWrite: false })); beam.position.y = 8; g.add(beam); beam.scale.setScalar(1 / 3.2);
  scene.add(g); goldPoop = { g, life: 40 }; toast('✨ Un caca doré est apparu dans ta base !');
}

/* ============ boucle ============ */
const _fwd = new THREE.Vector3();
let hudT = 0, refT = 0, ctxT = 0, prodT = 0, walkAnim = 0;
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05); last = now; const t = now / 1000; clock.t.value = t;

  // déplacement
  const [fx, rx] = inputVec(), sprint = down('shift') ? 1.5 : 1, mv = Math.hypot(fx, rx);
  const fwdX = -Math.sin(cam.yaw), fwdZ = -Math.cos(cam.yaw), rgtX = -fwdZ, rgtZ = fwdX;
  if (mv > 0.05) {
    const sp = (S.avatar === 'dog' ? 8.5 : 6.8) * sprint, vx = (fwdX * fx + rgtX * rx), vz = (fwdZ * fx + rgtZ * rx);
    player.x += vx * sp * dt; player.z += vz * sp * dt; const th = Math.atan2(vx, vz);
    let d = th - player.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; player.heading += d * Math.min(1, dt * 14);
  }
  const p = { x: player.x, z: player.z }; resolve(p, 0.45); player.x = p.x; player.z = p.z;
  player.g.position.set(player.x, 0, player.z); player.g.rotation.y = player.heading;
  player.upd(dt, t, { move: Math.min(1, mv) * (sprint > 1 ? 1 : 0.8) });
  if (pet.obj) {
    const bx = player.x - Math.sin(player.heading) * 1.7 + Math.cos(player.heading) * 0.9, bz = player.z - Math.cos(player.heading) * 1.7 - Math.sin(player.heading) * 0.9;
    const dx = bx - pet.x, dz = bz - pet.z, d = Math.hypot(dx, dz), mvp = d > 0.5 ? 1 : 0;
    if (d > 0.05) { const sp = Math.min(d, (4 + d * 2) * dt); pet.x += (dx / d) * sp; pet.z += (dz / d) * sp; }
    if (mvp) pet.obj.group.rotation.y = Math.atan2(dx, dz);
    pet.obj.group.position.set(pet.x, 0, pet.z); pet.obj.update(dt, t, { move: mvp, eat: 0, excited: 0.6 });
  }

  // pads
  for (const pad of pads) {
    if (!pad.g.visible) { pad.inside = false; continue; }
    const inside = Math.abs(player.x - pad.x) < pad.r && Math.abs(player.z - pad.z) < pad.r;
    pad.tick -= dt;
    if (inside && pad.tick <= 0) { pad.enter(); pad.tick = pad.id === 'reg' ? 0.5 : 0.35; }
    pad.inside = inside; pad.disc.position.y = 0.07 - (inside ? 0.03 : 0);
  }

  // stations, usines, unités
  for (const st of stations) stationUpdate(st, dt, t);
  prodT += dt;
  for (const m of machines) {
    const L = S.lines[m.line.id], owned = L.owned, full = D.totalUnits(S) >= D.parkCap(S);
    if (owned && !full) { m.progress += dt / D.lineInterval(S, m.line); if (m.progress >= 1) { m.progress = 0; L.units++; S.stats.produced++; if (units.length < VISIBLE_MAX) spawnUnit(m.line.id, true); sfx.coin(); questEvent('produce', 1); mark(); refreshAll(); } }
    m.lamp.material.emissive.set(owned ? (full ? 0xff3a3a : 0x3aff6a) : 0x000000); m.lamp.material.color.set(owned ? 0x55ff88 : 0x333333);
    m.belt.material.map.offset.x -= owned && !full ? dt * 0.8 : 0;
    if (prodT > 0.25) setLabel(m.label, owned ? `${m.line.icon} ${m.line.name}` : '🔒 ' + m.line.name, owned ? (full ? 'Parc plein !' : `${L.units} en service`) : 'À débloquer', full ? '#ff9c9c' : '#9ae66e', owned && !full ? m.progress : -1);
  }
  if (prodT > 0.25) prodT = 0;
  for (const u of units) updateUnit(u, dt, t);
  const unitIncome = D.LINES.reduce((n, l) => n + S.lines[l.id].units * D.unitRate(S, l.id), 0) * dt;
  if (unitIncome > 0) { if (S.up.magnet) addCash(unitIncome); else addRegister(unitIncome); }
  regSpin.rotation.z += dt * 2; rebSpin.rotation.y += dt * 1.5;

  // caca doré
  goldT -= dt; if (!goldPoop && goldT <= 0) { spawnGolden(); goldT = rnd(60, 100); }
  if (goldPoop) {
    goldPoop.life -= dt; goldPoop.g.rotation.y += dt * 2; goldPoop.g.position.y = 0.4 + Math.sin(t * 3) * 0.15;
    if (Math.hypot(goldPoop.g.position.x - player.x, goldPoop.g.position.z - player.z) < 1.3) { const v = Math.max(200, Math.round(D.incomePerSec(S) * 90)); addCash(v); S.stats.golden++; sfx.fanfare(); popAt(goldPoop.g.position.clone().setY(2), '+$' + D.fmt(v), 'big'); scene.remove(goldPoop.g); goldPoop = null; mark(); }
    else if (goldPoop.life <= 0) { scene.remove(goldPoop.g); goldPoop = null; }
  }
  for (const d of dropPool) if (d.life > 0) { d.life -= dt; d.v.y -= 9 * dt; d.m.position.addScaledVector(d.v, dt); if (d.life <= 0 || d.m.position.y < 0.2) { d.life = 0; d.m.visible = false; } }

  // caméra
  cam.tx += (player.x - cam.tx) * Math.min(1, dt * 8); cam.tz += (player.z - cam.tz) * Math.min(1, dt * 8);
  const cp = Math.cos(cam.pitch), sp2 = Math.sin(cam.pitch);
  camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist, 1.2 + sp2 * cam.dist, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
  camera.lookAt(cam.tx, 1.1, cam.tz);

  // interface
  hudT += dt; refT += dt; ctxT += dt;
  if (hudT > 0.15) { hudT = 0; updateHud(); regPad.refresh(); }
  if (refT > 0.4) { refT = 0; for (const st of stations) st.pad.refresh(); for (const m of machines) m.pad.refresh(); rebPad.refresh(); if (!$('drawer').hidden && tab === 'up') for (const [i, b] of [...document.querySelectorAll('#upList button')].entries()) { const u = D.UPGRADES[i], lvl = S.up[u.id]; b.disabled = lvl >= u.max || S.cash < D.upgradeCost(u, lvl); } }
  if (ctxT > 0.12) { ctxT = 0; const u = nearestUnit(), st = nearestStation(), c = $('ctx'); const txt = u && u.petCd <= 0 ? (touchUI ? 'E · Câliner' : 'E · Câliner') + ' 💖' : st && st.state === 'wait' ? 'E · Pousser un caca ⚡' : ''; if (txt) { if (c.textContent !== txt) c.textContent = txt; c.hidden = false; } else c.hidden = true; }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').hidden = true; }

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.9 ? 70 : 55; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* ============ démarrage ============ */
(async function init() {
  try { A = await loadAssets(); } catch (e) { $('loading').querySelector('p').textContent = 'Impossible de charger les personnages. Recharge la page.'; console.error(e); return; }
  // gouttes
  const dg = new THREE.SphereGeometry(0.03, 8, 6), dm = new THREE.MeshStandardMaterial({ color: 0x9fdcf2, roughness: 0.1, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 30; i++) { const m = new THREE.Mesh(dg, dm); m.visible = false; scene.add(m); dropPool.push({ m, v: new THREE.Vector3(), life: 0 }); }
  for (let k = 0; k < D.NS; k++) { const st = buildStation(k); colliders.push({ x: SX(k), z: SZ - 0.1, r: 0.75 }); }
  buildRegister(); buildFactory(); buildRebirth();
  // panneau d'entrée
  { const l = makeLabel(7, 2.2); l.position.set(0, 4.4, -12.5); scene.add(l); setLabel(l, '💩 TOILETTES TYCOON', 'Bienvenue dans ta base !', '#ffd54a'); }
  ensureQuests(); buildPlayer(); resetUnits(); refreshAll(); renderUpgrades(); renderQuests(); $('muteBtn').textContent = S.mute ? '🔇' : '🔊';
  // gains hors-ligne
  const away = Math.min(7200, (Date.now() - S.lastSeen) / 1000);
  if (away > 90) { const g = Math.floor(D.incomePerSec(S) * away * 0.5); if (g > 0) { if (S.up.magnet) addCash(g); else addRegister(g); toast(`💤 Pendant ton absence : +$${D.fmt(g)}${S.up.magnet ? '' : ' dans la caisse'}`); } }
  for (const st of stations) st.timer = rnd(0, 1.5);
  if (!S.name) { $('nameModal').hidden = false; $('nameFirst').value = 'Joueur' + Math.floor(rnd(1000, 9999)); $('nameFirst').select(); } else pushScore(true);
  $('loading').classList.add('done'); setTimeout(() => $('loading').remove(), 600);
  if (innerWidth / innerHeight < 0.9) { cam.dist = 13; cam.pitch = 0.7; }
  last = performance.now(); requestAnimationFrame(frame);
  if (location.search.includes('debug')) window.__t = { get S() { return S; }, D, player, cam, units, stations, pads, give(n) { addCash(n); refreshAll(); }, tp(x, z) { player.x = x; player.z = z; }, interact, openTab, setDrawer, buyUpgrade, spawnUnit, refreshAll, resetUnits, doRebirth, scene, camera, spawnGolden };
}());
