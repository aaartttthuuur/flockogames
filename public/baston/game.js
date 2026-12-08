// FLOCKO BASTON — client : rendu 3D, caméra, entrées (clavier, souris, manettes), interface, sons.
// Le serveur fait foi ; le client affiche l'état reçu (interpolé ~100 ms en arrière) et envoie les commandes.
import * as THREE from 'three';
import { isTouch, touch, touchBits, setupTouch, setGrab, resetTouch, goFullscreen, haptic } from './touch.js?v=1';

const $ = (id) => document.getElementById(id);
const NJ = 15, HEAD = 0, NE = 1, PE = 2, LS = 3, LE = 4, LH = 5, RS = 6, RE = 7, RH = 8, LHP = 9, LK = 10, LF = 11, RHP = 12, RK = 13, RF = 14;
const BTN = { run: 1, jump: 2, armL: 4, armR: 8, punch: 16, kick: 32 };
const STATES = ['lobby', 'count', 'fight', 'round', 'match'];

// ---------- préférences ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('baston.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('baston.' + k, JSON.stringify(v)); } catch {} },
};
const prefs = { name: store.get('name', ''), color: store.get('color', '#ff5a5f'), hat: store.get('hat', 'casquette'), vol: store.get('vol', 0.6), qual: store.get('qual', isTouch ? 0 : 1) };

// ---------- réseau ----------
let ws = null, hello = null, room = null, roster = new Map(), myPids = new Map(), level = null, levelInfo = null, rtt = 0;
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(proto + '//' + location.host + '/baston/ws');
  ws.binaryType = 'arraybuffer';
  ws.onmessage = (e) => { if (typeof e.data === 'string') onMsg(JSON.parse(e.data)); else onSnap(e.data); };
  ws.onclose = () => {
    toast('Connexion perdue, reconnexion…');
    const wasIn = room?.code; room = null; myPids.clear(); showMenu();
    if (wasIn) pendingJoin = wasIn;
    setTimeout(connect, 2000);
  };
  ws.onopen = () => { if (pendingJoin) { joinRoom(pendingJoin); pendingJoin = null; } };
}
let pendingJoin = null;
setInterval(() => send({ t: 'ping', c: performance.now() }), 2000);

function myPlayers(slot0Only) {
  const base = { name: $('name').value.trim() || 'Joueur', color: prefs.color, hat: prefs.hat, slot: 0 };
  return slot0Only ? [base] : [base];
}
function joinRoom(code) { send({ t: 'join', code, players: myPlayers() }); }

function onMsg(m) {
  switch (m.t) {
    case 'hello': hello = m; buildMenuOptions(); break;
    case 'rooms': renderRooms(m.list); break;
    case 'err': $('err').textContent = m.msg; toast(m.msg); break;
    case 'pong': rtt = performance.now() - m.c; break;
    case 'joined': {
      room = { code: m.code, state: 'lobby' }; myPids.clear(); snaps.length = 0; tickOff = null; lastRaw = -1; wrap = 0;
      const u = new URL(location.href); u.searchParams.set('salon', m.code); history.replaceState(null, '', u);
      $('code').textContent = m.code; hideMenu(); break;
    }
    case 'added': myPids.set(m.slot, m.pid); break;
    case 'level': buildLevel(m); break;
    case 'room': onRoom(m); break;
    case 'chat': addChat(m); break;
    case 'ev': for (const e of m.list) onEvent(e); break;
  }
}

// ---------- instantanés ----------
const snaps = []; let tickOff = null, lastRaw = -1, wrap = 0, serverState = 0, timeLeft = 0;
function onSnap(buf) {
  const a = new Int16Array(buf);
  if (a[0] !== 1) return;
  let raw = a[1];
  if (lastRaw >= 0 && raw < lastRaw - 16000) wrap += 32768;
  else if (lastRaw >= 0 && raw < lastRaw - 30) { snaps.length = 0; tickOff = null; wrap = 0; }   // flux recommencé (nouveau serveur, nouveau salon) : on repart de zéro
  lastRaw = raw;
  const tick = raw + wrap; serverState = a[2]; timeLeft = a[3];
  const nF = a[4], nD = a[5]; let k = 6;
  const fighters = new Map();
  for (let i = 0; i < nF; i++) {
    const id = a[k++], flags = a[k++] & 0xffff, yaw = a[k++] / 1000, P = new Float32Array(45);
    for (let j = 0; j < 45; j++) P[j] = a[k++] / 100;
    fighters.set(id, { flags, yaw, P });
  }
  const dyn = []; for (let i = 0; i < nD; i++) { dyn.push([a[k] / 100, a[k + 1] / 100, a[k + 2] / 100]); k += 3; }
  const now = performance.now() / 1000 * 60, off = tick - now;
  if (tickOff === null || off > tickOff || Math.abs(off - tickOff) > 120) tickOff = off; else tickOff += (off - tickOff) * 0.02;
  if (snaps.length && tick <= snaps[snaps.length - 1].tick) return;
  snaps.push({ tick, fighters, dyn });
  if (snaps.length > 40) snaps.shift();
}
function sampleState() {
  if (!snaps.length) return null;
  const rt = performance.now() / 1000 * 60 + tickOff - 6;
  let a = snaps[0], b = snaps[0];
  for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].tick <= rt) { a = snaps[i]; b = snaps[i + 1] || snaps[i]; break; }
  if (rt < snaps[0].tick) { a = b = snaps[0]; }
  const u = b.tick > a.tick ? Math.min(1, Math.max(0, (rt - a.tick) / (b.tick - a.tick))) : 0;
  const out = new Map();
  for (const [id, fa] of a.fighters) {
    const fb = b.fighters.get(id) || fa, P = new Float32Array(45);
    for (let j = 0; j < 45; j++) P[j] = fa.P[j] + (fb.P[j] - fa.P[j]) * u;
    let dy = fb.yaw - fa.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    out.set(id, { flags: u < 0.5 ? fa.flags : fb.flags, yaw: fa.yaw + dy * u, P });
  }
  const dyn = a.dyn.map((p, i) => { const q = b.dyn[i] || p; return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]; });
  return { fighters: out, dyn };
}

