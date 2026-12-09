import * as THREE from 'three';
import { io } from '/socket.io/socket.io.esm.min.js';
import { buildWorld, makeZone } from './world3d.js';
import { ZONES } from './map.js';
import { World, Player, PLAYER } from './physics.js';
import { MODES, WEAPONS, PRIMARIES, GLOVES, PUNCH, F } from './rules.js';
import { loadAssets } from './assets.js';
import { Soldier, Bean, TEAM_COLORS } from './avatars.js';
import { ViewModel } from './viewmodel.js';
import { unlockAudio, sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const mq = (q) => window.matchMedia(q).matches;
const TOUCH = mq('(pointer: coarse)') || ((navigator.maxTouchPoints || 0) > 0 && !mq('(any-pointer: fine)'));
document.body.classList.toggle('is-touch', TOUCH);
const TEAM_NAME = ['Bleus', 'Orange'];

// ---------- Rendu ----------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !TOUCH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, TOUCH ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
const BASE_FOV = 75;
const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.08, 600);
camera.rotation.order = 'YXZ';
// l'arme en main est dessinée à part, par-dessus le décor
const vmScene = new THREE.Scene();
vmScene.add(new THREE.HemisphereLight(0xdde4ea, 0x4a4540, 1.6));
const vmSun = new THREE.DirectionalLight(0xffffff, 1.2);
vmSun.position.set(1, 2, 1);
vmScene.add(vmSun);
const vmCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
const viewModel = new ViewModel(vmScene);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = vmCam.aspect = w / h;
  camera.updateProjectionMatrix();
  vmCam.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// Décor de fond de l'écran d'accueil : la carte vue du ciel, en rotation lente
const worlds = {};
function getWorld(mode) {
  if (!worlds[mode]) {
    const w = buildWorld(mode, { touch: TOUCH });
    w.physics = new World(w.map.boxes);
    worlds[mode] = w;
  }
  return worlds[mode];
}

// ---------- État ----------
let lobbyMode = localStorage.getItem('ops-mode') === 'melee' ? 'melee' : 'conquest';
let M = null; // partie de Mêlée (solo, tout se passe dans le navigateur)
let socket = null;
let G = null; // partie en cours
let playing = false;

function connect() {
  if (socket) return socket;
  socket = io('/ops', { transports: ['websocket', 'polling'] });
  socket.on('welcome', onWelcome);
  socket.on('opsError', (m) => lobbyError(m));
  socket.on('connect_error', () => lobbyError('Connexion au serveur impossible. Réessaie dans un instant.'));
  socket.on('disconnect', () => { if (G) { toCenter('Connexion perdue…', 'Reconnexion en cours'); } });
  socket.on('connect', () => { if (G && G.code) socket.emit('join', { code: G.code, name: myName(), weapon: G.primary }); });
  socket.on('spawn', (d) => G && onSpawn(d));
  socket.on('roster', (r) => G && syncRoster(r));
  socket.on('snap', (s) => G && onSnap(s));
  socket.on('hud', (h) => G && onHud(h));
  socket.on('fx', (d) => G && onFx(d));
  socket.on('hurt', (d) => G && onHurt(d));
  socket.on('hitmark', (d) => G && onHitmark(d));
  socket.on('dead', (d) => G && onDead(d));
  socket.on('feed', (d) => G && onFeed(d));
  socket.on('zone', (d) => G && onZone(d));
  socket.on('end', (d) => G && onEnd(d));
  socket.on('start', (h) => G && onStart(h));
  socket.on('knock', (d) => G && onKnock(d));
  socket.on('bonk', (d) => G && onBonk(d));
  socket.on('swing', (d) => G && onSwing(d));
  socket.on('glove', (d) => G && onGlove(d));
  return socket;
}

// ---------- Accueil ----------
const nameInput = $('name');
nameInput.value = localStorage.getItem('ops-name') || '';
const myName = () => (nameInput.value.trim() || 'Joueur').slice(0, 16);
for (const sel of [$('weapon'), $('weapon2')]) {
  sel.innerHTML = PRIMARIES.map((id) => `<option value="${id}">${WEAPONS[id].name}</option>`).join('');
  sel.value = localStorage.getItem('ops-weapon') || 'm4';
  sel.addEventListener('change', () => {
    localStorage.setItem('ops-weapon', sel.value);
    $('weapon').value = $('weapon2').value = sel.value;
    if (G && socket) { G.primary = sel.value; socket.emit('loadout', { weapon: sel.value }); }
  });
}
function setLobbyMode(m) {
  lobbyMode = m;
  localStorage.setItem('ops-mode', m);
  for (const b of document.querySelectorAll('.mode-card')) {
    const on = b.dataset.mode === m;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-checked', String(on));
  }
  document.body.classList.toggle('lobby-brawl', m === 'brawl');
  document.body.classList.toggle('lobby-melee', m === 'melee');
  if (!$('quick').disabled) $('quick').textContent = m === 'melee' ? 'Jouer (solo)' : 'Partie rapide';
  backdrop = getWorld(m);
}
for (const b of document.querySelectorAll('.mode-card')) b.addEventListener('click', () => setLobbyMode(b.dataset.mode));
let backdrop = null;

function lobbyError(m) {
  const el = $('lobbyMsg');
  el.textContent = m;
  el.hidden = false;
  setLobbyBusy(false);
}
function setLobbyBusy(busy) {
  for (const id of ['quick', 'create', 'join']) $(id).disabled = busy;
  $('quick').textContent = busy ? (lobbyMode === 'melee' ? 'Chargement…' : 'Connexion…') : lobbyMode === 'melee' ? 'Jouer (solo)' : 'Partie rapide';
}

