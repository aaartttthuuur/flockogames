import * as THREE from 'three';
import { clock, loadAssets, loadSoldier, Soldier, Dog, makePoop, makePortrait, makeVariantShots, TINTS } from './chars.js';
import * as D from './data.js';
import { fetchBoard, submitScore, createLobby } from './net.js';
import { makeLabel, setLabel, nameTag, emoteSprite, clamp, rnd } from './kit.js';
import { PX, PZ, SX, SZ, RING, slotXf, toLocal, toWorld, FENCE_BOXES, plotShell, Station, machineVisual, setMachineLabel, registerVisual, rebirthVisual, REG, REB, RemotePlot } from './plot.js';
import { buildHub, PLAZA_R } from './hub.js';
import { buildArcade, ARENA_R } from './arcade.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'flocko-packs-v2', Q_KEY = 'flocko-tycoon-q', ACCESS_KEY = 'flocko-packs-access';
const EMOTES = ['😂', '💩', '❤️', '👋', '🎉', '🤢', '😎', '🔥'];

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
function noise({ t = 0.1, v = 0.2, fc = 1000, q = 1, delay = 0, type = 'lowpass' }) {
  if (S.mute) return; const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = AU.buf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(fc, t0);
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
  bark: () => tone({ f: 380, f2: 220, t: 0.12, type: 'sawtooth', v: 0.1 }),
  pop: () => tone({ f: 600, f2: 900, t: 0.08, v: 0.08 }),
  fanfare: () => { [523, 659, 784, 1047].forEach((f, i) => tone({ f, t: 0.22, type: 'triangle', v: 0.14, delay: i * 0.12 })); },
};

/* ============ rendu et scène ============ */
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87c9ee); scene.fog = new THREE.Fog(0x87c9ee, 70, 250);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 340);
scene.add(new THREE.HemisphereLight(0xdcecff, 0x7a6a50, 1.25));
const sun = new THREE.DirectionalLight(0xfff0d2, 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 18, bottom: -18, near: 1, far: 70 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; scene.add(sun, sun.target);
const grass = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ color: 0x5fae4a, roughness: 1 }));
grass.rotation.x = -Math.PI / 2; grass.position.y = -0.02; grass.receiveShadow = true; scene.add(grass);

/* qualité : « auto » descend toute seule en « basse » (sans ombres, définition 1x) si l'ordinateur rame */
const Q = { pref: 'auto', level: 'high' };
try { Q.pref = localStorage.getItem(Q_KEY) || 'auto'; } catch { /* ignore */ }
function applyQuality(level) {
  Q.level = level;
  renderer.setPixelRatio(level === 'low' ? 1 : Math.min(devicePixelRatio || 1, 1.5));
  sun.castShadow = level !== 'low';
  setSize(); for (const r of remotes.values()) r.rp?.setShadow(level !== 'low');
  if (localStations) for (const l of localStations) l.st.setShadow(level !== 'low');
  qualBtnText();
}
function qualBtnText() { $('qualBtn').textContent = '⚙️ Qualité : ' + ({ auto: 'auto' + (Q.level === 'low' ? ' (basse)' : ''), high: 'haute', low: 'basse' }[Q.pref]); }

/* ============ le monde : place centrale, ta base, bases des autres ============ */
let A, SD, portrait;
let hubObj, arcade;
const base = new THREE.Group(); scene.add(base);
let XF = slotXf(0);
const applyXf = () => { base.position.set(XF.x, 0, XF.z); base.rotation.y = XF.th; };
const colliders = [], boxes = [];                         // repère de la base : cercles { x, z, r }, boîtes { x0, x1, z0, z1 }
const pads = [], machines = [], dropPool = [];
let shots = [];                                           // images des variantes (data URL), une par variante
const stVar = (k) => (k >= S.slots ? -2 : S.stations[k]);   // état d'une toilette : -2 verrouillée, -1 vide, >= 0 variante
let localStations = null, regV, rebV;

function makePad(id, x, z, size = 1.0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); base.add(g);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(size, size, 0.14, 24), new THREE.MeshStandardMaterial({ color: 0x41d36b, roughness: 0.4, emissive: 0x0a3a14, emissiveIntensity: 0.6 }));
  disc.position.y = 0.07; disc.receiveShadow = true; g.add(disc);
  const label = makeLabel(); label.position.y = 1.7; g.add(label);
  const pad = { id, x, z, r: size * 0.95, g, disc, label, inside: false, tick: 0, enter: () => {}, refresh: () => {} };
  pads.push(pad); return pad;
}
function padColor(pad, ok, special) { pad.disc.material.color.set(special || (ok ? 0x41d36b : 0xe5484d)); pad.disc.material.emissive.set(special ? 0x3a2a00 : ok ? 0x0a3a14 : 0x3a0a0a); }
const wpos = (x, y, z) => base.localToWorld(new THREE.Vector3(x, y, z));

/* ---- stations : une toilette = un emplacement pour un Flocko (variante tirée dans les packs) ---- */
function buildStations() {
  localStations = [];
  for (let k = 0; k < D.NS; k++) {
    const st = new Station(A, base, k, { shadow: Q.level !== 'low' });
    const L = { k, st, state: 'wait', timer: rnd(0, 1.5), poop: null, vy: 0, eatT: 0, bites: 0, manual: false, lead: 0, chewing: false, belly: 0, joy: 0, petCd: 0, squash: 0 };
    colliders.push({ x: SX(k), z: SZ - 0.1, r: 0.8 });
    const pad = makePad('st' + k, SX(k), SZ + 3.4, 0.95); L.pad = pad;
    pad.enter = () => {
      if (k !== S.slots) return; const c = D.SLOT_COST[k];
      if (S.cash >= c) { S.cash -= c; S.slots = k + 1; D.autoEquip(S); sfx.buy(); popAt(wpos(SX(k), 2.4, SZ), '🚽 Nouvelle toilette !', 'big'); mark(); refreshAll(); renderColl(); } else if (!pad.inside) sfx.nope();
    };
    pad.refresh = () => {
      if (k !== S.slots) { pad.g.visible = false; return; }
      const c = D.SLOT_COST[k]; setLabel(pad.label, `🚽 Toilette n°${k + 1}`, '$' + D.fmt(c), S.cash >= c ? '#b6ffb0' : '#ff9c9c'); padColor(pad, S.cash >= c); pad.g.visible = true;
    };
    localStations.push(L);
  }
}
function syncStation(L) { const v = stVar(L.k), was = L.st.v; L.st.setVariant(v); if (was !== v && L.poop) { L.st.g.remove(L.poop); L.poop = null; L.state = 'wait'; L.timer = 0; L.chewing = false; L.lead = 0; } }
function stationUpdate(L, dt, t) {
  const tier = S.stations[L.k]; if (L.k >= S.slots || tier < 0 || !L.st.eater) return;
  const eatTime = D.eatTime(tier);
  L.belly = Math.max(0, L.belly - dt * 0.08); L.joy = Math.max(0, L.joy - dt); L.petCd = Math.max(0, L.petCd - dt); L.squash = Math.max(0, L.squash - dt * 1.5);
  if (L.state === 'wait') {
    L.timer += dt;
    if (L.timer >= Math.max(0.1, D.stationCycle(S, tier) - 0.55 - eatTime)) dropPoop(L, false);
  } else if (L.state === 'fall') {
    L.vy -= 11 * dt; L.poop.position.y += L.vy * dt; L.poop.rotation.y += dt * 3;
    if (L.poop.position.y < 1.5) L.lead = 1;
    if (L.poop.position.y <= 0.26) { L.poop.position.y = 0.26; L.state = 'eat'; L.eatT = 0; L.bites = 0; sfx.plop(); splash(L); }
  } else if (L.state === 'eat') {
    L.eatT += dt; L.chewing = true; L.lead = 1;
    const bite = Math.floor((L.eatT / eatTime) * 3);
    if (bite > L.bites) { L.bites = bite; sfx.munch(); }
    L.poop.scale.setScalar(Math.max(0.05, 1.3 * (1 - (L.eatT / eatTime) * 0.9)));
    if (L.eatT >= eatTime) { sfx.gulp(); eaten(L, tier); L.st.g.remove(L.poop); L.poop = null; L.state = 'wait'; L.timer = 0; L.chewing = false; L.lead = 0; }
  }
  L.st.eater.upd(dt, t, { eat: L.state === 'fall' && L.poop.position.y > 1.5 ? 0 : L.lead, chewing: L.chewing, belly: L.belly, wiggle: L.joy > 0 ? 0.7 : 0, squash: L.squash });
}
function dropPoop(L, manual) {
  const gold = Math.random() < 0.04;
  L.poop = makePoop(gold, 1.3); L.poop.userData = { gold }; L.poop.position.set(0, 3.5, 0.08); L.st.g.add(L.poop);
  L.state = 'fall'; L.vy = 0; L.manual = manual; L.timer = 0;
  if (manual) tone({ f: 90, f2: 150, t: 0.2, type: 'sawtooth', v: 0.06 });
}
function eaten(L, tier) {
  const gold = L.poop.userData.gold; let v = D.poopValue(S, tier) * (gold ? 10 : 1);
  if (L.manual) v *= D.manualMult(S);
  if (L.joy > 0) v *= 1.5;
  v = Math.max(1, Math.round(v)); L.belly = Math.min(1, L.belly + 0.28);
  S.stats.eaten++; if (gold) S.stats.golden++;
  if (L.manual || S.up.magnet) addCash(v); else addRegister(v);
  popAt(wpos(SX(L.k) + 0.6, 2.2, SZ + 0.2), '+' + D.fmt(v) + (L.manual ? ' ⚡' : L.joy > 0 ? ' 💖' : ''), gold ? 'big' : 'coin');
  if (gold) sfx.fanfare(); else sfx.coin();
  questEvent('eat', 1); mark();
}
function splash(L) {
  let n = 0; const s = D.stationScale(S.stations[L.k]);
  for (const d of dropPool) if (d.life <= 0 && n < 8) { n++; d.life = rnd(0.5, 0.9); d.m.visible = true; d.m.position.copy(wpos(SX(L.k), 0.26 * s, SZ + 0.08 * s)); d.m.position.x += rnd(-0.08, 0.08); d.v.set(rnd(-0.7, 0.7), rnd(1.4, 2.5), rnd(-0.7, 0.7)); }
}

