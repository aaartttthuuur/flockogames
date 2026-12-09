import * as THREE from 'three';
import { clock, loadAssets, loadSoldier, Soldier, makeFlockoPet, makePortrait, makeVariantShot, TINTS } from './chars.js';
import * as Account from './account.js';
import { createObby } from './obby.js';
import { createMiniGames } from './minigames.js';
import * as D from './data.js';
import { fetchBoard, submitScore, createLobby } from './net.js';
import { makeLabel, setLabel, nameTag, emoteSprite, clamp, rnd } from './kit.js';
import { PX, PZ, SX, SZ, RING, slotXf, toLocal, toWorld, FENCE_BOXES, plotShell, Station, machineVisual, setMachineLabel, registerVisual, rebirthVisual, REG, REB, FLOOR2_Y, RemotePlot } from './plot.js';
import { buildHub, PLAZA_R } from './hub.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'flocko-packs-v3', Q_KEY = 'flocko-tycoon-q', ACCESS_KEY = 'flocko-packs-access';
try { localStorage.removeItem('flocko-packs-v2'); } catch { /* ancienne progression locale supprimée lors du changement de saison */ }
const EMOTES = ['😂', '💩', '❤️', '👋', '🎉', '🤢', '😎', '🔥'];

/* ============ état et sauvegarde ============ */
let S;
try { S = D.loadState(JSON.parse(localStorage.getItem(SAVE_KEY) || 'null')); } catch { S = D.freshState(); }
let accountUser = null, cloudSaving = false, cloudSaveQueued = false;
let dirty = false;
const mark = () => { dirty = true; };
async function syncAccountSave() {
  if (!accountUser) return;
  if (cloudSaving) { cloudSaveQueued = true; return; }
  cloudSaving = true;
  try { await Account.save(S); }
  catch (error) {
    console.warn('Sauvegarde du compte indisponible :', error);
    if (/Connecte-toi|401/i.test(error.message || '')) { accountUser = null; updateAccountUI(); } else dirty = true;
  } finally {
    cloudSaving = false;
    if (cloudSaveQueued) { cloudSaveQueued = false; syncAccountSave(); }
  }
}
function save() {
  S.lastSeen = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch { /* stockage indisponible */ }
  dirty = false;
  if (accountUser) syncAccountSave();
}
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
let A, SD = null, portrait, obby, miniArena;
const miniRun = { active: false, pending: false, id: null, mode: null, progress: -1, nextCheckpoint: 0, carrying: false, disqualified: false, startedAt: 0, lastActionAt: 0 };
let miniGameState = null, miniGameScheduleAt = 0, miniGameProgress = [], miniGameUiTimer = 0;
const rewardedMiniGames = new Set();
let hubObj;
const base = new THREE.Group(); scene.add(base);
let XF = slotXf(0);
const applyXf = () => { base.position.set(XF.x, 0, XF.z); base.rotation.y = XF.th; };
const colliders = [], boxes = [];                         // repère de la base : cercles { x, z, r }, boîtes { x0, x1, z0, z1 }
const pads = [], machines = [];
let baseShell = null, liftLowerPad = null, liftUpperPad = null;
let shots = [];                                           // images des variantes (data URL), une par variante
const stVar = (k) => (k >= S.slots ? -2 : S.stations[k]);   // état d'une ligne : -2 verrouillée, -1 vide, >= 0 compagnon affecté
let localStations = null, regV, rebV;

function makePad(id, x, z, size = 1.0, level = 0) {
  const g = new THREE.Group(); g.position.set(x, level ? FLOOR2_Y : 0, z); base.add(g);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(size, size, 0.14, 24), new THREE.MeshStandardMaterial({ color: 0x41d36b, roughness: 0.4, emissive: 0x0a3a14, emissiveIntensity: 0.6 }));
  disc.position.y = 0.07; disc.receiveShadow = true; g.add(disc);
  const label = makeLabel(); label.position.y = 1.7; g.add(label);
  const pad = { id, x, z, level, r: size * 0.95, g, disc, label, inside: false, tick: 0, enter: () => {}, refresh: () => {} };
  pads.push(pad); return pad;
}
function padColor(pad, ok, special) { pad.disc.material.color.set(special || (ok ? 0x41d36b : 0xe5484d)); pad.disc.material.emissive.set(special ? 0x3a2a00 : ok ? 0x0a3a14 : 0x3a0a0a); }
const wpos = (x, y, z) => base.localToWorld(new THREE.Vector3(x, y, z));