// ---------- rendu ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? (prefs.qual ? 1.75 : 1.25) : prefs.qual ? 2 : 1));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !!prefs.qual; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('view').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 400);
camera.position.set(0, 10, 14);
const hemi = new THREE.HemisphereLight(0xffffff, 0x445066, 1.1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(8, 18, 6); sun.castShadow = true; sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// textures procédurales
function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function noise(g, w, h, base, amt) { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < w * h / 6; i++) { const v = Math.random() * amt; g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${v})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }
const TEX = {
  beton: () => canvasTex(128, 128, (g, w, h) => { noise(g, w, h, '#9b9ea4', 0.12); g.strokeStyle = '#0002'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); }),
  brique: () => canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#d6cfc4'; g.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) { g.fillStyle = `hsl(${10 + Math.random() * 8},${45 + Math.random() * 15}%,${36 + Math.random() * 10}%)`; g.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14); } }),
  bois: () => canvasTex(128, 128, (g, w, h) => { for (let x = 0; x < 4; x++) { g.fillStyle = `hsl(30,${40 + Math.random() * 10}%,${36 + Math.random() * 10}%)`; g.fillRect(x * 32, 0, 31, h); g.fillStyle = '#0003'; for (let i = 0; i < 6; i++) g.fillRect(x * 32 + Math.random() * 30, 0, 1, h); } }),
  metal: () => canvasTex(128, 128, (g, w, h) => { noise(g, w, h, '#5f7488', 0.08); g.fillStyle = '#ffffff18'; for (let i = 0; i < 6; i++) g.fillRect(0, i * 22, w, 2); g.fillStyle = '#0004'; for (const [x, y] of [[8, 8], [120, 8], [8, 120], [120, 120]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } }),
  tapis: () => canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#26282d'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3d44'; for (let i = 0; i < 4; i++) g.fillRect(0, i * 16, w, 6); g.fillStyle = '#f5c518'; g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h); }),
  glace: () => canvasTex(128, 128, (g, w, h) => { noise(g, w, h, '#d6f1ff', 0.05); g.strokeStyle = '#ffffff99'; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(Math.random() * w, Math.random() * h); g.lineTo(Math.random() * w, Math.random() * h); g.stroke(); } }),
  ring: () => canvasTex(128, 128, (g, w, h) => { noise(g, w, h, '#2b5fd9', 0.06); g.strokeStyle = '#ffffff55'; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12); }),
};
const texCache = {};
function mat(kind) {
  const t = TEX[kind] ? (texCache[kind] ||= TEX[kind]()) : null;
  switch (kind) {
    case 'verre': return new THREE.MeshStandardMaterial({ color: 0x9fd7ff, transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.2 });
    case 'eau': return new THREE.MeshStandardMaterial({ color: 0x1b5ea8, transparent: true, opacity: 0.85, roughness: 0.15, metalness: 0.1 });
    case 'corde': return new THREE.MeshStandardMaterial({ color: 0xe23b3b, roughness: 0.6 });
    case 'glace': return new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.93 });
    case 'metal': return new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.55 });
    default: return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 });
  }
}
const SKIES = {
  soir: { top: '#2a1b5e', mid: '#ff7a59', bot: '#ffd08a', fog: 0x8a5a7a, hemi: [0xffd9c2, 0x3b2d55], sun: 0xffc48a },
  jour: { top: '#3d8bff', mid: '#9cd2ff', bot: '#e9f6ff', fog: 0xb8dcff, hemi: [0xffffff, 0x6a7a8a], sun: 0xffffff },
  usine: { top: '#121418', mid: '#2a2f38', bot: '#433a2a', fog: 0x24272e, hemi: [0xc8d2ff, 0x2a2520], sun: 0xffe0b0 },
  neige: { top: '#7fa9d6', mid: '#dbe9f6', bot: '#ffffff', fog: 0xd9e8f5, hemi: [0xffffff, 0x8aa4c0], sun: 0xfff4e0 },
  nuit: { top: '#05060f', mid: '#151b3d', bot: '#2b1f4a', fog: 0x0d1024, hemi: [0x8090ff, 0x150f20], sun: 0xbfd0ff },
};
let levelGroup = null, dynMeshes = [], beltTex = [], spot = null;
function buildLevel(m) {
  levelInfo = m;
  if (levelGroup) { scene.remove(levelGroup); levelGroup.traverse(o => { o.geometry?.dispose(); }); }
  levelGroup = new THREE.Group(); dynMeshes = []; beltTex = [];
  const S = SKIES[m.sky] || SKIES.jour;
  scene.background = canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, S.top); gr.addColorStop(0.55, S.mid); gr.addColorStop(1, S.bot); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  scene.background.wrapS = THREE.ClampToEdgeWrapping; scene.background.repeat.set(1, 1);
  scene.fog = new THREE.Fog(S.fog, 30, 120);
  hemi.color.set(S.hemi[0]); hemi.groundColor.set(S.hemi[1]); sun.color.set(S.sun);
  sun.intensity = m.sky === 'nuit' ? 0.7 : m.sky === 'usine' ? 1.2 : 2.2;
  for (const o of m.boxes) {
    const [cx, cy, cz, sx, sy, sz] = o.b;
    const mt = mat(o.k);
    if (mt.map) { mt.map = mt.map.clone(); mt.map.needsUpdate = true; mt.map.repeat.set(Math.max(1, Math.round(Math.max(sx, sz) / 2)), Math.max(1, Math.round(Math.min(sx, sz) / 2))); if (o.k === 'tapis') { mt.map.repeat.set(2, sz / 2); beltTex.push({ t: mt.map, v: o.belt, len: sz }); } }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mt);
    mesh.position.set(cx, cy, cz); mesh.castShadow = !o.deco && sy > 0.15; mesh.receiveShadow = true;
    levelGroup.add(mesh);
    if (o.move && !o.deco) {
      dynMeshes.push(mesh);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 30, 6), new THREE.MeshStandardMaterial({ color: 0x222222 }));
      if (m.id === 'grues') { cable.position.set(0, 15, 0); mesh.add(cable); }
    }
    if (o.k === 'ring' && !o.deco) { const apron = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.3, 0.9, sz + 0.3), new THREE.MeshStandardMaterial({ color: 0x14141c })); apron.position.set(cx, cy - 0.6, cz); levelGroup.add(apron); }
  }
  decorate(m, levelGroup);
  scene.add(levelGroup);
  camYaw = camYawT = m.cam || 0;
}
// décor de fond, sans collision
function decorate(m, g) {
  const rand = mulberry(m.id.length * 977);
  const box = (x, y, z, w, h, d, c, e) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, emissive: e || 0x000000 })); mesh.position.set(x, y, z); g.add(mesh); return mesh; };
  if (m.sky === 'soir' || m.sky === 'nuit') {
    for (let i = 0; i < 70; i++) {
      const a = rand() * Math.PI * 2, r = 24 + rand() * 60, h = 20 + rand() * 30, w = 4 + rand() * 7, top = -16 + rand() * 12;
      box(Math.cos(a) * r, top - h / 2, Math.sin(a) * r, w, h, w, m.sky === 'nuit' ? 0x1a1d33 : 0x4a3f63, m.sky === 'nuit' ? (rand() < 0.4 ? 0x2a2210 : 0x05060f) : 0x0);
    }
  }
  if (m.sky === 'jour') {
    box(0, -45, 0, 400, 1, 400, 0x6c8f5a);
    for (let i = 0; i < 40; i++) { const a = rand() * 6.28, r = 30 + rand() * 80; box(Math.cos(a) * r, -40 + rand() * 6, Math.sin(a) * r, 6 + rand() * 10, 8 + rand() * 20, 6 + rand() * 10, 0x9aa5b1); }
    const tower = box(-3.5, 18, -9, 0.6, 40, 0.6, 0xf2b705); void tower; box(1, 37.5, -9, 14, 0.6, 0.6, 0xf2b705);
  }
  if (m.sky === 'usine') {
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffb060, 18, 16, 1.6); l.position.set(i % 2 ? 6 : -6, 5, -8 + i * 3.5); g.add(l); box(l.position.x, 5.3, l.position.z, 0.6, 0.15, 0.6, 0x333333, 0xffb060); }
    for (let i = 0; i < 18; i++) box(-12 + rand() * 24, -14 + rand() * 6, -20 + rand() * 40, 2, 2, 2, 0x3a3328);
    const glow = new THREE.PointLight(0xff3d1a, 40, 30, 1.4); glow.position.set(0, -6, 12); g.add(glow);
  }
  if (m.sky === 'neige') {
    for (let i = 0; i < 30; i++) { const a = rand() * 6.28, r = 25 + rand() * 60; const c = new THREE.Mesh(new THREE.ConeGeometry(4 + rand() * 6, 8 + rand() * 18, 6), new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.9 })); c.position.set(Math.cos(a) * r, -4, Math.sin(a) * r); g.add(c); }
  }
  if (m.sky === 'nuit') {
    for (const [x, z] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) { const s = new THREE.SpotLight(0xffffff, 120, 40, 0.45, 0.5, 1.2); s.position.set(x, 12, z); s.target.position.set(0, 0, 0); g.add(s, s.target); }
  }
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- personnages en gelée ----------
const GEO = {
  sphere: new THREE.SphereGeometry(1, 20, 14), cyl: new THREE.CylinderGeometry(1, 1, 1, 14, 1, true),
  eye: new THREE.SphereGeometry(0.075, 14, 10), pupil: new THREE.SphereGeometry(0.035, 10, 8), bar: new THREE.BoxGeometry(0.1, 0.022, 0.02),
  star: new THREE.OctahedronGeometry(0.07), cone: new THREE.ConeGeometry(1, 1, 16), torus: new THREE.TorusGeometry(1, 0.25, 8, 20),
};
const M_WHITE = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }), M_BLACK = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 });
const M_STAR = new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0x806000 });
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
function jelly(color) {
  const c = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.35, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.3, sheen: 0.4, sheenColor: c.clone().offsetHSL(0, 0, 0.2) });
}
function hatMesh(kind, color) {
  const g = new THREE.Group(), col = new THREE.Color(color), dark = col.clone().offsetHSL(0, 0, -0.25);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const add = (geo, m, s, p, r) => { const x = new THREE.Mesh(geo, m); x.scale.set(...s); x.position.set(...p); if (r) x.rotation.set(...r); x.castShadow = true; g.add(x); return x; };
  switch (kind) {
    case 'casquette': add(GEO.sphere, M(dark), [0.27, 0.16, 0.27], [0, 0.12, 0]); add(GEO.cyl, M(dark), [0.2, 0.02, 0.2], [0, 0.13, 0.2], [0.15, 0, 0]); add(new THREE.CylinderGeometry(1, 1, 1, 16), M(dark), [0.2, 0.02, 0.17], [0, 0.13, 0.2]); break;
    case 'bonnet': add(GEO.sphere, M(0xe8e1d0), [0.285, 0.2, 0.285], [0, 0.1, 0]); add(GEO.torus, M(0xd0c6b0), [0.26, 0.26, 0.3], [0, 0.06, 0], [Math.PI / 2, 0, 0]); add(GEO.sphere, M(0xff6b6b), [0.08, 0.08, 0.08], [0, 0.32, 0]); break;
    case 'couronne': { const m = M(0xffcf3a, { metalness: 0.8, roughness: 0.25 }); add(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true), m, [0.2, 0.1, 0.2], [0, 0.2, 0]); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; add(GEO.cone, m, [0.05, 0.12, 0.05], [Math.sin(a) * 0.19, 0.3, Math.cos(a) * 0.19]); } m.side = THREE.DoubleSide; break; }
    case 'haut-de-forme': add(new THREE.CylinderGeometry(1, 1, 1, 18), M(0x1b1b22), [0.17, 0.3, 0.17], [0, 0.36, 0]); add(new THREE.CylinderGeometry(1, 1, 1, 18), M(0x1b1b22), [0.3, 0.02, 0.3], [0, 0.2, 0]); add(new THREE.CylinderGeometry(1, 1, 1, 18), M(0xc0392b), [0.175, 0.05, 0.175], [0, 0.25, 0]); break;
    case 'antenne': add(new THREE.CylinderGeometry(1, 1, 1, 6), M(0x333333), [0.012, 0.3, 0.012], [0, 0.4, 0]); add(GEO.sphere, M(0xff3355, { emissive: 0x661020 }), [0.06, 0.06, 0.06], [0, 0.56, 0]); break;
    case 'crete': for (let i = 0; i < 4; i++) add(GEO.cone, M(dark), [0.06, 0.16, 0.06], [0, 0.29 - Math.abs(i - 1.5) * 0.02, 0.15 - i * 0.1], [-0.3 + i * 0.2, 0, 0]); break;
    case 'oreilles': add(GEO.sphere, M(dark), [0.09, 0.09, 0.05], [-0.18, 0.24, 0]); add(GEO.sphere, M(dark), [0.09, 0.09, 0.05], [0.18, 0.24, 0]); break;
  }
  return g;
}
class Body {
  constructor(id) {
    this.id = id; this.g = new THREE.Group(); scene.add(this.g); this.color = null; this.hat = null; this.pup = [new THREE.Vector3(), new THREE.Vector3()]; this.pupV = [new THREE.Vector3(), new THREE.Vector3()]; this.lastHead = null; this.sq = 0;
  }
  dress(color, hat) {
    if (color === this.color && hat === this.hat) return;
    this.color = color; this.hat = hat;
    this.g.clear();
    const mb = jelly(color), mh = jelly(new THREE.Color(color).offsetHSL(0, -0.05, -0.08).getStyle());
    const part = (geo, m) => { const x = new THREE.Mesh(geo, m); x.castShadow = true; this.g.add(x); return x; };
    this.torso = part(GEO.sphere, mb); this.head = part(GEO.sphere, mb);
    this.limbs = [[LS, LE, 0.11], [LE, LH, 0.1], [RS, RE, 0.11], [RE, RH, 0.1], [LHP, LK, 0.14], [LK, LF, 0.12], [RHP, RK, 0.14], [RK, RF, 0.12]].map(([a, b, r]) => ({ a, b, r, m: part(GEO.cyl, mb) }));
    this.balls = [[LE, 0.11], [RE, 0.11], [LK, 0.135], [RK, 0.135], [LS, 0.13], [RS, 0.13], [LHP, 0.15], [RHP, 0.15]].map(([j, r]) => ({ j, r, m: part(GEO.sphere, mb) }));
    this.hands = [LH, RH].map(j => ({ j, m: part(GEO.sphere, mh) }));
    this.feet = [LF, RF].map(j => ({ j, m: part(GEO.sphere, mh) }));
    this.face = new THREE.Group(); this.g.add(this.face);
    this.eyes = [-1, 1].map(s => {
      const e = new THREE.Group(); e.position.set(s * 0.115, 0.06, 0.25); this.face.add(e);
      const w = new THREE.Mesh(GEO.eye, M_WHITE); w.scale.set(1, 1.15, 0.7); e.add(w);
      const p = new THREE.Mesh(GEO.pupil, M_BLACK); p.position.z = 0.05; e.add(p);
      const x = new THREE.Group(); x.position.z = 0.06; const b1 = new THREE.Mesh(GEO.bar, M_BLACK), b2 = new THREE.Mesh(GEO.bar, M_BLACK); b1.rotation.z = 0.8; b2.rotation.z = -0.8; x.add(b1, b2); e.add(x); x.visible = false;
      return { e, p, x };
    });
    const hm = hatMesh(hat, color); this.face.add(hm);
    this.stars = [0, 1, 2].map(() => { const s = new THREE.Mesh(GEO.star, M_STAR); this.g.add(s); return s; });
  }
  update(f, dt, t) {
    const P = f.P, alive = f.flags & 1, ko = f.flags & 2, dizzy = (f.flags >> 8 & 63) / 63;
    this.g.visible = !!alive;
    if (!alive) return;
    const J = (i, v = v1) => v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    // tronc : ellipsoïde orienté par les épaules et la colonne
    const ne = J(NE, new THREE.Vector3()), pe = J(PE, new THREE.Vector3());
    const up = v2.subVectors(ne, pe); const len = up.length() || 1; up.divideScalar(len);
    const right = J(RS, new THREE.Vector3()).sub(J(LS, v3)).normalize();
    const fwd = new THREE.Vector3().crossVectors(right, up).normalize();
    right.crossVectors(up, fwd).normalize();
    m4.makeBasis(right, up, fwd);
    this.torso.quaternion.setFromRotationMatrix(m4);
    this.torso.position.copy(ne).add(pe).multiplyScalar(0.5).addScaledVector(up, -0.02);
    this.sq += (0 - this.sq) * Math.min(1, dt * 8);
    this.torso.scale.set(0.37 * (1 + this.sq * 0.25), len / 2 + 0.3, 0.32 * (1 + this.sq * 0.25));
    // tête
    const hd = J(HEAD, new THREE.Vector3());
    const hup = v2.subVectors(hd, ne).normalize();
    const hr = right.clone(); const hf = new THREE.Vector3().crossVectors(hr, hup).normalize(); hr.crossVectors(hup, hf).normalize();
    m4.makeBasis(hr, hup, hf);
    this.head.position.copy(hd); this.head.quaternion.setFromRotationMatrix(m4); this.head.scale.set(0.3, 0.29, 0.29);
    this.face.position.copy(hd); this.face.quaternion.copy(this.head.quaternion);
    // yeux globuleux : les pupilles ballottent avec la tête
    const hv = this.lastHead ? hd.clone().sub(this.lastHead) : new THREE.Vector3(); this.lastHead = hd.clone();
    const local = hv.applyQuaternion(this.head.quaternion.clone().invert()).multiplyScalar(-6 / Math.max(dt, 0.008) * 0.016);
    for (let i = 0; i < 2; i++) {
      const p = this.pup[i], v = this.pupV[i];
      v.addScaledVector(local, 1).addScaledVector(p, -dt * 90).multiplyScalar(Math.pow(0.02, dt));
      p.addScaledVector(v, dt); p.y += -dt * 0.6 * (ko ? 0 : 1); if (p.length() > 0.035) p.setLength(0.035);
      const e = this.eyes[i]; e.p.position.set(p.x, p.y, 0.05); e.p.visible = !ko; e.x.visible = !!ko;
      e.x.rotation.z = ko ? t * 3 : 0;
    }
    // membres
    for (const L of this.limbs) {
      const a = J(L.a, new THREE.Vector3()), b = J(L.b, v3), d = v2.subVectors(b, a), l = d.length() || 0.001;
      L.m.position.copy(a).addScaledVector(d, 0.5); L.m.quaternion.setFromUnitVectors(UP, d.divideScalar(l)); L.m.scale.set(L.r, l, L.r);
    }
    for (const b of this.balls) { J(b.j, b.m.position); b.m.scale.setScalar(b.r); }
    for (const h of this.hands) { J(h.j, h.m.position); h.m.scale.setScalar(f.flags & 16 ? 0.15 : 0.135); }
    for (const ft of this.feet) { J(ft.j, ft.m.position); ft.m.position.y -= 0.02; ft.m.quaternion.setFromAxisAngle(UP, f.yaw); ft.m.scale.set(0.13, 0.1, 0.19); }
    // étoiles quand on est sonné
    const showStars = ko || dizzy > 0.55;
    this.stars.forEach((s, i) => { s.visible = showStars; if (showStars) { const a = t * 4 + i * 2.1; s.position.set(hd.x + Math.cos(a) * 0.35, hd.y + 0.38 + Math.sin(t * 6 + i) * 0.04, hd.z + Math.sin(a) * 0.35); s.rotation.y = t * 5; } });
  }
  dispose() { scene.remove(this.g); }
}
const bodies = new Map();