/* ---- caisse, usines, renaissance ---- */
let regPad, rebPad;
function buildRegister() {
  regV = registerVisual(base); boxes.push(regV.box);
  regPad = makePad('reg', REG.x, REG.z - 2.5, 1.0);
  regPad.enter = () => { if (S.register >= 1) { const v = S.register; S.register = 0; addCash(v); sfx.cash(); popAt(wpos(REG.x, 3, REG.z), '+$' + D.fmt(v), 'big'); mark(); } };
  regPad.refresh = () => { const cap = D.registerCap(S); setLabel(regPad.label, '🧾 Encaisser', '$' + D.fmt(S.register), '#b6ffb0'); padColor(regPad, true, 0x3aa0ff); setLabel(regV.label, 'Caisse', `${D.fmt(S.register)} / ${D.fmt(cap)}`, S.register >= cap ? '#ff9c9c' : '#ffd54a', clamp(S.register / cap, 0, 1)); };
}
function buildPacks() {
  D.PACKS.forEach((pack, i) => {
    const v = machineVisual(base, i); boxes.push(v.box);
    const pad = makePad('pk' + i, -7.4, v.z, 0.95); pad.once = true;
    pad.enter = () => { buyPack(pack); };
    pad.refresh = () => { padColor(pad, S.cash >= pack.cost, S.cash >= pack.cost ? 0x3aa0ff : 0); setLabel(pad.label, `${pack.icon} ${pack.name}`, '$' + D.fmt(pack.cost), S.cash >= pack.cost ? '#b6ffb0' : '#ff9c9c'); setMachineLabel(v, pack, S.cash >= pack.cost); };
    machines.push({ pack, i, z: v.z, v, pad });
  });
}
function buildRebirth() {
  rebV = rebirthVisual(base); colliders.push({ x: REB.x, z: REB.z, r: 1.1 });
  rebPad = makePad('reb', REB.x, REB.z + 2.7, 1.0);
  rebPad.enter = () => {
    const c = D.rebirthCost(S.rebirths);
    if (S.cash < c) { if (!rebPad.inside) sfx.nope(); return; }
    if (rebPad.busy) return; rebPad.busy = true;
    const ok = confirm(`Renaissance : tu perds ton argent, tes toilettes débloquées et tes améliorations, mais tu gardes tous tes Flockos et tu gagnes un bonus permanent de +50 % (×${(1 + 0.5 * (S.rebirths + 1)).toFixed(1)}). Continuer ?`);
    rebPad.busy = false; if (!ok) { rebPad.inside = true; return; }
    doRebirth();
  };
  rebPad.refresh = () => { const c = D.rebirthCost(S.rebirths); setLabel(rebPad.label, `⭐ Renaissance ×${(1 + 0.5 * (S.rebirths + 1)).toFixed(1)}`, '$' + D.fmt(c), S.cash >= c ? '#ffe27a' : '#ff9c9c'); padColor(rebPad, S.cash >= c, 0xffc83a); };
}
function doRebirth() {
  S = D.rebirth(S); ensureQuests(); save();
  sfx.fanfare(); toast(`⭐ Renaissance n°${S.rebirths} ! Tous tes gains sont ×${(1 + 0.5 * S.rebirths).toFixed(1)}`);
  for (const L of localStations) { if (L.poop) { L.st.g.remove(L.poop); L.poop = null; } L.state = 'wait'; L.timer = 0; L.chewing = false; L.lead = 0; }
  refreshAll(); renderUpgrades(); renderQuests(); renderColl(); renderPacks(); pushScore(true); sendPlot(true);
}

/* ============ économie ============ */
function addCash(v) { S.cash += v; S.runEarned += v; S.lifetime += v; questEvent('earn', v); }
function addRegister(v) { S.register = Math.min(D.registerCap(S), S.register + v); }
function questEvent(type, amount) {
  const done = D.progressQuests(S, type, amount);
  for (const r of done) { addCash(r); sfx.fanfare(); toast('📜 Quête terminée : +$' + D.fmt(r)); }
  if (done.length) renderQuests();
}

/* ============ joueur, compagnon, caméra ============ */
const player = { x: 0, z: 0, heading: 0, mv: 0, soldier: null, g: null, tag: null, emo: null, emoT: 0 };
const pet = { obj: null, x: 0, z: 0 };
const cam = { yaw: 0, pitch: 0.5, dist: 8.5, tx: 0, tz: 0 };
function buildPlayer() {
  if (player.g) scene.remove(player.g);
  player.soldier = new Soldier(SD, S.look, { shadow: true }); player.g = player.soldier.group; scene.add(player.g);
  player.tag = nameTag(S.name || 'Moi', '#ffe27a'); player.tag.position.y = 2.35; player.g.add(player.tag);
  if (pet.obj) { scene.remove(pet.obj.group); pet.obj = null; }
  if (S.up.pet) { pet.obj = new Dog(A, { scale: 0.7, tongues: 9, shadow: true }); scene.add(pet.obj.group); pet.x = player.x + 1.5; pet.z = player.z + 1; }
}
function spawnPlayer() {
  [player.x, player.z] = toWorld(XF, 0, 8.2); player.heading = XF.th + Math.PI; cam.yaw = XF.th; cam.tx = player.x; cam.tz = player.z;
  pet.x = player.x + 1.5; pet.z = player.z + 1;
}
const keys = new Set(); const joy = { x: 0, y: 0 };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (e.repeat) return;
  if (k === 'e') interact('poop'); else if (k === 'f') interact('pet');
  else if (/^[1-8]$/.test(k)) emote(+k - 1);
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
const down = (...ks) => ks.some((k) => keys.has(k));
function inputVec() {
  let fx = (down('z', 'w', 'arrowup') ? 1 : 0) - (down('s', 'arrowdown') ? 1 : 0), rx = (down('d', 'arrowright') ? 1 : 0) - (down('q', 'a', 'arrowleft') ? 1 : 0);
  fx += -joy.y; rx += joy.x; const l = Math.hypot(fx, rx); if (l > 1) { fx /= l; rx /= l; } return [fx, rx];
}
const touchUI = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
let dragging = null;
canvas.addEventListener('pointerdown', (e) => { ac(); if (e.target === canvas && !(touchUI && e.clientX < 190 && e.clientY > innerHeight - 220)) { dragging = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.classList.add('drag'); canvas.setPointerCapture?.(e.pointerId); } });
canvas.addEventListener('pointermove', (e) => { if (!dragging || e.pointerId !== dragging.id) return; cam.yaw -= (e.clientX - dragging.x) * 0.006; cam.pitch = clamp(cam.pitch + (e.clientY - dragging.y) * 0.004, 0.15, 1.2); dragging.x = e.clientX; dragging.y = e.clientY; });
const endDrag = (e) => { if (dragging && e.pointerId === dragging.id) { dragging = null; canvas.classList.remove('drag'); } };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.dist = clamp(cam.dist + e.deltaY * 0.01, 4.5, 18); }, { passive: false });
if (touchUI) {
  $('touch').hidden = false; $('hud').classList.add('is-touch');
  const stick = $('stick'), knob = $('knob'); let sid = null;
  const set = (e) => { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2); const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } joy.x = dx; joy.y = dy; knob.style.transform = `translate(${dx * 36}px,${dy * 36}px)`; };
  stick.addEventListener('pointerdown', (e) => { e.preventDefault(); sid = e.pointerId; stick.setPointerCapture(sid); set(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) set(e); });
  const rel = (e) => { if (e.pointerId === sid) { sid = null; joy.x = joy.y = 0; knob.style.transform = ''; } };
  stick.addEventListener('pointerup', rel); stick.addEventListener('pointercancel', rel);
}
$('actBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); interact('poop'); });
$('petBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); interact('pet'); });

/* ---------- collisions : ta base (meubles + clôture), clôtures des autres, statue ---------- */
function resolveIn(p, r, cs, bs) {
  for (const c of cs) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r; if (d < m && d > 1e-4) { p.x = c.x + (dx / d) * m; p.z = c.z + (dz / d) * m; } }
  for (const b of bs) {
    if (p.x > b.x0 - r && p.x < b.x1 + r && p.z > b.z0 - r && p.z < b.z1 + r) {
      const l = p.x - (b.x0 - r), rr = (b.x1 + r) - p.x, t = p.z - (b.z0 - r), bt = (b.z1 + r) - p.z, m = Math.min(l, rr, t, bt);
      if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
    }
  }
}
const NO_C = [];
function collide(r) {
  // ta base
  let [lx, lz] = toLocal(XF, player.x, player.z); const p = { x: lx, z: lz };
  resolveIn(p, r, colliders, [...boxes, ...FENCE_BOXES]); [player.x, player.z] = toWorld(XF, p.x, p.z);
  // clôtures des bases voisines
  for (const rm of remotes.values()) {
    if (!rm.rp) continue; const xf = rm.rp.xf; if (Math.hypot(player.x - xf.x, player.z - xf.z) > 24) continue;
    const q = (([a, b]) => ({ x: a, z: b }))(toLocal(xf, player.x, player.z)); resolveIn(q, r, NO_C, FENCE_BOXES); [player.x, player.z] = toWorld(xf, q.x, q.z);
  }
  // stands de la place
  { const q = { x: player.x, z: player.z }; resolveIn(q, r, arcade.colliders, []); player.x = q.x; player.z = q.z; }
  // statue centrale
  const d = Math.hypot(player.x, player.z); if (d < 6.2) { player.x *= 6.2 / Math.max(d, 1e-3); player.z *= 6.2 / Math.max(d, 1e-3); }
  const m = RING + 38; if (d > m) { player.x *= m / d; player.z *= m / d; }
}

/* ---------- interactions : E pousse un caca, F câline le perso ou une unité ---------- */
const MODALS = ['nameModal', 'gateModal', 'reveal', 'wheelModal', 'memModal', 'resModal'];
const blocked = () => MODALS.some((id) => !$(id).hidden);
const localPos = () => toLocal(XF, player.x, player.z);
function nearestStation() { const [lx, lz] = localPos(); let best = null, bd = 3; for (const L of localStations) { if (L.k >= S.slots || S.stations[L.k] < 0) continue; const d = Math.hypot(SX(L.k) + 0.5 - lx, SZ + 0.8 - lz); if (d < bd) { bd = d; best = L; } } return best; }
function interact(kind) {
  ac(); if (blocked() || !localStations) return;
  if (kind === 'poop') {
    const L = nearestStation();
    if (L && L.state === 'wait') { dropPoop(L, true); return; }
    return interact('pet');
  }
  const L = nearestStation();
  if (L && L.petCd <= 0) {
    L.petCd = 5; L.joy = 20; L.squash = 1;
    const tip = Math.max(1, Math.round(D.poopValue(S, S.stations[L.k]) * 3 * (1 + 0.5 * S.up.hands))); addCash(tip); S.stats.pets++; mark();
    popAt(wpos(SX(L.k) + 0.4, 2.6, SZ + 0.4), '💖 +' + D.fmt(tip), 'heart'); sfx.happy(); questEvent('pet', 1); return;
  }
  sfx.nope();
}

/* ============ effets 2D ============ */
const _p = new THREE.Vector3();
function screenOf(v) { _p.copy(v).project(camera); return [(_p.x * 0.5 + 0.5) * innerWidth, (-_p.y * 0.5 + 0.5) * innerHeight, _p.z < 1]; }
function popAt(v, txt, cls) {
  const [x, y, ok] = screenOf(v); if (!ok) return;
  const el = document.createElement('span'); el.className = 'fl ' + cls; el.textContent = txt; el.style.left = x + 'px'; el.style.top = y + 'px'; $('fx').appendChild(el);
  el.addEventListener('animationend', () => el.remove()); setTimeout(() => el.remove(), 2400);
}
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; toastT = 3.4; }