/* ---- lignes de production : chaque pet fabrique des colis automatiquement ---- */
function refreshFloor2() {
  const unlocked = S.slots > 8;
  if (baseShell?.userData?.floor2) baseShell.userData.floor2.visible = unlocked;
  if (liftLowerPad) liftLowerPad.g.visible = unlocked && player.y < FLOOR2_Y * 0.5;
  if (liftUpperPad) liftUpperPad.g.visible = unlocked && player.y >= FLOOR2_Y * 0.5;
}
function buildStations() {
  localStations = [];
  for (let k = 0; k < D.NS; k++) {
    const st = new Station(A, base, k, { shadow: Q.level !== 'low' });
    const L = { k, st, timer: rnd(0, 3), petCd: 0, localBoostUntil: 0 };
    if (k < 8) colliders.push({ x: SX(k), z: SZ - 0.1, r: 0.9 });
    const level = k >= 9 ? 1 : 0;
    const px = k === 8 ? 0 : SX(k), pz = k === 8 ? 8.3 : SZ + 3.4;
    const pad = makePad('st' + k, px, pz, 0.95, level); L.pad = pad;
    pad.enter = () => {
      if (k !== S.slots) return;
      const cost = D.SLOT_COST[k];
      if (S.cash >= cost) {
        S.cash -= cost; S.slots = k + 1; D.autoEquip(S); sfx.buy();
        if (k === 8) { const destination = wpos(0,0,3.8); player.x = destination.x; player.z = destination.z; player.y = FLOOR2_Y; player.vy = 0; player.grounded = true; cam.tx = player.x; cam.tz = player.z; }
        popAt(wpos(SX(k), 2.4 + (k >= 8 ? FLOOR2_Y : 0), SZ), k === 8 ? '🏢 ÉTAGE 2 DÉBLOQUÉ !' : '🏭 Nouvelle ligne !', 'big');
        mark(); refreshAll(); renderColl(); sendPlot(true);
      } else if (!pad.inside) sfx.nope();
    };
    pad.refresh = () => {
      if (k !== S.slots) { pad.g.visible = false; return; }
      const cost = D.SLOT_COST[k];
      const title = k === 8 ? '🏢 Débloquer l’étage 2' : '🏭 Ligne n°' + (k + 1);
      setLabel(pad.label, title, '
function syncStation(L) {
  const v = stVar(L.k), was = L.st.v;
  L.st.setVariant(v);
  if (was !== v) L.timer = 0;
}
function stationUpdate(L, dt, t) {
  const petIndex = S.stations[L.k], now = Date.now();
  const active = L.k < S.slots && petIndex >= 0;
  if (!active) { L.timer = 0; L.st.update(dt, t, 0); return; }
  const cycle = D.productionCycle(S, petIndex);
  const multiplier = now < S.boostUntil ? 2 : now < L.localBoostUntil ? 1.65 : 1;
  if (!S.up.magnet && S.register >= D.registerCap(S)) {
    L.st.update(dt, t, 0.98); return;
  }
  L.timer = Math.min(cycle, L.timer + dt * multiplier);
  L.st.update(dt, t, L.timer / cycle);
  if (L.timer < cycle) return;
  L.timer = 0;
  const jackpot = Math.random() < 0.012;
  const value = Math.max(1, Math.round(D.productValue(S, petIndex) * (jackpot ? 5 : 1)));
  if (S.up.magnet) addCash(value); else addRegister(value);
  S.stats.produced++;
  if (jackpot) { S.stats.golden++; sfx.fanfare(); }
  else sfx.coin();
  popAt(wpos(SX(L.k) + 0.65, 2.15, SZ + 0.3), '+' + D.fmt(value) + ' $', jackpot ? 'big' : 'coin');
  questEvent('produce', 1); mark();
}

/* ---- caisse, usines, renaissance ---- */
let regPad, rebPad;
function buildRegister() {
  regV = registerVisual(base); boxes.push(regV.box);
  regPad = makePad('reg', REG.x, REG.z - 2.5, 1.0);
  regPad.enter = () => { if (S.register >= 1) { const v = S.register; S.register = 0; addCash(v); sfx.cash(); popAt(wpos(REG.x, 3, REG.z), '+$' + D.fmt(v), 'big'); mark(); } };
  regPad.refresh = () => { const cap = D.registerCap(S); setLabel(regPad.label, '🚚 Livrer le stock', '$' + D.fmt(S.register), '#b6ffb0'); padColor(regPad, true, 0x3aa0ff); setLabel(regV.label, 'Entrepôt', `${D.fmt(S.register)} / ${D.fmt(cap)}`, S.register >= cap ? '#ff9c9c' : '#ffd54a', clamp(S.register / cap, 0, 1)); };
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
    const ok = confirm(`Renaissance : tu repars avec un atelier neuf et tu perds ton argent et tes améliorations, mais tu gardes tous tes pets et tu gagnes +50 % de production permanente (×${(1 + 0.5 * (S.rebirths + 1)).toFixed(1)}). Continuer ?`);
    rebPad.busy = false; if (!ok) { rebPad.inside = true; return; }
    doRebirth();
  };
  rebPad.refresh = () => { const c = D.rebirthCost(S.rebirths); setLabel(rebPad.label, `⭐ Renaissance ×${(1 + 0.5 * (S.rebirths + 1)).toFixed(1)}`, '$' + D.fmt(c), S.cash >= c ? '#ffe27a' : '#ff9c9c'); padColor(rebPad, S.cash >= c, 0xffc83a); };
}
function doRebirth() {
  S = D.rebirth(S); ensureQuests(); save();
  sfx.fanfare(); toast(`⭐ Renaissance n°${S.rebirths} ! Tous tes gains sont ×${(1 + 0.5 * S.rebirths).toFixed(1)}`);
  for (const L of localStations) { L.timer = 0; L.petCd = 0; L.localBoostUntil = 0; }
  refreshAll(); renderUpgrades(); renderQuests(); renderColl(); renderPacks(); pushScore(true); sendPlot(true);
}

/* ============ économie ============ */
function addCash(v) { S.cash += v; S.runEarned += v; S.lifetime += v; questEvent('earn', v); }
function addRegister(v) { const before = S.register; S.register = Math.min(D.registerCap(S), S.register + v); return S.register - before; }
function questEvent(type, amount) {
  const done = D.progressQuests(S, type, amount);
  for (const r of done) { addCash(r); sfx.fanfare(); toast('📜 Quête terminée : +$' + D.fmt(r)); }
  if (done.length) renderQuests();
}

/* ============ joueur, compagnon, caméra ============ */
function makeAvatar(look = 0, shadow = Q.level !== 'low') {
  // Avatar historique du joueur : personnage animé d'Infection (repos, marche, course).
  // Les Flockos restent les compagnons de collection et les ouvriers de l'usine.
  if (SD) return new Soldier(SD, look, { shadow });
  const fallback = makeFlockoPet(A, Math.max(0, Math.min(D.NV - 1, look)), { scale: 0.9, shadow });
  return { group: fallback.group, update(dt, speed) { fallback.update(dt, clock.t.value, { move: speed > 0 ? 1 : 0 }); } };
}
const player = { x: 0, y: 0, z: 0, vy: 0, grounded: true, heading: 0, mv: 0, soldier: null, g: null, tag: null, emo: null, emoT: 0 };
const parkourRun = { active: false, startedAt: 0, checkpoint: 0, fallLock: 0 };
let jumpBuffer = 0;
const pet = { obj: null, x: 0, z: 0 };
const cam = { yaw: 0, pitch: 0.5, dist: 8.5, tx: 0, tz: 0 };
function bestOwnedPet() {
  let best = -1;
  for (let i = 0; i < D.NV; i++) if (S.inv[i] > 0 && (best < 0 || D.VARIANTS[i].mult > D.VARIANTS[best].mult)) best = i;
  return best;
}
function buildPlayer() {
  if (player.g) scene.remove(player.g);
  player.soldier = makeAvatar(S.look, Q.level !== 'low'); player.g = player.soldier.group; scene.add(player.g);
  player.tag = nameTag(S.name || 'Moi', '#ffe27a'); player.tag.position.y = 2.35; player.g.add(player.tag);
  if (pet.obj) { scene.remove(pet.obj.group); pet.obj = null; }
  const best = bestOwnedPet();
  if (best >= 0) { pet.obj = makeFlockoPet(A, best, { scale: 0.56, shadow: Q.level !== 'low' }); scene.add(pet.obj.group); pet.x = player.x + 1.5; pet.z = player.z + 1; }
}
function spawnPlayer() {
  [player.x, player.z] = toWorld(XF, 0, 8.2); player.y = 0; player.vy = 0; player.grounded = true; player.heading = XF.th + Math.PI; cam.yaw = XF.th; cam.tx = player.x; cam.tz = player.z;
  pet.x = player.x + 1.5; pet.z = player.z + 1;
}
const keys = new Set(); const joy = { x: 0, y: 0 };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (e.repeat) return;
  if (k === ' ') jumpBuffer = 0.18;
  if (k === 'e') interact('boost'); else if (k === 'f') interact('pet');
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
$('jumpBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); jumpBuffer = 0.18; });
$('actBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); interact('boost'); });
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
  resolveIn(p, r, player.y < FLOOR2_Y * 0.5 ? colliders : NO_C, player.y < FLOOR2_Y * 0.5 ? [...boxes, ...FENCE_BOXES] : NO_C); [player.x, player.z] = toWorld(XF, p.x, p.z);
  // clôtures des bases voisines
  for (const rm of remotes.values()) {
    if (!rm.rp) continue; const xf = rm.rp.xf; if (Math.hypot(player.x - xf.x, player.z - xf.z) > 24) continue;
    const q = (([a, b]) => ({ x: a, z: b }))(toLocal(xf, player.x, player.z)); resolveIn(q, r, NO_C, FENCE_BOXES); [player.x, player.z] = toWorld(xf, q.x, q.z);
  }
  // statue centrale
  const d = Math.hypot(player.x, player.z); if (d < 6.2) { player.x *= 6.2 / Math.max(d, 1e-3); player.z *= 6.2 / Math.max(d, 1e-3); }
  const m = RING + 38; if (d > m) { player.x *= m / d; player.z *= m / d; }
}

/* ---------- interactions : E active le boost, F câline un Flocko ---------- */
const localPos = () => toLocal(XF, player.x, player.z);
function nearestStation() {
  const [lx,lz] = localPos(); let best=null, bd=3.2;
  for (const L of localStations) {
    if (L.k >= S.slots || S.stations[L.k] < 0) continue;
    if (Math.abs(player.y - L.st.g.position.y) > 0.85) continue;
    const dist = Math.hypot(SX(L.k)+0.4-lx, SZ+0.65-lz);
    if (dist < bd) { bd=dist; best=L; }
  }
  return best;
}
function interact(kind) {
  ac();
  if (!$('nameModal').hidden || !$('gateModal').hidden || !$('reveal').hidden || !localStations) return;
  const now = Date.now(), L = nearestStation();
  if (kind === 'boost') {
    if (now < S.boostReadyAt) { toast('⏳ Boost disponible dans ' + fmtTime(S.boostReadyAt-now)); sfx.nope(); return; }
    S.boostUntil = now + 12000; S.boostReadyAt = now + 60000;
    for (const line of localStations) if (line.k < S.slots && S.stations[line.k] >= 0) line.localBoostUntil = 0;
    sfx.fanfare(); mark(); toast('⚡ SURCADENCE ! Toute l’usine produit 2× plus vite pendant 12 s.');
    popAt(wpos(0,3,SZ), '⚡ SURCADENCE ×2', 'big'); return;
  }
  if (kind === 'pet') {
    if (!L) { toast('Approche-toi d’un Flocko affecté à une ligne.'); sfx.nope(); return; }
    if (L.petCd > 0) { toast('💖 Ce Flocko a besoin de quelques secondes.'); sfx.nope(); return; }
    L.petCd = 18; L.localBoostUntil = now + 7000 + S.up.hands * 1200;
    S.stats.pets++; questEvent('pet',1); mark(); sfx.happy();
    popAt(wpos(SX(L.k),2.6,SZ+0.4),'💖 BONHEUR !','heart');
    toast('💖 Ton Flocko est heureux : sa ligne accélère !');
  }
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

/* ============ échanges entre joueurs : inventaires vérifiés par le serveur ============ */
let pendingTradeRequest = null, activeTrade = null;
let tradeMine = [], tradeTheirs = [], tradeMineConfirmed = false, tradeTheirsConfirmed = false;
function compactOffer(list) { return (Array.isArray(list) ? list : []).filter(x => x && Number.isInteger(x.id) && Number.isInteger(x.qty) && x.id >= 0 && x.id < D.NV && x.qty > 0).map(x => ({ id:x.id, qty:x.qty })); }
function tradeOfferText(list) {
  const items = compactOffer(list);
  return items.length ? items.map(x => D.VARIANTS[x.id].icon + ' ' + D.VARIANTS[x.id].name + ' ×' + x.qty).join(' · ') : 'Aucun pet proposé';
}
function renderTrades() {
  const info=$('tradeInfo'), list=$('tradePlayers'), panel=$('tradePanel');
  if(!info||!list||!panel) return;
  list.innerHTML='';
  if(!room.online) {
    info.textContent='Connecte-toi à un salon en ligne pour échanger tes pets.';
    panel.hidden=true;
    return;
  }
  if(activeTrade) {
    info.textContent='Échange en cours avec '+activeTrade.partner.name;
    panel.hidden=false; list.hidden=true;
    $('tradePartnerTitle').textContent='🤝 Échange avec '+activeTrade.partner.name;
    $('tradeMine').textContent='Ton offre : '+tradeOfferText(tradeMine);
    $('tradeTheirs').textContent='Son offre : '+tradeOfferText(tradeTheirs);
    $('tradeConfirm').textContent=tradeMineConfirmed?'✓ Tu as confirmé':'Confirmer mon offre';
    $('tradeConfirm').disabled=tradeMineConfirmed;
    $('tradeStatus').textContent=tradeTheirsConfirmed?'Ton partenaire a confirmé.':'En attente de la confirmation du partenaire.';
    const grid=$('tradeInventory'); grid.innerHTML='';
    for(let i=0;i<D.NV;i++) {
      const available=Math.max(0,S.inv[i]-D.placedCount(S,i));
      if(available<=0) continue;
      const amount=tradeMine.find(x=>x.id===i)?.qty||0;
      const card=document.createElement('div'); card.className='trade-item';
      const name=document.createElement('b'); name.textContent=D.VARIANTS[i].icon+' '+D.VARIANTS[i].name;
      const count=document.createElement('small'); count.textContent='Disponible : '+available+' · Offre : '+amount;
      const actions=document.createElement('div'); actions.className='trade-actions';
      const less=document.createElement('button'); less.type='button'; less.textContent='−'; less.disabled=amount<=0;
      less.addEventListener('click',()=>setTradeAmount(i,amount-1));
      const more=document.createElement('button'); more.type='button'; more.textContent='+'; more.disabled=amount>=available;
      more.addEventListener('click',()=>setTradeAmount(i,amount+1));
      actions.append(less,more); card.append(name,count,actions); grid.appendChild(card);
    }
    return;
  }
  panel.hidden=true; list.hidden=false;
  info.textContent='Choisis un joueur présent dans ton salon pour lui proposer un échange.';
  for(const remote of remotes.values()) {
    const li=document.createElement('li'); li.className='live';
    const name=document.createElement('span'); name.textContent=remote.name;
    const count=document.createElement('small'); count.textContent=(remote.plot.c||0)+' pets';
    const btn=document.createElement('button'); btn.type='button'; btn.className='trade-request'; btn.textContent='Proposer un échange';
    btn.addEventListener('click',()=>{lobby.plot(S.name,summary());lobby.tradeRequest(remote.id);});
    li.append(name,count,btn); list.appendChild(li);
  }
  if(!remotes.size) info.textContent='Aucun autre joueur dans ce salon pour le moment.';
}
function setTradeAmount(id,qty) {
  if(!activeTrade||tradeMineConfirmed) return;
  const available=Math.max(0,S.inv[id]-D.placedCount(S,id));
  const amount=Math.max(0,Math.min(available,qty));
  const otherItems=tradeMine.filter(x=>x.id!==id);
  const otherTotal=otherItems.reduce((sum,x)=>sum+x.qty,0);
  if(amount+otherTotal>20){toast('Maximum 20 compagnons par offre.');return;}
  if(amount>0&&!tradeMine.some(x=>x.id===id)&&otherItems.length>=8){toast('Maximum 8 espèces différentes par offre.');return;}
  tradeMine=otherItems;
  if(amount) tradeMine.push({id,qty:amount});
  tradeMine=compactOffer(tradeMine);
  tradeMineConfirmed=false; lobby.tradeOffer(activeTrade.id,tradeMine); renderTrades();
}
$('tradeConfirm').addEventListener('click',()=>{
  if(!activeTrade||tradeMineConfirmed) return;
  if(!tradeMine.length&&!tradeTheirs.length){toast('Ajoute au moins un pet à l’échange.');return;}
  lobby.tradeConfirm(activeTrade.id); tradeMineConfirmed=true; renderTrades();
});
$('tradeCancel').addEventListener('click',()=>{if(activeTrade)lobby.tradeCancel(activeTrade.id);});
$('tradeAccept').addEventListener('click',()=>{
  if(!pendingTradeRequest)return;
  lobby.plot(S.name,summary()); lobby.tradeRespond(pendingTradeRequest.requestId,true); $('tradeInviteModal').hidden=true; pendingTradeRequest=null;
});
$('tradeDecline').addEventListener('click',()=>{
  if(!pendingTradeRequest)return;
  lobby.tradeRespond(pendingTradeRequest.requestId,false); $('tradeInviteModal').hidden=true; pendingTradeRequest=null;
});

const remotes = new Map();                                     // id -> { id, name, slot, plot, rp: RemotePlot, av: RemoteAvatar }
const room = { online: false, code: '', id: '', max: 12 };
class RemoteAvatar {
  constructor(name, look, slot) {
    this.s = makeAvatar(look, Q.level !== 'low'); this.g = this.s.group; scene.add(this.g);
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
function summary() { return { st: S.stations.map((v, k) => (k >= S.slots ? -2 : v)), inv: S.inv.slice(), c: D.collectionCount(S), e: Math.floor(S.lifetime), r: S.rebirths, pet: S.up.pet ? 1 : 0, k: S.look }; }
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
  onJoin(p) { addRemote(p); toast('👋 ' + p.name + ' arrive !'); sfx.pop(); updateRoomBtn(); if(tab==='trade')renderTrades(); },
  onLeft(id) { const r = remotes.get(id); if (r) toast('🚪 ' + r.name + ' est parti'); removeRemote(id); updateRoomBtn(); if(tab==='trade')renderTrades(); },
  onPos(a) { const r = remotes.get(a[0]); if (r) { r.av.tx = a[1]; r.av.tz = a[2]; r.av.th = a[3]; r.av.mv = a[4]; } },
  onPlot(p) { const r = remotes.get(p.id); if (r) updateRemotePlot(r, p.name, p.plot); else if (p.id !== room.id) addRemote(p); },
  onEmote(id, e) { const r = remotes.get(id); if (r) { r.av.say(e); sfx.pop(); } },
  onMiniGameSchedule(d) {
    miniGameScheduleAt = d?.nextAt || 0;
    renderMiniGame();
  },
  onMiniGameStart(d) {
    const alreadyJoined = miniRun.active && miniRun.id === d.id;
    miniGameState = d; miniGameProgress = [];
    if (!alreadyJoined) { miniRun.pending = false; miniRun.active = false; }
    if (d.mode === 'sky-run') miniArena?.deactivate(); else miniArena?.activate(d.mode);
    $('miniGameNotice').hidden = false;
    $('miniGameNoticeText').textContent = '🎮 ' + d.title + ' commence bientôt !';
    renderMiniGame();
    toast('🎮 Nouveau défi : ' + d.title + ' · 8 secondes avant le départ !');
  },
  onMiniGameUpdate(d) {
    if (!miniGameState || d.id !== miniGameState.id) return;
    miniGameState.players = d.players;
    miniGameProgress = d.progress || [];
    renderMiniGame();
  },
  onMiniGamePhase(d) {
    if (!miniGameState || d.id !== miniGameState.id) return;
    miniGameState.phase = d.phase;
    renderMiniGame();
    if (d.phase === 'red') toast('🛑 FEU ROUGE ! Arrête-toi !');
    else toast('🟢 FEU VERT ! Fonce !');
  },
  onMiniGameJoined(d) {
    if (!miniGameState || d.id !== miniGameState.id) return;
    miniRun.pending = false; miniRun.active = true; miniRun.id = d.id;
    miniRun.mode = d.mode; miniRun.progress = d.progress ?? -1;
    miniRun.nextCheckpoint = d.mode === 'checkpoint-race' ? 0 : 0;
    miniRun.carrying = false; miniRun.disqualified = false;
    miniRun.startedAt = Date.now(); miniRun.lastActionAt = 0;
    $('runControls').querySelector('span').textContent = '🎮 ' + (miniGameState.title || 'Mini-jeu') + ' en cours';
    $('runControls').hidden = false;
    if (parkourRun.active) exitParkour(false);
    if (d.mode === 'sky-run') {
      miniArena?.deactivate();
      beginParkourRun(true);
    } else {
      parkourRun.active = false;
      if ($('runControls')) $('runControls').hidden = true;
      miniArena?.activate(d.mode);
      const pos = miniArena?.startPosition(d.mode) || { x: 0, y: 0, z: 20 };
      player.x = pos.x; player.y = 0; player.z = pos.z;
      player.vy = 0; player.grounded = true; player.heading = Math.PI;
      cam.yaw = Math.PI; cam.tx = player.x; cam.tz = player.z;
    }
    $('miniGameNotice').hidden = true;
    $('runControls').querySelector('span').textContent = '🎮 ' + (miniGameState.title || 'Mini-jeu') + ' en cours';
    $('runControls').hidden = false;
    setDrawer(false);
    toast('🏁 Tu participes à ' + (miniGameState.title || 'un mini-jeu') + ' !');
    renderMiniGame();
  },
  onMiniGameLeft(d) {
    if (d.id === miniRun.id && miniRun.active) leaveMiniGame(false);
  },
  onMiniGameCargo(d) {
    if (d.id !== miniRun.id) return;
    miniRun.carrying = !!d.carrying;
    if (!miniRun.carrying) miniArena?.resetParcels();
    renderMiniGame();
  },
  onMiniGameWinner(d) {
    if (d.playerId !== room.id || rewardedMiniGames.has(d.id)) return;
    rewardedMiniGames.add(d.id);
    addCash(d.rewardCash || 25000);
    const prize = D.openPack(S, D.PACKS[0], { free: true });
    const placed = prize ? D.equip(S, prize.v) : -1;
    if (prize) questEvent('open', 1);
    mark(); save(); refreshAll(); renderColl(); renderPacks(); buildPlayer(); sendPlot(true);
    toast('🏆 PREMIER ! +' + D.fmt(d.rewardCash || 25000) + ' $ et un coffre Flocko !');
    sfx.fanfare();
    if (prize) showReveal(D.PACKS[0], prize, placed);
  },
  onMiniGameEnded(d) {
    miniGameScheduleAt = d.nextAt || miniGameScheduleAt;
    const wasPlaying = miniRun.active && miniRun.id === d.id;
    if (wasPlaying) {
      const mode = miniRun.mode;
      miniRun.active = false; miniRun.pending = false; miniRun.id = null; miniRun.mode = null;
      if ($('runControls')) $('runControls').hidden = true;
      if (mode === 'sky-run' && parkourRun.active) exitParkour(false);
      else { player.y = 0; player.vy = 0; player.grounded = true; spawnPlayer(); }
    }
    miniGameState = null; miniGameProgress = [];
    miniArena?.deactivate();
    $('miniGameNotice').hidden = true;
    if (d.winnerName) toast('🏁 Manche terminée : ' + d.winnerName + ' remporte le coffre !');
    else toast('⏱️ Manche terminée sans gagnant. Le prochain défi arrive bientôt.');
    renderMiniGame();
  },
  onMiniGameDisqualified(d) {
    if (d.id !== miniRun.id) return;
    miniRun.disqualified = true;
    toast(d.message || 'Éliminé de cette manche.');
    renderMiniGame();
  },
  onMiniGameError(message) { toast(String(message)); },
  onTradeRequest(d) {
    if (activeTrade || pendingTradeRequest) { lobby.tradeRespond(d.requestId,false); return; }
    pendingTradeRequest=d; $('tradeInviteText').textContent=d.from.name+' veut échanger des pets avec toi.';
    $('tradeInviteModal').hidden=false;
  },
  onTradeRequestEnded(d) {
    if (pendingTradeRequest?.requestId === d.requestId) {
      pendingTradeRequest=null; $('tradeInviteModal').hidden=true;
    }
    if (d.message) toast(d.message);
  },
  onTradeRequestSent(d) { toast('🤝 Demande envoyée à '+(d?.to||'ton ami')+'.'); },
  onTradeStarted(d) {
    activeTrade={id:d.tradeId,partner:d.partner}; pendingTradeRequest=null; tradeMine=[]; tradeTheirs=[];
    tradeMineConfirmed=false; tradeTheirsConfirmed=false; $('tradeInviteModal').hidden=true;
    setDrawer(true); openTab('trade'); renderTrades(); toast('🤝 Échange commencé avec '+d.partner.name);
  },
  onTradeUpdated(d) {
    if(!activeTrade||d.tradeId!==activeTrade.id)return;
    tradeMine=compactOffer(d.mine); tradeTheirs=compactOffer(d.theirs);
    tradeMineConfirmed=!!d.mineConfirmed; tradeTheirsConfirmed=!!d.theirsConfirmed; renderTrades();
  },
  onTradeCompleted(d) {
    for(const x of compactOffer(d.given)) S.inv[x.id]=Math.max(0,S.inv[x.id]-x.qty);
    for(const x of compactOffer(d.received)) S.inv[x.id]=Math.min(9999,S.inv[x.id]+x.qty);
    activeTrade=null; tradeMine=[]; tradeTheirs=[]; tradeMineConfirmed=tradeTheirsConfirmed=false;
    mark(); buildPlayer(); renderColl(); renderTrades(); refreshAll(); sendPlot(true);
    toast('✅ Échange terminé : pets reçus ajoutés à ta collection.');
  },
  onTradeCancelled(d) { activeTrade=null; tradeMine=[]; tradeTheirs=[]; tradeMineConfirmed=tradeTheirsConfirmed=false; renderTrades(); toast(d?.message||'Échange annulé.'); },
  onTradeDeclined(d) { toast((d?.name||'Le joueur')+' a refusé l’échange.'); },
  onTradeError(message) { toast(String(message)); },
  onError(m) { if (/accès/i.test(m)) { accessKey = ''; try { localStorage.removeItem(ACCESS_KEY); } catch { /* ignore */ } showGate('Le code d’accès a changé : entre-le à nouveau.'); return; } $('modalErr').textContent = m; if ($('nameModal').hidden && !room.online) { $('nameModal').hidden = false; } else toast(m); },
  onState(s) { if (s === 'offline' && room.online) { toast('📡 Connexion perdue, reconnexion…'); if (miniRun.active || miniRun.pending) leaveMiniGame(false); } if (s === 'online' && room.online) toast('✅ Reconnecté'); },
});
function emote(i) { player.emo && player.g.remove(player.emo); player.emo = emoteSprite(EMOTES[i]); player.emo.position.y = 2.95; player.g.add(player.emo); player.emoT = 3; sfx.pop(); lobby.emote(i); }

/* ============ interface ============ */
const hc = {}; const setText = (id, v) => { if (hc[id] !== v) { hc[id] = v; $(id).textContent = v; } };
function updateHud() {
  setText('cash', D.fmt(S.cash)); setText('rate', D.fmt(D.incomePerSec(S)) + ' $/s');
  const cap = D.registerCap(S), full = S.register >= cap && !S.up.magnet;
  const r = $('regTxt'); const txt = S.up.magnet ? '🚚 Vente auto' : `Entrepôt ${D.fmt(S.register)}${full ? ' PLEIN' : ''}`; if (hc.reg !== txt) { hc.reg = txt; r.textContent = txt; r.className = full ? 'full' : ''; }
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
  if (u.id === 'pet') { toast('🧑‍🏭 Ton chef Flocko augmente toute la production !'); }
  refreshAll(); renderUpgrades();
}
function updateDailyReward() {
  const b = $('dailyBtn'), info = $('dailyInfo');
  if (!b || !info) return;
  const ready = D.dailyReady(S), ms = D.dailyRemaining(S);
  b.disabled = !ready;
  b.textContent = ready ? '🎁 Récupérer la récompense du jour' : '⏳ Prochaine récompense dans ' + fmtTime(ms);
  info.textContent = 'Série actuelle : ' + (S.dailyStreak || 0) + ' jour(s). Tous les 3 jours, un pet bonus est offert.';
}
function renderQuests() {
  const ul = $('questList'); ul.innerHTML = '';
  for (const q of S.quests) {
    const li = document.createElement('li'), d = document.createElement('div'); d.className = 'q';
    d.innerHTML = '<span class="ico">📜</span><span class="nm"></span><span class="pr"></span><div class="bar"><i></i></div>';
    d.querySelector('.nm').textContent = D.questText(q); d.querySelector('.pr').textContent = '+$' + D.fmt(q.reward);
    d.querySelector('i').style.width = Math.min(100, (q.p / q.target) * 100) + '%'; li.appendChild(d); ul.appendChild(li);
  }
  updateDailyReward();
}
$('dailyBtn').addEventListener('click', () => {
  if (activeTrade) { toast('Termine ou annule ton échange avant de modifier ta collection.'); return; }
  const reward = D.claimDailyReward(S);
  if (!reward) { sfx.nope(); updateDailyReward(); return; }
  addCash(reward.cash); mark(); sfx.fanfare();
  if (reward.pet >= 0) toast('🎉 ' + D.VARIANTS[reward.pet].name + ' offert pour ta série !');
  else toast('🎁 Jour ' + reward.streak + ' : +$' + D.fmt(reward.cash));
  buildPlayer(); renderColl(); refreshAll(); renderQuests(); sendPlot(true);
});
function renderOpts() { $('nameInput').value = S.name; }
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
  $('roomNote').textContent = room.online ? 'Partage le lien : jusqu’à 12 amis dans le même salon, chacun avec son usine et ses compagnons.' : 'Relance le jeu et choisis « Jouer en ligne » pour retrouver d’autres joueurs.';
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
  };
  mk(D.PACKS[0], true); for (const p of D.PACKS) mk(p, false);
  $('packNote').textContent = `Une capsule gratuite toutes les 4 minutes. Les compagnons rares font fabriquer des colis beaucoup plus précieux. Capsules ouvertes : ${S.stats.opened}.`;
}
let collectionShotsStarted = false;
function startCollectionShots() {
  if (collectionShotsStarted) return;
  collectionShotsStarted = true;
  let index = 0;
  const drawNext = () => {
    if (index >= D.VARIANTS.length) return;
    try { shots[index] = makeVariantShot(renderer, A, D.VARIANTS[index]); }
    catch (error) { console.warn('Portrait Flocko ' + index, error); shots[index] = null; }
    index++;
    if (!$('drawer').hidden && tab === 'coll') renderColl();
    requestAnimationFrame(drawNext);
  };
  requestAnimationFrame(drawNext);
}

function renderColl() {
  const grid = $('collGrid'); if (!grid) return; grid.innerHTML = '';
  const n = D.collectionCount(S);
  $('collInfo').textContent = `Collection de pets : ${n}/${D.NV} · bonus +${Math.round(n * 4)} % de production`;
  D.VARIANTS.forEach((v, i) => {
    const R = D.RARITIES[v.rar], have = S.inv[i] > 0, placed = D.placedCount(S, i), sell = D.sellable(S, i);
    const c = document.createElement('div'); c.className = 'cc' + (have ? '' : ' lock'); c.style.setProperty('--rc', R.color);
    const img = document.createElement('div'); img.className = 'im';
    if (shots[i]) {
      const im = document.createElement('img');
      im.src = shots[i]; im.alt = have ? v.name : 'Silhouette à découvrir';
      if (!have) im.style.filter = 'brightness(.16) grayscale(1)';
      img.appendChild(im);
    } else img.textContent = have ? v.icon : '?';
    const nm = document.createElement('b'); nm.textContent = have ? v.name : '???';
    const sub = document.createElement('small'); sub.textContent = have ? `${R.name} · ×${D.fmt(v.mult)}` : R.name;
    c.append(img, nm, sub);
    if (have) {
      const cnt = document.createElement('span'); cnt.className = 'ct'; cnt.textContent = '×' + S.inv[i] + (placed ? ' · 🏭' + placed : ''); c.appendChild(cnt);
      const row = document.createElement('div'); row.className = 'rw';
      const pb = document.createElement('button'); pb.type = 'button'; pb.textContent = 'Équiper'; pb.disabled = S.inv[i] <= placed; pb.addEventListener('click', () => placeVariant(i)); row.appendChild(pb);
      if (sell > 0) { const sb = document.createElement('button'); sb.type = 'button'; sb.className = 'sl'; sb.textContent = `Vendre +$${D.fmt(sell * D.sellValue(i))}`; sb.title = `Vendre ${sell} doublon${sell > 1 ? 's' : ''}`; sb.addEventListener('click', () => sellVariant(i)); row.appendChild(sb); }
      c.appendChild(row);
    }
    grid.appendChild(c);
  });
}
function placeVariant(i) {
  if (activeTrade) { toast('Termine ou annule ton échange avant de modifier ta collection.'); return; }
  const k = D.equip(S, i);
  if (k < 0) { sfx.nope(); toast('Toutes tes lignes sont déjà équipées de meilleurs compagnons.'); return; }
  sfx.buy(); mark(); refreshAll(); renderColl(); sendPlot(true); toast(`${D.VARIANTS[i].icon} ${D.VARIANTS[i].name} affecté à la ligne n°${k + 1}`);
}
function sellVariant(i) {
  if (activeTrade) { toast('Termine ou annule ton échange avant de modifier ta collection.'); return; }
  const n = D.sellable(S, i); if (n <= 0) return; const v = n * D.sellValue(i);
  S.inv[i] -= n; addCash(v); sfx.cash(); mark(); refreshAll(); renderColl(); buildPlayer(); sendPlot(true); toast(`💰 ${n} doublon${n > 1 ? 's' : ''} vendu${n > 1 ? 's' : ''} : +$${D.fmt(v)}`);
}
$('autoEquip').addEventListener('click', () => { if (activeTrade) { toast('Termine ou annule ton échange avant de modifier ta collection.'); return; } D.autoEquip(S); sfx.buy(); mark(); refreshAll(); renderColl(); sendPlot(true); toast('🏭 Tes meilleurs Flockos sont affectés à tes lignes !'); });

let revT = 0, revLast = null;
function buyPack(pack, free) {
  if (activeTrade) { toast('Termine ou annule ton échange avant d’ouvrir une capsule.'); return; }
  ac(); if (!$('nameModal').hidden || !$('gateModal').hidden || !$('reveal').hidden) return;
  if (free && !D.freePackReady(S)) { sfx.nope(); return; }
  const res = D.openPack(S, pack, { free }); if (!res) { sfx.nope(); toast(`Pas assez d’argent pour le ${pack.name}.`); return; }
  if (free) S.freeAt = Date.now() + D.FREE_EVERY;
  const placed = D.equip(S, res.v); mark(); questEvent('open', 1);
  revLast = { pack, free: false };
  showReveal(pack, res, placed); refreshAll(); renderColl(); renderPacks(); buildPlayer(); sendPlot(true);
}
function showReveal(pack, res, placed) {
  const v = D.VARIANTS[res.v], R = D.RARITIES[v.rar], el = $('reveal'), card = $('revCard'), pk = $('revPack');
  el.hidden = false; card.hidden = true; pk.hidden = false; pk.textContent = pack.icon; pk.className = 'shake'; el.style.setProperty('--rc', R.color); el.dataset.rar = String(v.rar);
  $('revBg').className = 'bg r' + v.rar;
  const fast = matchMedia('(prefers-reduced-motion: reduce)').matches, delay = fast ? 200 : v.rar >= 3 ? 1700 : 1100;
  for (let i = 0; i < 6; i++) { noise({ t: 0.05, v: 0.12, fc: 600 + i * 150, q: 2, delay: i * 0.17 }); tone({ f: 200 + i * 70, t: 0.08, type: 'square', v: 0.03, delay: i * 0.17 }); }
  const show = () => {
    clearTimeout(revT); pk.hidden = true; card.hidden = false;
    $('revImg').src = shots[res.v] || ''; $('revImg').hidden = !shots[res.v]; $('revIco').textContent = shots[res.v] ? '' : v.icon;
    const rn = $('revRar'); rn.textContent = R.name.toUpperCase(); rn.style.color = R.color;
    $('revName').textContent = v.name; $('revMult').textContent = `×${D.fmt(v.mult)} de valeur par colis`;
    $('revNew').hidden = !res.isNew;
    $('revPlaced').textContent = placed >= 0 ? `🏭 Affecté à la ligne n°${placed + 1}` : (D.placedCount(S, res.v) < S.inv[res.v] ? 'Aucune ligne libre : équipe-le plus tard ou échange-le.' : '');
    $('revAgain').hidden = false; $('revAgain').disabled = S.cash < pack.cost; $('revAgain').textContent = `Encore · $${D.fmt(pack.cost)}`;
    $('revCard').dataset.rar = String(v.rar);
    revLast = { pack, v: res.v };
    if (v.rar >= 3) sfx.fanfare(); else if (v.rar >= 1) sfx.buy(); else sfx.coin();
    if (v.rar >= 4) toast(`🎉 ${R.name.toUpperCase()} : ${v.name} !`);
  };
  clearTimeout(revT); revT = setTimeout(show, delay); revLast = { pack, show };
}
$('revPack').addEventListener('click', () => { if (revLast?.show) revLast.show(); });
$('revOk').addEventListener('click', () => { $('reveal').hidden = true; refreshAll(); });
$('revAgain').addEventListener('click', () => { const p = revLast?.pack; $('reveal').hidden = true; if (p) buyPack(p, false); });

function openTab(t) {
  tab = t; for (const b of document.querySelectorAll('.tabs [role=tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === t));
  for (const s of document.querySelectorAll('.drawer section')) s.hidden = s.dataset.pane !== t;
  if (t === 'packs') renderPacks(); if (t === 'coll') renderColl(); if (t === 'up') renderUpgrades(); if (t === 'quests') renderQuests(); if (t === 'obby') { updateObbyStats(); loadObbyBoard(); } if (t === 'minigames') renderMiniGame(); if (t === 'trade') renderTrades(); if (t === 'opts') renderOpts(); if (t === 'board') loadBoard(); if (t === 'room') renderRoom();
}
function miniCountdown(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function renderMiniGame() {
  const title = $('miniGameTitle'), info = $('miniGameInfo'), status = $('miniGameStatus');
  const join = $('miniGameJoin'), leave = $('miniGameLeave'), progress = $('miniGameProgress'), board = $('miniGameBoard');
  if (!title || !info || !status || !join || !leave || !progress) return;
  if (board) board.replaceChildren();
  if (miniGameState && !miniRun.active && !miniRun.pending) {
    $('miniGameNotice').hidden = false;
    $('miniGameNoticeText').textContent = (miniGameState.startsAt > Date.now() ? '🎮 ' + miniGameState.title + ' commence bientôt !' : '🏁 Défi en cours : ' + miniGameState.title);
  } else if (miniRun.active || !miniGameState) $('miniGameNotice').hidden = true;
  if (!miniGameState) {
    title.textContent = 'Prochain défi Flocko';
    info.textContent = room.online
      ? 'Le prochain mini-jeu démarre dans ' + miniCountdown(miniGameScheduleAt - Date.now()) + '. Un défi différent à chaque manche.'
      : 'Rejoins un salon multijoueur pour participer. Les manches tournent automatiquement toutes les 4 minutes.';
    status.textContent = room.online ? '🏟️ En attente du prochain départ…' : 'Connecte-toi à un salon en ligne pour jouer avec les autres.';
    join.disabled = true; join.textContent = 'En attente du prochain défi';
    leave.hidden = true; progress.textContent = '';
    return;
  }
  title.textContent = miniGameState.title || 'Défi Flocko';
  info.textContent = miniGameState.description || 'Sois le premier à terminer pour gagner un coffre.';
  const startsIn = miniGameState.startsAt - Date.now();
  const remaining = miniGameState.endsAt - Date.now();
  if (startsIn > 0) status.textContent = '⏳ Départ dans ' + miniCountdown(startsIn) + ' · ' + (miniGameState.players || 0) + ' participant(s)';
  else status.textContent = '🔥 Manche en cours · ' + miniCountdown(remaining) + ' restantes · ' + (miniGameState.players || 0) + ' participant(s)';
  if (miniGameState.mode === 'red-light') status.textContent += miniGameState.phase === 'red' ? ' · 🛑 FEU ROUGE' : ' · 🟢 FEU VERT';
  if (!room.online) status.textContent = 'Rejoins un salon multijoueur pour participer.';
  join.hidden = miniRun.active || miniRun.pending;
  join.disabled = !room.online || !miniGameState || Date.now() > miniGameState.endsAt;
  join.textContent = miniRun.pending ? 'Connexion…' : 'Participer au défi';
  leave.hidden = !miniRun.active && !miniRun.pending;
  if (board) {
    const ordered = [...miniGameProgress].sort((a, b) => {
      if (!!a.disqualified !== !!b.disqualified) return a.disqualified ? 1 : -1;
      return Number(b.value || 0) - Number(a.value || 0);
    });
    if (!ordered.length) {
      const empty = document.createElement('li');
      empty.textContent = 'En attente des participants…';
      board.appendChild(empty);
    } else ordered.forEach((p, index) => {
      const item = document.createElement('li');
      if (p.playerId === room.id) item.classList.add('me');
      if (p.disqualified) item.classList.add('eliminated');
      const rank = document.createElement('span');
      rank.className = 'mini-rank';
      rank.textContent = ['🥇', '🥈', '🥉'][index] || String(index + 1) + '.';
      const name = document.createElement('span');
      name.className = 'mini-name';
      name.textContent = p.name || 'Joueur';
      const score = document.createElement('span');
      score.className = 'mini-score' + (p.disqualified ? ' eliminated' : '');
      score.textContent = p.disqualified
        ? 'Éliminé'
        : (miniGameState.mode === 'red-light' || miniGameState.mode === 'meteor-dodge')
          ? 'En course'
          : Math.max(0, Number(p.value) || 0) + ' / ' + (Number(p.total) || miniGameState.total || 0);
      item.append(rank, name, score);
      board.appendChild(item);
    });
  }
  const mine = miniGameProgress.find((p) => p.playerId === room.id);
  if (miniRun.disqualified) progress.textContent = '⛔ Tu es éliminé de cette manche. Tu peux quitter ou regarder la fin.';
  else if (miniRun.active) progress.textContent = miniRun.mode === 'delivery-dash'
    ? (miniRun.carrying ? '📦 Colis en main : retourne au dépôt !' : '📦 Ramasse un colis puis rapporte-le au dépôt.')
    : mine ? 'Ta progression : ' + Math.max(0, mine.value) + ' / ' + mine.total : 'Tu participes. Bonne chance !';
  else progress.textContent = '🏆 Le premier joueur à terminer gagne 25 000 $ et un coffre contenant un Flocko.';
}
function joinMiniGame() {
  if (!room.online) { toast('Rejoins d’abord un salon en ligne pour participer.'); return; }
  if (!miniGameState || miniRun.active || miniRun.pending) return;
  miniRun.pending = true;
  lobby.miniJoin(miniGameState.id);
  renderMiniGame();
}
function leaveMiniGame(showMessage = true) {
  if (!miniRun.active && !miniRun.pending) return;
  const mode = miniRun.mode, id = miniRun.id || miniGameState?.id;
  miniRun.active = false; miniRun.pending = false; miniRun.id = null; miniRun.mode = null;
  miniRun.carrying = false; miniRun.disqualified = false;
  if (id) lobby.miniLeave(id);
  if (parkourRun.active) exitParkour(false);
  else { player.y = 0; player.vy = 0; player.grounded = true; spawnPlayer(); }
  $('miniGameNotice').hidden = !miniGameState;
  if (showMessage) toast('🏭 Tu as quitté le mini-jeu. Ta progression d’usine est intacte.');
  renderMiniGame();
}
$('miniGameJoin').addEventListener('click', joinMiniGame);
$('miniGameLeave').addEventListener('click', () => leaveMiniGame(true));
$('miniGameOpen').addEventListener('click', () => { setDrawer(true); openTab('minigames'); });
$('obbyExitMenu').addEventListener('click', () => {
  if (miniRun.active || miniRun.pending) leaveMiniGame(true);
  else exitParkour(true);
});

function setDrawer(open) { $('drawer').hidden = !open; $('menuBtn').setAttribute('aria-expanded', String(open)); if (open) openTab(tab); }
$('menuBtn').addEventListener('click', () => setDrawer($('drawer').hidden));
$('drawerClose').addEventListener('click', () => setDrawer(false));
for (const b of document.querySelectorAll('.tabs [role=tab]')) b.addEventListener('click', () => openTab(b.dataset.tab));
$('muteBtn').addEventListener('click', () => { S.mute = !S.mute; $('muteBtn').textContent = S.mute ? '🔇' : '🔊'; mark(); if (!S.mute) sfx.happy(); });
$('resetBtn').addEventListener('click', () => { if (activeTrade) { toast('Termine ou annule ton échange avant de recommencer.'); return; } if (confirm('Tout effacer (y compris ta progression) et recommencer à zéro ?')) { const name = S.name; S = D.freshState(); S.name = name; ensureQuests(); save(); location.reload(); } });
$('lookBtn').addEventListener('click', () => { S.look = (S.look + 1) % TINTS.length; mark(); buildPlayer(); sendPlot(true); });
$('qualBtn').addEventListener('click', () => { const order = ['auto', 'high', 'low']; Q.pref = order[(order.indexOf(Q.pref) + 1) % 3]; try { localStorage.setItem(Q_KEY, Q.pref); } catch { /* ignore */ } fpsLow = 0; applyQuality(Q.pref === 'low' ? 'low' : 'high'); });
$('inviteBtn').addEventListener('click', async () => {
  const url = location.origin + '/tycoon/?salon=' + room.code;
  try { await navigator.clipboard.writeText(url); toast('🔗 Lien copié : envoie-le à tes amis !'); } catch { prompt('Copie ce lien :', url); }
});
$('leaveBtn').addEventListener('click', () => { if (miniRun.active || miniRun.pending) leaveMiniGame(false); miniGameState = null; miniArena?.deactivate(); $('miniGameNotice').hidden = true; lobby.leave(); room.online = false; for (const r of [...remotes.values()]) removeRemote(r.id); setSlot(0); updateRoomBtn(); renderRoom(); try { history.replaceState(null, '', '/tycoon/'); } catch { /* ignore */ } toast('Tu joues maintenant solo.'); });
// emotes
{ const bar = $('emoBar'); EMOTES.forEach((e, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = e; b.setAttribute('aria-label', 'Emote ' + (i + 1)); b.addEventListener('click', () => { emote(i); bar.hidden = true; $('emoBtn').setAttribute('aria-expanded', 'false'); }); bar.appendChild(b); });
  $('emoBtn').addEventListener('click', () => { bar.hidden = !bar.hidden; $('emoBtn').setAttribute('aria-expanded', String(!bar.hidden)); }); }

/* ---------- pseudo et entrée dans un salon ---------- */
function cleanName(n) { return String(n || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 16); }
function setName(n) { n = cleanName(n); if (n.length < 2) { toast('Pseudo trop court (2 caractères minimum).'); return false; } S.name = n; mark(); save(); pushScore(true); if (player.g) buildPlayer(); renderRoom(); return true; }
$('nameSave').addEventListener('click', () => { if (setName($('nameInput').value)) { toast('Pseudo enregistré ✓'); sendPlot(true); } });

let accessKey = ''; try { accessKey = localStorage.getItem(ACCESS_KEY) || ''; } catch { /* ignore */ }
let accountReturnToName = false;
function updateAccountUI() {
  const status = $('accountStatus'), open = $('accountOpen'), logout = $('accountLogout');
  if (!status || !open || !logout) return;
  status.textContent = accountUser ? 'Compte connecté : ' + accountUser.username + ' · sauvegarde cloud active' : 'Mode invité · sauvegarde limitée à cet appareil';
  open.hidden = !!accountUser; logout.hidden = !accountUser;
}
function showNameModal() {
  $('accountModal').hidden = true; $('gateModal').hidden = true; $('nameModal').hidden = false;
  $('nameFirst').value = S.name || accountUser?.username || 'Joueur' + Math.floor(rnd(1000, 9999));
  const invited = (new URLSearchParams(location.search).get('salon') || '').toUpperCase();
  if (/^[A-Z0-9]{4,6}$/.test(invited)) $('codeIn').value = invited;
}
function openAccountModal(returnToName = false) {
  accountReturnToName = returnToName;
  $('nameModal').hidden = true; $('gateModal').hidden = true; $('accountModal').hidden = false;
  $('accountErr').textContent = '';
  if (accountUser) $('accountUsername').value = accountUser.username;
  setTimeout(() => $('accountUsername').focus(), 50);
}
async function restoreAccount() {
  try {
    const profile = await Promise.race([
      Account.me(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Délai de connexion dépassé')), 1800)),
    ]);
    accountUser = profile.user;
    const cloud = await Promise.race([
      Account.load(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Délai de sauvegarde dépassé')), 1800)),
    ]);
    if (cloud.save) S = D.loadState(cloud.save);
    else if (!S.name) S.name = accountUser.username;
    ensureQuests(); mark(); save(); updateAccountUI();
    return true;
  } catch {
    accountUser = null; updateAccountUI();
    return false;
  }
}
async function authenticateAccount(mode) {
  const username = $('accountUsername').value.trim(), password = $('accountPassword').value;
  if (!username || !password) { $('accountErr').textContent = 'Entre ton pseudo et ton mot de passe.'; return; }
  const login = $('accountLogin'), register = $('accountRegister');
  login.disabled = register.disabled = true; $('accountErr').textContent = 'Connexion au compte…';
  try {
    const result = mode === 'register' ? await Account.register(username, password) : await Account.login(username, password);
    accountUser = result.user;
    const cloud = await Account.load();
    if (cloud.save) S = D.loadState(cloud.save);
    else if (!S.name) S.name = accountUser.username;
    ensureQuests(); mark(); save(); updateAccountUI();
    $('accountPassword').value = ''; $('accountModal').hidden = true;
    if (player.g) { buildPlayer(); refreshAll(); renderUpgrades(); renderQuests(); renderColl(); renderPacks(); sendPlot(true); }
    if (accountReturnToName) showNameModal();
    else toast('✅ Compte ' + accountUser.username + ' connecté · sauvegarde cloud active.');
  } catch (error) {
    $('accountErr').textContent = error.message || 'Connexion impossible.';
  } finally { login.disabled = register.disabled = false; }
}
$('accountLogin').addEventListener('click', () => authenticateAccount('login'));
$('accountRegister').addEventListener('click', () => authenticateAccount('register'));
$('accountForm').addEventListener('submit', (e) => { e.preventDefault(); authenticateAccount('login'); });
$('accountGuest').addEventListener('click', () => {
  $('accountModal').hidden = true;
  if (accountReturnToName) showNameModal();
  else toast('Tu joues en invité : progression conservée sur cet appareil uniquement.');
});
$('accountOpen').addEventListener('click', () => openAccountModal(false));
$('accountLogout').addEventListener('click', async () => {
  try { await Account.logout(); } catch { /* la session peut déjà être expirée */ }
  accountUser = null; updateAccountUI(); toast('Déconnecté. Ta sauvegarde cloud reste attachée au compte.');
});
updateAccountUI();
async function checkAccess(body) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const r = await fetch('/api/tycoon/access', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) return { ok: true, key: j.key };
    return { ok: false, denied: r.status === 403 || r.status === 429, error: j.error || 'Code incorrect.' };
  } catch { return { ok: false, net: true, error: 'Serveur injoignable, réessaie.' }; }
  finally { clearTimeout(timeout); }
}
function showGate(msg) { $('nameModal').hidden = true; $('accountModal').hidden = true; $('gateModal').hidden = false; $('gateErr').textContent = msg || ''; setTimeout(() => $('gateCode').focus(), 50); }
$('gateForm').addEventListener('submit', async (e) => {
  e.preventDefault(); const code = $('gateCode').value.trim(); if (!code) return;
  $('gateErr').textContent = 'Vérification…';
  const r = await checkAccess({ code });
  if (!r.ok) { $('gateErr').textContent = r.error; $('gateCode').select(); sfx.nope(); return; }
  accessKey = r.key; try { localStorage.setItem(ACCESS_KEY, accessKey); } catch { /* ignore */ }
  $('gateModal').hidden = true; sfx.fanfare();
  const restored = await restoreAccount();
  if (restored) { buildPlayer(); refreshAll(); renderUpgrades(); renderQuests(); renderColl(); renderPacks(); showNameModal(); }
  else openAccountModal(true);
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
function durationText(ms) {
  if (!ms) return '—';
  const minutes = Math.floor(ms / 60000), seconds = Math.floor((ms % 60000) / 1000), centis = Math.floor((ms % 1000) / 10);
  return minutes + ':' + String(seconds).padStart(2, '0') + '.' + String(centis).padStart(2, '0');
}
function updateObbyStats() {
  const wins = S.parkourWins || 0, best = S.parkourBestMs || 0, points = S.seasonPoints || 0;
  const rank = points >= 100000 ? '👑 Maître Flocko' :
    points >= 40000 ? '💎 Diamant' :
    points >= 15000 ? '🏆 Or' :
    points >= 5000 ? '🥈 Argent' :
    points >= 1000 ? '🥉 Bronze' : '🌱 Débutant';
  $('obbyStats').textContent = rank + ' · ' + points + ' pts · ' + wins + ' victoire(s) · Record : ' + durationText(best) +
    (accountUser ? ' · Compte synchronisé' : ' · Connecte-toi pour apparaître dans le classement mondial');
}
let obbyBoardBusy = false;
async function loadObbyBoard() {
  if (obbyBoardBusy) return;
  obbyBoardBusy = true; $('obbyNote').textContent = 'Chargement du classement…';
  try {
    const result = await Account.obbyLeaderboard(), list = $('obbyBoard');
    list.innerHTML = '';
    for (const p of result.list || []) {
      const li = document.createElement('li'); if (p.me) li.className = 'me';
      const rank = document.createElement('span'); rank.className = 'rk'; rank.textContent = p.rank <= 3 ? ['🥇', '🥈', '🥉'][p.rank - 1] : '#' + p.rank;
      const name = document.createElement('span'); name.textContent = p.username;
      const score = document.createElement('span'); score.textContent = (p.points || 0) + ' pts · ' + p.wins + ' victoires · ' + durationText(p.bestMs);
      li.append(rank, name, score); list.appendChild(li);
    }
    $('obbyNote').textContent = result.total ? result.total + ' champion(s) classé(s) · Victoires puis meilleur temps.' : 'Le championnat classe les joueurs par points, puis par record de temps.';
  } catch (error) {
    $('obbyNote').textContent = 'Classement indisponible : ' + (error.message || 'réessaie plus tard.');
  } finally { obbyBoardBusy = false; }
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
  refreshFloor2();
  for (const L of localStations) { syncStation(L); L.pad.refresh(); }
  liftLowerPad?.refresh(); liftUpperPad?.refresh();
  for (const mc of machines) mc.pad.refresh();
  regPad.refresh(); rebPad.refresh(); updateHud(); refreshShop(); updateGift(); updateDailyReward();
}
function refreshShop() {
  if (!$('drawer').hidden && tab === 'packs') [...document.querySelectorAll('#packList button')].forEach((b, i) => { const free = i === 0, pack = free ? D.PACKS[0] : D.PACKS[i - 1], ready = free ? D.freePackReady(S) : S.cash >= pack.cost; b.disabled = !ready; if (free) b.querySelector('.pr').textContent = ready ? 'GRATUIT' : fmtTime(D.freePackIn(S)); });
  if (!$('drawer').hidden && tab === 'up') for (const [i, b] of [...document.querySelectorAll('#upList button')].entries()) { const u = D.UPGRADES[i], lvl = S.up[u.id]; b.disabled = lvl >= u.max || S.cash < D.upgradeCost(u, lvl); } }

/* ============ caisses surprises ============ */
let bonusCrate = null, bonusT = rnd(55, 85);
function spawnBonusCrate() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color:0xffc83a, metalness:0.72, roughness:0.24, emissive:0x805000, emissiveIntensity:0.45 });
  const trimMat = new THREE.MeshStandardMaterial({ color:0xfff0a8, metalness:0.8, roughness:0.18 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.05,0.72,0.86),bodyMat); body.position.y=0.45; body.castShadow=true; g.add(body);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.13,0.18,0.94),trimMat); lid.position.y=0.9; lid.castShadow=true; g.add(lid);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.38,7,12,1,true),new THREE.MeshBasicMaterial({color:0xffe27a,transparent:true,opacity:0.22,depthWrite:false})); beam.position.y=3.9; g.add(beam);
  g.position.set(rnd(-6,8),0,rnd(-5,5)); base.add(g);
  bonusCrate = { g, life:35 }; toast('🎁 Une caisse surprise est apparue dans ta base !');
}

function beginParkourRun(fresh = false) {
  if (!obby || parkourRun.active) return;
  const maxCheckpoint = Math.max(0, obby.finishIndex - 1);
  const index = fresh ? 0 : clamp(S.parkourCheckpoint || 0, 0, maxCheckpoint);
  const pos = obby.moveToPlatform(obby.checkpoint(index));
  player.x = pos.x; player.y = pos.y; player.z = pos.z; player.vy = 0; player.grounded = true;
  parkourRun.active = true; parkourRun.startedAt = performance.now(); parkourRun.checkpoint = index; parkourRun.fallLock = 1.0;
  if ($('runControls')) $('runControls').hidden = false;
  obby.resetCrystals();
  cam.tx = player.x; cam.tz = player.z;
  toast(index ? '🏁 Reprise au checkpoint ' + (index + 1) + ' · termine le Sky Run !' : '🏁 FLOCKO SKY RUN lancé · atteins le sommet !');
}
function exitParkour(showMessage = true) {
  if (!parkourRun.active) return;
  parkourRun.active = false;
  player.y = 0; player.vy = 0; player.grounded = true;
  spawnPlayer();
  if ($('runControls')) $('runControls').hidden = true;
  if (showMessage) toast('🏭 Retour à ton usine. Ton checkpoint est conservé.');
}
$('obbyExit').addEventListener('click', () => { if (miniRun.active || miniRun.pending) leaveMiniGame(true); else exitParkour(true); });

function respawnParkour(message) {
  const pos = obby.moveToPlatform(obby.checkpoint(parkourRun.checkpoint));
  player.x = pos.x; player.y = pos.y; player.z = pos.z; player.vy = 0; player.grounded = true;
  parkourRun.fallLock = 1.0; cam.tx = player.x; cam.tz = player.z;
  if (message) toast(message);
}
function completeParkourRun() {
  const elapsed = Math.max(1, Math.floor(performance.now() - parkourRun.startedAt));
  const isRecord = !S.parkourBestMs || elapsed < S.parkourBestMs;
  const timeBonus = Math.max(0, Math.round((180000 - elapsed) / 15000)) * 450;
  const reward = 18000 + timeBonus;
  const points = Math.max(50, Math.round(600 - elapsed / 1000));
  S.parkourWins = (S.parkourWins || 0) + 1;
  if (isRecord) S.parkourBestMs = elapsed;
  S.seasonPoints = (S.seasonPoints || 0) + points;
  S.parkourCheckpoint = 0;
  parkourRun.active = false; parkourRun.checkpoint = 0;
  if ($('runControls')) $('runControls').hidden = true;
  setTimeout(() => { if (!parkourRun.active) { player.y = 0; player.vy = 0; player.grounded = true; spawnPlayer(); } }, 1200);
  addCash(reward); mark(); save(); pushScore(true); updateObbyStats();
  toast('🏆 SKY RUN TERMINÉ ! +' + D.fmt(reward) + ' $ · +' + points + ' points' + (isRecord ? ' · NOUVEAU RECORD !' : ''));
  sfx.fanfare();
  if (tab === 'obby') loadObbyBoard();
}
function updateParkour(dt, time, previousY, previousX, previousZ) {
  if (!obby) return;
  obby.update(dt, time, player);
  // Quitter le bord d'une plateforme fait tomber le joueur, même sans saut.
  if (player.grounded && player.y > 0.02) {
    const support = obby.platforms.some((p) =>
      Math.abs(player.x - p.group.position.x) < p.w * 0.5 - 0.22 &&
      Math.abs(player.z - p.group.position.z) < p.d * 0.5 - 0.22 &&
      Math.abs(player.y - p.topY) < 0.16
    );
    if (!support) {
      player.grounded = false;
      player.vy = 0;
    }
  }
  if (!parkourRun.active) return;

  parkourRun.fallLock = Math.max(0, parkourRun.fallLock - dt);

  // Les cristaux sont des bonus optionnels, distincts de la récompense d'arrivée.
  const shardCash = obby.collect(player.x, player.y, player.z);
  if (shardCash > 0) {
    addCash(shardCash);
    mark();
    toast('💎 Cristal du ciel : +$' + D.fmt(shardCash));
  }

  const landed = obby.landing(player.x, player.z, previousY, player.y, player.vy, previousX, previousZ);
  if (landed) {
    player.y = landed.topY;
    player.vy = 0;
    player.grounded = true;
    if (landed.checkpoint && landed.index > parkourRun.checkpoint) {
      parkourRun.checkpoint = landed.index;
      // Le Sky Run compétitif utilise ses checkpoints de manche et ne remplace pas la sauvegarde du parcours solo.
      if (!(miniRun.active && miniRun.mode === 'sky-run')) {
        S.parkourCheckpoint = landed.index;
        mark();
        save();
      }
      toast('💚 CHECKPOINT ' + (landed.index + 1) + ' ' + (miniRun.active ? 'validé pour cette manche' : 'sauvegardé'));
    }
    if (miniRun.active && miniRun.mode === 'sky-run' && miniGameState) {
      if (landed.index > 0) {
        miniRun.progress = landed.index;
        lobby.miniAction({ id: miniGameState.id, kind: 'step', step: landed.index });
      }
      if (landed.finish) {
        parkourRun.active = false;
        $('runControls').hidden = true;
        toast('🏁 Arrivée franchie ! Le serveur valide ton résultat…');
      }
    } else if (landed.finish) completeParkourRun();
    return;
  }

  if (parkourRun.fallLock <= 0 && obby.hazardHit(player.x, player.y, player.z)) {
    respawnParkour('💥 Barre rotative ! Retour au dernier checkpoint.');
    return;
  }
  if (player.y <= 0.02 && previousY > 0.02 && !player.grounded) {
    respawnParkour('↩️ Raté ! Tu repars du checkpoint.');
  }
}
$('obbyTeleport').addEventListener('click', () => { beginParkourRun(); setDrawer(false); });

function updateLiveMiniGame(dt) {
  if (!miniArena) return;
  miniArena.update(dt, Date.now() / 1000, miniGameState?.phase || 'green');
  if (!miniRun.active || !miniGameState || miniRun.disqualified || Date.now() < miniGameState.startsAt) return;
  const now = Date.now(), id = miniGameState.id;
  const send = (kind, extra = {}) => lobby.miniAction({ id, kind, ...extra });

  if (miniRun.mode === 'crystal-rush') {
    const item = miniArena.collectCrystal(player.x, player.z);
    if (item >= 0) send('crystal', { item });
    return;
  }
  if (miniRun.mode === 'checkpoint-race') {
    const step = miniArena.touchCheckpoint(player.x, player.z, miniRun.nextCheckpoint);
    if (step >= 0) {
      miniRun.nextCheckpoint = step + 1;
      send('checkpoint', { step });
      renderMiniGame();
    }
    return;
  }
  if (miniRun.mode === 'delivery-dash') {
    if (!miniRun.carrying) {
      const parcel = miniArena.collectParcel(player.x, player.z);
      if (parcel >= 0) {
        miniRun.carrying = true; miniRun.lastActionAt = now;
        send('pickup', { parcel });
        renderMiniGame();
      }
    } else if (now - miniRun.lastActionAt > 900 && miniArena.atDepot(player.x, player.z)) {
      miniRun.lastActionAt = now;
      send('deliver');
      renderMiniGame();
    }
    return;
  }
  if (miniRun.mode === 'red-light' && miniArena.atRedFinish(player.x, player.z) && now - miniRun.lastActionAt > 1000) {
    miniRun.lastActionAt = now;
    send('finish');
    return;
  }
  if (miniRun.mode === 'meteor-dodge') {
    if (miniArena.meteorHit(player.x, player.z) && now - miniRun.lastActionAt > 900) {
      miniRun.lastActionAt = now; miniRun.disqualified = true;
      send('hit'); toast('☄️ Météore ! Tu es éliminé de cette manche.');
      renderMiniGame();
      return;
    }
    if (Math.hypot(player.x, player.z - 47) < 2.8 && now - miniGameState.startsAt >= 20000 && now - miniRun.lastActionAt > 1000) {
      miniRun.lastActionAt = now;
      send('finish');
    }
  }
}

/* ============ boucle ============ */

/* ============ boucle ============ */
let hudT = 0, refT = 0, ctxT = 0, posT = 0, plotT = 0, lastPosSent = '';
let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsLow = 0, warm = 0;
const frustum = new THREE.Frustum(), projM = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 26);
function frame(now) {
  const rawDt = (now - last) / 1000, dt = Math.min(rawDt, 0.05); last = now; const t = now / 1000; clock.t.value = t;

  // Déplacement, saut et parkour : le personnage reste un Flocko 3D.
  const previousY = player.y, previousX = player.x, previousZ = player.z;
  const miniLocked = miniRun.active && miniGameState && Date.now() < miniGameState.startsAt;
  if (miniLocked) jumpBuffer = 0;
  if (!miniLocked && jumpBuffer > 0 && player.grounded) {
    player.vy = 11.2; player.grounded = false; jumpBuffer = 0;
  } else jumpBuffer = Math.max(0, jumpBuffer - dt);
  if (!player.grounded) {
    player.vy -= 22 * dt;
    player.y += player.vy * dt;
  }
  const [fx, rx] = miniLocked ? [0, 0] : inputVec(), run = down('shift') ? 1 : 0, mv = Math.hypot(fx, rx);
  const fwdX = -Math.sin(cam.yaw), fwdZ = -Math.cos(cam.yaw), rgtX = -fwdZ, rgtZ = fwdX;
  if (mv > 0.05) {
    const sp = parkourRun.active ? ((run || touchUI) ? 12 : 10.4) : miniRun.active ? ((run || touchUI) ? 10.5 : 8.2) : (run ? 9.5 : 5.4);
    const vx = (fwdX * fx + rgtX * rx), vz = (fwdZ * fx + rgtZ * rx);
    player.x += vx * sp * dt; player.z += vz * sp * dt; const th = Math.atan2(vx, vz);
    let d = th - player.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; player.heading += d * Math.min(1, dt * 14);
  }
  collide(0.45);
  updateParkour(dt, t, previousY, previousX, previousZ);
  if (!parkourRun.active && player.y <= 0) { player.y = 0; player.vy = 0; player.grounded = true; }
  player.mv = mv > 0.05 ? (run ? 2 : 1) : 0;
  player.g.position.set(player.x, player.y, player.z); player.g.rotation.y = player.heading;
  player.soldier.update(dt, player.mv);
  updateLiveMiniGame(dt);
  if (player.emoT > 0) { player.emoT -= dt; if (player.emoT <= 0 && player.emo) { player.g.remove(player.emo); player.emo = null; } }
  if (pet.obj) {
    const bx = player.x - Math.sin(player.heading) * 1.7 + Math.cos(player.heading) * 0.9, bz = player.z - Math.cos(player.heading) * 1.7 - Math.sin(player.heading) * 0.9;
    const dx = bx - pet.x, dz = bz - pet.z, d = Math.hypot(dx, dz), mvp = d > 0.5 ? 1 : 0;
    if (d > 0.05) { const sp = Math.min(d, (4 + d * 2) * dt); pet.x += (dx / d) * sp; pet.z += (dz / d) * sp; }
    if (mvp) pet.obj.group.rotation.y = Math.atan2(dx, dz);
    pet.obj.group.position.set(pet.x, player.y, pet.z); pet.obj.update(dt, t, { move: mvp, eat: 0, excited: 0.6 });
  }

  // pads : on les actionne en se plaçant dessus
  const [lx, lz] = localPos();
  for (const pad of pads) {
    if (!pad.g.visible) { pad.inside = false; continue; }
    const inside = Math.abs(player.y - (pad.level ? FLOOR2_Y : 0)) < 0.85 && Math.abs(lx - pad.x) < pad.r && Math.abs(lz - pad.z) < pad.r;
    pad.tick -= dt;
    if (pad.once) { if (inside && !pad.inside) pad.enter(); }
    else if (inside && pad.tick <= 0) { pad.enter(); pad.tick = pad.id === 'reg' ? 0.5 : 0.35; }
    pad.inside = inside; pad.disc.position.y = 0.07 - (inside ? 0.03 : 0);
  }

  // ta base : lignes et distributeurs de packs
  for (const L of localStations) stationUpdate(L, dt, t);
  for (const mc of machines) { mc.v.gift.rotation.y += dt * 1.3; mc.v.gift.position.y = 2.2 + Math.sin(t * 2 + mc.i) * 0.08; }
  regV.coin.rotation.z += dt * 2; rebV.trophy.rotation.y += dt * 1.5;

  if (bonusCrate) {
    bonusCrate.life -= dt; bonusCrate.g.rotation.y += dt*1.1; bonusCrate.g.position.y = Math.sin(t*3)*0.12;
    const target = new THREE.Vector3(); base.localToWorld(target.copy(bonusCrate.g.position));
    if (Math.hypot(target.x-player.x,target.z-player.z) < 1.55) {
      const reward = Math.max(250,Math.round(D.incomePerSec(S)*28));
      addCash(reward); S.stats.golden++; base.remove(bonusCrate.g); bonusCrate=null;
      sfx.fanfare(); popAt(wpos(0,2,0),'🎁 +$'+D.fmt(reward),'big'); mark();
    } else if (bonusCrate.life <= 0) { base.remove(bonusCrate.g); bonusCrate=null; }
  } else { bonusT -= dt; if (bonusT <= 0) { spawnBonusCrate(); bonusT = rnd(80,125); } }



  // le monde : place centrale, bases et joueurs des autres
  hubObj.update(dt, t, player.x, player.z);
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
  camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist, 1.3 + player.y + sp2 * cam.dist, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
  camera.lookAt(cam.tx, 1.3 + player.y, cam.tz);
  sun.position.set(cam.tx + 10, 22, cam.tz + 14); sun.target.position.set(cam.tx, 0, cam.tz);

  // interface
  hudT += dt; refT += dt; ctxT += dt;
  miniGameUiTimer += dt;
  if (miniGameUiTimer > 0.75) { miniGameUiTimer = 0; if (tab === 'minigames' || miniGameState) renderMiniGame(); }
  if (hudT > 0.15) { hudT = 0; updateHud(); regPad.refresh(); }
  if (refT > 0.4) { refT = 0; for (const L of localStations) L.pad.refresh(); for (const mc of machines) mc.pad.refresh(); rebPad.refresh(); refreshShop(); updateGift(); if (!$('drawer').hidden && tab === 'room') renderRoom(); }
  if (ctxT > 0.12) {
    ctxT = 0; const L = nearestStation(), c = $('ctx'), parts = [];
    if (L && Date.now() >= S.boostReadyAt) parts.push((touchUI ? '' : 'E · ') + 'Surcadence ×2 ⚡');
    if (L && L.petCd <= 0) parts.push((touchUI ? '' : 'F · ') + 'Câliner le Flocko 💖');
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
  const withTimeout = (promise, ms, label) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label + ' : délai dépassé')), ms);
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
  try {
    A = await withTimeout(loadAssets(), 15000, 'Chargement du modèle Flocko');
  } catch (e) {
    $('loading').querySelector('p').textContent = 'Chargement 3D impossible : ' + (e?.message || 'modèle Flocko indisponible') + '. Recharge la page.';
    console.error(e); return;
  }
  try {
    SD = await withTimeout(loadSoldier(), 7000, 'Chargement de ton personnage');
  } catch (e) {
    SD = null;
    console.warn('Avatar historique indisponible : utilisation du Flocko de secours.', e);
  }
  try {
  applyQuality(Q.pref === 'low' ? 'low' : 'high'); resize();
  try { portrait = makePortrait(renderer, A); } catch (e) { console.warn('portrait', e); portrait = A.collage; }
  // Les effets de fabrication sont désormais portés par les lignes 3D et les caisses bonus.
  hubObj = buildHub(scene, A, portrait, { shadow: Q.level !== 'low' });
  obby = createObby(scene);
  miniArena = createMiniGames(scene);
  applyXf(); baseShell = plotShell(base, portrait);
  buildStations(); buildRegister(); buildPacks(); buildRebirth();
  { const l = makeLabel(8, 2.6); l.position.set(0, 6.4, -PZ - 0.6); base.add(l); setLabel(l, '🏭 FLOCKO FACTORY', 'Ton atelier', '#ffd54a'); }
  // Les portraits 3D seront calculés progressivement après l'ouverture du jeu.
  shots = [];
  ensureQuests(); buildPlayer(); spawnPlayer(); refreshAll(); renderUpgrades(); renderQuests(); renderRoom(); renderPacks(); renderColl(); updateGift(); qualBtnText(); $('muteBtn').textContent = S.mute ? '🔇' : '🔊';
  const away = Math.min(7200, (Date.now() - S.lastSeen) / 1000);
  if (away > 90) { const g = Math.floor(D.incomePerSec(S) * away * 0.5); if (g > 0) { if (S.up.magnet) addCash(g); else addRegister(g); toast(`💤 Pendant ton absence : +$${D.fmt(g)}${S.up.magnet ? '' : ' dans la caisse'}`); } }
  for (const L of localStations) L.timer = rnd(0, 3);
  // Connexion : compte cloud si disponible, sinon création/connexion ou mode invité.
  if (!accessKey) showGate();
  else {
    const restored = await restoreAccount();
    if (restored) {
      buildPlayer(); refreshAll(); renderUpgrades(); renderQuests(); renderColl(); renderPacks();
      showNameModal();
      const invited = (new URLSearchParams(location.search).get('salon') || '').toUpperCase();
      if (S.name && /^[A-Z0-9]{4,6}$/.test(invited)) start('code', invited);
      else pushScore(true);
    } else openAccountModal(true);
  }
  $('loading').classList.add('done'); setTimeout(() => $('loading').remove(), 600);
  last = performance.now(); requestAnimationFrame(frame); startCollectionShots();
  if (location.search.includes('debug')) window.__t = { get S() { return S; }, D, player, cam, remotes, room, get lignes() { return localStations; }, pads, give(n) { addCash(n); refreshAll(); }, tp(x, z) { player.x = x; player.z = z; }, interact, openTab, setDrawer, buyUpgrade, buyPack, refreshAll, doRebirth, scene, camera, spawnBonusCrate, XF: () => XF, start, lobby, emote, Q, applyQuality };
  } catch (e) {
    console.error('Erreur pendant le démarrage de Flocko Factory :', e);
    const loadingText = $('loading')?.querySelector('p');
    if (loadingText) loadingText.textContent = 'Erreur au démarrage : ' + (e?.message || 'erreur inconnue') + '. Recharge la page.';
    $('loading')?.classList.add('failed');
  }
}());
 + D.fmt(cost), S.cash >= cost ? '#b6ffb0' : '#ff9c9c');
      padColor(pad, S.cash >= cost); pad.g.visible = k < 8 || S.slots > 8 || k === 8;
    };
    localStations.push(L);
  }
  liftLowerPad = makePad('lift-down', 10.2, 3.2, 1.25, 0); liftLowerPad.once = true;
  liftUpperPad = makePad('lift-up', 10.2, 3.2, 1.25, 1); liftUpperPad.once = true;
  liftLowerPad.enter = () => { if (S.slots <= 8) return; player.y = FLOOR2_Y; player.vy = 0; player.grounded = true; cam.tx = player.x; cam.tz = player.z; refreshFloor2(); toast('🛗 Bienvenue à l’étage supérieur.'); };
  liftUpperPad.enter = () => { player.y = 0; player.vy = 0; player.grounded = true; cam.tx = player.x; cam.tz = player.z; refreshFloor2(); toast('🏭 Retour au rez-de-chaussée.'); };
  liftLowerPad.refresh = () => { liftLowerPad.g.visible = S.slots > 8 && player.y < FLOOR2_Y * 0.5; setLabel(liftLowerPad.label,'🛗 Ascenseur','Monter','#b6ffb0'); padColor(liftLowerPad,true,0x3aa0ff); };
  liftUpperPad.refresh = () => { liftUpperPad.g.visible = S.slots > 8 && player.y >= FLOOR2_Y * 0.5; setLabel(liftUpperPad.label,'🛗 Ascenseur','Descendre','#b6ffb0'); padColor(liftUpperPad,true,0x3aa0ff); };
  refreshFloor2();
}
function syncStation(L) {
  const v = stVar(L.k), was = L.st.v;
  L.st.setVariant(v);
  if (was !== v) L.timer = 0;
}
function stationUpdate(L, dt, t) {
  const petIndex = S.stations[L.k], now = Date.now();
  const active = L.k < S.slots && petIndex >= 0;
  if (!active) { L.timer = 0; L.st.update(dt, t, 0); return; }
  const cycle = D.productionCycle(S, petIndex);
  const multiplier = now < S.boostUntil ? 2 : now < L.localBoostUntil ? 1.65 : 1;
  if (!S.up.magnet && S.register >= D.registerCap(S)) {
    L.st.update(dt, t, 0.98); return;
  }
  L.timer = Math.min(cycle, L.timer + dt * multiplier);
  L.st.update(dt, t, L.timer / cycle);
  if (L.timer < cycle) return;
  L.timer = 0;
  const jackpot = Math.random() < 0.012;
  const value = Math.max(1, Math.round(D.productValue(S, petIndex) * (jackpot ? 5 : 1)));
  if (S.up.magnet) addCash(value); else addRegister(value);
  S.stats.produced++;
  if (jackpot) { S.stats.golden++; sfx.fanfare(); }
  else sfx.coin();
  popAt(wpos(SX(L.k) + 0.65, 2.15, SZ + 0.3), '+' + D.fmt(value) + ' $', jackpot ? 'big' : 'coin');
  questEvent('produce', 1); mark();
}