// ---------- caméra ----------
let camYaw = 0, camYawT = 0; const camFocus = new THREE.Vector3(0, 0, 0); let camDist = 13;
function updateCamera(state, dt) {
  camYaw += (camYawT - camYaw) * Math.min(1, dt * 5);
  const pts = [], mine = [];
  if (state) for (const [id, f] of state.fighters) {
    if (!(f.flags & 1)) continue;
    const p = new THREE.Vector3(f.P[PE * 3], f.P[PE * 3 + 1], f.P[PE * 3 + 2]);
    if (p.y < -6) continue;
    pts.push(p); if ([...myPids.values()].includes(id)) mine.push(p);
  }
  const c = new THREE.Vector3(); let spread = 4;
  if (pts.length) {
    const all = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length);
    const me = mine.length ? mine.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(mine.length) : all;
    c.copy(all).lerp(me, mine.length ? 0.55 : 0);
    for (const p of pts) spread = Math.max(spread, p.distanceTo(c));
  }
  c.y = Math.max(c.y, -2);
  camFocus.lerp(c, Math.min(1, dt * 3));
  const want = Math.min(30, (9 + spread * 1.05) * Math.max(1, 1.35 / camera.aspect));
  camDist += (want - camDist) * Math.min(1, dt * 1.5);
  const pitch = 0.78;
  camera.position.set(camFocus.x + Math.sin(camYaw) * Math.cos(pitch) * camDist, camFocus.y + Math.sin(pitch) * camDist + 0.5, camFocus.z + Math.cos(camYaw) * Math.cos(pitch) * camDist);
  camera.lookAt(camFocus.x, camFocus.y + 0.6, camFocus.z);
  sun.position.set(camFocus.x + 8, camFocus.y + 18, camFocus.z + 6); sun.target.position.copy(camFocus);
}