async function enter(kind) {
  unlockAudio();
  $('lobbyMsg').hidden = true;
  localStorage.setItem('ops-name', nameInput.value.trim());
  setLobbyBusy(true);
  if (lobbyMode === 'melee') { if (TOUCH) return lobbyError('Le mode Mêlée se joue à la souris : lance-le sur un ordinateur.'); return kind === 'quick' ? startMelee({ cfg: meleeCfg() }) : meleeOnline(kind); }
  if (lobbyMode === 'conquest') {
    try { await loadAssets(); } catch (e) { return lobbyError('Les modèles 3D n\'ont pas pu se charger. Recharge la page.'); }
  }
  const s = connect();
  const payload = { mode: lobbyMode, name: myName(), weapon: $('weapon').value };
  if (kind === 'join') {
    const code = $('code').value.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(code)) return lobbyError('Le code fait 5 caractères.');
    s.emit('join', { ...payload, code });
  } else s.emit(kind, payload);
}
$('quick').addEventListener('click', () => enter('quick'));
$('create').addEventListener('click', () => enter('create'));
$('join').addEventListener('click', () => enter('join'));
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') enter('join'); });

// ---------- Mêlée : mode solo à la première personne (modules dans ./melee/) ----------
// en ligne entre potes : l'hôte crée un salon (code à 5 caractères), les autres le rejoignent ; bots en option
function meleeCfg() { return { bots: $('mbots').checked ? +$('mbotn').value : 0, dur: +$('mdur').value || 300, max: +$('mmax').value || 8 }; }
for (const id of ['mbots', 'mbotn', 'mdur', 'mmax']) { const el = $(id), k = 'melee-' + id; try { const v = localStorage.getItem(k); if (v != null) { if (el.type === 'checkbox') el.checked = v === '1'; else el.value = v; } } catch { /* stockage indisponible */ } el.addEventListener('change', () => { try { localStorage.setItem(k, el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value); } catch { /* */ } document.body.classList.toggle('mbots-on', $('mbots').checked); }); }
document.body.classList.toggle('mbots-on', $('mbots').checked);
function meleeOnline(kind) {
  const code = $('code').value.trim().toUpperCase();
  if (kind === 'join' && !/^[A-Z0-9]{5}$/.test(code)) return lobbyError('Le code fait 5 caractères.');
  const s = io('/melee', { transports: ['websocket', 'polling'] });
  let started = false;
  const fail = (m) => { if (started) return; started = true; s.close(); lobbyError(m); };
  s.on('connect_error', () => fail('Connexion au serveur impossible. Réessaie dans un instant.'));
  s.on('merr', (m) => fail(m));
  s.on('mroom', (d) => { if (started) return; started = true; startMelee({ cfg: d.cfg, net: { sock: s, ...d } }); });
  if (kind === 'join') s.emit('mjoin', { code, name: myName() }); else s.emit('mcreate', { name: myName(), cfg: meleeCfg() });
}
async function startMelee(opts = {}) {
  try {
    const { MeleeGame } = await import('./melee/game.js');
    M = new MeleeGame({ renderer, camera, canvas, touch: TOUCH, name: myName(), net: opts.net, cfg: opts.cfg || meleeCfg(), onQuit: () => { M = null; document.body.classList.add('in-lobby'); $('lobby').hidden = false; setLobbyBusy(false); camera.near = 0.08; camera.updateProjectionMatrix(); } });
    document.body.classList.remove('in-lobby'); $('lobby').hidden = true; setLobbyBusy(false);
    window.__melee = M;
  } catch (e) { console.error(e); if (opts.net) opts.net.sock.close(); lobbyError('Le mode Mêlée n\'a pas pu démarrer : ' + (e && e.message ? e.message : e)); }
}

// ---------- Démarrage d'une partie ----------
function onWelcome(w) {
  if (G && G.code === w.code) { G.me = w.you; G.team = w.team; syncRoster(w.roster); return; } // reconnexion
  if (G) leaveGame(false);
  const mode = w.mode;
  const W = getWorld(mode);
  const cfg = MODES[mode];
  const player = new Player(W.physics, 0, -100, 0);
  player.fallY = mode === 'brawl' ? -25 : -20;
  G = {
    mode, cfg, code: w.code, isPublic: w.isPublic, me: w.you, team: w.team, primary: w.primary,
    W, scene: W.scene, player, alive: false, hp: 100, yaw: 0, pitch: 0, eye: PLAYER.height - 0.12,
    remotes: new Map(), roster: new Map(), hud: w.hud, zi: w.hud.zone ? w.hud.zone.i : 0,
    weapon: w.primary, ammo: {}, reloading: -1, reloadFor: null, lastShot: 0, ads: false, fireHeld: false, semiReady: true,
    lastPunch: 0, sendT: 0, board: [], score: 0, tier: 0, shake: 0, lookDelta: { x: 0, y: 0 },
    tracers: [], camDist: 4.2,
  };
  player.onFall = () => {
    if (!G.alive) return;
    G.alive = false;
    socket.emit('fell');
    sfx('fall');
  };
  document.body.classList.remove('in-lobby');
  document.body.classList.toggle('mode-brawl', mode === 'brawl');
  document.body.classList.toggle('mode-conquest', mode === 'conquest');
  $('lobby').hidden = true;
  $('hud').hidden = false;
  $('roomCode').textContent = w.code;
  $('roomKind').textContent = w.isPublic ? '(public)' : '(privé, partage le code)';
  $('pauseMode').textContent = cfg.name;
  setLobbyBusy(false);
  if (mode === 'conquest') {
    G.zone = makeZone(cfg.zoneRadius);
    G.scene.add(G.zone);
    placeZone();
    viewModel.root.visible = true;
  } else {
    viewModel.root.visible = false;
    G.myBean = new Bean(G.scene, { id: w.you, name: myName(), tier: 0 }, true);
  }
  syncRoster(w.roster);
  onHud(w.hud);
  renderBl();
  showPause(TOUCH ? null : 'Cliquer pour jouer');
  if (TOUCH) setPlaying(true);
}

function leaveGame(toLobby = true) {
  if (!G) return;
  if (socket) socket.emit('leave');
  for (const r of G.remotes.values()) r.avatar.dispose();
  if (G.zone) G.scene.remove(G.zone);
  if (G.myBean) G.myBean.dispose();
  for (const t of G.tracers) G.scene.remove(t.mesh);
  G = null;
  setPlaying(false);
  if (document.pointerLockElement) document.exitPointerLock();
  $('hud').hidden = true;
  $('pause').hidden = true;
  $('results').hidden = true;
  if (toLobby) {
    document.body.classList.add('in-lobby');
    document.body.classList.remove('mode-brawl', 'mode-conquest');
    $('lobby').hidden = false;
  }
}