/* ---- caisse, usines, renaissance ---- */
let regPad, rebPad;
function buildRegister() {
  regV = registerVisual(base); boxes.push(regV.box);
  regPad = makePad('reg', REG.x, REG.z - 2.5, 1.0);
  regPad.enter = () => { if (S.register >= 1) { const v = S.register; S.register = 0; addCash(v); sfx.cash(); popAt(wpos(REG.x, 3, REG.z), '+$' + D.fmt(v), 'big'); mark(); } };
  regPad.refresh = () => { const cap = D.registerCap(S); setLabel(regPad.label, '🚚 Livrer le stock', '$' + D.fmt(S.register), '#b6ffb0'); padColor(regPad, true, 0x3aa0ff); setLabel(regV.label, 'Entrepôt', `${D.fmt(S.register)} / ${D.fmt(cap)}`, S.register >= cap ? '#ff9c9c' : '#ffd54a', clamp(S.register / cap, 0, 1)); };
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
    const ok = confirm(`Renaissance : tu repars avec un atelier neuf et tu perds ton argent et tes améliorations, mais tu gardes tous tes pets et tu gagnes +50 % de production permanente (×${(1 + 0.5 * (S.rebirths + 1)).toFixed(1)}). Continuer ?`);
    rebPad.busy = false; if (!ok) { rebPad.inside = true; return; }
    doRebirth();
  };
  rebPad.refresh = () => { const c = D.rebirthCost(S.rebirths); setLabel(rebPad.label, `⭐ Renaissance ×${(1 + 0.5 * (S.rebirths + 1)).toFixed(1)}`, '$' + D.fmt(c), S.cash >= c ? '#ffe27a' : '#ff9c9c'); padColor(rebPad, S.cash >= c, 0xffc83a); };
}
function doRebirth() {
  S = D.rebirth(S); ensureQuests(); save();
  sfx.fanfare(); toast(`⭐ Renaissance n°${S.rebirths} ! Tous tes gains sont ×${(1 + 0.5 * S.rebirths).toFixed(1)}`);
  for (const L of localStations) { L.timer = 0; L.petCd = 0; L.localBoostUntil = 0; }
  refreshAll(); renderUpgrades(); renderQuests(); renderColl(); renderPacks(); pushScore(true); sendPlot(true);
}