/* ============ multijoueur ============ */
const remotes = new Map();                                     // id -> { id, name, slot, plot, rp: RemotePlot, av: RemoteAvatar }
const room = { online: false, code: '', id: '', max: 12 };
class RemoteAvatar {
  constructor(name, look, slot) {
    this.s = new Soldier(SD, look, { shadow: Q.level !== 'low' }); this.g = this.s.group; scene.add(this.g);
    this.tag = nameTag(name); this.tag.position.y = 2.35; this.g.add(this.tag);
    [this.x, this.z] = toWorld(slotXf(slot), 0, 8.2); this.tx = this.x; this.tz = this.z; this.h = 0; this.th = 0; this.mv = 0; this.sp = 0; this.emo = null; this.emoT = 0;
  }
  update(dt) {
    const f = 1 - Math.exp(-12 * dt);
    this.x += (this.tx - this.x) * f; this.z += (this.tz - this.z) * f;
    let d = this.th - this.h; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; this.h += d * Math.min(1, dt * 12);
    this.sp += (this.mv - this.sp) * Math.min(1, dt * 8);
    this.g.position.set(this.x, 0, this.z); this.g.rotation.y = this.h;
    this.s.update(dt, this.sp);
    if (this.emoT > 0) { this.emoT -= dt; if (this.emoT <= 0 && this.emo) { this.g.remove(this.emo); this.emo = null; } }
  }
  say(e) { if (this.emo) this.g.remove(this.emo); this.emo = emoteSprite(EMOTES[e] || '👋'); this.emo.position.y = 2.95; this.g.add(this.emo); this.emoT = 3; }
  dispose() { scene.remove(this.g); }
}
function addRemote(p) {
  if (p.id === room.id || remotes.has(p.id)) { const r = remotes.get(p.id); if (r) updateRemotePlot(r, p.name, p.plot); return; }
  const r = { id: p.id, name: p.name, slot: p.slot, plot: p.plot };
  r.rp = new RemotePlot(A, scene, p.slot, portrait, { shadow: Q.level !== 'low' }); r.av = new RemoteAvatar(p.name, p.plot.k, p.slot);
  remotes.set(p.id, r); updateRemotePlot(r, p.name, p.plot); renderRoom();
}
function updateRemotePlot(r, name, plot) {
  r.plot = plot; r.rp.apply(name, plot);
  if (r.name !== name || !r.tagged) { r.name = name; r.tagged = true; r.av.g.remove(r.av.tag); r.av.tag.material.map?.dispose?.(); r.av.tag = nameTag(name); r.av.tag.position.y = 2.35; r.av.g.add(r.av.tag); }
  renderRoom();
}
function removeRemote(id) { const r = remotes.get(id); if (!r) return; r.rp.dispose(); r.av.dispose(); remotes.delete(id); renderRoom(); }
function setSlot(slot) { XF = slotXf(slot); applyXf(); spawnPlayer(); }
function summary() { return { st: S.stations.map((v, k) => (k >= S.slots ? -2 : v)), c: D.collectionCount(S), e: Math.floor(S.lifetime), r: S.rebirths, pet: S.up.pet ? 1 : 0, k: S.look }; }
let lastSum = '';
function sendPlot(force) { if (!lobby.connected) return; const s = JSON.stringify([S.name, summary()]); if (!force && s === lastSum) return; lastSum = s; lobby.plot(S.name, summary()); }
const lobby = createLobby({
  onJoined(d) {
    room.online = true; room.code = d.code; room.id = d.id; room.max = d.max;
    for (const r of [...remotes.values()]) removeRemote(r.id);
    setSlot(d.slot);
    for (const p of d.players) if (p.id !== d.id) addRemote(p);
    $('nameModal').hidden = true; $('modalErr').textContent = ''; lastSum = ''; sendPlot(true); updateRoomBtn(); renderRoom();
    toast(`🌍 Salon ${d.code} · ${d.players.length}/${d.max} joueurs`);
    try { history.replaceState(null, '', '/tycoon/?salon=' + d.code); } catch { /* ignore */ }
  },
  onJoin(p) { addRemote(p); toast('👋 ' + p.name + ' arrive !'); sfx.pop(); updateRoomBtn(); },
  onLeft(id) { const r = remotes.get(id); if (r) toast('🚪 ' + r.name + ' est parti'); removeRemote(id); updateRoomBtn(); },
  onPos(a) { const r = remotes.get(a[0]); if (r) { r.av.tx = a[1]; r.av.tz = a[2]; r.av.th = a[3]; r.av.mv = a[4]; } },
  onPlot(p) { const r = remotes.get(p.id); if (r) updateRemotePlot(r, p.name, p.plot); else if (p.id !== room.id) addRemote(p); },
  onEmote(id, e) { const r = remotes.get(id); if (r) { r.av.say(e); sfx.pop(); } },
  onError(m) { if (/accès/i.test(m)) { accessKey = ''; try { localStorage.removeItem(ACCESS_KEY); } catch { /* ignore */ } showGate('Le code d’accès a changé : entre-le à nouveau.'); return; } $('modalErr').textContent = m; if ($('nameModal').hidden && !room.online) { $('nameModal').hidden = false; } else toast(m); },
  onState(s) { if (s === 'offline' && room.online) toast('📡 Connexion perdue, reconnexion…'); if (s === 'online' && room.online) toast('✅ Reconnecté'); },
});
function emote(i) { player.emo && player.g.remove(player.emo); player.emo = emoteSprite(EMOTES[i]); player.emo.position.y = 2.95; player.g.add(player.emo); player.emoT = 3; sfx.pop(); lobby.emote(i); }