// ---------- entrées ----------
const keys = new Set(); let mouseL = false, mouseR = false, kb2 = false;
const isTyping = () => document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') { if (room) togglePause(); return; }
  if (isTyping()) { if (e.code === 'Enter' && document.activeElement === $('say')) { const v = $('say').value.trim(); if (v) send({ t: 'chat', txt: v }); $('say').value = ''; $('say').blur(); } return; }
  if (e.code === 'Enter' && room) { $('say').focus(); e.preventDefault(); return; }
  if (room && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyQ' && !e.repeat) camYawT -= Math.PI / 4;
  if (e.code === 'KeyE' && !e.repeat) camYawT += Math.PI / 4;
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseL = mouseR = false; });
const cv = renderer.domElement;
cv.addEventListener('mousedown', (e) => { if (e.button === 0) mouseL = true; if (e.button === 2) mouseR = true; audio.resume(); });
addEventListener('mouseup', (e) => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());

function camRel(ix, iy) {
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
  return [rx * ix + fx * iy, rz * ix + fz * iy];
}
function kbInput(p2) {
  const k = (c) => keys.has(c);
  let ix, iy, b = 0;
  if (!p2) {
    ix = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0); iy = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
    if (!kb2) { ix += (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0); iy += (k('ArrowUp') ? 1 : 0) - (k('ArrowDown') ? 1 : 0); }
    if (k('ShiftLeft') || (!kb2 && k('ShiftRight'))) b |= BTN.run;
    if (k('Space')) b |= BTN.jump;
    if (mouseL || k('KeyZ') && false) b |= BTN.armL;
    if (mouseR) b |= BTN.armR;
    if (k('KeyC')) b |= BTN.armL | BTN.armR;
    if (k('KeyF')) b |= BTN.punch;
    if (k('KeyR')) b |= BTN.kick;
    if (isTouch) { ix += touch.ix; iy += touch.iy; b |= touchBits(); }
  } else {
    ix = (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0); iy = (k('ArrowUp') ? 1 : 0) - (k('ArrowDown') ? 1 : 0);
    if (k('ShiftRight')) b |= BTN.run;
    if (k('Numpad0') || k('Enter') && false) b |= BTN.jump;
    if (k('Numpad4')) b |= BTN.armL;
    if (k('Numpad6')) b |= BTN.armR;
    if (k('Numpad5')) b |= BTN.armL | BTN.armR;
    if (k('Numpad1') || k('Numpad8')) b |= BTN.punch;
    if (k('Numpad2') || k('Numpad9')) b |= BTN.kick;
  }
  const [mx, mz] = camRel(ix, iy);
  return [mx, mz, b];
}
const padPrev = new Map();
function padInput(gp) {
  const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
  const ix = dz(gp.axes[0] || 0), iy = -dz(gp.axes[1] || 0), B = (i) => !!gp.buttons[i]?.pressed || (gp.buttons[i]?.value || 0) > 0.4;
  let b = 0;
  if (B(0)) b |= BTN.jump; if (B(2)) b |= BTN.punch; if (B(1)) b |= BTN.kick;
  if (B(6)) b |= BTN.armL; if (B(7)) b |= BTN.armR;
  if (B(4) || B(3) || B(10)) b |= BTN.run;
  if (B(5)) b |= BTN.armL | BTN.armR;
  const [mx, mz] = camRel(ix, iy);
  return [mx, mz, b];
}
let lastSent = '', lastSendT = 0;
function pollInputs() {
  if (!room) return;
  const rows = [];
  const paused = !$('pause').classList.contains('hide') || isTyping();
  for (const [slot, pid] of myPids) {
    let r = [0, 0, 0];
    if (!paused) {
      if (slot === 0) r = kbInput(false);
      else if (slot === 1) r = kbInput(true);
      else { const gp = navigator.getGamepads?.()[slot - 2]; if (gp) r = padInput(gp); }
    }
    rows.push([pid, +r[0].toFixed(3), +r[1].toFixed(3), r[2]]);
  }
  // manettes : ajout / retrait de joueurs locaux
  for (const gp of navigator.getGamepads?.() || []) {
    if (!gp) continue;
    const slot = gp.index + 2, prev = padPrev.get(gp.index) || [], pressed = (i) => gp.buttons[i]?.pressed && !prev[i];
    if (!myPids.has(slot) && (pressed(9) || pressed(0)) && !pendingSlots.has(slot)) {
      pendingSlots.add(slot); setTimeout(() => pendingSlots.delete(slot), 3000);
      const n = myPids.size + 1, cols = hello?.colors || [];
      send({ t: 'add', slot, name: ($('name').value.trim() || 'Joueur').slice(0, 13) + ' ' + n, color: cols[(cols.indexOf(prefs.color) + n * 3) % cols.length], hat: hello?.hats?.[n % hello.hats.length] });
      toast('Manette ' + (gp.index + 1) + ' : joueur ajouté');
    }
    if (myPids.has(slot) && pressed(8)) { send({ t: 'drop', pid: myPids.get(slot) }); myPids.delete(slot); toast('Joueur manette retiré'); }
    padPrev.set(gp.index, gp.buttons.map(b => b.pressed));
  }
  const s = JSON.stringify(rows), t = performance.now();
  if (s !== lastSent || t - lastSendT > 250) { send({ t: 'in', d: rows }); lastSent = s; lastSendT = t; }
}
const pendingSlots = new Set();
setInterval(pollInputs, 1000 / 30);