/* ============ économie ============ */
function addCash(v) { S.cash += v; S.runEarned += v; S.lifetime += v; questEvent('earn', v); }
function addRegister(v) { const before = S.register; S.register = Math.min(D.registerCap(S), S.register + v); return S.register - before; }
function questEvent(type, amount) {
  const done = D.progressQuests(S, type, amount);
  for (const r of done) { addCash(r); sfx.fanfare(); toast('📜 Quête terminée : +$' + D.fmt(r)); }
  if (done.length) renderQuests();
}

/* ============ joueur, compagnon, caméra ============ */
function makeAvatar(look = 0, shadow = Q.level !== 'low') {
  // Avatar historique du joueur : personnage animé d'Infection (repos, marche, course).
  // Les Flockos restent les compagnons de collection et les ouvriers de l'usine.
  if (SD) return new Soldier(SD, look, { shadow });
  const fallback = makeFlockoPet(A, Math.max(0, Math.min(D.NV - 1, look)), { scale: 0.9, shadow });
  return { group: fallback.group, update(dt, speed) { fallback.update(dt, clock.t.value, { move: speed > 0 ? 1 : 0 }); } };
}
const player = { x: 0, y: 0, z: 0, vy: 0, grounded: true, heading: 0, mv: 0, soldier: null, g: null, tag: null, emo: null, emoT: 0 };
const parkourRun = { active: false, startedAt: 0, checkpoint: 0, fallLock: 0 };
let jumpBuffer = 0;
const pet = { obj: null, x: 0, z: 0 };
const cam = { yaw: 0, pitch: 0.5, dist: 8.5, tx: 0, tz: 0 };
function bestOwnedPet() {
  let best = -1;
  for (let i = 0; i < D.NV; i++) if (S.inv[i] > 0 && (best < 0 || D.VARIANTS[i].mult > D.VARIANTS[best].mult)) best = i;
  return best;
}
function buildPlayer() {
  if (player.g) scene.remove(player.g);
  player.soldier = makeAvatar(S.look, Q.level !== 'low'); player.g = player.soldier.group; scene.add(player.g);
  player.tag = nameTag(S.name || 'Moi', '#ffe27a'); player.tag.position.y = 2.35; player.g.add(player.tag);
  if (pet.obj) { scene.remove(pet.obj.group); pet.obj = null; }
  const best = bestOwnedPet();
  if (best >= 0) { pet.obj = makeFlockoPet(A, best, { scale: 0.56, shadow: Q.level !== 'low' }); scene.add(pet.obj.group); pet.x = player.x + 1.5; pet.z = player.z + 1; }
}
function spawnPlayer() {
  [player.x, player.z] = toWorld(XF, 0, 8.2); player.y = 0; player.vy = 0; player.grounded = true; player.heading = XF.th + Math.PI; cam.yaw = XF.th; cam.tx = player.x; cam.tz = player.z;
  pet.x = player.x + 1.5; pet.z = player.z + 1;
}
const keys = new Set(); const joy = { x: 0, y: 0 };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (e.repeat) return;
  if (k === ' ') jumpBuffer = 0.18;
  if (k === 'e') interact('boost'); else if (k === 'f') interact('pet');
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
$('jumpBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); jumpBuffer = 0.18; });
$('actBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); interact('boost'); });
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
  // statue centrale
  const d = Math.hypot(player.x, player.z); if (d < 6.2) { player.x *= 6.2 / Math.max(d, 1e-3); player.z *= 6.2 / Math.max(d, 1e-3); }
  const m = RING + 38; if (d > m) { player.x *= m / d; player.z *= m / d; }
}

/* ---------- interactions : E active le boost, F câline un Flocko ---------- */
const localPos = () => toLocal(XF, player.x, player.z);
function nearestStation() {
  const [lx,lz] = localPos(); let best=null, bd=3.2;
  for (const L of localStations) {
    if (L.k >= S.slots || S.stations[L.k] < 0) continue;
    const dist = Math.hypot(SX(L.k)+0.4-lx, SZ+0.65-lz);
    if (dist < bd) { bd=dist; best=L; }
  }
  return best;
}
function interact(kind) {
  ac();
  if (!$('nameModal').hidden || !$('gateModal').hidden || !$('reveal').hidden || !localStations) return;
  const now = Date.now(), L = nearestStation();
  if (kind === 'boost') {
    if (now < S.boostReadyAt) { toast('⏳ Boost disponible dans ' + fmtTime(S.boostReadyAt-now)); sfx.nope(); return; }
    S.boostUntil = now + 12000; S.boostReadyAt = now + 60000;
    for (const line of localStations) if (line.k < S.slots && S.stations[line.k] >= 0) line.localBoostUntil = 0;
    sfx.fanfare(); mark(); toast('⚡ SURCADENCE ! Toute l’usine produit 2× plus vite pendant 12 s.');
    popAt(wpos(0,3,SZ), '⚡ SURCADENCE ×2', 'big'); return;
  }
  if (kind === 'pet') {
    if (!L) { toast('Approche-toi d’un Flocko affecté à une ligne.'); sfx.nope(); return; }
    if (L.petCd > 0) { toast('💖 Ce Flocko a besoin de quelques secondes.'); sfx.nope(); return; }
    L.petCd = 18; L.localBoostUntil = now + 7000 + S.up.hands * 1200;
    S.stats.pets++; questEvent('pet',1); mark(); sfx.happy();
    popAt(wpos(SX(L.k),2.6,SZ+0.4),'💖 BONHEUR !','heart');
    toast('💖 Ton Flocko est heureux : sa ligne accélère !');
  }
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

/* ============ échanges entre joueurs : inventaires vérifiés par le serveur ============ */
let pendingTradeRequest = null, activeTrade = null;
let tradeMine = [], tradeTheirs = [], tradeMineConfirmed = false, tradeTheirsConfirmed = false;
function compactOffer(list) { return (Array.isArray(list) ? list : []).filter(x => x && Number.isInteger(x.id) && Number.isInteger(x.qty) && x.id >= 0 && x.id < D.NV && x.qty > 0).map(x => ({ id:x.id, qty:x.qty })); }
function tradeOfferText(list) {
  const items = compactOffer(list);
  return items.length ? items.map(x => D.VARIANTS[x.id].icon + ' ' + D.VARIANTS[x.id].name + ' ×' + x.qty).join(' · ') : 'Aucun pet proposé';
}
function renderTrades() {
  const info=$('tradeInfo'), list=$('tradePlayers'), panel=$('tradePanel');
  if(!info||!list||!panel) return;
  list.innerHTML='';
  if(!room.online) {
    info.textContent='Connecte-toi à un salon en ligne pour échanger tes pets.';
    panel.hidden=true;
    return;
  }
  if(activeTrade) {
    info.textContent='Échange en cours avec '+activeTrade.partner.name;
    panel.hidden=false; list.hidden=true;
    $('tradePartnerTitle').textContent='🤝 Échange avec '+activeTrade.partner.name;
    $('tradeMine').textContent='Ton offre : '+tradeOfferText(tradeMine);
    $('tradeTheirs').textContent='Son offre : '+tradeOfferText(tradeTheirs);
    $('tradeConfirm').textContent=tradeMineConfirmed?'✓ Tu as confirmé':'Confirmer mon offre';
    $('tradeConfirm').disabled=tradeMineConfirmed;
    $('tradeStatus').textContent=tradeTheirsConfirmed?'Ton partenaire a confirmé.':'En attente de la confirmation du partenaire.';
    const grid=$('tradeInventory'); grid.innerHTML='';
    for(let i=0;i<D.NV;i++) {
      const available=Math.max(0,S.inv[i]-D.placedCount(S,i));
      if(available<=0) continue;
      const amount=tradeMine.find(x=>x.id===i)?.qty||0;
      const card=document.createElement('div'); card.className='trade-item';
      const name=document.createElement('b'); name.textContent=D.VARIANTS[i].icon+' '+D.VARIANTS[i].name;
      const count=document.createElement('small'); count.textContent='Disponible : '+available+' · Offre : '+amount;
      const actions=document.createElement('div'); actions.className='trade-actions';
      const less=document.createElement('button'); less.type='button'; less.textContent='−'; less.disabled=amount<=0;
      less.addEventListener('click',()=>setTradeAmount(i,amount-1));
      const more=document.createElement('button'); more.type='button'; more.textContent='+'; more.disabled=amount>=available;
      more.addEventListener('click',()=>setTradeAmount(i,amount+1));
      actions.append(less,more); card.append(name,count,actions); grid.appendChild(card);
    }
    return;
  }
  panel.hidden=true; list.hidden=false;
  info.textContent='Choisis un joueur présent dans ton salon pour lui proposer un échange.';
  for(const remote of remotes.values()) {
    const li=document.createElement('li'); li.className='live';
    const name=document.createElement('span'); name.textContent=remote.name;
    const count=document.createElement('small'); count.textContent=(remote.plot.c||0)+' pets';
    const btn=document.createElement('button'); btn.type='button'; btn.className='trade-request'; btn.textContent='Proposer un échange';
    btn.addEventListener('click',()=>{lobby.plot(S.name,summary());lobby.tradeRequest(remote.id);});
    li.append(name,count,btn); list.appendChild(li);
  }
  if(!remotes.size) info.textContent='Aucun autre joueur dans ce salon pour le moment.';
}
function setTradeAmount(id,qty) {
  if(!activeTrade||tradeMineConfirmed) return;
  const available=Math.max(0,S.inv[id]-D.placedCount(S,id));
  const amount=Math.max(0,Math.min(available,qty));
  const otherItems=tradeMine.filter(x=>x.id!==id);
  const otherTotal=otherItems.reduce((sum,x)=>sum+x.qty,0);
  if(amount+otherTotal>20){toast('Maximum 20 compagnons par offre.');return;}
  if(amount>0&&!tradeMine.some(x=>x.id===id)&&otherItems.length>=8){toast('Maximum 8 espèces différentes par offre.');return;}
  tradeMine=otherItems;
  if(amount) tradeMine.push({id,qty:amount});
  tradeMine=compactOffer(tradeMine);
  tradeMineConfirmed=false; lobby.tradeOffer(activeTrade.id,tradeMine); renderTrades();
}
$('tradeConfirm').addEventListener('click',()=>{
  if(!activeTrade||tradeMineConfirmed) return;
  if(!tradeMine.length&&!tradeTheirs.length){toast('Ajoute au moins un pet à l’échange.');return;}
  lobby.tradeConfirm(activeTrade.id); tradeMineConfirmed=true; renderTrades();
});
$('tradeCancel').addEventListener('click',()=>{if(activeTrade)lobby.tradeCancel(activeTrade.id);});
$('tradeAccept').addEventListener('click',()=>{
  if(!pendingTradeRequest)return;
  lobby.plot(S.name,summary()); lobby.tradeRespond(pendingTradeRequest.requestId,true); $('tradeInviteModal').hidden=true; pendingTradeRequest=null;
});
$('tradeDecline').addEventListener('click',()=>{
  if(!pendingTradeRequest)return;
  lobby.tradeRespond(pendingTradeRequest.requestId,false); $('tradeInviteModal').hidden=true; pendingTradeRequest=null;
});

const remotes = new Map();                                     // id -> { id, name, slot, plot, rp: RemotePlot, av: RemoteAvatar }
const room = { online: false, code: '', id: '', max: 12 };
class RemoteAvatar {
  constructor(name, look, slot) {
    this.s = makeAvatar(look, Q.level !== 'low'); this.g = this.s.group; scene.add(this.g);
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
function summary() { return { st: S.stations.map((v, k) => (k >= S.slots ? -2 : v)), inv: S.inv.slice(), c: D.collectionCount(S), e: Math.floor(S.lifetime), r: S.rebirths, pet: S.up.pet ? 1 : 0, k: S.look }; }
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
  onJoin(p) { addRemote(p); toast('👋 ' + p.name + ' arrive !'); sfx.pop(); updateRoomBtn(); if(tab==='trade')renderTrades(); },
  onLeft(id) { const r = remotes.get(id); if (r) toast('🚪 ' + r.name + ' est parti'); removeRemote(id); updateRoomBtn(); if(tab==='trade')renderTrades(); },
  onPos(a) { const r = remotes.get(a[0]); if (r) { r.av.tx = a[1]; r.av.tz = a[2]; r.av.th = a[3]; r.av.mv = a[4]; } },
  onPlot(p) { const r = remotes.get(p.id); if (r) updateRemotePlot(r, p.name, p.plot); else if (p.id !== room.id) addRemote(p); },
  onEmote(id, e) { const r = remotes.get(id); if (r) { r.av.say(e); sfx.pop(); } },
  onMiniGameSchedule(d) {
    miniGameScheduleAt = d?.nextAt || 0;
    renderMiniGame();
  },
  onMiniGameStart(d) {
    const alreadyJoined = miniRun.active && miniRun.id === d.id;
    miniGameState = d; miniGameProgress = [];
    if (!alreadyJoined) { miniRun.pending = false; miniRun.active = false; }
    if (d.mode === 'sky-run') miniArena?.deactivate(); else miniArena?.activate(d.mode);
    $('miniGameNotice').hidden = false;
    $('miniGameNoticeText').textContent = '🎮 ' + d.title + ' commence bientôt !';
    renderMiniGame();
    toast('🎮 Nouveau défi : ' + d.title + ' · 8 secondes avant le départ !');
  },
  onMiniGameUpdate(d) {
    if (!miniGameState || d.id !== miniGameState.id) return;
    miniGameState.players = d.players;
    miniGameProgress = d.progress || [];
    renderMiniGame();
  },
  onMiniGamePhase(d) {
    if (!miniGameState || d.id !== miniGameState.id) return;
    miniGameState.phase = d.phase;
    renderMiniGame();
    if (d.phase === 'red') toast('🛑 FEU ROUGE ! Arrête-toi !');
    else toast('🟢 FEU VERT ! Fonce !');
  },
  onMiniGameJoined(d) {
    if (!miniGameState || d.id !== miniGameState.id) return;
    miniRun.pending = false; miniRun.active = true; miniRun.id = d.id;
    miniRun.mode = d.mode; miniRun.progress = d.progress ?? -1;
    miniRun.nextCheckpoint = d.mode === 'checkpoint-race' ? 0 : 0;
    miniRun.carrying = false; miniRun.disqualified = false;
    miniRun.startedAt = Date.now(); miniRun.lastActionAt = 0;
    $('runControls').querySelector('span').textContent = '🎮 ' + (miniGameState.title || 'Mini-jeu') + ' en cours';
    $('runControls').hidden = false;
    if (parkourRun.active) exitParkour(false);
    if (d.mode === 'sky-run') {
      miniArena?.deactivate();
      beginParkourRun(true);
    } else {
      parkourRun.active = false;
      if ($('runControls')) $('runControls').hidden = true;
      miniArena?.activate(d.mode);
      const pos = miniArena?.startPosition(d.mode) || { x: 0, y: 0, z: 20 };
      player.x = pos.x; player.y = 0; player.z = pos.z;
      player.vy = 0; player.grounded = true; player.heading = Math.PI;
      cam.yaw = Math.PI; cam.tx = player.x; cam.tz = player.z;
    }
    $('miniGameNotice').hidden = true;
    $('runControls').querySelector('span').textContent = '🎮 ' + (miniGameState.title || 'Mini-jeu') + ' en cours';
    $('runControls').hidden = false;
    setDrawer(false);
    toast('🏁 Tu participes à ' + (miniGameState.title || 'un mini-jeu') + ' !');
    renderMiniGame();
  },
  onMiniGameLeft(d) {
    if (d.id === miniRun.id && miniRun.active) leaveMiniGame(false);
  },
  onMiniGameCargo(d) {
    if (d.id !== miniRun.id) return;
    miniRun.carrying = !!d.carrying;
    if (!miniRun.carrying) miniArena?.resetParcels();
    renderMiniGame();
  },
  onMiniGameWinner(d) {
    if (d.playerId !== room.id || rewardedMiniGames.has(d.id)) return;
    rewardedMiniGames.add(d.id);
    addCash(d.rewardCash || 25000);
    const prize = D.openPack(S, D.PACKS[0], { free: true });
    const placed = prize ? D.equip(S, prize.v) : -1;
    if (prize) questEvent('open', 1);
    mark(); save(); refreshAll(); renderColl(); renderPacks(); buildPlayer(); sendPlot(true);
    toast('🏆 PREMIER ! +' + D.fmt(d.rewardCash || 25000) + ' $ et un coffre Flocko !');
    sfx.fanfare();
    if (prize) showReveal(D.PACKS[0], prize, placed);
  },
  onMiniGameEnded(d) {
    miniGameScheduleAt = d.nextAt || miniGameScheduleAt;
    const wasPlaying = miniRun.active && miniRun.id === d.id;
    if (wasPlaying) {
      const mode = miniRun.mode;
      miniRun.active = false; miniRun.pending = false; miniRun.id = null; miniRun.mode = null;
      if ($('runControls')) $('runControls').hidden = true;
      if (mode === 'sky-run' && parkourRun.active) exitParkour(false);
      else { player.y = 0; player.vy = 0; player.grounded = true; spawnPlayer(); }
    }
    miniGameState = null; miniGameProgress = [];
    miniArena?.deactivate();
    $('miniGameNotice').hidden = true;
    if (d.winnerName) toast('🏁 Manche terminée : ' + d.winnerName + ' remporte le coffre !');
    else toast('⏱️ Manche terminée sans gagnant. Le prochain défi arrive bientôt.');
    renderMiniGame();
  },
  onMiniGameDisqualified(d) {
    if (d.id !== miniRun.id) return;
    miniRun.disqualified = true;
    toast(d.message || 'Éliminé de cette manche.');
    renderMiniGame();
  },
  onMiniGameError(message) { toast(String(message)); },
  onTradeRequest(d) {
    if (activeTrade || pendingTradeRequest) { lobby.tradeRespond(d.requestId,false); return; }
    pendingTradeRequest=d; $('tradeInviteText').textContent=d.from.name+' veut échanger des pets avec toi.';
    $('tradeInviteModal').hidden=false;
  },
  onTradeRequestEnded(d) {
    if (pendingTradeRequest?.requestId === d.requestId) {
      pendingTradeRequest=null; $('tradeInviteModal').hidden=true;
    }
    if (d.message) toast(d.message);
  },
  onTradeRequestSent(d) { toast('🤝 Demande envoyée à '+(d?.to||'ton ami')+'.'); },
  onTradeStarted(d) {
    activeTrade={id:d.tradeId,partner:d.partner}; pendingTradeRequest=null; tradeMine=[]; tradeTheirs=[];
    tradeMineConfirmed=false; tradeTheirsConfirmed=false; $('tradeInviteModal').hidden=true;
    setDrawer(true); openTab('trade'); renderTrades(); toast('🤝 Échange commencé avec '+d.partner.name);
  },
  onTradeUpdated(d) {
    if(!activeTrade||d.tradeId!==activeTrade.id)return;
    tradeMine=compactOffer(d.mine); tradeTheirs=compactOffer(d.theirs);
    tradeMineConfirmed=!!d.mineConfirmed; tradeTheirsConfirmed=!!d.theirsConfirmed; renderTrades();
  },
  onTradeCompleted(d) {
    for(const x of compactOffer(d.given)) S.inv[x.id]=Math.max(0,S.inv[x.id]-x.qty);
    for(const x of compactOffer(d.received)) S.inv[x.id]=Math.min(9999,S.inv[x.id]+x.qty);
    activeTrade=null; tradeMine=[]; tradeTheirs=[]; tradeMineConfirmed=tradeTheirsConfirmed=false;
    mark(); buildPlayer(); renderColl(); renderTrades(); refreshAll(); sendPlot(true);
    toast('✅ Échange terminé : pets reçus ajoutés à ta collection.');
  },
  onTradeCancelled(d) { activeTrade=null; tradeMine=[]; tradeTheirs=[]; tradeMineConfirmed=tradeTheirsConfirmed=false; renderTrades(); toast(d?.message||'Échange annulé.'); },
  onTradeDeclined(d) { toast((d?.name||'Le joueur')+' a refusé l’échange.'); },
  onTradeError(message) { toast(String(message)); },
  onError(m) { if (/accès/i.test(m)) { accessKey = ''; try { localStorage.removeItem(ACCESS_KEY); } catch { /* ignore */ } showGate('Le code d’accès a changé : entre-le à nouveau.'); return; } $('modalErr').textContent = m; if ($('nameModal').hidden && !room.online) { $('nameModal').hidden = false; } else toast(m); },
  onState(s) { if (s === 'offline' && room.online) { toast('📡 Connexion perdue, reconnexion…'); if (miniRun.active || miniRun.pending) leaveMiniGame(false); } if (s === 'online' && room.online) toast('✅ Reconnecté'); },
});
function emote(i) { player.emo && player.g.remove(player.emo); player.emo = emoteSprite(EMOTES[i]); player.emo.position.y = 2.95; player.g.add(player.emo); player.emoT = 3; sfx.pop(); lobby.emote(i); }

/* ============ interface ============ */
const hc = {}; const setText = (id, v) => { if (hc[id] !== v) { hc[id] = v; $(id).textContent = v; } };
function updateHud() {
  setText('cash', D.fmt(S.cash)); setText('rate', D.fmt(D.incomePerSec(S)) + ' $/s');
  const cap = D.registerCap(S), full = S.register >= cap && !S.up.magnet;
  const r = $('regTxt'); const txt = S.up.magnet ? '🚚 Vente auto' : `Entrepôt ${D.fmt(S.register)}${full ? ' PLEIN' : ''}`; if (hc.reg !== txt) { hc.reg = txt; r.textContent = txt; r.className = full ? 'full' : ''; }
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
  if (u.id === 'pet') { toast('🧑‍🏭 Ton chef Flocko augmente toute la production !'); }
  refreshAll(); renderUpgrades();
}
function updateDailyReward() {
  const b = $('dailyBtn'), info = $('dailyInfo');
  if (!b || !info) return;
  const ready = D.dailyReady(S), ms = D.dailyRemaining(S);
  b.disabled = !ready;
  b.textContent = ready ? '🎁 Récupérer la récompense du jour' : '⏳ Prochaine récompense dans ' + fmtTime(ms);
  info.textContent = 'Série actuelle : ' + (S.dailyStreak || 0) + ' jour(s). Tous les 3 jours, un pet bonus est offert.';
}
function renderQuests() {
  const ul = $('questList'); ul.innerHTML = '';
  for (const q of S.quests) {
    const li = document.createElement('li'), d = document.createElement('div'); d.className = 'q';
    d.innerHTML = '<span class="ico">📜</span><span class="nm"></span><span class="pr"></span><div class="bar"><i></i></div>';
    d.querySelector('.nm').textContent = D.questText(q); d.querySelector('.pr').textContent = '+$' + D.fmt(q.reward);
    d.querySelector('i').style.width = Math.min(100, (q.p / q.target) * 100) + '%'; li.appendChild(d); ul.appendChild(li);
  }
  updateDailyReward();
}
$('dailyBtn').addEventListener('click', () => {
  if (activeTrade) { toast('Termine ou annule ton échange avant de modifier ta collection.'); return; }
  const reward = D.claimDailyReward(S);
  if (!reward) { sfx.nope(); updateDailyReward(); return; }
  addCash(reward.cash); mark(); sfx.fanfare();
  if (reward.pet >= 0) toast('🎉 ' + D.VARIANTS[reward.pet].name + ' offert pour ta série !');
  else toast('🎁 Jour ' + reward.streak + ' : +$' + D.fmt(reward.cash));
  buildPlayer(); renderColl(); refreshAll(); renderQuests(); sendPlot(true);
});
function renderOpts() { $('nameInput').value = S.name; }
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
  $('roomNote').textContent = room.online ? 'Partage le lien : jusqu’à 12 amis dans le même salon, chacun avec son usine et ses compagnons.' : 'Relance le jeu et choisis « Jouer en ligne » pour retrouver d’autres joueurs.';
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
  };
  mk(D.PACKS[0], true); for (const p of D.PACKS) mk(p, false);
  $('packNote').textContent = `Une capsule gratuite toutes les 4 minutes. Les compagnons rares font fabriquer des colis beaucoup plus précieux. Capsules ouvertes : ${S.stats.opened}.`;
}
let collectionShotsStarted = false;
function startCollectionShots() {
  if (collectionShotsStarted) return;
  collectionShotsStarted = true;
  let index = 0;
  const drawNext = () => {
    if (index >= D.VARIANTS.length) return;
    try { shots[index] = makeVariantShot(renderer, A, D.VARIANTS[index]); }
    catch (error) { console.warn('Portrait Flocko ' + index, error); shots[index] = null; }
    index++;
    if (!$('drawer').hidden && tab === 'coll') renderColl();
    requestAnimationFrame(drawNext);
  };
  requestAnimationFrame(drawNext);
}