function onSpawn(d) {
  G.player.teleport(d.x, d.y, d.z);
  G.player.stun = G.player.ko = 0;
  G.yaw = d.yaw; G.pitch = 0;
  G.alive = true;
  G.hp = d.hp;
  G.primary = d.primary || G.primary;
  if (G.mode === 'conquest') {
    G.ammo = { [G.primary]: WEAPONS[G.primary].mag, pistol: WEAPONS.pistol.mag };
    G.weapon = G.primary;
    G.reloading = -1;
    viewModel.set(G.weapon);
  }
  toCenter('');
  renderBl(); renderBr();
}

// ---------- Joueurs distants ----------
function syncRoster(list) {
  const ids = new Set();
  for (const info of list) {
    ids.add(info.id);
    G.roster.set(info.id, info);
    if (info.id === G.me) {
      if (info.team !== undefined) G.team = info.team;
      if (G.myBean && info.tier !== G.tier) { G.tier = info.tier; G.myBean.setTier(info.tier); renderBr(); }
      continue;
    }
    let r = G.remotes.get(info.id);
    if (!r) {
      const avatar = G.mode === 'conquest' ? new Soldier(G.scene, info, info.team === G.team) : new Bean(G.scene, info);
      r = { info, avatar, buf: [], s: null, speed: 0 };
      G.remotes.set(info.id, r);
    } else if (r.avatar.setTier && r.info.tier !== info.tier) r.avatar.setTier(info.tier);
    r.info = info;
  }
  for (const [id, r] of G.remotes) if (!ids.has(id)) { r.avatar.dispose(); G.remotes.delete(id); }
}

function onSnap(list) {
  const t = performance.now();
  for (const e of list) {
    const r = G.remotes.get(e[0]);
    if (!r) continue;
    r.buf.push({ t, x: e[1] / 100, y: e[2] / 100, z: e[3] / 100, yaw: e[4] / 1000, pitch: e[5] / 1000, f: e[6], w: e[7] });
    if (r.buf.length > 12) r.buf.shift();
  }
}

const INTERP = 110;
function sampleRemote(r, now) {
  const b = r.buf;
  if (!b.length) return null;
  const t = now - INTERP;
  let a = b[0], c = b[b.length - 1];
  for (let i = 0; i < b.length - 1; i++) if (b[i].t <= t && b[i + 1].t >= t) { a = b[i]; c = b[i + 1]; break; }
  if (t >= c.t) a = c;
  const k = c.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (c.t - a.t))) : 1;
  // téléportation (réapparition) : pas d'interpolation
  const jump = Math.hypot(c.x - a.x, c.z - a.z) > 6;
  const L = (p, q) => (jump ? q : p + (q - p) * k);
  const dyaw = Math.atan2(Math.sin(c.yaw - a.yaw), Math.cos(c.yaw - a.yaw));
  return { x: L(a.x, c.x), y: L(a.y, c.y), z: L(a.z, c.z), yaw: a.yaw + dyaw * k, pitch: L(a.pitch, c.pitch), f: c.f, w: c.w };
}

// ---------- Entrées ----------
const keys = new Set();
const touch = { fwd: 0, right: 0, sprint: false, jump: false, crouch: false, fire: false };
function locked() { return document.pointerLockElement === canvas; }

function setPlaying(v) {
  playing = v;
  $('touch').hidden = !(v && TOUCH && G);
  if (v) $('pause').hidden = true;
  if (!v) { keys.clear(); resetTouch(); if (G) { G.fireHeld = false; G.ads = false; } }
}
function showPause(btnText) {
  setPlaying(false);
  $('pause').hidden = false;
  $('pauseTitle').textContent = 'Pause';
  $('resume').textContent = btnText || 'Reprendre';
  $('pauseMsg').hidden = true;
}
function resume() {
  unlockAudio();
  if (TOUCH) return setPlaying(true);
  const refused = () => { $('pauseMsg').textContent = 'Le navigateur a refusé de capturer la souris. Attends une seconde puis clique à nouveau.'; $('pauseMsg').hidden = false; };
  try {
    const r = canvas.requestPointerLock();
    if (r && typeof r.catch === 'function') r.catch(refused);
  } catch (_) { refused(); }
}
$('resume').addEventListener('click', resume);
$('quit').addEventListener('click', () => leaveGame(true));
document.addEventListener('pointerlockchange', () => {
  if (TOUCH || !G) return;
  if (locked()) setPlaying(true);
  else if (playing) showPause();
});
document.addEventListener('pointerlockerror', () => { if (!TOUCH && G) { $('pauseMsg').textContent = 'Le navigateur a refusé de capturer la souris. Attends une seconde puis clique à nouveau.'; $('pauseMsg').hidden = false; } });

function look(dx, dy, sens) {
  if (!G) return;
  const z = G.mode === 'conquest' ? 1 + (WEAPONS[G.weapon].zoom - 1) * viewModel.adsAmount : 1;
  G.yaw -= (dx * sens) / z;
  G.pitch = Math.max(-1.5, Math.min(1.5, G.pitch - (dy * sens) / z));
  G.lookDelta.x += dx; G.lookDelta.y += dy;
}
document.addEventListener('mousemove', (e) => { if (locked() && playing) look(e.movementX, e.movementY, 0.0022); });
canvas.addEventListener('mousedown', (e) => {
  if (!G || !playing) return;
  if (e.button === 0) { G.fireHeld = true; if (G.mode === 'brawl') punch(); }
  if (e.button === 2) G.ads = true;
});
window.addEventListener('mouseup', (e) => {
  if (!G) return;
  if (e.button === 0) { G.fireHeld = false; G.semiReady = true; }
  if (e.button === 2) G.ads = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('wheel', () => { if (G && playing && G.mode === 'conquest') swapWeapon(); });

window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab' && G) { e.preventDefault(); $('board').hidden = false; renderBoard(); }
  if (!playing || !G) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (G.mode === 'conquest') {
    if (e.code === 'KeyR') startReload();
    if (e.code === 'Digit1') setWeapon(G.primary);
    if (e.code === 'Digit2') setWeapon('pistol');
  } else if (e.code === 'KeyF' || e.code === 'KeyE') punch();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Tab') $('board').hidden = true;
});
window.addEventListener('blur', () => keys.clear());