// ---------- sons (synthétisés) ----------
const audio = (() => {
  let ctx = null, master = null;
  const ensure = () => { if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = prefs.vol; master.connect(ctx.destination); } return ctx; };
  const noiseBuf = () => { const c = ensure(), b = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
  let nb = null;
  function tone(f0, f1, dur, type = 'sine', vol = 0.3, delay = 0) {
    const c = ensure(), t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function hiss(dur, freq, vol = 0.3, q = 1, delay = 0) {
    const c = ensure(); nb ||= noiseBuf(); const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = nb; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur);
  }
  return {
    resume() { ensure(); if (ctx.state === 'suspended') ctx.resume(); },
    vol(v) { ensure(); master.gain.value = v; },
    hit(p, head) { if (!ctx) return; tone(head ? 180 : 120, 50, 0.18, 'sine', Math.min(0.6, 0.2 + p / 60)); hiss(0.09, head ? 1800 : 900, 0.35, 0.8); },
    swing() { if (!ctx) return; hiss(0.12, 2400, 0.06, 2); },
    jump() { if (!ctx) return; tone(220, 520, 0.16, 'sine', 0.12); },
    grab() { if (!ctx) return; tone(300, 260, 0.06, 'triangle', 0.08); },
    ko() { if (!ctx) return; [0, 0.1, 0.2].forEach((d, i) => tone(880 - i * 140, 700 - i * 140, 0.35, 'triangle', 0.18, d)); },
    out() { if (!ctx) return; tone(900, 120, 1.1, 'sine', 0.2); },
    throw() { if (!ctx) return; hiss(0.3, 700, 0.15, 0.6); tone(160, 90, 0.2, 'sine', 0.2); },
    cheer() { if (!ctx) return; for (let i = 0; i < 6; i++) hiss(1.4, 600 + i * 250, 0.06, 0.5, i * 0.05); [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.25, 'square', 0.06, i * 0.12)); },
    go() { if (!ctx) return; tone(440, 440, 0.15, 'square', 0.1); tone(880, 880, 0.35, 'square', 0.1, 0.15); },
    beep() { if (!ctx) return; tone(440, 440, 0.12, 'square', 0.08); },
  };
})();
addEventListener('keydown', () => audio.resume(), { once: true });