function renderColl() {
  const grid = $('collGrid'); if (!grid) return; grid.innerHTML = '';
  const n = D.collectionCount(S);
  $('collInfo').textContent = `Collection de pets : ${n}/${D.NV} · bonus +${Math.round(n * 4)} % de production`;
  D.VARIANTS.forEach((v, i) => {
    const R = D.RARITIES[v.rar], have = S.inv[i] > 0, placed = D.placedCount(S, i), sell = D.sellable(S, i);
    const c = document.createElement('div'); c.className = 'cc' + (have ? '' : ' lock'); c.style.setProperty('--rc', R.color);
    const img = document.createElement('div'); img.className = 'im';
    if (shots[i]) {
      const im = document.createElement('img');
      im.src = shots[i]; im.alt = have ? v.name : 'Silhouette à découvrir';
      if (!have) im.style.filter = 'brightness(.16) grayscale(1)';
      img.appendChild(im);
    } else img.textContent = have ? v.icon : '?';
    const nm = document.createElement('b'); nm.textContent = have ? v.name : '???';
    const sub = document.createElement('small'); sub.textContent = have ? `${R.name} · ×${D.fmt(v.mult)}` : R.name;
    c.append(img, nm, sub);
    if (have) {
      const cnt = document.createElement('span'); cnt.className = 'ct'; cnt.textContent = '×' + S.inv[i] + (placed ? ' · 🏭' + placed : ''); c.appendChild(cnt);
      const row = document.createElement('div'); row.className = 'rw';
      const pb = document.createElement('button'); pb.type = 'button'; pb.textContent = 'Équiper'; pb.disabled = S.inv[i] <= placed; pb.addEventListener('click', () => placeVariant(i)); row.appendChild(pb);
      if (sell > 0) { const sb = document.createElement('button'); sb.type = 'button'; sb.className = 'sl'; sb.textContent = `Vendre +$${D.fmt(sell * D.sellValue(i))}`; sb.title = `Vendre ${sell} doublon${sell > 1 ? 's' : ''}`; sb.addEventListener('click', () => sellVariant(i)); row.appendChild(sb); }
      c.appendChild(row);
    }
    grid.appendChild(c);
  });
}
function placeVariant(i) {
  if (activeTrade) { toast('Termine ou annule ton échange avant de modifier ta collection.'); return; }
  const k = D.equip(S, i);
  if (k < 0) { sfx.nope(); toast('Toutes tes lignes sont déjà équipées de meilleurs compagnons.'); return; }
  sfx.buy(); mark(); refreshAll(); renderColl(); sendPlot(true); toast(`${D.VARIANTS[i].icon} ${D.VARIANTS[i].name} affecté à la ligne n°${k + 1}`);
}
function sellVariant(i) {
  if (activeTrade) { toast('Termine ou annule ton échange avant de modifier ta collection.'); return; }
  const n = D.sellable(S, i); if (n <= 0) return; const v = n * D.sellValue(i);
  S.inv[i] -= n; addCash(v); sfx.cash(); mark(); refreshAll(); renderColl(); buildPlayer(); sendPlot(true); toast(`💰 ${n} doublon${n > 1 ? 's' : ''} vendu${n > 1 ? 's' : ''} : +$${D.fmt(v)}`);
}
$('autoEquip').addEventListener('click', () => { if (activeTrade) { toast('Termine ou annule ton échange avant de modifier ta collection.'); return; } D.autoEquip(S); sfx.buy(); mark(); refreshAll(); renderColl(); sendPlot(true); toast('🏭 Tes meilleurs Flockos sont affectés à tes lignes !'); });