/* ============ interface ============ */
const hc = {}; const setText = (id, v) => { if (hc[id] !== v) { hc[id] = v; $(id).textContent = v; } };
function updateHud() {
  updateBoost(); setText('cash', D.fmt(S.cash)); setText('rate', D.fmt(D.incomePerSec(S)) + ' $/s');
  const cap = D.registerCap(S), full = S.register >= cap && !S.up.magnet;
  const r = $('regTxt'); const txt = S.up.magnet ? '🧲 Aimant actif' : `Caisse ${D.fmt(S.register)}${full ? ' PLEINE' : ''}`; if (hc.reg !== txt) { hc.reg = txt; r.textContent = txt; r.className = full ? 'full' : ''; }
}
function updateBoost() {
  const b = $('boostTxt'), on = D.boostActive(S), txt = on ? `⚡ Boost ×${S.boost.m} · ${fmtTime(D.boostLeft(S))}` : '';
  if (hc.boost !== txt) { hc.boost = txt; b.textContent = txt; b.hidden = !on; }
}
function updateRoomBtn() {
  const b = $('roomTxt'); if (!room.online) { b.hidden = true; return; }
  b.hidden = false; b.textContent = `👥 Salon ${room.code} · ${remotes.size + 1}/${room.max}`;
}
$('roomTxt').addEventListener('click', () => { setDrawer(true); openTab('room'); });
let tab = 'packs';
function renderUpgrades() {
  const ul = $('upList'); ul.innerHTML = '';
  for (const u of D.UPGRADES) {
    const lvl = S.up[u.id], maxed = lvl >= u.max, c = D.upgradeCost(u, lvl);
    const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.disabled = maxed || S.cash < c;
    b.innerHTML = '<span class="ico"></span><span class="nm"></span><span class="pr"></span><span class="ds"></span>';
    b.querySelector('.ico').textContent = u.icon;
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
  refreshAll(); renderUpgrades();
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
function renderOpts() { $('nameInput').value = S.name; $('autoSellBtn').textContent = '💰 Vente auto des doublons : ' + (S.autoSell ? 'oui' : 'non'); }
$('autoSellBtn').addEventListener('click', () => { S.autoSell = !S.autoSell; mark(); renderOpts(); });
function renderRoom() {
  const ul = $('roomList'); if (!ul) return; ul.innerHTML = '';
  const ppl = [{ name: S.name || 'Moi', e: S.lifetime, r: S.rebirths, me: true }, ...[...remotes.values()].map((r) => ({ name: r.name, e: r.plot.e, r: r.plot.r }))].sort((a, b) => b.e - a.e);
  ppl.forEach((p, i) => {
    const li = document.createElement('li'); li.className = 'live' + (p.me ? ' me' : '');
    const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = '#' + (i + 1);
    const nm = document.createElement('span'); nm.textContent = p.name; if (p.r) { const s = document.createElement('small'); s.textContent = ' ⭐' + p.r; nm.appendChild(s); }
    const sc = document.createElement('span'); sc.className = 'sc'; sc.textContent = '$' + D.fmt(p.e); li.append(rk, nm, sc); ul.appendChild(li);
  });
  $('roomInfo').textContent = room.online ? `Salon ${room.code} · ${ppl.length}/${room.max} joueurs` : 'Tu joues solo.';
  $('inviteBtn').hidden = !room.online; $('leaveBtn').hidden = !room.online;
  $('roomNote').textContent = room.online ? 'Partage le lien : jusqu’à 12 amis dans le même salon, chacun avec sa base autour de la statue.' : 'Relance le jeu et choisis « Jouer en ligne » pour retrouver d’autres joueurs.';
}

/* ============ packs, collection et ouverture ============ */
const oddsText = (pack) => { const w = pack.odds.map((o, r) => o * (1 + 0.25 * S.up.luck * r)), tot = w.reduce((a, b) => a + b, 0); return w.map((x, r) => (x > 0 ? D.RARITIES[r].name + ' ' + (x / tot * 100 < 10 ? (x / tot * 100).toFixed(1) : Math.round(x / tot * 100)) + ' %' : '')).filter(Boolean).join(' · '); };
function fmtTime(ms) { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function updateGift() {
  const b = $('giftBtn'); if (!b) return; const ready = D.freePackReady(S);
  const txt = ready ? '🎁 Gratuit !' : '🎁 ' + fmtTime(D.freePackIn(S));
  if (b.textContent !== txt) b.textContent = txt; b.classList.toggle('ready', ready);
}
$('giftBtn').addEventListener('click', () => { if (D.freePackReady(S)) buyPack(D.PACKS[0], true); else { setDrawer(true); openTab('packs'); } });
function renderPacks() {
  const ul = $('packList'); if (!ul) return; ul.innerHTML = '';
  const mk = (pack, free) => {
    const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button';
    const ready = free ? D.freePackReady(S) : S.cash >= pack.cost; b.disabled = !ready;
    b.innerHTML = '<span class="ico"></span><span class="nm"></span><span class="pr"></span><span class="ds"></span>';
    b.querySelector('.ico').textContent = pack.icon;
    b.querySelector('.nm').textContent = free ? 'Pack Bois gratuit' : pack.name;
    b.querySelector('.pr').textContent = free ? (ready ? 'GRATUIT' : fmtTime(D.freePackIn(S))) : '$' + D.fmt(pack.cost);
    b.querySelector('.ds').textContent = pack.blurb + ' ' + oddsText(pack);
    b.addEventListener('click', () => buyPack(pack, free)); li.appendChild(b); ul.appendChild(li);
    if (!free) { const row = document.createElement('li'); row.className = 'x5'; for (const n of [5, 10]) { const x = document.createElement('button'); x.type = 'button'; x.dataset.n = n; x.dataset.pk = pack.id; x.textContent = `×${n} · $${D.fmt(pack.cost * n)}`; x.disabled = S.cash < pack.cost * n; x.addEventListener('click', () => buyPack(pack, false, n)); row.appendChild(x); } ul.appendChild(row); }
  };
  mk(D.PACKS[0], true); for (const p of D.PACKS) mk(p, false);
  $('packNote').textContent = `Un pack gratuit toutes les 4 minutes. Ouvre des packs pour trouver des Flockos de toutes les couleurs : plus ils sont rares, plus ils rapportent. Packs ouverts : ${S.stats.opened}.`;
}
function renderColl() {
  const grid = $('collGrid'); if (!grid) return; grid.innerHTML = '';
  const n = D.collectionCount(S);
  $('collInfo').textContent = `Collection ${n}/${D.NV} · bonus +${Math.round(n * 4)} % de gains`;
  D.VARIANTS.forEach((v, i) => {
    const R = D.RARITIES[v.rar], have = S.inv[i] > 0, placed = D.placedCount(S, i), sell = D.sellable(S, i);
    const c = document.createElement('div'); c.className = 'cc' + (have ? '' : ' lock'); c.style.setProperty('--rc', R.color);
    const img = document.createElement('div'); img.className = 'im';
    if (have && shots[i]) { const im = document.createElement('img'); im.src = shots[i]; im.alt = v.name; img.appendChild(im); } else img.textContent = have ? v.icon : '?';
    const nm = document.createElement('b'); nm.textContent = have ? v.name : '???';
    const sub = document.createElement('small'); sub.textContent = have ? `${R.name} · ×${D.fmt(v.mult)}` : R.name;
    c.append(img, nm, sub);
    if (have) {
      const cnt = document.createElement('span'); cnt.className = 'ct'; cnt.textContent = '×' + S.inv[i] + (placed ? ' · 🚽' + placed : ''); c.appendChild(cnt);
      const row = document.createElement('div'); row.className = 'rw';
      const pb = document.createElement('button'); pb.type = 'button'; pb.textContent = 'Placer'; pb.disabled = S.inv[i] <= placed; pb.addEventListener('click', () => placeVariant(i)); row.appendChild(pb);
      if (D.canFuse(S, i)) { const fb = document.createElement('button'); fb.type = 'button'; fb.className = 'fu'; fb.textContent = `⚗️ Fusion ×3 → ${D.RARITIES[v.rar + 1].name}`; fb.addEventListener('click', () => fuseVariant(i)); row.appendChild(fb); }
      if (sell > 0) { const sb = document.createElement('button'); sb.type = 'button'; sb.className = 'sl'; sb.textContent = `Vendre +$${D.fmt(sell * D.sellValue(i))}`; sb.title = `Vendre ${sell} doublon${sell > 1 ? 's' : ''}`; sb.addEventListener('click', () => sellVariant(i)); row.appendChild(sb); }
      c.appendChild(row);
    }
    grid.appendChild(c);
  });
}
function placeVariant(i) {
  const k = D.equip(S, i);
  if (k < 0) { sfx.nope(); toast('Toutes tes toilettes ont déjà de meilleurs Flockos.'); return; }
  sfx.buy(); mark(); refreshAll(); renderColl(); sendPlot(true); toast(`${D.VARIANTS[i].icon} ${D.VARIANTS[i].name} placé sur la toilette n°${k + 1}`);
}
function sellVariant(i) {
  const n = D.sellable(S, i); if (n <= 0) return; const v = n * D.sellValue(i);
  S.inv[i] -= n; addCash(v); sfx.cash(); mark(); refreshAll(); renderColl(); toast(`💰 ${n} doublon${n > 1 ? 's' : ''} vendu${n > 1 ? 's' : ''} : +$${D.fmt(v)}`);
}
function fuseVariant(i) {
  const r = D.fuse(S, i); if (!r) { sfx.nope(); return; }
  r.placed = D.equip(S, r.v); mark(); showReveal('⚗️', [r], null); toast('⚗️ 3 doublons fusionnés !');
  refreshAll(); renderColl(); sendPlot(true); renderAch();
}
$('fuseAll').addEventListener('click', () => {
  if (blocked()) return; const res = D.fuseAll(S); if (!res.length) { sfx.nope(); toast('Rien à fusionner : il faut 3 doublons identiques (en plus de ceux qui sont placés).'); return; }
  for (const r of res) r.placed = D.equip(S, r.v);
  mark(); showReveal('⚗️', res, null); toast(`⚗️ ${res.length} fusion${res.length > 1 ? 's' : ''} !`); refreshAll(); renderColl(); sendPlot(true); renderAch();
});
$('sellAll').addEventListener('click', () => {
  const g = D.sellAll(S); if (g <= 0) { sfx.nope(); toast('Aucun doublon à vendre.'); return; }
  addCash(g); sfx.cash(); mark(); refreshAll(); renderColl(); toast(`💰 Doublons vendus : +$${D.fmt(g)}`);
});
$('autoEquip').addEventListener('click', () => { D.autoEquip(S); sfx.buy(); mark(); refreshAll(); renderColl(); sendPlot(true); toast('🚽 Tes meilleurs Flockos sont en place !'); });

let revT = 0, revLast = null;
/** Ouvre n packs payants (n limité par l'argent) ou un pack gratuit. */
function buyPack(pack, free, n = 1) {
  ac(); if (blocked()) return;
  if (free && !D.freePackReady(S)) { sfx.nope(); return; }
  const list = free ? [D.openPack(S, pack, { free: true })].filter(Boolean) : D.openPacks(S, pack, n);
  if (!list || !list.length) { sfx.nope(); toast(`Pas assez d’argent pour le ${pack.name}.`); return; }
  if (free) S.freeAt = Date.now() + D.FREE_EVERY;
  for (const r of list) r.placed = D.equip(S, r.v);
  let sold = 0; if (S.autoSell) { sold = D.sellAll(S); if (sold) addCash(sold); }
  mark(); questEvent('open', list.length);
  showReveal(pack.icon, list, free ? null : { pack, n: list.length }, sold);
  refreshAll(); renderColl(); renderPacks(); sendPlot(true);
}
function confetti(n) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cols = ['#ffd54a', '#ff4f86', '#4aa8ff', '#41d36b', '#b86bff', '#fff'];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i'); c.className = 'confetti'; c.style.left = Math.random() * 100 + 'vw'; c.style.background = cols[i % cols.length];
    c.style.setProperty('--dx', (Math.random() * 240 - 120) + 'px'); c.style.setProperty('--rot', (Math.random() * 900 - 450) + 'deg'); c.style.animationDuration = 1.8 + Math.random() * 1.8 + 's'; c.style.animationDelay = Math.random() * 0.4 + 's';
    document.body.appendChild(c); setTimeout(() => c.remove(), 4200);
  }
}
/** Révélation : on montre le meilleur Flocko tiré, et la liste des autres s'il y en a plusieurs. */
function showReveal(icon, results, again, sold = 0) {
  const best = D.bestOf(results), v = D.VARIANTS[best.v], R = D.RARITIES[v.rar], el = $('reveal'), card = $('revCard'), pk = $('revPack');
  el.hidden = false; card.hidden = true; pk.hidden = false; pk.textContent = results.length > 1 ? icon + '✨' : icon; pk.className = 'shake'; el.style.setProperty('--rc', R.color); el.dataset.rar = String(v.rar);
  $('revBg').className = 'bg r' + v.rar;
  const fast = matchMedia('(prefers-reduced-motion: reduce)').matches, delay = fast ? 200 : v.rar >= 3 ? 1700 : 1100;
  for (let i = 0; i < 6; i++) { noise({ t: 0.05, v: 0.12, fc: 600 + i * 150, q: 2, delay: i * 0.17 }); tone({ f: 200 + i * 70, t: 0.08, type: 'square', v: 0.03, delay: i * 0.17 }); }
  const show = () => {
    clearTimeout(revT); pk.hidden = true; card.hidden = false;
    $('revImg').src = shots[best.v] || ''; $('revImg').hidden = !shots[best.v]; $('revIco').textContent = shots[best.v] ? '' : v.icon;
    const rn = $('revRar'); rn.textContent = R.name.toUpperCase(); rn.style.color = R.color;
    $('revName').textContent = v.name; $('revMult').textContent = `×${D.fmt(v.mult)} de gains par caca`;
    $('revNew').hidden = !best.isNew;
    const nNew = results.filter((r) => r.isNew).length;
    $('revPlaced').textContent = results.length > 1 ? `${results.length} Flockos obtenus${nNew ? ' dont ' + nNew + ' nouveau' + (nNew > 1 ? 'x' : '') : ''}${sold ? ' · doublons vendus +$' + D.fmt(sold) : ''}`
      : best.placed >= 0 ? `🚽 Placé sur la toilette n°${best.placed + 1}` : sold ? `Doublon vendu automatiquement : +$${D.fmt(sold)}` : (D.placedCount(S, best.v) < S.inv[best.v] ? 'Toutes tes toilettes ont de meilleurs Flockos : vends-le, fusionne-le ou garde-le.' : '');
    const rl = $('revList'); rl.innerHTML = '';
    if (results.length > 1) for (const r of results) { if (r === best) continue; const sp = document.createElement('span'), vv = D.VARIANTS[r.v]; sp.style.setProperty('--rc', D.RARITIES[vv.rar].color); sp.title = vv.name; if (shots[r.v]) { const im = document.createElement('img'); im.src = shots[r.v]; im.alt = vv.name; sp.appendChild(im); } else sp.textContent = vv.icon; rl.appendChild(sp); }
    rl.hidden = results.length < 2 || !rl.children.length;
    const ag = $('revAgain'); ag.hidden = !again; if (again) { ag.disabled = S.cash < again.pack.cost; ag.textContent = `Encore${again.n > 1 ? ' ×' + again.n : ''} · $${D.fmt(again.pack.cost * again.n)}`; }
    $('revCard').dataset.rar = String(v.rar);
    revLast = { again }; revT = 0;
    if (v.rar >= 3) sfx.fanfare(); else if (v.rar >= 1) sfx.buy(); else sfx.coin();
    if (v.rar >= 3) confetti(v.rar >= 4 ? 90 : 45);
    if (v.rar >= 4 && !fast) { el.classList.remove('shake-screen'); void el.offsetWidth; el.classList.add('shake-screen'); }
    if (v.rar >= 4) toast(`🎉 ${R.name.toUpperCase()} : ${v.name} !`);
  };
  clearTimeout(revT); revT = setTimeout(show, delay); revLast = { show, again };
}
$('revPack').addEventListener('click', () => { if (revLast?.show && revT) revLast.show(); });
$('revOk').addEventListener('click', () => { $('reveal').hidden = true; refreshAll(); });
$('revAgain').addEventListener('click', () => { const a = revLast?.again; $('reveal').hidden = true; if (a) buyPack(a.pack, false, a.n); });

/* ============ récompenses, mini-jeux, série quotidienne, succès ============ */
/** Donne une récompense (argent, packs offerts, boost) et renvoie les Flockos tirés. La révélation est montrée par l'appelant. */
function giveReward(rw) {
  const out = [];
  if (rw.cash) addCash(rw.cash);
  for (const id of rw.packs) { const pack = D.PACKS.find((p) => p.id === id), r = D.openPack(S, pack, { free: true }); r.placed = D.equip(S, r.v); out.push(r); }
  if (rw.boost) D.addBoost(S, rw.boost.m, rw.boost.ms);
  if (out.length) questEvent('open', out.length);
  mark(); refreshAll(); renderColl(); renderPacks(); sendPlot(true); return out;
}
const rewardPacksReveal = (out) => { if (out.length) showReveal('🎁', out, null); };
const cdText = (ms) => fmtTime(ms);
const mgStatus = () => ({
  wheel: { ready: D.wheelReady(S), text: cdText(D.wheelIn(S)) },
  catch: { ready: D.catchReady(S), text: cdText(Math.max(0, S.mg.catchAt - Date.now())) },
  memory: { ready: D.memReady(S), text: cdText(Math.max(0, S.mg.memAt - Date.now())) },
});
function showResult({ stars, title, text, reward }, then) {
  const n = Math.max(0, stars | 0);
  $('resStars').textContent = '⭐'.repeat(n) + '☆'.repeat(3 - n); $('resTitle').textContent = title; $('resText').textContent = text; $('resReward').textContent = reward ? '🎁 ' + D.rewardText(reward) : '';
  $('resModal').hidden = false; resThen = then || null; if (n >= 2) { sfx.fanfare(); confetti(n === 3 ? 70 : 30); } else sfx.buy();
}
let resThen = null;
$('resOk').addEventListener('click', () => { $('resModal').hidden = true; const f = resThen; resThen = null; if (f) f(); });

function openGame(id) {
  if (blocked() || arcade.game.active) return;
  const st = mgStatus()[id];
  if (!st.ready) { sfx.nope(); toast(`⏳ Ce jeu est de nouveau dispo dans ${st.text}`); return; }
  setDrawer(false);
  if (id === 'wheel') openWheel(); else if (id === 'memory') openMemory(); else startCatch();
}

/* ---- roue de la chance ---- */
let wheelRot = 0, wheelBusy = false, wheelDrawn = false, wheelTxt = '';
function drawWheel() {
  if (wheelDrawn) return; wheelDrawn = true;
  const cv = $('wheelCv'), g = cv.getContext('2d'), n = D.WHEEL.length, cx = 280, r = 270;
  D.WHEEL.forEach((w, i) => {
    const a0 = -Math.PI / 2 + (i / n) * Math.PI * 2, a1 = a0 + (Math.PI * 2) / n;
    g.fillStyle = w.color; g.beginPath(); g.moveTo(cx, cx); g.arc(cx, cx, r, a0, a1); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 5; g.stroke();
    g.save(); g.translate(cx, cx); g.rotate((a0 + a1) / 2); g.textAlign = 'right'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 5;
    g.font = '800 28px Outfit, system-ui, sans-serif'; g.fillText(w.name, r - 88, 9, 128); g.font = '44px system-ui, sans-serif'; g.fillText(w.ico, r - 30, 16); g.restore();
  });
  g.fillStyle = '#2b1a10'; g.beginPath(); g.arc(cx, cx, 34, 0, 7); g.fill(); g.strokeStyle = '#ffd54a'; g.lineWidth = 8; g.stroke();
}
function wheelUi() {
  const ready = D.wheelReady(S); $('wheelSpin').disabled = wheelBusy || !ready;
  if (!wheelBusy) $('wheelMsg').textContent = wheelTxt || (ready ? 'La roue est prête : tente ta chance !' : `Prochaine rotation dans ${cdText(D.wheelIn(S))}.`);
  $('wheelSpin').textContent = ready ? 'Tourner !' : '⏳ ' + cdText(D.wheelIn(S));
}
function openWheel() { wheelTxt = ''; drawWheel(); $('wheelModal').hidden = false; wheelUi(); }
$('wheelClose').addEventListener('click', () => { $('wheelModal').hidden = true; });
$('wheelSpin').addEventListener('click', () => {
  ac(); if (wheelBusy || !D.wheelReady(S)) { sfx.nope(); return; }
  const res = D.spinWheel(S), n = D.WHEEL.length, fast = matchMedia('(prefers-reduced-motion: reduce)').matches;
  S.mg.wheelAt = Date.now() + D.WHEEL_EVERY; S.stats.wheel++; S.stats.games++;
  const off = (Math.random() - 0.5) * (360 / n) * 0.7, center = (res.idx + 0.5) * (360 / n);
  wheelRot = Math.floor(wheelRot / 360) * 360 + 360 * 5 + (((360 - center + off) % 360) + 360) % 360;
  wheelBusy = true; wheelTxt = ''; $('wheelSpin').disabled = true; $('wheelMsg').textContent = '…'; $('wheelCv').style.transform = `rotate(${wheelRot}deg)`;
  const out = giveReward(res.reward); save();                     // récompense créditée tout de suite : fermer la page ne fait rien perdre
  for (let i = 0; i < 18; i++) tone({ f: 500 + (i % 3) * 120, t: 0.04, type: 'square', v: 0.04, delay: i * 0.22 * (1 + i / 18) });
  setTimeout(() => {
    wheelBusy = false; const txt = `${res.seg.ico} ${res.seg.name} : ${D.rewardText(res.reward)}`; wheelTxt = txt; wheelUi();
    if (res.seg.id === 'jackpot' || res.seg.id === 'boost3' || res.seg.id === 'or') { sfx.fanfare(); confetti(res.seg.id === 'jackpot' ? 100 : 40); } else sfx.cash();
    toast('🎡 ' + txt);
    if (out.length) { $('wheelModal').hidden = true; rewardPacksReveal(out); }
  }, fast ? 300 : 4600);
});

/* ---- memory Flocko ---- */
const mem = { active: false, cards: [], open: [], lock: false, found: 0, t0: 0, timer: 0 };
function memReset() { clearInterval(mem.timer); mem.active = false; mem.open = []; mem.lock = false; mem.found = 0; $('memGrid').innerHTML = ''; $('memBar').style.transform = 'scaleX(1)'; }
function openMemory() {
  memReset(); $('memModal').hidden = false; $('memStart').hidden = false; $('memStart').textContent = 'Commencer';
  $('memInfo').textContent = `Retrouve les ${D.MEM_PAIRS} paires en ${D.MEM_TIME} secondes : plus tu es rapide, meilleure est la récompense.`;
  const g = $('memGrid'); for (let i = 0; i < D.MEM_PAIRS * 2; i++) { const b = document.createElement('button'); b.type = 'button'; b.textContent = '?'; b.disabled = true; g.appendChild(b); }
}
$('memClose').addEventListener('click', () => { memReset(); $('memModal').hidden = true; });
$('memStart').addEventListener('click', () => {
  ac(); if (!D.memReady(S)) { sfx.nope(); return; }
  memReset(); $('memStart').hidden = true;
  const pool = D.VARIANTS.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, D.MEM_PAIRS);
  mem.cards = [...pool, ...pool].sort(() => Math.random() - 0.5); mem.active = true; mem.t0 = performance.now();
  const g = $('memGrid'); g.innerHTML = '';
  mem.cards.forEach((v, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = '?'; b.setAttribute('aria-label', 'Carte ' + (i + 1)); b.addEventListener('click', () => memFlip(i, b)); g.appendChild(b); });
  mem.timer = setInterval(memTick, 120); memTick(); sfx.pop();
});
const memLeft = () => Math.max(0, D.MEM_TIME - (performance.now() - mem.t0) / 1000);
function memTick() {
  const left = memLeft(); $('memBar').style.transform = `scaleX(${left / D.MEM_TIME})`;
  $('memInfo').textContent = `${mem.found}/${D.MEM_PAIRS} paires · ${Math.ceil(left)} s`;
  if (left <= 0) memEnd(false);
}
function memFace(b, v, cls) {
  b.className = cls; b.textContent = ''; if (shots[v]) { const im = document.createElement('img'); im.src = shots[v]; im.alt = D.VARIANTS[v].name; b.appendChild(im); } else b.textContent = D.VARIANTS[v].icon;
}
function memFlip(i, b) {
  if (!mem.active || mem.lock || mem.open.some((o) => o.i === i) || b.classList.contains('ok')) return;
  memFace(b, mem.cards[i], 'up'); sfx.pop(); mem.open.push({ i, b });
  if (mem.open.length < 2) return;
  const [x, y] = mem.open; mem.open = [];
  if (mem.cards[x.i] === mem.cards[y.i]) { mem.found++; x.b.className = y.b.className = 'ok'; sfx.coin(); if (mem.found >= D.MEM_PAIRS) memEnd(true); return; }
  mem.lock = true; setTimeout(() => { for (const o of [x, y]) { o.b.className = ''; o.b.textContent = '?'; } mem.lock = false; sfx.nope(); }, 650);
}
function memEnd(win) {
  if (!mem.active) return; const left = win ? Math.ceil(memLeft()) : 0, found = mem.found; memReset();
  $('memModal').hidden = true;
  S.mg.memAt = Date.now() + D.MEM_EVERY; S.stats.games++; if (win) S.mg.bestMem = Math.max(S.mg.bestMem, left);
  const r = D.memReward(S, left, found), out = giveReward(r.reward); save();
  showResult({ stars: r.stars, title: win ? 'Bien joué !' : 'Temps écoulé !', text: win ? `Toutes les paires en ${D.MEM_TIME - left} s.` : `${found}/${D.MEM_PAIRS} paires trouvées.`, reward: r.reward }, () => rewardPacksReveal(out));
}