// ---------- Commandes tactiles ----------
const touchLayer = $('touch'), stick = $('stick'), knob = $('knob');
const STICK_R = 55;
let moveId = null, lookId = null, stickX = 0, stickY = 0, lookX = 0, lookY = 0;
function resetTouch() {
  moveId = lookId = null;
  Object.assign(touch, { fwd: 0, right: 0, sprint: false, jump: false, fire: false });
  stick.hidden = true;
  for (const b of touchLayer.querySelectorAll('.tbtn[data-act="fire"],.tbtn[data-act="jump"],.tbtn[data-act="punch"]')) b.classList.remove('on');
}
touchLayer.addEventListener('touchstart', (e) => {
  for (const t of e.changedTouches) {
    if (t.target.closest('.tbtn')) continue;
    if (t.clientX < window.innerWidth * 0.42 && moveId === null) {
      moveId = t.identifier; stickX = t.clientX; stickY = t.clientY;
      stick.style.left = stickX + 'px'; stick.style.top = stickY + 'px';
      knob.style.transform = 'translate(-50%, -50%)';
      stick.hidden = false;
    } else if (lookId === null) { lookId = t.identifier; lookX = t.clientX; lookY = t.clientY; }
  }
  e.preventDefault();
}, { passive: false });
touchLayer.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === moveId) {
      let dx = t.clientX - stickX, dy = t.clientY - stickY;
      const d = Math.hypot(dx, dy);
      if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      touch.right = dx / STICK_R; touch.fwd = -dy / STICK_R;
      touch.sprint = d > STICK_R * 1.15 && touch.fwd > 0.5;
    } else if (t.identifier === lookId) {
      look(t.clientX - lookX, t.clientY - lookY, 0.006);
      lookX = t.clientX; lookY = t.clientY;
    }
  }
  e.preventDefault();
}, { passive: false });
function endTouches(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === moveId) { moveId = null; touch.fwd = touch.right = 0; touch.sprint = false; stick.hidden = true; }
    if (t.identifier === lookId) lookId = null;
  }
}
touchLayer.addEventListener('touchend', endTouches);
touchLayer.addEventListener('touchcancel', endTouches);
for (const btn of touchLayer.querySelectorAll('.tbtn')) {
  const act = btn.dataset.act;
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (!G) return;
    const t = e.changedTouches[0];
    if (act === 'fire') { touch.fire = true; G.fireHeld = true; btn.classList.add('on'); if (lookId === null) { lookId = t.identifier; lookX = t.clientX; lookY = t.clientY; } return; }
    e.stopPropagation();
    if (act === 'jump') { touch.jump = true; btn.classList.add('on'); }
    if (act === 'crouch') { touch.crouch = !touch.crouch; btn.classList.toggle('on', touch.crouch); }
    if (act === 'ads') { G.ads = !G.ads; btn.classList.toggle('on', G.ads); }
    if (act === 'reload') startReload();
    if (act === 'swap') swapWeapon();
    if (act === 'punch') { punch(); btn.classList.add('on'); }
    if (act === 'pause') showPause('Reprendre');
    if (act === 'board') { const b = $('board'); b.hidden = !b.hidden; renderBoard(); }
  }, { passive: false });
  const up = (e) => {
    e.preventDefault();
    if (act === 'fire') { touch.fire = false; if (G) { G.fireHeld = false; G.semiReady = true; } }
    if (act === 'jump') touch.jump = false;
    if (act === 'fire' || act === 'jump' || act === 'punch') btn.classList.remove('on');
  };
  btn.addEventListener('touchend', up);
  btn.addEventListener('touchcancel', up);
}

// ---------- Armes (Conquête) ----------
function setWeapon(id) {
  if (!G.alive || G.weapon === id) return;
  G.weapon = id;
  G.reloading = -1;
  viewModel.set(id);
  renderBr();
}
function swapWeapon() { setWeapon(G.weapon === 'pistol' ? G.primary : 'pistol'); }
function startReload() {
  const w = WEAPONS[G.weapon];
  if (!G.alive || G.reloading >= 0 || G.ammo[G.weapon] >= w.mag) return;
  G.reloading = 0;
  G.reloadFor = G.weapon;
  sfx('reload');
}

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _tmp = new THREE.Vector3();
// Intersection rayon / joueur : tête (sphère) puis corps (cylindre vertical). Renvoie { t, part } ou null.
function hitPlayer(o, d, s) {
  const crouch = s.f & F.CROUCH;
  const hy = s.y + (crouch ? 1.05 : 1.62), hr = 0.17;
  let best = null;
  // tête
  const ox = o.x - s.x, oy = o.y - hy, oz = o.z - s.z;
  const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - hr * hr, disc = b * b - c;
  if (disc >= 0) { const t = -b - Math.sqrt(disc); if (t > 0) best = { t, part: 'head' }; }
  // corps
  const r = 0.32, top = s.y + (crouch ? 0.9 : 1.45);
  const A = d.x * d.x + d.z * d.z, B = ox * d.x + oz * d.z, Cc = ox * ox + oz * oz - r * r;
  if (A > 1e-8) {
    const D = B * B - A * Cc;
    if (D >= 0) {
      const t = (-B - Math.sqrt(D)) / A, y = o.y + d.y * t;
      if (t > 0 && y >= s.y && y <= top && (!best || t < best.t)) best = { t, part: 'body' };
    }
  }
  return best;
}