let revT = 0, revLast = null;
function buyPack(pack, free) {
  if (activeTrade) { toast('Termine ou annule ton échange avant d’ouvrir une capsule.'); return; }
  ac(); if (!$('nameModal').hidden || !$('gateModal').hidden || !$('reveal').hidden) return;
  if (free && !D.freePackReady(S)) { sfx.nope(); return; }
  const res = D.openPack(S, pack, { free }); if (!res) { sfx.nope(); toast(`Pas assez d’argent pour le ${pack.name}.`); return; }
  if (free) S.freeAt = Date.now() + D.FREE_EVERY;
  const placed = D.equip(S, res.v); mark(); questEvent('open', 1);
  revLast = { pack, free: false };
  showReveal(pack, res, placed); refreshAll(); renderColl(); renderPacks(); buildPlayer(); sendPlot(true);
}
function showReveal(pack, res, placed) {
  const v = D.VARIANTS[res.v], R = D.RARITIES[v.rar], el = $('reveal'), card = $('revCard'), pk = $('revPack');
  el.hidden = false; card.hidden = true; pk.hidden = false; pk.textContent = pack.icon; pk.className = 'shake'; el.style.setProperty('--rc', R.color); el.dataset.rar = String(v.rar);
  $('revBg').className = 'bg r' + v.rar;
  const fast = matchMedia('(prefers-reduced-motion: reduce)').matches, delay = fast ? 200 : v.rar >= 3 ? 1700 : 1100;
  for (let i = 0; i < 6; i++) { noise({ t: 0.05, v: 0.12, fc: 600 + i * 150, q: 2, delay: i * 0.17 }); tone({ f: 200 + i * 70, t: 0.08, type: 'square', v: 0.03, delay: i * 0.17 }); }
  const show = () => {
    clearTimeout(revT); pk.hidden = true; card.hidden = false;
    $('revImg').src = shots[res.v] || ''; $('revImg').hidden = !shots[res.v]; $('revIco').textContent = shots[res.v] ? '' : v.icon;
    const rn = $('revRar'); rn.textContent = R.name.toUpperCase(); rn.style.color = R.color;
    $('revName').textContent = v.name; $('revMult').textContent = `×${D.fmt(v.mult)} de valeur par colis`;
    $('revNew').hidden = !res.isNew;
    $('revPlaced').textContent = placed >= 0 ? `🏭 Affecté à la ligne n°${placed + 1}` : (D.placedCount(S, res.v) < S.inv[res.v] ? 'Aucune ligne libre : équipe-le plus tard ou échange-le.' : '');
    $('revAgain').hidden = false; $('revAgain').disabled = S.cash < pack.cost; $('revAgain').textContent = `Encore · $${D.fmt(pack.cost)}`;
    $('revCard').dataset.rar = String(v.rar);
    revLast = { pack, v: res.v };
    if (v.rar >= 3) sfx.fanfare(); else if (v.rar >= 1) sfx.buy(); else sfx.coin();
    if (v.rar >= 4) toast(`🎉 ${R.name.toUpperCase()} : ${v.name} !`);
  };
  clearTimeout(revT); revT = setTimeout(show, delay); revLast = { pack, show };
}
$('revPack').addEventListener('click', () => { if (revLast?.show) revLast.show(); });
$('revOk').addEventListener('click', () => { $('reveal').hidden = true; refreshAll(); });
$('revAgain').addEventListener('click', () => { const p = revLast?.pack; $('reveal').hidden = true; if (p) buyPack(p, false); });