/* ---- attrape-cacas : arène 3D sur la place ---- */
const catchUi = { score: -1, time: -1 }; let camBefore = null;
function startCatch() {
  if (arcade.game.active) return;
  const k = arcade.kiosks.find((x) => x.id === 'catch'); [player.x, player.z] = [k.padX, k.padZ]; cam.tx = player.x; cam.tz = player.z;
  camBefore = { pitch: cam.pitch, dist: cam.dist }; cam.pitch = 1.0; cam.dist = 16; cam.yaw = Math.atan2(-k.x, -k.z);
  arcade.startCatch(D.CATCH_TIME); $('mgHud').hidden = false; catchUi.score = catchUi.time = -1; toast('🎯 Attrape les cacas ! Évite les verts 🤢 · dorés = +5');
}
function catchHud() {
  const g = arcade.game, t = Math.max(0, Math.ceil(g.time)); if (g.score === catchUi.score && t === catchUi.time) return; catchUi.score = g.score; catchUi.time = t;
  $('catchInfo').textContent = `🎯 ${g.score} pt${g.score > 1 ? 's' : ''} · ⏱ ${t} s`;
}
function endCatch(quit) {
  const score = arcade.game.score; arcade.stopCatch(); $('mgHud').hidden = true; if (camBefore) { cam.pitch = camBefore.pitch; cam.dist = camBefore.dist; camBefore = null; } if (quit) return;
  S.mg.catchAt = Date.now() + D.CATCH_EVERY; S.stats.games++; S.mg.bestCatch = Math.max(S.mg.bestCatch, score);
  const r = D.catchReward(S, score), out = giveReward(r.reward); save();
  showResult({ stars: r.stars, title: r.stars ? 'Beau filet !' : 'Pas mal…', text: `${score} point${score > 1 ? 's' : ''} · record ${S.mg.bestCatch}.`, reward: r.reward }, () => rewardPacksReveal(out));
}
$('catchQuit').addEventListener('click', () => endCatch(true));
function stepCatch(dt) {
  const g = arcade.game; if (!g.active) return;
  const c = arcade.arenaCenter(), dx = player.x - c.x, dz = player.z - c.z, d = Math.hypot(dx, dz), m = ARENA_R - 0.5;
  if (d > m) { player.x = c.x + (dx / d) * m; player.z = c.z + (dz / d) * m; }
  for (const e of arcade.updateCatch(dt, player.x, player.z)) {
    popAt(new THREE.Vector3(e.x, 1.8, e.z), e.pts > 0 ? '+' + e.pts + (e.kind === 'gold' ? ' ✨' : '') : '🤢 ' + e.pts, e.kind === 'gold' ? 'big' : e.pts > 0 ? 'coin' : 'bad');
    if (e.kind === 'gold') sfx.fanfare(); else if (e.pts > 0) sfx.coin(); else sfx.nope();
  }
  catchHud(); if (g.time <= 0) endCatch(false);
}