function fire() {
  const w = WEAPONS[G.weapon], id = G.weapon, now = performance.now();
  if (G.reloading >= 0 || now - G.lastShot < 60000 / w.rpm) return;
  if (!w.auto && !G.semiReady) return;
  if (G.ammo[id] <= 0) { G.semiReady = false; sfx('empty'); startReload(); return; }
  G.semiReady = false;
  G.lastShot = now;
  G.ammo[id]--;
  camera.getWorldPosition(_o);
  camera.getWorldDirection(_d);
  const moving = Math.hypot(G.player.v.x, G.player.v.z) / PLAYER.walk;
  const ads = viewModel.adsAmount;
  const spread = (w.hip + (w.ads - w.hip) * ads) * (1 + moving * 0.8) * (G.player.crouching ? 0.7 : 1);
  const hits = [];
  let firstEnd = w.range;
  const right = new THREE.Vector3(Math.cos(G.yaw), 0, -Math.sin(G.yaw));
  const up = new THREE.Vector3().crossVectors(right, _d).normalize();
  for (let k = 0; k < (w.pellets || 1); k++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    const dir = _d.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
    const tw = G.W.physics.raycast([_o.x, _o.y, _o.z], [dir.x, dir.y, dir.z], w.range);
    let best = null;
    for (const [rid, rr] of G.remotes) {
      if (!rr.s || rr.s.f & F.DEAD || rr.info.team === G.team) continue;
      const h = hitPlayer(_o, dir, rr.s);
      if (h && h.t < tw && h.t <= w.range && (!best || h.t < best.t)) best = { ...h, id: rid };
    }
    const end = best ? best.t : Math.min(tw, w.range);
    if (k === 0) firstEnd = end;
    if (best) {
      const p = _o.clone().addScaledVector(dir, best.t);
      hits.push({ id: best.id, part: best.part, p: [p.x, p.y, p.z] });
    } else if (tw < w.range && k < 3) impact(_o.clone().addScaledVector(dir, tw));
  }
  socket.emit('fire', { w: id, o: [_o.x, _o.y, _o.z], d: [_d.x, _d.y, _d.z], e: firstEnd, hits });
  viewModel.fire();
  tracer(muzzleWorld(), _o.clone().addScaledVector(_d, Math.min(firstEnd, 150)), 0xffe2a0);
  sfx(id === 'shotgun' ? 'shotgun' : id === 'sniper' ? 'sniper' : 'shot', { pitch: w.pitch });
  // recul
  G.pitch = Math.min(1.5, G.pitch + w.recoil * (1 - ads * 0.5));
  G.yaw += (Math.random() - 0.5) * w.recoil * 0.6;
  renderBr();
}
function muzzleWorld() {
  // départ du traceur : un peu devant et à droite de l'œil
  camera.getWorldPosition(_tmp);
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  const right = new THREE.Vector3(Math.cos(G.yaw), 0, -Math.sin(G.yaw));
  return _tmp.clone().addScaledVector(fwd, 0.6).addScaledVector(right, 0.12 * (1 - viewModel.adsAmount)).add(new THREE.Vector3(0, -0.1, 0));
}

// Traceurs et impacts
const tracerMat = new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.9 });
function tracer(a, b) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b]);
  const m = new THREE.Line(g, tracerMat.clone());
  G.scene.add(m);
  G.tracers.push({ mesh: m, t: 0.07 });
}
const puffGeo = new THREE.SphereGeometry(0.08, 6, 4);
function impact(p) {
  const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: 0xcfc6b5, transparent: true, opacity: 0.8 }));
  m.position.copy(p);
  G.scene.add(m);
  G.tracers.push({ mesh: m, t: 0.35, grow: true });
}

// ---------- Coups (Baston) ----------
function punch() {
  if (!G || !G.alive || G.mode !== 'brawl') return;
  const now = performance.now();
  if (now - G.lastPunch < PUNCH.cooldown * 1000 || G.player.ko > 0) return;
  G.lastPunch = now;
  G.myBean.swing();
  sfx('swing', { pitch: 0.9 + Math.random() * 0.3 });
  const p = G.player.p;
  const fx = -Math.sin(G.yaw), fz = -Math.cos(G.yaw);
  let best = null, bestD = Infinity;
  for (const [id, r] of G.remotes) {
    if (!r.s || r.s.f & F.DEAD) continue;
    const dx = r.s.x - p.x, dz = r.s.z - p.z, d = Math.hypot(dx, dz);
    if (d > PUNCH.range + 0.3 || Math.abs(r.s.y - p.y) > 1.6) continue;
    const cos = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
    if (cos < 0.45) continue;
    if (d < bestD) { bestD = d; best = id; }
  }
  socket.emit('punch', { id: best || 0 });
}