function openTab(t) {
  tab = t; for (const b of document.querySelectorAll('.tabs [role=tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === t));
  for (const s of document.querySelectorAll('.drawer section')) s.hidden = s.dataset.pane !== t;
  if (t === 'packs') renderPacks(); if (t === 'coll') renderColl(); if (t === 'up') renderUpgrades(); if (t === 'quests') renderQuests(); if (t === 'obby') { updateObbyStats(); loadObbyBoard(); } if (t === 'minigames') renderMiniGame(); if (t === 'trade') renderTrades(); if (t === 'opts') renderOpts(); if (t === 'board') loadBoard(); if (t === 'room') renderRoom();
}
function miniCountdown(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function renderMiniGame() {
  const title = $('miniGameTitle'), info = $('miniGameInfo'), status = $('miniGameStatus');
  const join = $('miniGameJoin'), leave = $('miniGameLeave'), progress = $('miniGameProgress'), board = $('miniGameBoard');
  if (!title || !info || !status || !join || !leave || !progress) return;
  if (board) board.replaceChildren();
  if (miniGameState && !miniRun.active && !miniRun.pending) {
    $('miniGameNotice').hidden = false;
    $('miniGameNoticeText').textContent = (miniGameState.startsAt > Date.now() ? '🎮 ' + miniGameState.title + ' commence bientôt !' : '🏁 Défi en cours : ' + miniGameState.title);
  } else if (miniRun.active || !miniGameState) $('miniGameNotice').hidden = true;
  if (!miniGameState) {
    title.textContent = 'Prochain défi Flocko';
    info.textContent = room.online
      ? 'Le prochain mini-jeu démarre dans ' + miniCountdown(miniGameScheduleAt - Date.now()) + '. Un défi différent à chaque manche.'
      : 'Rejoins un salon multijoueur pour participer. Les manches tournent automatiquement toutes les 4 minutes.';
    status.textContent = room.online ? '🏟️ En attente du prochain départ…' : 'Connecte-toi à un salon en ligne pour jouer avec les autres.';
    join.disabled = true; join.textContent = 'En attente du prochain défi';
    leave.hidden = true; progress.textContent = '';
    return;
  }
  title.textContent = miniGameState.title || 'Défi Flocko';
  info.textContent = miniGameState.description || 'Sois le premier à terminer pour gagner un coffre.';
  const startsIn = miniGameState.startsAt - Date.now();
  const remaining = miniGameState.endsAt - Date.now();
  if (startsIn > 0) status.textContent = '⏳ Départ dans ' + miniCountdown(startsIn) + ' · ' + (miniGameState.players || 0) + ' participant(s)';
  else status.textContent = '🔥 Manche en cours · ' + miniCountdown(remaining) + ' restantes · ' + (miniGameState.players || 0) + ' participant(s)';
  if (miniGameState.mode === 'red-light') status.textContent += miniGameState.phase === 'red' ? ' · 🛑 FEU ROUGE' : ' · 🟢 FEU VERT';
  if (!room.online) status.textContent = 'Rejoins un salon multijoueur pour participer.';
  join.hidden = miniRun.active || miniRun.pending;
  join.disabled = !room.online || !miniGameState || Date.now() > miniGameState.endsAt;
  join.textContent = miniRun.pending ? 'Connexion…' : 'Participer au défi';
  leave.hidden = !miniRun.active && !miniRun.pending;
  if (board) {
    const ordered = [...miniGameProgress].sort((a, b) => {
      if (!!a.disqualified !== !!b.disqualified) return a.disqualified ? 1 : -1;
      return Number(b.value || 0) - Number(a.value || 0);
    });
    if (!ordered.length) {
      const empty = document.createElement('li');
      empty.textContent = 'En attente des participants…';
      board.appendChild(empty);
    } else ordered.forEach((p, index) => {
      const item = document.createElement('li');
      if (p.playerId === room.id) item.classList.add('me');
      if (p.disqualified) item.classList.add('eliminated');
      const rank = document.createElement('span');
      rank.className = 'mini-rank';
      rank.textContent = ['🥇', '🥈', '🥉'][index] || String(index + 1) + '.';
      const name = document.createElement('span');
      name.className = 'mini-name';
      name.textContent = p.name || 'Joueur';
      const score = document.createElement('span');
      score.className = 'mini-score' + (p.disqualified ? ' eliminated' : '');
      score.textContent = p.disqualified
        ? 'Éliminé'
        : (miniGameState.mode === 'red-light' || miniGameState.mode === 'meteor-dodge')
          ? 'En course'
          : Math.max(0, Number(p.value) || 0) + ' / ' + (Number(p.total) || miniGameState.total || 0);
      item.append(rank, name, score);
      board.appendChild(item);
    });
  }
  const mine = miniGameProgress.find((p) => p.playerId === room.id);
  if (miniRun.disqualified) progress.textContent = '⛔ Tu es éliminé de cette manche. Tu peux quitter ou regarder la fin.';
  else if (miniRun.active) progress.textContent = miniRun.mode === 'delivery-dash'
    ? (miniRun.carrying ? '📦 Colis en main : retourne au dépôt !' : '📦 Ramasse un colis puis rapporte-le au dépôt.')
    : mine ? 'Ta progression : ' + Math.max(0, mine.value) + ' / ' + mine.total : 'Tu participes. Bonne chance !';
  else progress.textContent = '🏆 Le premier joueur à terminer gagne 25 000 $ et un coffre contenant un Flocko.';
}
function joinMiniGame() {
  if (!room.online) { toast('Rejoins d’abord un salon en ligne pour participer.'); return; }
  if (!miniGameState || miniRun.active || miniRun.pending) return;
  miniRun.pending = true;
  lobby.miniJoin(miniGameState.id);
  renderMiniGame();
}
function leaveMiniGame(showMessage = true) {
  if (!miniRun.active && !miniRun.pending) return;
  const mode = miniRun.mode, id = miniRun.id || miniGameState?.id;
  miniRun.active = false; miniRun.pending = false; miniRun.id = null; miniRun.mode = null;
  miniRun.carrying = false; miniRun.disqualified = false;
  if (id) lobby.miniLeave(id);
  if (parkourRun.active) exitParkour(false);
  else { player.y = 0; player.vy = 0; player.grounded = true; spawnPlayer(); }
  $('miniGameNotice').hidden = !miniGameState;
  if (showMessage) toast('🏭 Tu as quitté le mini-jeu. Ta progression d’usine est intacte.');
  renderMiniGame();
}
$('miniGameJoin').addEventListener('click', joinMiniGame);
$('miniGameLeave').addEventListener('click', () => leaveMiniGame(true));
$('miniGameOpen').addEventListener('click', () => { setDrawer(true); openTab('minigames'); });
$('obbyExitMenu').addEventListener('click', () => {
  if (miniRun.active || miniRun.pending) leaveMiniGame(true);
  else exitParkour(true);
});

function setDrawer(open) { $('drawer').hidden = !open; $('menuBtn').setAttribute('aria-expanded', String(open)); if (open) openTab(tab); }
$('menuBtn').addEventListener('click', () => setDrawer($('drawer').hidden));
$('drawerClose').addEventListener('click', () => setDrawer(false));
for (const b of document.querySelectorAll('.tabs [role=tab]')) b.addEventListener('click', () => openTab(b.dataset.tab));
$('muteBtn').addEventListener('click', () => { S.mute = !S.mute; $('muteBtn').textContent = S.mute ? '🔇' : '🔊'; mark(); if (!S.mute) sfx.happy(); });
$('resetBtn').addEventListener('click', () => { if (activeTrade) { toast('Termine ou annule ton échange avant de recommencer.'); return; } if (confirm('Tout effacer (y compris ta progression) et recommencer à zéro ?')) { const name = S.name; S = D.freshState(); S.name = name; ensureQuests(); save(); location.reload(); } });
$('lookBtn').addEventListener('click', () => { S.look = (S.look + 1) % TINTS.length; mark(); buildPlayer(); sendPlot(true); });
$('qualBtn').addEventListener('click', () => { const order = ['auto', 'high', 'low']; Q.pref = order[(order.indexOf(Q.pref) + 1) % 3]; try { localStorage.setItem(Q_KEY, Q.pref); } catch { /* ignore */ } fpsLow = 0; applyQuality(Q.pref === 'low' ? 'low' : 'high'); });
$('inviteBtn').addEventListener('click', async () => {
  const url = location.origin + '/tycoon/?salon=' + room.code;
  try { await navigator.clipboard.writeText(url); toast('🔗 Lien copié : envoie-le à tes amis !'); } catch { prompt('Copie ce lien :', url); }
});
$('leaveBtn').addEventListener('click', () => { if (miniRun.active || miniRun.pending) leaveMiniGame(false); miniGameState = null; miniArena?.deactivate(); $('miniGameNotice').hidden = true; lobby.leave(); room.online = false; for (const r of [...remotes.values()]) removeRemote(r.id); setSlot(0); updateRoomBtn(); renderRoom(); try { history.replaceState(null, '', '/tycoon/'); } catch { /* ignore */ } toast('Tu joues maintenant solo.'); });
// emotes
{ const bar = $('emoBar'); EMOTES.forEach((e, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = e; b.setAttribute('aria-label', 'Emote ' + (i + 1)); b.addEventListener('click', () => { emote(i); bar.hidden = true; $('emoBtn').setAttribute('aria-expanded', 'false'); }); bar.appendChild(b); });
  $('emoBtn').addEventListener('click', () => { bar.hidden = !bar.hidden; $('emoBtn').setAttribute('aria-expanded', String(!bar.hidden)); }); }

/* ---------- pseudo et entrée dans un salon ---------- */
function cleanName(n) { return String(n || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 16); }
function setName(n) { n = cleanName(n); if (n.length < 2) { toast('Pseudo trop court (2 caractères minimum).'); return false; } S.name = n; mark(); save(); pushScore(true); if (player.g) buildPlayer(); renderRoom(); return true; }
$('nameSave').addEventListener('click', () => { if (setName($('nameInput').value)) { toast('Pseudo enregistré ✓'); sendPlot(true); } });

let accessKey = ''; try { accessKey = localStorage.getItem(ACCESS_KEY) || ''; } catch { /* ignore */ }
let accountReturnToName = false;
function updateAccountUI() {
  const status = $('accountStatus'), open = $('accountOpen'), logout = $('accountLogout');
  if (!status || !open || !logout) return;
  status.textContent = accountUser ? 'Compte connecté : ' + accountUser.username + ' · sauvegarde cloud active' : 'Mode invité · sauvegarde limitée à cet appareil';
  open.hidden = !!accountUser; logout.hidden = !accountUser;
}
function showNameModal() {
  $('accountModal').hidden = true; $('gateModal').hidden = true; $('nameModal').hidden = false;
  $('nameFirst').value = S.name || accountUser?.username || 'Joueur' + Math.floor(rnd(1000, 9999));
  const invited = (new URLSearchParams(location.search).get('salon') || '').toUpperCase();
  if (/^[A-Z0-9]{4,6}$/.test(invited)) $('codeIn').value = invited;
}
function openAccountModal(returnToName = false) {
  accountReturnToName = returnToName;
  $('nameModal').hidden = true; $('gateModal').hidden = true; $('accountModal').hidden = false;
  $('accountErr').textContent = '';
  if (accountUser) $('accountUsername').value = accountUser.username;
  setTimeout(() => $('accountUsername').focus(), 50);
}
async function restoreAccount() {
  try {
    const profile = await Promise.race([
      Account.me(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Délai de connexion dépassé')), 1800)),
    ]);
    accountUser = profile.user;
    const cloud = await Promise.race([
      Account.load(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Délai de sauvegarde dépassé')), 1800)),
    ]);
    if (cloud.save) S = D.loadState(cloud.save);
    else if (!S.name) S.name = accountUser.username;
    ensureQuests(); mark(); save(); updateAccountUI();
    return true;
  } catch {
    accountUser = null; updateAccountUI();
    return false;
  }
}
async function authenticateAccount(mode) {
  const username = $('accountUsername').value.trim(), password = $('accountPassword').value;
  if (!username || !password) { $('accountErr').textContent = 'Entre ton pseudo et ton mot de passe.'; return; }
  const login = $('accountLogin'), register = $('accountRegister');
  login.disabled = register.disabled = true; $('accountErr').textContent = 'Connexion au compte…';
  try {
    const result = mode === 'register' ? await Account.register(username, password) : await Account.login(username, password);
    accountUser = result.user;
    const cloud = await Account.load();
    if (cloud.save) S = D.loadState(cloud.save);
    else if (!S.name) S.name = accountUser.username;
    ensureQuests(); mark(); save(); updateAccountUI();
    $('accountPassword').value = ''; $('accountModal').hidden = true;
    if (player.g) { buildPlayer(); refreshAll(); renderUpgrades(); renderQuests(); renderColl(); renderPacks(); sendPlot(true); }
    if (accountReturnToName) showNameModal();
    else toast('✅ Compte ' + accountUser.username + ' connecté · sauvegarde cloud active.');
  } catch (error) {
    $('accountErr').textContent = error.message || 'Connexion impossible.';
  } finally { login.disabled = register.disabled = false; }
}
$('accountLogin').addEventListener('click', () => authenticateAccount('login'));
$('accountRegister').addEventListener('click', () => authenticateAccount('register'));
$('accountForm').addEventListener('submit', (e) => { e.preventDefault(); authenticateAccount('login'); });
$('accountGuest').addEventListener('click', () => {
  $('accountModal').hidden = true;
  if (accountReturnToName) showNameModal();
  else toast('Tu joues en invité : progression conservée sur cet appareil uniquement.');
});
$('accountOpen').addEventListener('click', () => openAccountModal(false));
$('accountLogout').addEventListener('click', async () => {
  try { await Account.logout(); } catch { /* la session peut déjà être expirée */ }
  accountUser = null; updateAccountUI(); toast('Déconnecté. Ta sauvegarde cloud reste attachée au compte.');
});
updateAccountUI();
async function checkAccess(body) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const r = await fetch('/api/tycoon/access', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) return { ok: true, key: j.key };
    return { ok: false, denied: r.status === 403 || r.status === 429, error: j.error || 'Code incorrect.' };
  } catch { return { ok: false, net: true, error: 'Serveur injoignable, réessaie.' }; }
  finally { clearTimeout(timeout); }
}
function showGate(msg) { $('nameModal').hidden = true; $('accountModal').hidden = true; $('gateModal').hidden = false; $('gateErr').textContent = msg || ''; setTimeout(() => $('gateCode').focus(), 50); }
$('gateForm').addEventListener('submit', async (e) => {
  e.preventDefault(); const code = $('gateCode').value.trim(); if (!code) return;
  $('gateErr').textContent = 'Vérification…';
  const r = await checkAccess({ code });
  if (!r.ok) { $('gateErr').textContent = r.error; $('gateCode').select(); sfx.nope(); return; }
  accessKey = r.key; try { localStorage.setItem(ACCESS_KEY, accessKey); } catch { /* ignore */ }
  $('gateModal').hidden = true; sfx.fanfare();
  const restored = await restoreAccount();
  if (restored) { buildPlayer(); refreshAll(); renderUpgrades(); renderQuests(); renderColl(); renderPacks(); showNameModal(); }
  else openAccountModal(true);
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
function durationText(ms) {
  if (!ms) return '—';
  const minutes = Math.floor(ms / 60000), seconds = Math.floor((ms % 60000) / 1000), centis = Math.floor((ms % 1000) / 10);
  return minutes + ':' + String(seconds).padStart(2, '0') + '.' + String(centis).padStart(2, '0');
}
function updateObbyStats() {
  const wins = S.parkourWins || 0, best = S.parkourBestMs || 0, points = S.seasonPoints || 0;
  const rank = points >= 100000 ? '👑 Maître Flocko' :
    points >= 40000 ? '💎 Diamant' :
    points >= 15000 ? '🏆 Or' :
    points >= 5000 ? '🥈 Argent' :
    points >= 1000 ? '🥉 Bronze' : '🌱 Débutant';
  $('obbyStats').textContent = rank + ' · ' + points + ' pts · ' + wins + ' victoire(s) · Record : ' + durationText(best) +
    (accountUser ? ' · Compte synchronisé' : ' · Connecte-toi pour apparaître dans le classement mondial');
}
let obbyBoardBusy = false;
async function loadObbyBoard() {
  if (obbyBoardBusy) return;
  obbyBoardBusy = true; $('obbyNote').textContent = 'Chargement du classement…';
  try {
    const result = await Account.obbyLeaderboard(), list = $('obbyBoard');
    list.innerHTML = '';
    for (const p of result.list || []) {
      const li = document.createElement('li'); if (p.me) li.className = 'me';
      const rank = document.createElement('span'); rank.className = 'rk'; rank.textContent = p.rank <= 3 ? ['🥇', '🥈', '🥉'][p.rank - 1] : '#' + p.rank;
      const name = document.createElement('span'); name.textContent = p.username;
      const score = document.createElement('span'); score.textContent = (p.points || 0) + ' pts · ' + p.wins + ' victoires · ' + durationText(p.bestMs);
      li.append(rank, name, score); list.appendChild(li);
    }
    $('obbyNote').textContent = result.total ? result.total + ' champion(s) classé(s) · Victoires puis meilleur temps.' : 'Le championnat classe les joueurs par points, puis par record de temps.';
  } catch (error) {
    $('obbyNote').textContent = 'Classement indisponible : ' + (error.message || 'réessaie plus tard.');
  } finally { obbyBoardBusy = false; }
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
  regPad.refresh(); rebPad.refresh(); updateHud(); refreshShop(); updateGift(); updateDailyReward();
}
function refreshShop() {
  if (!$('drawer').hidden && tab === 'packs') [...document.querySelectorAll('#packList button')].forEach((b, i) => { const free = i === 0, pack = free ? D.PACKS[0] : D.PACKS[i - 1], ready = free ? D.freePackReady(S) : S.cash >= pack.cost; b.disabled = !ready; if (free) b.querySelector('.pr').textContent = ready ? 'GRATUIT' : fmtTime(D.freePackIn(S)); });
  if (!$('drawer').hidden && tab === 'up') for (const [i, b] of [...document.querySelectorAll('#upList button')].entries()) { const u = D.UPGRADES[i], lvl = S.up[u.id]; b.disabled = lvl >= u.max || S.cash < D.upgradeCost(u, lvl); } }

/* ============ caisses surprises ============ */
let bonusCrate = null, bonusT = rnd(55, 85);
function spawnBonusCrate() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color:0xffc83a, metalness:0.72, roughness:0.24, emissive:0x805000, emissiveIntensity:0.45 });
  const trimMat = new THREE.MeshStandardMaterial({ color:0xfff0a8, metalness:0.8, roughness:0.18 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.05,0.72,0.86),bodyMat); body.position.y=0.45; body.castShadow=true; g.add(body);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.13,0.18,0.94),trimMat); lid.position.y=0.9; lid.castShadow=true; g.add(lid);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.38,7,12,1,true),new THREE.MeshBasicMaterial({color:0xffe27a,transparent:true,opacity:0.22,depthWrite:false})); beam.position.y=3.9; g.add(beam);
  g.position.set(rnd(-6,8),0,rnd(-5,5)); base.add(g);
  bonusCrate = { g, life:35 }; toast('🎁 Une caisse surprise est apparue dans ta base !');
}