/* ---- onglets Jeux et Succès ---- */
function renderGames() {
  const ul = $('gameList'); if (!ul) return; ul.innerHTML = '';
  const mk = (id, ico, name, onClick) => {
    const li = document.createElement('li'); li.className = 'gm'; const b = document.createElement('button'); b.type = 'button'; b.dataset.id = id;
    b.innerHTML = '<span class="ico"></span><span class="nm"></span><span class="pr"></span><span class="ds"></span>'; b.querySelector('.ico').textContent = ico; b.querySelector('.nm').textContent = name; b.addEventListener('click', onClick); li.appendChild(b); ul.appendChild(li);
  };
  mk('daily', '📅', 'Récompense quotidienne', claimDailyUi);
  mk('wheel', '🎡', 'Roue de la chance', () => openGame('wheel'));
  mk('catch', '🎯', 'Attrape-cacas', () => openGame('catch'));
  mk('memory', '🃏', 'Memory Flocko', () => openGame('memory'));
  refreshGames();
}
function refreshGames() {
  const q = (id) => document.querySelector(`#gameList button[data-id="${id}"]`); if (!q('daily')) return; const st = mgStatus();
  const set = (id, pr, ds, dis) => { const b = q(id); b.querySelector('.pr').textContent = pr; b.querySelector('.ds').textContent = ds; b.disabled = dis; };
  const dr = D.dailyReady(S), n = D.dailyNext(S), rw = D.makeReward(S, D.DAILY[(n - 1) % D.DAILY.length]);
  set('daily', dr ? 'RÉCUPÉRER' : 'Demain', `Jour ${((n - 1) % 7) + 1}/7 · ${dr ? D.rewardText(rw) : 'reviens demain pour continuer ta série (' + S.streak.n + ' j)'}`, !dr);
  set('wheel', st.wheel.ready ? 'TOURNER' : st.wheel.text, 'Gagne de l’argent, des packs ou un boost. Une rotation toutes les 5 min.', false);
  set('catch', st.catch.ready ? 'JOUER' : st.catch.text, `30 s d’arène 3D : attrape les cacas, esquive les verts. Record : ${S.mg.bestCatch} pts.`, false);
  set('memory', st.memory.ready ? 'JOUER' : st.memory.text, `Retrouve ${D.MEM_PAIRS} paires en ${D.MEM_TIME} s. Meilleur temps restant : ${S.mg.bestMem} s.`, false);
}
function claimDailyUi() {
  const r = D.claimDaily(S); if (!r) { sfx.nope(); return; }
  const out = giveReward(r.reward); save(); sfx.fanfare(); toast(`📅 Jour ${((r.n - 1) % 7) + 1} : ${D.rewardText(r.reward)}`); refreshGames(); renderAch();
  rewardPacksReveal(out);
}
const achSeen = new Set();
function renderAch() {
  const ul = $('achList'); if (!ul) return; ul.innerHTML = '';
  const claimed = D.ACHIEVEMENTS.filter((a) => D.achClaimed(S, a)).length;
  $('achInfo').textContent = `Succès ${claimed}/${D.ACHIEVEMENTS.length}`;
  const order = [...D.ACHIEVEMENTS].sort((a, b) => (D.achClaimed(S, a) - D.achClaimed(S, b)) || (D.achDone(S, b) - D.achDone(S, a)) || (D.achProgress(S, b) / b.goal - D.achProgress(S, a) / a.goal));
  for (const a of order) {
    const done = D.achDone(S, a), got = D.achClaimed(S, a), li = document.createElement('li'), b = document.createElement('button'); li.className = 'ac' + (got ? ' got' : done ? ' done' : ''); b.type = 'button'; b.disabled = !done || got;
    b.innerHTML = '<span class="ico"></span><span class="nm"></span><span class="pr"></span><span class="ds"></span><div class="bar"><i></i></div>';
    b.querySelector('.ico').textContent = a.ico; b.querySelector('.nm').textContent = a.name; b.querySelector('.pr').textContent = got ? '✓' : done ? 'RÉCUPÉRER' : `${D.fmt(D.achProgress(S, a))}/${D.fmt(a.goal)}`;
    b.querySelector('.ds').textContent = a.desc + ' · ' + D.rewardText(D.makeReward(S, a.rw)); b.querySelector('i').style.width = (D.achProgress(S, a) / a.goal) * 100 + '%';
    b.addEventListener('click', () => { const rw = D.claimAch(S, a.id); if (!rw) return; const out = giveReward(rw); save(); sfx.fanfare(); toast(`🏅 ${a.name} : ${D.rewardText(rw)}`); renderAch(); rewardPacksReveal(out); });
    li.appendChild(b); ul.appendChild(li);
  }
}
/** pastilles sur les onglets + notification quand un succès se débloque */
function updateDots() {
  const cl = D.achClaimable(S); for (const a of cl) if (!achSeen.has(a.id)) { achSeen.add(a.id); if (achSeen.size > 0 && ready0) toast(`🏅 Succès débloqué : ${a.name}`); }
  $('achDot').hidden = !cl.length; $('gamesDot').hidden = !(D.dailyReady(S) || D.wheelReady(S));
}
let ready0 = false;