// ---------- Événements serveur ----------
function onHud(h) {
  G.hud = h;
  G.board = h.board;
  if (h.zone && h.zone.i !== G.zi) { G.zi = h.zone.i; placeZone(); }
  const mine = h.board.find((b) => b[0] === G.me);
  if (mine) G.score = mine[1];
  renderTop();
  if (!$('board').hidden) renderBoard();
  if (G.mode === 'brawl') renderBr();
}
function onFx(d) {
  if (d.id === G.me) return;
  const o = new THREE.Vector3(...d.o), dir = new THREE.Vector3(...d.d);
  tracer(o.clone().addScaledVector(dir, 0.8), o.clone().addScaledVector(dir, Math.min(d.e, 150)));
  const w = WEAPONS[d.w];
  sfx(d.w === 'shotgun' ? 'shotgun' : d.w === 'sniper' ? 'sniper' : 'shot', { dist: o.distanceTo(camera.position), pan: panOf(o.x, o.z), pitch: w ? w.pitch : 1 });
}
function panOf(x, z) {
  const dx = x - camera.position.x, dz = z - camera.position.z;
  const a = Math.atan2(dx, -dz) + G.yaw; // angle relatif à la vue
  return Math.sin(a);
}
function onHurt(d) {
  G.hp = d.hp;
  renderBl();
  sfx('hurt', { pan: panOf(d.from[0], d.from[1]) });
  const ang = Math.atan2(d.from[0] - G.player.p.x, -(d.from[1] - G.player.p.z)) + G.yaw;
  const i = document.createElement('i');
  i.style.transform = `rotate(${ang}rad)`;
  $('dmgdir').appendChild(i);
  setTimeout(() => i.remove(), 1300);
}
let hitT = null;
function onHitmark(d) {
  const el = $('hitmark');
  el.className = 'hitmark on' + (d.kill ? ' kill' : d.head ? ' head' : '');
  clearTimeout(hitT);
  hitT = setTimeout(() => { el.className = 'hitmark'; }, d.kill ? 380 : 160);
  sfx(d.kill ? 'kill' : d.head ? 'head' : 'hit');
}
function onDead(d) {
  G.alive = false;
  if (d.fell) toCenter('Éjecté !', `Retour dans ${d.respawn} s`);
  else toCenter(`Tué par ${d.by}`, `Retour dans ${d.respawn} s`);
}
function onFeed(d) {
  const el = document.createElement('div');
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  if (G.mode === 'conquest') {
    const w = WEAPONS[d.w];
    el.innerHTML = `<span class="${d.kt ? 'tb' : 'ta'}">${esc(d.k)}</span> [${w ? w.name : ''}${d.head ? ' · tête' : ''}] <span class="${d.vt ? 'tb' : 'ta'}">${esc(d.v)}</span>`;
  } else {
    el.innerHTML = `${esc(d.k)} ${d.eject ? 'a éjecté' : 'a mis KO'} ${esc(d.v)} <b>+${d.eject ? 2 : 1}</b>`;
  }
  $('feed').prepend(el);
  while ($('feed').children.length > 6) $('feed').lastChild.remove();
  setTimeout(() => el.remove(), 6500);
}
function onZone(d) {
  G.zi = d.i;
  placeZone();
  sfx('zone');
  flash(`Zone déplacée : ${ZONES[d.i].name}`);
}
function placeZone() {
  const z = ZONES[G.zi];
  if (G.zone && z) G.zone.position.set(z.x, 0, z.z);
}
function onEnd(r) {
  setPlaying(false);
  if (document.pointerLockElement) document.exitPointerLock();
  $('pause').hidden = true;
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const title = $('resTitle');
  title.className = '';
  if (G.mode === 'conquest') {
    title.textContent = r.winner === -1 ? 'Égalité' : r.winner === G.team ? 'Victoire !' : 'Défaite';
    if (r.winner >= 0) title.classList.add(r.winner === 0 ? 'win-a' : 'win-b');
    $('resBody').innerHTML = `<p class="code-line">${TEAM_NAME[0]} <b>${r.teamScore[0]}</b> — <b>${r.teamScore[1]}</b> ${TEAM_NAME[1]}</p>
      <table><tr><th>Joueur</th><th>Points</th><th>Élim.</th><th>Morts</th></tr>${r.players.map((p) => `<tr class="${p.team ? 'tb' : 'ta'}${p.id === G.me ? ' me' : ''}"><td>${esc(p.name)}</td><td>${p.score}</td><td>${p.kills}</td><td>${p.deaths}</td></tr>`).join('')}</table>`;
  } else {
    const top = r.players[0];
    title.textContent = top && top.id === G.me ? 'Tu as gagné !' : top ? `${top.name} gagne !` : 'Fin';
    $('resBody').innerHTML = `<table><tr><th>Joueur</th><th>Poussés</th><th>KO</th><th>Éjections</th></tr>${r.players.map((p) => `<tr class="${p.id === G.me ? 'me' : ''}"><td>${esc(p.name)}</td><td>${p.score}</td><td>${p.kos}</td><td>${p.ejections}</td></tr>`).join('')}</table>`;
  }
  let n = r.next;
  $('resNext').textContent = `Nouvelle partie dans ${n} s`;
  clearInterval(G.endTimer);
  G.endTimer = setInterval(() => { n = Math.max(0, n - 1); $('resNext').textContent = `Nouvelle partie dans ${n} s`; }, 1000);
  $('results').hidden = false;
}
function onStart(h) {
  clearInterval(G.endTimer);
  $('results').hidden = true;
  G.zi = h.zone ? h.zone.i : 0;
  placeZone();
  onHud(h);
  if (G.myBean) { G.tier = 0; G.myBean.setTier(0); }
  if (TOUCH) setPlaying(true);
  else showPause('Cliquer pour jouer');
}
function onKnock(d) {
  G.player.impulse(d.v[0], d.v[1], d.v[2], d.stun, d.ko);
  G.shake = d.ko ? 0.6 : 0.25;
  sfx(d.ko ? 'ko' : 'punch');
  if (d.ko) toCenter('KO !', 'Tu te relèves…'), setTimeout(() => G && G.alive && toCenter(''), d.ko * 1000);
}
function onBonk(d) {
  const r = G.remotes.get(d.a);
  if (r && r.avatar.swing) r.avatar.swing();
  if (d.t === G.me) return;
  const t = G.remotes.get(d.t);
  if (t && t.s) sfx(d.ko ? 'ko' : 'punch', { dist: Math.hypot(t.s.x - camera.position.x, t.s.z - camera.position.z), pan: panOf(t.s.x, t.s.z) });
  if (d.a === G.me) { G.shake = Math.max(G.shake, 0.12); if (d.ko) flash('KO ! +1'); }
}
function onSwing(d) {
  if (d.id === G.me) return;
  const r = G.remotes.get(d.id);
  if (r && r.avatar.swing) r.avatar.swing();
}
function onGlove(d) {
  G.tier = d.tier;
  G.myBean.setTier(d.tier);
  const g = GLOVES[d.tier];
  sfx('glove');
  flash(`${g.name} débloqués !`, g.rarity);
  renderBr();
}