function beginParkourRun(fresh = false) {
  if (!obby || parkourRun.active) return;
  const maxCheckpoint = Math.max(0, obby.finishIndex - 1);
  const index = fresh ? 0 : clamp(S.parkourCheckpoint || 0, 0, maxCheckpoint);
  const pos = obby.moveToPlatform(obby.checkpoint(index));
  player.x = pos.x; player.y = pos.y; player.z = pos.z; player.vy = 0; player.grounded = true;
  parkourRun.active = true; parkourRun.startedAt = performance.now(); parkourRun.checkpoint = index; parkourRun.fallLock = 1.0;
  if ($('runControls')) $('runControls').hidden = false;
  obby.resetCrystals();
  cam.tx = player.x; cam.tz = player.z;
  toast(index ? '🏁 Reprise au checkpoint ' + (index + 1) + ' · termine le Sky Run !' : '🏁 FLOCKO SKY RUN lancé · atteins le sommet !');
}
function exitParkour(showMessage = true) {
  if (!parkourRun.active) return;
  parkourRun.active = false;
  player.y = 0; player.vy = 0; player.grounded = true;
  spawnPlayer();
  if ($('runControls')) $('runControls').hidden = true;
  if (showMessage) toast('🏭 Retour à ton usine. Ton checkpoint est conservé.');
}
$('obbyExit').addEventListener('click', () => { if (miniRun.active || miniRun.pending) leaveMiniGame(true); else exitParkour(true); });

function respawnParkour(message) {
  const pos = obby.moveToPlatform(obby.checkpoint(parkourRun.checkpoint));
  player.x = pos.x; player.y = pos.y; player.z = pos.z; player.vy = 0; player.grounded = true;
  parkourRun.fallLock = 1.0; cam.tx = player.x; cam.tz = player.z;
  if (message) toast(message);
}
function completeParkourRun() {
  const elapsed = Math.max(1, Math.floor(performance.now() - parkourRun.startedAt));
  const isRecord = !S.parkourBestMs || elapsed < S.parkourBestMs;
  const timeBonus = Math.max(0, Math.round((180000 - elapsed) / 15000)) * 450;
  const reward = 18000 + timeBonus;
  const points = Math.max(50, Math.round(600 - elapsed / 1000));
  S.parkourWins = (S.parkourWins || 0) + 1;
  if (isRecord) S.parkourBestMs = elapsed;
  S.seasonPoints = (S.seasonPoints || 0) + points;
  S.parkourCheckpoint = 0;
  parkourRun.active = false; parkourRun.checkpoint = 0;
  if ($('runControls')) $('runControls').hidden = true;
  setTimeout(() => { if (!parkourRun.active) { player.y = 0; player.vy = 0; player.grounded = true; spawnPlayer(); } }, 1200);
  addCash(reward); mark(); save(); pushScore(true); updateObbyStats();
  toast('🏆 SKY RUN TERMINÉ ! +' + D.fmt(reward) + ' $ · +' + points + ' points' + (isRecord ? ' · NOUVEAU RECORD !' : ''));
  sfx.fanfare();
  if (tab === 'obby') loadObbyBoard();
}
function updateParkour(dt, time, previousY, previousX, previousZ) {
  if (!obby) return;
  obby.update(dt, time, player);
  // Quitter le bord d'une plateforme fait tomber le joueur, même sans saut.
  if (player.grounded && player.y > 0.02) {
    const support = obby.platforms.some((p) =>
      Math.abs(player.x - p.group.position.x) < p.w * 0.5 - 0.22 &&
      Math.abs(player.z - p.group.position.z) < p.d * 0.5 - 0.22 &&
      Math.abs(player.y - p.topY) < 0.16
    );
    if (!support) {
      player.grounded = false;
      player.vy = 0;
    }
  }
  if (!parkourRun.active) return;

  parkourRun.fallLock = Math.max(0, parkourRun.fallLock - dt);

  // Les cristaux sont des bonus optionnels, distincts de la récompense d'arrivée.
  const shardCash = obby.collect(player.x, player.y, player.z);
  if (shardCash > 0) {
    addCash(shardCash);
    mark();
    toast('💎 Cristal du ciel : +$' + D.fmt(shardCash));
  }

  const landed = obby.landing(player.x, player.z, previousY, player.y, player.vy, previousX, previousZ);
  if (landed) {
    player.y = landed.topY;
    player.vy = 0;
    player.grounded = true;
    if (landed.checkpoint && landed.index > parkourRun.checkpoint) {
      parkourRun.checkpoint = landed.index;
      // Le Sky Run compétitif utilise ses checkpoints de manche et ne remplace pas la sauvegarde du parcours solo.
      if (!(miniRun.active && miniRun.mode === 'sky-run')) {
        S.parkourCheckpoint = landed.index;
        mark();
        save();
      }
      toast('💚 CHECKPOINT ' + (landed.index + 1) + ' ' + (miniRun.active ? 'validé pour cette manche' : 'sauvegardé'));
    }
    if (miniRun.active && miniRun.mode === 'sky-run' && miniGameState) {
      if (landed.index > 0) {
        miniRun.progress = landed.index;
        lobby.miniAction({ id: miniGameState.id, kind: 'step', step: landed.index });
      }
      if (landed.finish) {
        parkourRun.active = false;
        $('runControls').hidden = true;
        toast('🏁 Arrivée franchie ! Le serveur valide ton résultat…');
      }
    } else if (landed.finish) completeParkourRun();
    return;
  }

  if (parkourRun.fallLock <= 0 && obby.hazardHit(player.x, player.y, player.z)) {
    respawnParkour('💥 Barre rotative ! Retour au dernier checkpoint.');
    return;
  }
  if (player.y <= 0.02 && previousY > 0.02 && !player.grounded) {
    respawnParkour('↩️ Raté ! Tu repars du checkpoint.');
  }
}
$('obbyTeleport').addEventListener('click', () => { beginParkourRun(); setDrawer(false); });

function updateLiveMiniGame(dt) {
  if (!miniArena) return;
  miniArena.update(dt, Date.now() / 1000, miniGameState?.phase || 'green');
  if (!miniRun.active || !miniGameState || miniRun.disqualified || Date.now() < miniGameState.startsAt) return;
  const now = Date.now(), id = miniGameState.id;
  const send = (kind, extra = {}) => lobby.miniAction({ id, kind, ...extra });

  if (miniRun.mode === 'crystal-rush') {
    const item = miniArena.collectCrystal(player.x, player.z);
    if (item >= 0) send('crystal', { item });
    return;
  }
  if (miniRun.mode === 'checkpoint-race') {
    const step = miniArena.touchCheckpoint(player.x, player.z, miniRun.nextCheckpoint);
    if (step >= 0) {
      miniRun.nextCheckpoint = step + 1;
      send('checkpoint', { step });
      renderMiniGame();
    }
    return;
  }
  if (miniRun.mode === 'delivery-dash') {
    if (!miniRun.carrying) {
      const parcel = miniArena.collectParcel(player.x, player.z);
      if (parcel >= 0) {
        miniRun.carrying = true; miniRun.lastActionAt = now;
        send('pickup', { parcel });
        renderMiniGame();
      }
    } else if (now - miniRun.lastActionAt > 900 && miniArena.atDepot(player.x, player.z)) {
      miniRun.lastActionAt = now;
      send('deliver');
      renderMiniGame();
    }
    return;
  }
  if (miniRun.mode === 'red-light' && miniArena.atRedFinish(player.x, player.z) && now - miniRun.lastActionAt > 1000) {
    miniRun.lastActionAt = now;
    send('finish');
    return;
  }
  if (miniRun.mode === 'meteor-dodge') {
    if (miniArena.meteorHit(player.x, player.z) && now - miniRun.lastActionAt > 900) {
      miniRun.lastActionAt = now; miniRun.disqualified = true;
      send('hit'); toast('☄️ Météore ! Tu es éliminé de cette manche.');
      renderMiniGame();
      return;
    }
    if (Math.hypot(player.x, player.z - 47) < 2.8 && now - miniGameState.startsAt >= 20000 && now - miniRun.lastActionAt > 1000) {
      miniRun.lastActionAt = now;
      send('finish');
    }
  }
}

/* ============ boucle ============ */

/* ============ boucle ============ */
let hudT = 0, refT = 0, ctxT = 0, posT = 0, plotT = 0, lastPosSent = '';
let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsLow = 0, warm = 0;
const frustum = new THREE.Frustum(), projM = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 26);
function frame(now) {
  const rawDt = (now - last) / 1000, dt = Math.min(rawDt, 0.05); last = now; const t = now / 1000; clock.t.value = t;

  // Déplacement, saut et parkour : le personnage reste un Flocko 3D.
  const previousY = player.y, previousX = player.x, previousZ = player.z;
  const miniLocked = miniRun.active && miniGameState && Date.now() < miniGameState.startsAt;
  if (miniLocked) jumpBuffer = 0;
  if (!miniLocked && jumpBuffer > 0 && player.grounded) {
    player.vy = 11.2; player.grounded = false; jumpBuffer = 0;
  } else jumpBuffer = Math.max(0, jumpBuffer - dt);
  if (!player.grounded) {
    player.vy -= 22 * dt;
    player.y += player.vy * dt;
  }
  const [fx, rx] = miniLocked ? [0, 0] : inputVec(), run = down('shift') ? 1 : 0, mv = Math.hypot(fx, rx);
  const fwdX = -Math.sin(cam.yaw), fwdZ = -Math.cos(cam.yaw), rgtX = -fwdZ, rgtZ = fwdX;
  if (mv > 0.05) {
    const sp = parkourRun.active ? ((run || touchUI) ? 12 : 10.4) : miniRun.active ? ((run || touchUI) ? 10.5 : 8.2) : (run ? 9.5 : 5.4);
    const vx = (fwdX * fx + rgtX * rx), vz = (fwdZ * fx + rgtZ * rx);
    player.x += vx * sp * dt; player.z += vz * sp * dt; const th = Math.atan2(vx, vz);
    let d = th - player.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; player.heading += d * Math.min(1, dt * 14);
  }
  collide(0.45);
  updateParkour(dt, t, previousY, previousX, previousZ);
  if (!parkourRun.active && player.y <= 0) { player.y = 0; player.vy = 0; player.grounded = true; }
  player.mv = mv > 0.05 ? (run ? 2 : 1) : 0;
  player.g.position.set(player.x, player.y, player.z); player.g.rotation.y = player.heading;
  player.soldier.update(dt, player.mv);
  updateLiveMiniGame(dt);
  if (player.emoT > 0) { player.emoT -= dt; if (player.emoT <= 0 && player.emo) { player.g.remove(player.emo); player.emo = null; } }
  if (pet.obj) {
    const bx = player.x - Math.sin(player.heading) * 1.7 + Math.cos(player.heading) * 0.9, bz = player.z - Math.cos(player.heading) * 1.7 - Math.sin(player.heading) * 0.9;
    const dx = bx - pet.x, dz = bz - pet.z, d = Math.hypot(dx, dz), mvp = d > 0.5 ? 1 : 0;
    if (d > 0.05) { const sp = Math.min(d, (4 + d * 2) * dt); pet.x += (dx / d) * sp; pet.z += (dz / d) * sp; }
    if (mvp) pet.obj.group.rotation.y = Math.atan2(dx, dz);
    pet.obj.group.position.set(pet.x, player.y, pet.z); pet.obj.update(dt, t, { move: mvp, eat: 0, excited: 0.6 });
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

  // ta base : lignes et distributeurs de packs
  for (const L of localStations) stationUpdate(L, dt, t);
  for (const mc of machines) { mc.v.gift.rotation.y += dt * 1.3; mc.v.gift.position.y = 2.2 + Math.sin(t * 2 + mc.i) * 0.08; }
  regV.coin.rotation.z += dt * 2; rebV.trophy.rotation.y += dt * 1.5;

  if (bonusCrate) {
    bonusCrate.life -= dt; bonusCrate.g.rotation.y += dt*1.1; bonusCrate.g.position.y = Math.sin(t*3)*0.12;
    const target = new THREE.Vector3(); base.localToWorld(target.copy(bonusCrate.g.position));
    if (Math.hypot(target.x-player.x,target.z-player.z) < 1.55) {
      const reward = Math.max(250,Math.round(D.incomePerSec(S)*28));
      addCash(reward); S.stats.golden++; base.remove(bonusCrate.g); bonusCrate=null;
      sfx.fanfare(); popAt(wpos(0,2,0),'🎁 +$'+D.fmt(reward),'big'); mark();
    } else if (bonusCrate.life <= 0) { base.remove(bonusCrate.g); bonusCrate=null; }
  } else { bonusT -= dt; if (bonusT <= 0) { spawnBonusCrate(); bonusT = rnd(80,125); } }



  // le monde : place centrale, bases et joueurs des autres
  hubObj.update(dt, t, player.x, player.z);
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
  camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist, 1.3 + player.y + sp2 * cam.dist, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
  camera.lookAt(cam.tx, 1.3 + player.y, cam.tz);
  sun.position.set(cam.tx + 10, 22, cam.tz + 14); sun.target.position.set(cam.tx, 0, cam.tz);

  // interface
  hudT += dt; refT += dt; ctxT += dt;
  miniGameUiTimer += dt;
  if (miniGameUiTimer > 0.75) { miniGameUiTimer = 0; if (tab === 'minigames' || miniGameState) renderMiniGame(); }
  if (hudT > 0.15) { hudT = 0; updateHud(); regPad.refresh(); }
  if (refT > 0.4) { refT = 0; for (const L of localStations) L.pad.refresh(); for (const mc of machines) mc.pad.refresh(); rebPad.refresh(); refreshShop(); updateGift(); if (!$('drawer').hidden && tab === 'room') renderRoom(); }
  if (ctxT > 0.12) {
    ctxT = 0; const L = nearestStation(), c = $('ctx'), parts = [];
    if (L && Date.now() >= S.boostReadyAt) parts.push((touchUI ? '' : 'E · ') + 'Surcadence ×2 ⚡');
    if (L && L.petCd <= 0) parts.push((touchUI ? '' : 'F · ') + 'Câliner le Flocko 💖');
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
  const withTimeout = (promise, ms, label) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label + ' : délai dépassé')), ms);
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
  try {
    A = await withTimeout(loadAssets(), 15000, 'Chargement du modèle Flocko');
  } catch (e) {
    $('loading').querySelector('p').textContent = 'Chargement 3D impossible : ' + (e?.message || 'modèle Flocko indisponible') + '. Recharge la page.';
    console.error(e); return;
  }
  try {
    SD = await withTimeout(loadSoldier(), 7000, 'Chargement de ton personnage');
  } catch (e) {
    SD = null;
    console.warn('Avatar historique indisponible : utilisation du Flocko de secours.', e);
  }
  try {
  applyQuality(Q.pref === 'low' ? 'low' : 'high'); resize();
  try { portrait = makePortrait(renderer, A); } catch (e) { console.warn('portrait', e); portrait = A.collage; }
  // Les effets de fabrication sont désormais portés par les lignes 3D et les caisses bonus.
  hubObj = buildHub(scene, A, portrait, { shadow: Q.level !== 'low' });
  obby = createObby(scene);
  miniArena = createMiniGames(scene);
  applyXf(); plotShell(base, portrait);
  buildStations(); buildRegister(); buildPacks(); buildRebirth();
  { const l = makeLabel(8, 2.6); l.position.set(0, 6.4, -PZ - 0.6); base.add(l); setLabel(l, '🏭 FLOCKO FACTORY', 'Ton atelier', '#ffd54a'); }
  // Les portraits 3D seront calculés progressivement après l'ouverture du jeu.
  shots = [];
  ensureQuests(); buildPlayer(); spawnPlayer(); refreshAll(); renderUpgrades(); renderQuests(); renderRoom(); renderPacks(); renderColl(); updateGift(); qualBtnText(); $('muteBtn').textContent = S.mute ? '🔇' : '🔊';
  const away = Math.min(7200, (Date.now() - S.lastSeen) / 1000);
  if (away > 90) { const g = Math.floor(D.incomePerSec(S) * away * 0.5); if (g > 0) { if (S.up.magnet) addCash(g); else addRegister(g); toast(`💤 Pendant ton absence : +$${D.fmt(g)}${S.up.magnet ? '' : ' dans la caisse'}`); } }
  for (const L of localStations) L.timer = rnd(0, 3);
  // Connexion : compte cloud si disponible, sinon création/connexion ou mode invité.
  if (!accessKey) showGate();
  else {
    const restored = await restoreAccount();
    if (restored) {
      buildPlayer(); refreshAll(); renderUpgrades(); renderQuests(); renderColl(); renderPacks();
      showNameModal();
      const invited = (new URLSearchParams(location.search).get('salon') || '').toUpperCase();
      if (S.name && /^[A-Z0-9]{4,6}$/.test(invited)) start('code', invited);
      else pushScore(true);
    } else openAccountModal(true);
  }
  $('loading').classList.add('done'); setTimeout(() => $('loading').remove(), 600);
  last = performance.now(); requestAnimationFrame(frame); startCollectionShots();
  if (location.search.includes('debug')) window.__t = { get S() { return S; }, D, player, cam, remotes, room, get lignes() { return localStations; }, pads, give(n) { addCash(n); refreshAll(); }, tp(x, z) { player.x = x; player.z = z; }, interact, openTab, setDrawer, buyUpgrade, buyPack, refreshAll, doRebirth, scene, camera, spawnBonusCrate, XF: () => XF, start, lobby, emote, Q, applyQuality };
  } catch (e) {
    console.error('Erreur pendant le démarrage de Flocko Factory :', e);
    const loadingText = $('loading')?.querySelector('p');
    if (loadingText) loadingText.textContent = 'Erreur au démarrage : ' + (e?.message || 'erreur inconnue') + '. Recharge la page.';
    $('loading')?.classList.add('failed');
  }
}());