function openTab(t) {
  tab = t; for (const b of document.querySelectorAll('.tabs [role=tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === t));
  for (const s of document.querySelectorAll('.drawer section')) s.hidden = s.dataset.pane !== t;
  if (t === 'games') renderGames(); if (t === 'ach') renderAch(); if (t === 'packs') renderPacks(); if (t === 'coll') renderColl(); if (t === 'up') renderUpgrades(); if (t === 'quests') renderQuests(); if (t === 'opts') renderOpts(); if (t === 'board') loadBoard(); if (t === 'room') renderRoom();
}
function setDrawer(open) { $('drawer').hidden = !open; $('menuBtn').setAttribute('aria-expanded', String(open)); if (open) openTab(tab); }
$('menuBtn').addEventListener('click', () => setDrawer($('drawer').hidden));
$('drawerClose').addEventListener('click', () => setDrawer(false));
for (const b of document.querySelectorAll('.tabs [role=tab]')) b.addEventListener('click', () => openTab(b.dataset.tab));
$('muteBtn').addEventListener('click', () => { S.mute = !S.mute; $('muteBtn').textContent = S.mute ? '🔇' : '🔊'; mark(); if (!S.mute) sfx.happy(); });
$('resetBtn').addEventListener('click', () => { if (confirm('Tout effacer (y compris ta progression) et recommencer à zéro ?')) { const name = S.name; S = D.freshState(); S.name = name; ensureQuests(); save(); location.reload(); } });
$('lookBtn').addEventListener('click', () => { S.look = (S.look + 1) % TINTS.length; mark(); buildPlayer(); sendPlot(true); });
$('qualBtn').addEventListener('click', () => { const order = ['auto', 'high', 'low']; Q.pref = order[(order.indexOf(Q.pref) + 1) % 3]; try { localStorage.setItem(Q_KEY, Q.pref); } catch { /* ignore */ } fpsLow = 0; applyQuality(Q.pref === 'low' ? 'low' : 'high'); });
$('inviteBtn').addEventListener('click', async () => {
  const url = location.origin + '/tycoon/?salon=' + room.code;
  try { await navigator.clipboard.writeText(url); toast('🔗 Lien copié : envoie-le à tes amis !'); } catch { prompt('Copie ce lien :', url); }
});
$('leaveBtn').addEventListener('click', () => { lobby.leave(); room.online = false; for (const r of [...remotes.values()]) removeRemote(r.id); setSlot(0); updateRoomBtn(); renderRoom(); try { history.replaceState(null, '', '/tycoon/'); } catch { /* ignore */ } toast('Tu joues maintenant solo.'); });
// emotes
{ const bar = $('emoBar'); EMOTES.forEach((e, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = e; b.setAttribute('aria-label', 'Emote ' + (i + 1)); b.addEventListener('click', () => { emote(i); bar.hidden = true; $('emoBtn').setAttribute('aria-expanded', 'false'); }); bar.appendChild(b); });
  $('emoBtn').addEventListener('click', () => { bar.hidden = !bar.hidden; $('emoBtn').setAttribute('aria-expanded', String(!bar.hidden)); }); }

/* ---------- pseudo et entrée dans un salon ---------- */
function cleanName(n) { return String(n || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 16); }
function setName(n) { n = cleanName(n); if (n.length < 2) { toast('Pseudo trop court (2 caractères minimum).'); return false; } S.name = n; mark(); save(); pushScore(true); if (player.g) buildPlayer(); renderRoom(); return true; }
$('nameSave').addEventListener('click', () => { if (setName($('nameInput').value)) { toast('Pseudo enregistré ✓'); sendPlot(true); } });
let accessKey = ''; try { accessKey = localStorage.getItem(ACCESS_KEY) || ''; } catch { /* ignore */ }
async function checkAccess(body) {
  try {
    const r = await fetch('/api/tycoon/access', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) return { ok: true, key: j.key };
    return { ok: false, denied: r.status === 403 || r.status === 429, error: j.error || 'Code incorrect.' };
  } catch { return { ok: false, net: true, error: 'Serveur injoignable, réessaie.' }; }
}
function showGate(msg) { $('nameModal').hidden = true; $('gateModal').hidden = false; $('gateErr').textContent = msg || ''; setTimeout(() => $('gateCode').focus(), 50); }
$('gateForm').addEventListener('submit', async (e) => {
  e.preventDefault(); const code = $('gateCode').value.trim(); if (!code) return;
  $('gateErr').textContent = 'Vérification…';
  const r = await checkAccess({ code });
  if (!r.ok) { $('gateErr').textContent = r.error; $('gateCode').select(); sfx.nope(); return; }
  accessKey = r.key; try { localStorage.setItem(ACCESS_KEY, accessKey); } catch { /* ignore */ }
  $('gateModal').hidden = true; $('nameModal').hidden = false; sfx.fanfare();
  const inv = (new URLSearchParams(location.search).get('salon') || '').toUpperCase(); if (/^[A-Z0-9]{4,6}$/.test(inv)) $('codeIn').value = inv;
});
function start(mode, code) {
  if (!accessKey) { showGate('Entre le code pour jouer.'); return; }
  const n = cleanName($('nameFirst').value); if (n.length < 2) { $('modalErr').textContent = 'Choisis un pseudo (2 caractères minimum).'; $('nameFirst').focus(); return; }
  setName(n); $('modalErr').textContent = '';
  if (mode === 'solo') { room.online = false; setSlot(0); $('nameModal').hidden = true; updateRoomBtn(); renderRoom(); return; }
  if (mode === 'code' && !/^[A-Za-z0-9]{4,6}$/.test(code || '')) { $('modalErr').textContent = 'Le code fait 4 à 6 lettres ou chiffres.'; return; }
  $('modalErr').textContent = 'Connexion…';
  lobby.join({ key: accessKey, name: S.name, mode, code: (code || '').toUpperCase(), plot: summary() });
  setTimeout(() => { if (!room.online && $('modalErr').textContent === 'Connexion…') $('modalErr').textContent = 'Serveur injoignable pour le moment. Tu peux jouer solo.'; }, 7000);
}
$('goAuto').addEventListener('click', () => start('auto'));
$('goCreate').addEventListener('click', () => start('create'));
$('goCode').addEventListener('click', () => start('code', $('codeIn').value.trim()));
$('goSolo').addEventListener('click', () => start('solo'));
$('nameForm').addEventListener('submit', (e) => { e.preventDefault(); start('auto'); });

/* ---------- classement mondial ---------- */
let boardBusy = false, lastBoard = 0;
async function loadBoard() {
  if (boardBusy) return; boardBusy = true; $('boardNote').textContent = 'Chargement…';
  try {
    if (S.name) await submitScore(S, D.collectionCount(S)).catch(() => {});
    const r = await fetchBoard(50), ol = $('boardList'); ol.innerHTML = '';
    for (const p of r.list) {
      const li = document.createElement('li'); if (p.me) li.className = 'me';
      const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = p.rank <= 3 ? ['🥇', '🥈', '🥉'][p.rank - 1] : '#' + p.rank;
      const nm = document.createElement('span'); nm.textContent = p.name; if (p.rebirths) { const s = document.createElement('small'); s.textContent = ' ⭐' + p.rebirths; nm.appendChild(s); }
      const sc = document.createElement('span'); sc.className = 'sc'; sc.textContent = '$' + D.fmt(p.earned);
      li.append(rk, nm, sc); ol.appendChild(li);
    }
    $('boardMe').textContent = r.me ? `Ton rang : #${r.me.rank} sur ${r.total} · $${D.fmt(r.me.earned)}` : `${r.total} joueur${r.total > 1 ? 's' : ''} au classement`;
    $('boardNote').textContent = 'Classement mondial : argent gagné au total (toutes renaissances confondues). Mis à jour toutes les 20 s.';
  } catch { $('boardNote').textContent = 'Classement indisponible pour le moment.'; }
  boardBusy = false; lastBoard = performance.now();
}
let lastSent = -1;
async function pushScore(force) {
  if (!S.name) return; const life = Math.floor(S.lifetime);
  if (!force && life === lastSent) return; lastSent = life;
  try { await submitScore(S, D.collectionCount(S)); } catch { lastSent = -1; }
}
setInterval(() => { pushScore(false); if (!$('drawer').hidden && tab === 'board' && performance.now() - lastBoard > 18000) loadBoard(); }, 20000);

function refreshAll() {
  if (!localStations) return;
  for (const L of localStations) { syncStation(L); L.pad.refresh(); }
  for (const mc of machines) mc.pad.refresh();
  regPad.refresh(); rebPad.refresh(); updateHud(); refreshShop(); updateGift();
}
function refreshShop() {
  if (!$('drawer').hidden && tab === 'packs') {
    const fb = document.querySelector('#packList li:first-child button'); if (fb) { const ready = D.freePackReady(S); fb.disabled = !ready; fb.querySelector('.pr').textContent = ready ? 'GRATUIT' : fmtTime(D.freePackIn(S)); }
    for (const p of D.PACKS) { const b = [...document.querySelectorAll('#packList li:not(.x5) button')].find((x) => x.querySelector('.nm')?.textContent === p.name); if (b) b.disabled = S.cash < p.cost; }
    for (const x of document.querySelectorAll('#packList li.x5 button')) x.disabled = S.cash < D.PACKS.find((p) => p.id === x.dataset.pk).cost * +x.dataset.n;
  }
  if (!$('drawer').hidden && tab === 'up') for (const [i, b] of [...document.querySelectorAll('#upList button')].entries()) { const u = D.UPGRADES[i], lvl = S.up[u.id]; b.disabled = lvl >= u.max || S.cash < D.upgradeCost(u, lvl); }
}

/* ============ caca doré ============ */
let goldPoop = null, goldT = rnd(40, 70);
function spawnGolden() {
  const g = makePoop(true, 3.2); g.position.set(rnd(-4, 9), 0.4, rnd(-2, 8)); const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.5, 16, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.3, depthWrite: false })); beam.position.y = 8; g.add(beam); beam.scale.setScalar(1 / 3.2);
  base.add(g); goldPoop = { g, life: 40 }; toast('✨ Un caca doré est apparu dans ta base !');
}