// ---------- événements de jeu ----------
const nameOf = (fid) => roster.get(fid)?.name || '???';
const colorOf = (fid) => roster.get(fid)?.color || '#fff';
function feed(html) { const d = document.createElement('div'); d.innerHTML = html; $('feed').prepend(d); setTimeout(() => d.remove(), 5000); while ($('feed').children.length > 6) $('feed').lastChild.remove(); }
const who = (id) => `<b style="color:${esc(colorOf(id))}">${esc(nameOf(id))}</b>`;
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
const sparks = [];
function onEvent(e) {
  switch (e.e) {
    case 'hit': audio.hit(e.p, e.h); spark(e.x, e.y, e.z, e.p); { const b = bodies.get(e.id); if (b) b.sq = Math.min(1, e.p / 25); } if (myPids.size && [...myPids.values()].includes(e.id)) { if (e.p > 18) shake = 0.25; haptic(e.p > 18 ? 45 : 20); } break;
    case 'swing': audio.swing(); break;
    case 'jump': audio.jump(); break;
    case 'grab': audio.grab(); break;
    case 'throw': audio.throw(); break;
    case 'ko': audio.ko(); if ([...myPids.values()].includes(e.id)) { haptic([70, 50, 90]); setGrab(false); } feed(e.by ? `${who(e.by)} a assommé ${who(e.id)}` : `${who(e.id)} est K.O.`); break;
    case 'out': audio.out(); feed(e.by ? `${who(e.by)} a éjecté ${who(e.id)}` : `${who(e.id)} est tombé${e.re ? '' : ' !'}`); break;
    case 'go': audio.go(); banner('BASTON !', '', 1200); break;
    case 'winner': if (e.draw || !e.id) banner('MANCHE NULLE', e.draw ? 'temps écoulé' : 'personne n’a survécu', 3000); else { audio.cheer(); banner(`${esc(nameOf(e.id))}`, 'gagne la manche', 3500, colorOf(e.id)); } break;
    case 'champion': audio.cheer(); setTimeout(() => audio.cheer(), 700); banner(`${esc(nameOf(e.id))}`, 'remporte la partie !', 6500, colorOf(e.id)); break;
  }
}
let shake = 0;
function spark(x, y, z, p) {
  const n = Math.min(10, 3 + p / 4);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(GEO.star, M_WHITE); m.position.set(x, y, z); m.scale.setScalar(0.6 + Math.random() * 0.6); scene.add(m);
    sparks.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5), t: 0.35 });
  }
}
let bannerT = null;
function banner(txt, sub, ms, color) {
  const b = $('banner'); b.innerHTML = txt + (sub ? `<small>${esc(sub)}</small>` : ''); b.style.color = color || '#fff'; b.classList.remove('hide');
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.add('hide'), ms);
}