// ---------- Interface ----------
let centerT = null;
function toCenter(text, small) {
  clearTimeout(centerT);
  $('center').innerHTML = text ? `${text}${small ? `<small>${small}</small>` : ''}` : '';
}
function flash(text, small) {
  toCenter(text, small);
  centerT = setTimeout(() => { if (G && G.alive) toCenter(''); }, 2200);
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function renderTop() {
  const h = G.hud;
  if (G.mode === 'conquest') {
    const z = h.zone, zone = ZONES[G.zi];
    const st = !z ? '' : z.state === 'contested' ? 'disputée' : z.state === 'A' ? `tenue par les ${TEAM_NAME[0]}` : z.state === 'B' ? `tenue par les ${TEAM_NAME[1]}` : 'libre';
    $('top').innerHTML = `<span class="tscore a">${h.teamScore[0]}</span><span class="timer">${fmt(h.left)}</span><span class="tscore b">${h.teamScore[1]}</span>
      <span class="zoneinfo">Zone ${zone ? zone.name : ''} · ${st}${z ? ` · bouge dans ${z.left} s` : ''} · objectif ${G.cfg.scoreToWin}</span>`;
  } else {
    const sorted = [...h.board].sort((a, b) => b[1] - a[1]);
    const lead = sorted[0] && G.roster.get(sorted[0][0]);
    $('top').innerHTML = `<span class="timer">${fmt(h.left)}</span><span class="timer">En tête : ${lead ? escapeHtml(lead.name) : '-'} (${sorted[0] ? sorted[0][1] : 0})</span>`;
  }
}
const escapeHtml = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function renderBl() {
  if (!G) return;
  if (G.mode === 'conquest') {
    const hp = Math.max(0, Math.round(G.hp));
    $('bl').innerHTML = `<div class="hp${hp < 35 ? ' low' : ''}"><i style="width:${hp}%"></i></div><div class="wname">${hp} PV · ${TEAM_NAME[G.team]}</div>`;
    $('vignette').classList.toggle('low', hp < 35 && G.alive);
  } else $('bl').innerHTML = '';
}
function renderBr() {
  if (!G) return;
  if (G.mode === 'conquest') {
    const w = WEAPONS[G.weapon];
    $('br').innerHTML = `<div class="ammo">${G.ammo[G.weapon] ?? 0}<small> / ${w.mag}</small></div><div class="wname">${w.name}${G.reloading >= 0 ? ' · rechargement…' : ''}</div>`;
  } else {
    const g = GLOVES[G.tier] || GLOVES[0], next = GLOVES[G.tier + 1];
    $('br').innerHTML = `<div class="glove" style="color:#${g.color.toString(16).padStart(6, '0')}">${g.name} · ${g.rarity}</div><div class="wname">${G.score} poussé${G.score > 1 ? 's' : ''}${next ? ` · prochains gants à ${next.min}` : ''}</div>`;
  }
}
function renderBoard() {
  if (!G) return;
  const rows = [...G.board].sort((a, b) => b[1] - a[1]).map((b) => {
    const info = b[0] === G.me ? { name: myName(), team: G.team } : G.roster.get(b[0]);
    if (!info) return '';
    const cls = (G.mode === 'conquest' ? (info.team ? 'tb' : 'ta') : '') + (b[0] === G.me ? ' me' : '');
    return G.mode === 'conquest'
      ? `<tr class="${cls}"><td>${escapeHtml(info.name)}</td><td>${b[1]}</td><td>${b[2]}</td><td>${b[3]}</td></tr>`
      : `<tr class="${cls}"><td>${escapeHtml(info.name)}</td><td>${b[1]}</td><td>${b[4]}</td><td>${b[5]}</td></tr>`;
  }).join('');
  $('board').innerHTML = `<p class="kicker">Salon ${G.code}</p><table>${G.mode === 'conquest' ? '<tr><th>Joueur</th><th>Points</th><th>Élim.</th><th>Morts</th></tr>' : '<tr><th>Joueur</th><th>Poussés</th><th>KO</th><th>Éjections</th></tr>'}${rows}</table>`;
}

// ---------- Boucle ----------
const clock = new THREE.Clock();
let lobbyAngle = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (M) { M.frame(dt); return; }
  renderer.clear();
  if (!G) {
    // écran d'accueil : la carte du mode choisi, vue du ciel
    if (!backdrop) backdrop = getWorld(lobbyMode);
    lobbyAngle += dt * 0.05;
    camera.fov = 60; camera.updateProjectionMatrix();
    camera.position.set(Math.sin(lobbyAngle) * 85, 55, Math.cos(lobbyAngle) * 85);
    camera.lookAt(0, 0, 0);
    renderer.render(backdrop.scene, camera);
    return;
  }
  step(dt);
});

function step(dt) {
  const P = G.player, now = performance.now();
  const k = (c) => keys.has(c);
  const kfwd = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
  const kright = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
  const crouch = G.mode === 'conquest' && (k('KeyC') || k('ControlLeft') || touch.crouch);
  const active = playing && G.alive;
  if (G.alive) {
    P.update(dt, {
      fwd: active ? kfwd || touch.fwd : 0, right: active ? kright || touch.right : 0, yaw: G.yaw, pitch: G.pitch,
      jump: active && (k('Space') || touch.jump), sprint: active && (k('ShiftLeft') || k('ShiftRight') || touch.sprint) && !G.ads,
      crouch,
    });
  }

  // envoi de l'état 20 fois par seconde
  G.sendT -= dt;
  if (G.sendT <= 0 && G.alive) {
    G.sendT = 0.05;
    let f = 0;
    if (P.crouching) f |= F.CROUCH;
    if (G.ads) f |= F.ADS;
    if (G.reloading >= 0) f |= F.RELOAD;
    if (P.stun > 0 && !P.grounded) f |= F.FLY;
    if (!P.grounded) f |= F.AIR;
    socket.emit('st', { x: P.p.x, y: P.p.y, z: P.p.z, yaw: G.yaw, pitch: G.pitch, f, w: G.mode === 'conquest' ? G.weapon : 'fists' });
  }

  if (G.mode === 'conquest') stepConquest(dt, now, active);
  else stepBrawl(dt, now, active);

  // joueurs distants
  for (const r of G.remotes.values()) {
    const s = sampleRemote(r, now);
    if (!s) continue;
    const sp = r.s ? Math.hypot(s.x - r.s.x, s.z - r.s.z) / dt : 0;
    r.speed += (Math.min(sp, 12) - r.speed) * Math.min(1, dt * 8);
    r.s = s;
    r.avatar.update(dt, s, r.speed);
  }
  // traceurs
  for (let i = G.tracers.length - 1; i >= 0; i--) {
    const t = G.tracers[i];
    t.t -= dt;
    if (t.grow) t.mesh.scale.multiplyScalar(1 + dt * 6);
    t.mesh.material.opacity = Math.max(0, t.t * (t.grow ? 2 : 12));
    if (t.t <= 0) { G.scene.remove(t.mesh); t.mesh.geometry !== puffGeo && t.mesh.geometry.dispose(); G.tracers.splice(i, 1); }
  }
  // zone
  if (G.zone) {
    const z = G.hud.zone, st = z ? z.state : 'neutral';
    const col = st === 'A' ? TEAM_COLORS[0] : st === 'B' ? TEAM_COLORS[1] : st === 'contested' ? 0xff3b3b : 0xffffff;
    G.zone.userData.set(col, (Math.sin(now / 250) + 1) / 2);
    placeZoneMarker();
  }
  G.lookDelta.x = G.lookDelta.y = 0;

  renderer.render(G.scene, camera);
  if (G.mode === 'conquest' && G.alive) {
    renderer.clearDepth();
    renderer.render(vmScene, vmCam);
  }
}