/* ============ boucle ============ */
let mgSt = { wheel: { ready: false, text: '' }, catch: { ready: false, text: '' }, memory: { ready: false, text: '' } };
let hudT = 0, refT = 0, ctxT = 0, posT = 0, plotT = 0, lastPosSent = '';
let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsLow = 0, warm = 0;
const frustum = new THREE.Frustum(), projM = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 26);
function frame(now) {
  const rawDt = (now - last) / 1000, dt = Math.min(rawDt, 0.05); last = now; const t = now / 1000; clock.t.value = t;

  // déplacement : relatif à la caméra, le soldat marche (Maj : il court)
  const [fx, rx] = inputVec(), run = down('shift') ? 1 : 0, mv = Math.hypot(fx, rx);
  const fwdX = -Math.sin(cam.yaw), fwdZ = -Math.cos(cam.yaw), rgtX = -fwdZ, rgtZ = fwdX;
  if (mv > 0.05) {
    const sp = (run ? 9.5 : 5.4), vx = (fwdX * fx + rgtX * rx), vz = (fwdZ * fx + rgtZ * rx);
    player.x += vx * sp * dt; player.z += vz * sp * dt; const th = Math.atan2(vx, vz);
    let d = th - player.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; player.heading += d * Math.min(1, dt * 14);
  }
  collide(0.45);
  player.mv = mv > 0.05 ? (run ? 2 : 1) : 0;
  player.g.position.set(player.x, 0, player.z); player.g.rotation.y = player.heading;
  player.soldier.update(dt, player.mv);
  if (player.emoT > 0) { player.emoT -= dt; if (player.emoT <= 0 && player.emo) { player.g.remove(player.emo); player.emo = null; } }
  if (pet.obj) {
    const bx = player.x - Math.sin(player.heading) * 1.7 + Math.cos(player.heading) * 0.9, bz = player.z - Math.cos(player.heading) * 1.7 - Math.sin(player.heading) * 0.9;
    const dx = bx - pet.x, dz = bz - pet.z, d = Math.hypot(dx, dz), mvp = d > 0.5 ? 1 : 0;
    if (d > 0.05) { const sp = Math.min(d, (4 + d * 2) * dt); pet.x += (dx / d) * sp; pet.z += (dz / d) * sp; }
    if (mvp) pet.obj.group.rotation.y = Math.atan2(dx, dz);
    pet.obj.group.position.set(pet.x, 0, pet.z); pet.obj.update(dt, t, { move: mvp, eat: 0, excited: 0.6 });
  }

  // pads : on les actionne en se plaçant dessus
  const [lx, lz] = localPos();
  for (const pad of pads) {
    if (!pad.g.visible) { pad.inside = false; continue; }
    const inside = Math.abs(lx - pad.x) < pad.r && Math.abs(lz - pad.z) < pad.r;
    pad.tick -= dt;
    if (pad.once) { if (inside && !pad.inside) pad.enter(); }
    else if (inside && pad.tick <= 0) { pad.enter(); pad.tick = pad.id === 'reg' ? 0.5 : 0.35; }
    pad.inside = inside; pad.disc.position.y = 0.07 - (inside ? 0.03 : 0);
  }

  // ta base : stations et distributeurs de packs
  for (const L of localStations) stationUpdate(L, dt, t);
  for (const mc of machines) { mc.v.gift.rotation.y += dt * 1.3; mc.v.gift.position.y = 2.2 + Math.sin(t * 2 + mc.i) * 0.08; }
  regV.coin.rotation.z += dt * 2; rebV.trophy.rotation.y += dt * 1.5;

  if (goldPoop) {
    goldPoop.life -= dt; goldPoop.g.rotation.y += dt * 2; goldPoop.g.position.y = 0.4 + Math.sin(t * 3) * 0.15;
    if (Math.hypot(goldPoop.g.position.x - lx, goldPoop.g.position.z - lz) < 1.3) { const v = Math.max(200, Math.round(D.incomePerSec(S) * 90)); addCash(v); S.stats.golden++; sfx.fanfare(); popAt(wpos(goldPoop.g.position.x, 2, goldPoop.g.position.z), '+$' + D.fmt(v), 'big'); base.remove(goldPoop.g); goldPoop = null; mark(); }
    else if (goldPoop.life <= 0) { base.remove(goldPoop.g); goldPoop = null; }
  } else { goldT -= dt; if (goldT <= 0) { spawnGolden(); goldT = rnd(60, 100); } }
  for (const d of dropPool) if (d.life > 0) { d.life -= dt; d.v.y -= 9 * dt; d.m.position.addScaledVector(d.v, dt); if (d.life <= 0 || d.m.position.y < 0.2) { d.life = 0; d.m.visible = false; } }

  // le monde : place centrale, bases et joueurs des autres
  hubObj.update(dt, t, player.x, player.z);
  stepCatch(dt); arcade.update(dt, t, player.x, player.z, mgSt);
  for (const k of arcade.kiosks) { const inside = k.dist < 2.3; if (inside && !k.inside && !arcade.game.active && !blocked()) openGame(k.id); k.inside = inside; }
  camera.updateMatrixWorld(); projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projM);
  const animR = Q.level === 'low' ? 30 : 55;
  for (const r of remotes.values()) {
    r.av.update(dt);
    const c = r.rp.center, dist = Math.hypot(c.x - player.x, c.z - player.z); sph.center.copy(c);
    r.rp.base.visible = dist < 160 && frustum.intersectsSphere(sph);
    if (r.rp.base.visible) r.rp.update(dt, t, dist < animR);
  }

  // réseau : position ~11 fois par seconde, résumé de base chaque seconde
  posT += dt; plotT += dt;
  if (lobby.connected && posT > 0.09) { posT = 0; const a = [+player.x.toFixed(2), +player.z.toFixed(2), +player.heading.toFixed(2), player.mv], key = a.join(','); if (key !== lastPosSent || Math.random() < 0.08) { lastPosSent = key; lobby.pos(a); } }
  if (plotT > 1.2) { plotT = 0; sendPlot(false); }

  // caméra et soleil suivent le joueur
  cam.tx += (player.x - cam.tx) * Math.min(1, dt * 8); cam.tz += (player.z - cam.tz) * Math.min(1, dt * 8);
  const cp = Math.cos(cam.pitch), sp2 = Math.sin(cam.pitch);
  camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist, 1.3 + sp2 * cam.dist, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
  camera.lookAt(cam.tx, 1.3, cam.tz);
  sun.position.set(cam.tx + 10, 22, cam.tz + 14); sun.target.position.set(cam.tx, 0, cam.tz);

  // interface
  hudT += dt; refT += dt; ctxT += dt;
  if (hudT > 0.15) { hudT = 0; updateHud(); regPad.refresh(); }
  if (refT > 0.4) { refT = 0; for (const L of localStations) L.pad.refresh(); for (const mc of machines) mc.pad.refresh(); rebPad.refresh(); refreshShop(); updateGift(); if (!$('drawer').hidden && tab === 'room') renderRoom(); if (!$('drawer').hidden && tab === 'games') refreshGames(); if (!$('wheelModal').hidden) wheelUi(); updateDots(); }
  if (ctxT > 0.12) {
    ctxT = 0; mgSt = mgStatus(); const L = nearestStation(), c = $('ctx'), parts = [];
    if (L && L.state === 'wait') parts.push((touchUI ? '' : 'E · ') + 'Pousser un caca ⚡');
    if (L && L.petCd <= 0) parts.push((touchUI ? '' : 'F · ') + 'Câliner Flocko 💖');
    const txt = parts.join('   ');
    if (txt) { if (c.textContent !== txt) c.textContent = txt; c.hidden = false; } else c.hidden = true;
  }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').hidden = true; }

  // qualité auto : si ça rame plusieurs secondes de suite, on coupe les ombres et on baisse la définition
  if (!document.hidden && rawDt < 0.5) { fpsAcc += rawDt; fpsN++; }
  if (fpsAcc >= 1) {
    const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; warm += 1;
    if (Q.pref === 'auto' && Q.level === 'high' && warm > 6) { fpsLow = fps < 26 ? fpsLow + 1 : 0; if (fpsLow >= 4) { applyQuality('low'); toast('⚙️ Qualité baissée pour rester fluide'); } }
  }

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
function setSize() { renderer.setSize(innerWidth, innerHeight, false); }
function resize() { const w = innerWidth, h = innerHeight; setSize(); camera.aspect = w / h; camera.fov = w / h < 0.9 ? 70 : 55; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

/* ============ démarrage ============ */
(async function init() {
  try { [A, SD] = await Promise.all([loadAssets(), loadSoldier()]); } catch (e) { $('loading').querySelector('p').textContent = 'Impossible de charger les personnages. Recharge la page.'; console.error(e); return; }
  applyQuality(Q.pref === 'low' ? 'low' : 'high'); resize();
  try { portrait = makePortrait(renderer, A); } catch (e) { console.warn('portrait', e); portrait = A.collage; }
  const dg = new THREE.SphereGeometry(0.03, 8, 6), dm = new THREE.MeshStandardMaterial({ color: 0x9fdcf2, roughness: 0.1, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 30; i++) { const m = new THREE.Mesh(dg, dm); m.visible = false; scene.add(m); dropPool.push({ m, v: new THREE.Vector3(), life: 0 }); }
  hubObj = buildHub(scene, A, portrait, { shadow: Q.level !== 'low' });
  applyXf(); plotShell(base, portrait);
  arcade = buildArcade(scene); mgSt = mgStatus();
  buildStations(); buildRegister(); buildPacks(); buildRebirth();
  { const l = makeLabel(8, 2.6); l.position.set(0, 6.4, -PZ - 0.6); base.add(l); setLabel(l, '📦 TA BASE', 'Flocko Packs', '#ffd54a'); }
  try { shots = makeVariantShots(renderer, A, D.VARIANTS); } catch (e) { console.warn('shots', e); shots = []; }
  ensureQuests(); buildPlayer(); spawnPlayer(); refreshAll(); renderUpgrades(); renderQuests(); renderRoom(); renderPacks(); renderColl(); updateGift(); qualBtnText(); $('muteBtn').textContent = S.mute ? '🔇' : '🔊';
  const away = Math.min(7200, (Date.now() - S.lastSeen) / 1000);
  if (away > 90) { const g = Math.floor(D.incomePerSec(S) * away * 0.5); if (g > 0) { if (S.up.magnet) addCash(g); else addRegister(g); toast(`💤 Pendant ton absence : +$${D.fmt(g)}${S.up.magnet ? '' : ' dans la caisse'}`); } }
  for (const L of localStations) L.timer = rnd(0, 1.5);
  updateDots(); ready0 = true; if (D.dailyReady(S)) setTimeout(() => toast('📅 Ta récompense quotidienne t’attend dans l’onglet 🎮 Jeux !'), 2500);
  // écran d'entrée : code d'accès d'abord, puis pseudo (un lien ?salon=CODE rejoint directement le salon d'un ami)
  const invited = (new URLSearchParams(location.search).get('salon') || '').toUpperCase();
  $('nameFirst').value = S.name || 'Joueur' + Math.floor(rnd(1000, 9999));
  if (/^[A-Z0-9]{4,6}$/.test(invited)) $('codeIn').value = invited;
  if (accessKey) { const r = await checkAccess({ key: accessKey }); if (!r.ok && r.denied) { accessKey = ''; try { localStorage.removeItem(ACCESS_KEY); } catch { /* ignore */ } } }
  if (!accessKey) showGate(); else { $('nameModal').hidden = false; if (S.name && /^[A-Z0-9]{4,6}$/.test(invited)) start('code', invited); else pushScore(true); }
  $('loading').classList.add('done'); setTimeout(() => $('loading').remove(), 600);
  last = performance.now(); requestAnimationFrame(frame);
  if (location.search.includes('debug')) window.__t = { get S() { return S; }, D, player, cam, remotes, room, get stations() { return localStations; }, pads, give(n) { addCash(n); refreshAll(); }, tp(x, z) { player.x = x; player.z = z; }, interact, openTab, setDrawer, buyUpgrade, buyPack, refreshAll, doRebirth, scene, camera, spawnGolden, arcade, openGame, openWheel, openMemory, startCatch, giveReward, mem, mgStatus, fuseVariant, showReveal, confetti, XF: () => XF, start, lobby, emote, Q, applyQuality };
}());