// ---------- salon ----------
let lastCount = -1;
function onRoom(m) {
  const prevState = room?.state;
  room = { ...room, ...m };
  roster = new Map(m.players.map(p => [p.id, p]));
  for (const [id, b] of bodies) if (!roster.has(id)) { b.dispose(); bodies.delete(id); }
  const amHost = [...myPids.values()].includes(m.host);
  $('hostbox').classList.toggle('hide', m.state !== 'lobby');
  $('lobbyfab').classList.toggle('hide', m.state !== 'lobby');
  $('lobbyfab').textContent = amHost ? '⚙ Salon · lancer la baston' : '⚙ Salon d’attente';
  if (m.state !== 'lobby') document.body.classList.remove('hoston');
  $('hostbox').classList.toggle('host', amHost);
  $('botn').textContent = m.cfg.bots;
  $('lvl').value = m.cfg.level; $('wins').value = String(m.cfg.wins); $('pub').checked = m.cfg.pub;
  $('phase').textContent = m.state === 'lobby' ? 'SALON D’ATTENTE' : m.state === 'match' ? 'FIN DE PARTIE' : `MANCHE ${m.round} · ${levelInfo?.name || ''}`;
  if (m.state === 'count' && prevState !== 'count') lastCount = -1;
  renderScores();
}
function renderScores(state) {
  const el = $('scores'); const list = [...roster.values()].sort((a, b) => b.wins - a.wins);
  const mine = new Set(myPids.values());
  el.innerHTML = list.map(p => {
    const f = state?.fighters.get(p.id), dead = room?.state !== 'lobby' && (p.spect || (f && !(f.flags & 1)));
    return `<div class="s${dead ? ' dead' : ''}${mine.has(p.id) ? ' me' : ''}"><i style="background:${esc(p.color)}"></i><span>${esc(p.name)}${p.bot ? ' 🤖' : ''}${p.id === room?.host ? ' ★' : ''}</span><em>${'●'.repeat(p.wins)}${'○'.repeat(Math.max(0, (room?.cfg?.wins || 3) - p.wins))}</em></div>`;
  }).join('');
}
function addChat(m) {
  const d = document.createElement('div');
  d.innerHTML = m.from ? `<b style="color:${esc(m.color || '#fff')}">${esc(m.from)}</b> : ${esc(m.txt)}` : `<i>${esc(m.txt)}</i>`;
  $('log').append(d); while ($('log').children.length > 6) $('log').firstChild.remove();
  setTimeout(() => d.remove(), 15000);
}

// ---------- menu ----------
function buildMenuOptions() {
  const sw = $('swatches'); sw.innerHTML = '';
  for (const c of hello.colors) { const b = document.createElement('button'); b.style.background = c; b.title = c; b.className = c === prefs.color ? 'on' : ''; b.onclick = () => { prefs.color = c; store.set('color', c); buildMenuOptions(); lookChanged(); }; sw.append(b); }
  $('hat').innerHTML = hello.hats.map(h => `<option value="${h}">${h === 'aucun' ? 'Aucun' : h[0].toUpperCase() + h.slice(1)}</option>`).join('');
  $('hat').value = prefs.hat;
  $('lvl').innerHTML = '<option value="random">Aléatoire</option>' + hello.levels.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
  drawPreview();
}
function lookChanged() { const pid = myPids.get(0); if (room && pid) send({ t: 'look', pid, color: prefs.color, hat: prefs.hat, name: $('name').value.trim() }); drawPreview(); }
$('hat').onchange = () => { prefs.hat = $('hat').value; store.set('hat', prefs.hat); lookChanged(); };
$('name').value = prefs.name;
$('name').oninput = () => store.set('name', $('name').value.trim());
function renderRooms(list) {
  const el = $('rooms');
  if (!list.length) { el.innerHTML = '<p class="sub">Aucun salon ouvert pour l\'instant. Lance une partie rapide !</p>'; return; }
  el.innerHTML = '';
  for (const r of list) {
    const d = document.createElement('div'); d.className = 'room';
    d.innerHTML = `<span><b>${esc(r.code)}</b> · ${esc(r.host)} · ${r.n}/${r.max} · ${r.state === 'lobby' ? 'en attente' : 'en combat'}</span>`;
    const b = document.createElement('button'); b.className = 'btn small'; b.textContent = 'Rejoindre'; b.onclick = () => { audio.resume(); goFullscreen(); joinRoom(r.code); }; d.append(b); el.append(d);
  }
}
$('quick').onclick = () => { audio.resume(); goFullscreen(); send({ t: 'quick', players: myPlayers() }); };
$('create').onclick = () => { audio.resume(); goFullscreen(); send({ t: 'create', cfg: { pub: false, bots: 0, wins: 3 }, players: myPlayers() }); };
$('join').onclick = () => { audio.resume(); goFullscreen(); const c = $('jcode').value.trim().toUpperCase(); if (c) joinRoom(c); };
const inv = new URLSearchParams(location.search).get('salon');
if (inv && /^[A-Za-z0-9]{6}$/.test(inv)) { $('invite').classList.remove('hide'); $('invcode').textContent = inv.toUpperCase(); $('joininv').onclick = () => { audio.resume(); goFullscreen(); joinRoom(inv.toUpperCase()); }; $('jcode').value = inv.toUpperCase(); }
$('copy').onclick = () => { const u = new URL(location.href); u.search = '?salon=' + room.code; navigator.clipboard?.writeText(u.toString()).then(() => toast('Lien copié : envoie-le à tes potes'), () => toast(u.toString())); };
$('start').onclick = () => send({ t: 'start' });
$('botm').onclick = () => send({ t: 'bots', n: (room?.cfg?.bots || 0) - 1 });
$('botp').onclick = () => send({ t: 'bots', n: (room?.cfg?.bots || 0) + 1 });
$('lvl').onchange = () => send({ t: 'cfg', level: $('lvl').value });
$('wins').onchange = () => send({ t: 'cfg', wins: +$('wins').value });
$('pub').onchange = () => send({ t: 'cfg', pub: $('pub').checked });
$('addkb2').onclick = () => {
  if (myPids.has(1)) { send({ t: 'drop', pid: myPids.get(1) }); myPids.delete(1); kb2 = false; $('addkb2').textContent = '+ Joueur 2 au clavier (flèches)'; return; }
  const cols = hello.colors; kb2 = true;
  send({ t: 'add', slot: 1, name: ($('name').value.trim() || 'Joueur').slice(0, 13) + ' 2', color: cols[(cols.indexOf(prefs.color) + 4) % cols.length], hat: 'bonnet' });
  $('addkb2').textContent = '− Retirer le joueur 2';
  toast('Joueur 2 : flèches · Maj droite courir · Pavé num. 0 sauter, 4/6 bras, 5 les deux, 1 poing, 2 pied');
  $('addkb2').blur();
};
function togglePause() { $('pause').classList.toggle('hide'); }
// barre mobile
const toggleHost = () => document.body.classList.toggle('hoston');
$('mhost').onclick = toggleHost; $('lobbyfab').onclick = toggleHost; $('hostclose').onclick = () => document.body.classList.remove('hoston');
$('mmenu').onclick = () => { audio.resume(); togglePause(); };
$('mchat').onclick = () => { const on = document.body.classList.toggle('chaton'); if (on) $('say').focus(); };
$('say').addEventListener('blur', () => setTimeout(() => document.body.classList.remove('chaton'), 150));
$('rotok').onclick = () => document.body.classList.add('rotok');
setupTouch({ onCam: (d) => { camYawT += d * Math.PI / 4; audio.resume(); } });
document.addEventListener('pointerdown', () => audio.resume(), { once: true });
$('resume').onclick = togglePause;
$('leave').onclick = () => { send({ t: 'leave' }); room = null; myPids.clear(); kb2 = false; for (const b of bodies.values()) b.dispose(); bodies.clear(); $('pause').classList.add('hide'); showMenu(); const u = new URL(location.href); u.searchParams.delete('salon'); history.replaceState(null, '', u); send({ t: 'list' }); };
$('vol').value = prefs.vol; $('vol').oninput = () => { prefs.vol = +$('vol').value; store.set('vol', prefs.vol); audio.vol(prefs.vol); };
$('qual').value = String(prefs.qual); $('qual').onchange = () => { store.set('qual', +$('qual').value); location.reload(); };
function showMenu() { resetTouch(); document.body.classList.remove('ingame', 'chaton', 'hoston'); $('menu').classList.remove('hide'); $('hud').classList.add('hide'); $('labels').innerHTML = ''; }
function hideMenu() { document.body.classList.add('ingame'); $('menu').classList.add('hide'); $('hud').classList.remove('hide'); $('err').textContent = ''; }
let toastT = null;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('hide'), 3500); }
// libellés des touches selon la disposition du clavier (ZQSD en AZERTY)
navigator.keyboard?.getLayoutMap?.().then((map) => { for (const k of document.querySelectorAll('kbd[data-k]')) { const l = map.get(k.dataset.k); if (l) k.textContent = l.toUpperCase(); } }).catch(() => {});