function stepConquest(dt, now, active) {
  const P = G.player, w = WEAPONS[G.weapon];
  // rechargement
  if (G.reloading >= 0) {
    if (G.reloadFor !== G.weapon) G.reloading = -1;
    else {
      G.reloading += dt / w.reload;
      if (G.reloading >= 1) { G.ammo[G.weapon] = w.mag; G.reloading = -1; renderBr(); }
    }
  }
  if (active && G.fireHeld) fire();
  // caméra à la première personne
  G.eye += (P.h - 0.12 - G.eye) * Math.min(1, dt * 14);
  if (G.alive) {
    camera.position.set(P.p.x, P.p.y + G.eye, P.p.z);
    camera.rotation.set(G.pitch, G.yaw, 0);
  } else {
    camera.position.y += (P.p.y + 0.4 - camera.position.y) * Math.min(1, dt * 3);
    camera.rotation.z += (0.5 - camera.rotation.z) * Math.min(1, dt * 3);
  }
  const ads = G.ads && G.alive && G.reloading < 0 ? 1 : 0;
  const zoom = 1 + (w.zoom - 1) * viewModel.adsAmount;
  camera.fov = BASE_FOV / zoom;
  camera.updateProjectionMatrix();
  viewModel.update(dt, { ads, moving: Math.min(1, Math.hypot(P.v.x, P.v.z) / PLAYER.walk), reloading: G.reloading, look: G.lookDelta });
  const scoped = w.scope && viewModel.adsAmount > 0.85 && G.alive;
  $('scope').hidden = !scoped;
  $('crosshair').style.opacity = scoped ? 0 : 1 - viewModel.adsAmount * 0.85;
}

function stepBrawl(dt, now, active) {
  const P = G.player;
  // vue à la 3e personne, au-dessus de l'épaule, sans traverser les murs
  const pivot = new THREE.Vector3(P.p.x, P.p.y + 1.6, P.p.z);
  const back = new THREE.Vector3(0, 0.35, 1).applyEuler(new THREE.Euler(G.pitch * 0.9, G.yaw, 0, 'YXZ'));
  const want = 4.2;
  const hit = G.W.physics.raycast([pivot.x, pivot.y, pivot.z], [back.x, back.y, back.z].map((v) => v / back.length()), want + 0.3);
  const dist = Math.min(want, hit - 0.3);
  G.camDist += (dist - G.camDist) * Math.min(1, dt * (dist < G.camDist ? 20 : 4));
  camera.position.copy(pivot).addScaledVector(back.normalize(), Math.max(0.6, G.camDist));
  G.shake = Math.max(0, G.shake - dt);
  camera.position.x += (Math.random() - 0.5) * G.shake * 0.4;
  camera.position.y += (Math.random() - 0.5) * G.shake * 0.4;
  camera.rotation.set(G.pitch * 0.9 - 0.12, G.yaw, 0);
  camera.fov = BASE_FOV;
  camera.updateProjectionMatrix();
  // mon bonhomme
  let f = 0;
  if (P.ko > 0) f |= F.KO;
  if (P.stun > 0 && !P.grounded) f |= F.FLY;
  if (!G.alive) f |= F.DEAD;
  G.myBean.update(dt, { x: P.p.x, y: P.p.y, z: P.p.z, yaw: G.yaw, f }, Math.hypot(P.v.x, P.v.z));
  if (active && G.fireHeld && TOUCH) punch();
}

// Repère de la zone à l'écran (flèche sur le bord quand elle est derrière)
const _zp = new THREE.Vector3();
function placeZoneMarker() {
  const z = ZONES[G.zi], el = $('zonemark');
  if (!z) { el.hidden = true; return; }
  _zp.set(z.x, 3, z.z);
  const d = Math.round(Math.hypot(z.x - G.player.p.x, z.z - G.player.p.z));
  const inside = d <= G.cfg.zoneRadius;
  _zp.project(camera);
  const behind = _zp.z > 1;
  let x = (_zp.x * 0.5 + 0.5) * window.innerWidth, y = (-_zp.y * 0.5 + 0.5) * window.innerHeight;
  if (behind) { x = window.innerWidth - x; y = window.innerHeight - 30; }
  x = Math.max(40, Math.min(window.innerWidth - 40, x));
  y = Math.max(70, Math.min(window.innerHeight - 30, y));
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  el.textContent = inside ? 'Dans la zone' : `Zone · ${d} m`;
  el.hidden = false;
}

// Prêt : on active l'accueil
setLobbyMode(lobbyMode);
document.body.dataset.ready = '1';
setLobbyBusy(false);
loadAssets().catch(() => {});
window.__ops = { get G() { return G; }, touch, setPlaying, look };