// aperçu du personnage dans le menu
let prevR = null;
function drawPreview() {
  if (!prevR) {
    const c = $('preview'); prevR = { r: new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true }), s: new THREE.Scene(), cam: new THREE.PerspectiveCamera(30, c.width / c.height, 0.1, 20) };
    prevR.r.setPixelRatio(2); prevR.r.setSize(c.width, c.height, false); prevR.r.outputColorSpace = THREE.SRGBColorSpace;
    prevR.s.add(new THREE.HemisphereLight(0xffffff, 0x404060, 2)); const d = new THREE.DirectionalLight(0xffffff, 2); d.position.set(2, 3, 4); prevR.s.add(d);
    prevR.cam.position.set(0, 1.1, 4.4); prevR.cam.lookAt(0, 0.85, 0);
  }
  prevR.s.children.filter(o => o.isGroup).forEach(o => prevR.s.remove(o));
  const b = new Body(-1); scene.remove(b.g); b.dress(prefs.color, prefs.hat);
  const P = new Float32Array([0, 1.58, 0.02, 0, 1.2, 0, 0, 0.8, 0, -0.32, 1.22, 0, -0.46, 0.96, 0.06, -0.5, 0.72, 0.12, 0.32, 1.22, 0, 0.46, 0.96, 0.06, 0.5, 0.72, 0.12, -0.16, 0.68, 0, -0.17, 0.38, 0.04, -0.18, 0.1, 0.06, 0.16, 0.68, 0, 0.17, 0.38, 0.04, 0.18, 0.1, 0.06]);
  b.update({ P, flags: 1, yaw: 0 }, 0.016, 0); b.g.rotation.y = 0.35; prevR.s.add(b.g);
  prevR.r.render(prevR.s, prevR.cam);
}

// ---------- boucle ----------
const labelEls = new Map();
let lastT = performance.now();
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000), t = now / 1000; lastT = now;
  const state = room ? sampleState() : null;
  if (state) {
    for (const [id, f] of state.fighters) {
      let b = bodies.get(id); const p = roster.get(id);
      if (!b) { b = new Body(id); bodies.set(id, b); }
      b.dress(p?.color || '#cccccc', p?.hat || 'aucun');
      b.update(f, dt, t);
    }
    for (const [id, b] of bodies) if (!state.fighters.has(id)) b.g.visible = false;
    state.dyn.forEach((p, i) => { if (dynMeshes[i]) dynMeshes[i].position.set(p[0], p[1], p[2]); });
    // étiquettes
    const seen = new Set(), mine = new Set(myPids.values());
    for (const [id, f] of state.fighters) {
      if (!(f.flags & 1)) continue;
      const p = roster.get(id); if (!p) continue;
      v1.set(f.P[0], f.P[1] + 0.55, f.P[2]).project(camera);
      if (v1.z > 1) continue;
      let el = labelEls.get(id); if (!el) { el = document.createElement('div'); $('labels').append(el); labelEls.set(id, el); }
      el.textContent = p.name; el.style.color = p.color; el.className = mine.has(id) ? 'mine' : '';
      el.style.left = ((v1.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - v1.y) / 2 * innerHeight) + 'px';
      seen.add(id);
    }
    for (const [id, el] of labelEls) if (!seen.has(id)) { el.remove(); labelEls.delete(id); }
    // compte à rebours et chrono
    const st = STATES[serverState];
    if (st === 'count') { if (timeLeft !== lastCount && timeLeft > 0) { lastCount = timeLeft; banner(String(timeLeft), levelInfo?.name || '', 900); audio.beep(); } }
    $('timer').textContent = st === 'fight' ? `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}` : '';
    if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) renderScores(state);
  }
  for (const bt of beltTex) bt.t.offset.y -= (bt.v?.[1] || 0) * dt / 2;
  for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.t -= dt; s.v.y -= 12 * dt; s.m.position.addScaledVector(s.v, dt); s.m.scale.multiplyScalar(0.92); if (s.t <= 0) { scene.remove(s.m); sparks.splice(i, 1); } }
  if (room) updateCamera(state, dt);
  else { camYaw += dt * 0.08; camera.position.set(Math.sin(camYaw) * 16, 9, Math.cos(camYaw) * 16); camera.lookAt(0, 0, 0); }
  if (shake > 0) { shake -= dt; camera.position.x += (Math.random() - 0.5) * shake * 0.6; camera.position.y += (Math.random() - 0.5) * shake * 0.6; }
  renderer.render(scene, camera);
}
// décor du menu : on affiche une arène vide en fond
buildLevel({ id: 'toit', name: 'Le Toit', sky: 'soir', cam: 0.6, boxes: [{ b: [0, -0.5, 0, 16, 1, 12], k: 'beton' }, { b: [0, 0.3, -6.15, 16, 0.6, 0.3], k: 'brique' }, { b: [-8.15, 0.3, 0, 0.3, 0.6, 12.6], k: 'brique' }, { b: [5, 1.5, -3.5, 2, 3, 2], k: 'metal' }, { b: [-4, 0.6, 3, 2.4, 1.2, 1.6], k: 'metal' }, { b: [-4.5, 1.25, -3.4, 3, 2.5, 2.4], k: 'brique' }] });
window.__baston = true;
connect();
frame();
