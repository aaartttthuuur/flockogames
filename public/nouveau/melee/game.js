// MÊLÉE — mode solo de Flocko Ops : combat physique à la première personne contre des adversaires qui arrivent sans cesse.
// Modules : body (ragdoll actif + découpe), slice (maillages), items (armes et objets physiques), hands (mains du joueur),
// combat (contacts et dégâts), bots (adversaires), nav (déplacements), fx (sang, traces), render (dessin). Ici : la partie.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildWorld } from '../world3d.js';
import { World, Player, PLAYER } from '../physics.js';
import { J, vec, segSeg, Fighter } from './body.js';
import { Health, ZONE_NAME } from './health.js';
import { GRIP, makeGrab, stepGrab, handContact, pointOf, velOf, grabState } from './grab.js';
import { packSnap, unpackSnap, setTarget, interp, Puppet, nid, r3 } from './net.js';
import { Item, ITEMS, WEAPON_IDS } from './items.js';
import { PlayerHands, HAND } from './hands.js';
import { sweepHits, resolveHit, hitPlayerCapsule } from './combat.js';
import { Bot } from './bots.js';
import { Nav } from './nav.js';
import { Fx, QUALITY } from './fx.js';
import { Doors } from './doors.js';
import { drawBody, removeBody, itemMesh, placeItem, FirstPersonArms, palette, addWound } from './render.js';

const DT = 1 / 60;
// zone touchée selon l'articulation qui frappe le décor ; les pieds ne comptent pas (on marche, on retombe)
const JZONE = ['head', 'head', 'torso', 'torso', 'armL', 'armL', 'armL', 'armL', 'armR', 'armR', 'armR', 'armR', 'legL', 'legL', 'legL', 'legL', 'legR', 'legR', 'legR', 'legR'];
const FEET = new Set([J.LAN, J.LTO, J.RAN, J.RTO]);
// événements gardés dans le journal (rejoués pour un invité qui arrive) ; les autres sont seulement diffusés
const KEEP = new Set(['cut', 'notch', 'wd']);
const SKINS = [0xe8b894, 0xc68e64, 0x8d5a3b, 0xf1c9a5, 0x6b4430], SHIRTS = [0x2f6db0, 0xb03a2e, 0x2e8b57, 0x8e44ad, 0xd68910, 0x34495e, 0x16a085, 0x7f8c8d], PANTS = [0x2c3e50, 0x34302b, 0x1b2631, 0x5d4037, 0x283747];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem('melee-' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('melee-' + k, JSON.stringify(v)); } catch { /* stockage indisponible */ } } };

export class MeleeGame {
  constructor({ renderer, camera, canvas, touch, name, onQuit, net, cfg }) {
    this.r = renderer; this.cam = camera; this.canvas = canvas; this.touch = touch; this.playerName = name || 'Toi'; this.onQuit = onQuit;
    this.q = store.get('fx', touch ? 0 : 1); this.sens = store.get('sens', 1);
    const W = buildWorld('melee', { touch: touch || this.q === 0 });
    this.scene = W.scene; this.map = W.map;
    for (const o of this.scene.children) if (o.isDirectionalLight) { this.sun = o; if (this.q === 0) { o.shadow.mapSize.set(1024, 1024); } }
    this.extra = this.furnish(W.map);
    this.phys = new World([...W.map.boxes, ...this.extra]);
    this.nav = new Nav(this.phys);
    this.fx = new Fx(this.scene, this.phys, this.q);
    this.arms = new FirstPersonArms(this.scene);
    this.doors = new Doors(this.scene, W.map.rooms);
    this.items = []; this.bots = []; this.debris = []; this.feedEl = null; this.time = 0; this.acc = 0; this.keys = new Set(); this.btn = [false, false];
    this.net = net || null; this.host = !net || !!net.host; const C = (net && net.cfg) || cfg || {}; this.botN = Math.max(0, Math.min(8, +C.bots || 0)); this.botsOn = this.botN > 0; this.roundT = [180, 300, 600, 900].includes(+C.dur) ? +C.dur : 300;
    this.remotes = new Map(); this.pups = new Map(); this.cutLog = []; this.evq = []; this.snapT = 0; this.sendT = 0; this.snapN = 0; this.colN = 0; this.synced = this.host; this.gBoard = [];
    if (net) this.netSetup();
    this.ui(); this.bind(); this.reset();
  }
  // ---------- décor : meubles des maisons (tables, plans de travail, étagères) et objets posés dessus ----------
  furnish(map) {
    const out = [], spots = [], geos = [], add = (x0, y0, z0, x1, y1, z1, color) => { out.push({ x0, y0, z0, x1, y1, z1, color, solid: true, render: true }); const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); geos.push(g); };
    const pre = new World(map.boxes), free = (x0, z0, x1, z1, y1) => !pre.hit((x0 + x1) / 2, 0.06, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + 0.05, y1);
    const nearDoor = (r, x0, z0, x1, z1) => r.doors.some((d) => x1 > d.x0 - 1.3 && x0 < d.x1 + 1.3 && z1 > d.z0 - 1.3 && z0 < d.z1 + 1.3);
    for (const r of map.rooms) {
      const t = r.t + 0.05, ix0 = r.x0 + t, iz0 = r.z0 + t, ix1 = r.x1 - t, iz1 = r.z1 - t, cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
      // table au milieu de la pièce
      const tw = Math.min(1.8, (ix1 - ix0) * 0.3), td = Math.min(0.95, (iz1 - iz0) * 0.25);
      if (free(cx - tw / 2, cz - td / 2, cx + tw / 2, cz + td / 2, 0.8) && !nearDoor(r, cx - tw / 2, cz - td / 2, cx + tw / 2, cz + td / 2)) {
        add(cx - tw / 2, 0.72, cz - td / 2, cx + tw / 2, 0.78, cz + td / 2, 0x8b5e3c);
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(cx + sx * (tw / 2 - 0.06) - 0.03, 0.05, cz + sz * (td / 2 - 0.06) - 0.03, cx + sx * (tw / 2 - 0.06) + 0.03, 0.72, cz + sz * (td / 2 - 0.06) + 0.03, 0x6b4a33);
        spots.push({ x: cx - tw * 0.25, y: 0.8, z: cz, kind: 'table' }, { x: cx + tw * 0.25, y: 0.8, z: cz, kind: 'table' });
        spots.push({ x: cx - tw / 2 - 0.45, y: 0.1, z: cz, kind: 'chair' }, { x: cx + tw / 2 + 0.45, y: 0.1, z: cz, kind: 'chair' });
      }
      // cuisine : plan de travail le long d'un mur sans porte
      for (const side of ['N', 'S', 'W', 'E']) {
        if (r.doors.some((d) => d.side === side)) continue;
        const along = side === 'N' || side === 'S', len = Math.min(3, (along ? ix1 - ix0 : iz1 - iz0) * 0.45), dep = 0.6;
        let x0, z0, x1, z1;
        if (side === 'N') { x0 = cx - len / 2; x1 = cx + len / 2; z0 = iz0; z1 = iz0 + dep; } else if (side === 'S') { x0 = cx - len / 2; x1 = cx + len / 2; z0 = iz1 - dep; z1 = iz1; } else if (side === 'W') { x0 = ix0; x1 = ix0 + dep; z0 = cz - len / 2; z1 = cz + len / 2; } else { x0 = ix1 - dep; x1 = ix1; z0 = cz - len / 2; z1 = cz + len / 2; }
        if (!free(x0, z0, x1, z1, 0.95) || nearDoor(r, x0, z0, x1, z1)) continue;
        add(x0, 0.05, z0, x1, 0.88, z1, 0xd8d2c4); add(x0, 0.88, z0, x1, 0.92, z1, 0x7d7368);
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, ax = along ? 1 : 0, az = along ? 0 : 1;
        spots.push({ x: mx - ax * len * 0.3, y: 0.95, z: mz - az * len * 0.3, kind: 'kitchen' }, { x: mx, y: 0.95, z: mz, kind: 'kitchen' }, { x: mx + ax * len * 0.3, y: 0.95, z: mz + az * len * 0.3, kind: 'kitchen' });
        break;
      }
      // au sol, dans les coins de la pièce
      spots.push({ x: ix0 + 0.7, y: 0.1, z: iz1 - 0.7, kind: 'floor' }, { x: ix1 - 0.7, y: 0.1, z: iz0 + 0.7, kind: 'floor' });
    }
    // dehors : rues, places, étals du marché
    for (const b of map.boxes) if (b.y1 > 0.85 && b.y1 < 1.15 && b.x1 - b.x0 > 1.5 && b.x1 - b.x0 < 3 && b.z1 - b.z0 < 1.4 && b.y0 < 0.1) spots.push({ x: (b.x0 + b.x1) / 2, y: b.y1 + 0.05, z: (b.z0 + b.z1) / 2, kind: 'stall' });
    for (let i = 0; i < 26; i++) { const x = (Math.random() - 0.5) * 100, z = (Math.random() - 0.5) * 76; if (!pre.hit(x, 0.06, z, 0.5, 1.6)) spots.push({ x, y: 0.1, z, kind: 'street' }); }
    if (geos.length) { const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ vertexColors: true })); m.castShadow = m.receiveShadow = true; this.scene.add(m); geos.forEach((g) => g.dispose()); }
    this.spots = spots;
    return out;
  }
  spawnItems() {
    const TYPES = { table: ['knife', 'bottle', 'cleaver', 'pan', 'bottle', 'machete'], kitchen: ['knife', 'cleaver', 'pan', 'knife', 'bottle'], chair: ['chair', 'stool'], floor: ['bat', 'pipe', 'plank', 'staff', 'club', 'axe', 'sword'], stall: ['machete', 'knife', 'bottle', 'axe', 'sword'], street: ['bat', 'pipe', 'plank', 'sword', 'axe', 'machete', 'staff', 'club'] };
    for (const s of this.spots) { if (s.kind !== 'kitchen' && s.kind !== 'table' && Math.random() < 0.25) continue; this.addItem(pick(TYPES[s.kind]), s.x + (Math.random() - 0.5) * 0.2, s.y + 0.05, s.z + (Math.random() - 0.5) * 0.2, Math.random() * 6.28); }
  }
  addItem(kind, x, y, z, yaw) { const it = new Item(kind, x, y, z, yaw); it.mesh = itemMesh(kind); this.scene.add(it.mesh); this.items.push(it); return it; }
  // ---------- partie ----------
  reset() {
    for (const b of this.bots) removeBody(b.f); for (const d of this.debris) removeBody(d); for (const it of this.items) this.scene.remove(it.mesh);
    this.bots = []; this.debris = []; this.items = []; this.fx.clear(); this.time = 0; this.left = this.roundT; this.over = false; this.spawnT = 1.2; this.navT = 0;
    this.stats = { kills: 0, deaths: 0, cuts: 0, heads: 0, slams: 0, score: 0, combo: 0, comboT: 0, best: 0 };
    this.board = new Map(); this.board.set('me', { name: this.playerName, kills: 0, deaths: 0, me: true, id: this.net && this.net.id }); this.cutLog = [];
    for (const r of this.remotes.values()) { for (const h of r.hands) { h.item = null; h.grab = null; } r.kills = 0; r.deaths = 0; this.board.set(r, { name: r.name, kills: 0, deaths: 0, id: r.id }); }
    if (this.host) this.spawnItems();
    const P = this.player = new Player(this.phys, 0, 0.1, 0); P.fallY = -30;
    this.me = { isPlayer: true, alive: true, health: new Health({ regen: true }), get hp() { return this.health.hp; }, get bleed() { return this.health.bleed; }, get pos() { return P.p; }, name: this.playerName, kills: 0 };
    this.hands = new PlayerHands(this.phys); this.spawnPlayer();
    $('mres').hidden = true; this.helpHidden = false; $('mhelp').hidden = false; this.feed(this.botsOn ? 'Survis et élimine un maximum d\'adversaires avant la fin du temps !' : this.net ? 'Tous contre tous : élimine tes potes avant la fin du temps !' : 'Sans bots : entraîne-toi (active les bots dans le menu pour avoir des adversaires).', 'info');
    if (this.net && this.host) this.bcast({ t: 'reset' });
  }
  spawnPlayer() {
    const zones = [[-31, 0], [31, 0], [0, -22], [0, 22], [-17, -26], [17, 26]], z = pick(zones), k = this.nav.near(z[0], z[1], 8), c = k >= 0 ? this.nav.center(k) : z;
    this.player.teleport(c[0], 0.1, c[1]); this.yaw = Math.random() * 6.28; this.pitch = -0.1; this.me.alive = true; this.me.health.reset(); this.deadT = 0;
    for (const h of this.hands.h) { if (h.item) this.release(h); h.grab = null; }
    this.hands.place(this.camBasis()); this.lastBody = null;
  }
  fighters() { return [this.me, ...[...this.remotes.values()].filter((r) => r.alive), ...this.bots.filter((b) => b.alive)]; }
  nearestFreeItem(x, z, r, bot) { let best = null, bd = r; for (const it of this.items) { if (it.hand || it.def.prop && bot || it.kind === 'broken' && bot) continue; const d = Math.hypot(it.p[0] - x, it.p[2] - z); if (d < bd && it.p[1] < 1.3) { bd = d; best = it; } } return best; }
  onPick() {}
  spawnBot() {
    const P = this.player.p, test = (c) => this.phys.raycast([P.x, P.y + 1.6, P.z], vec.norm([c[0] - P.x, 1.0 - 1.6 - P.y, c[1] - P.z]), Math.hypot(c[0] - P.x, c[1] - P.z)) < Infinity;
    if (this.nav.dist[this.nav.near(P.x, P.z)] !== 0) this.nav.flow(P.x, P.z);
    let k = this.nav.spawnCell(24, 60, test); if (k < 0) k = this.nav.spawnCell(18, 90); if (k < 0) k = this.nav.spawnCell(8, 400); if (k < 0) return;
    const [x, z] = this.nav.center(k), cols = [pick(SKINS), pick(SHIRTS), pick(PANTS)], b = new Bot(this, palette(...cols), x, z, Math.atan2(-(P.x - x), -(P.z - z))); b.cols = cols; b.f.nid = nid(b.f);
    if (Math.random() < 0.45) { const it = this.addItem(pick(WEAPON_IDS), x, 1, z, 0); b.pickUp(it); }
    this.bots.push(b); this.board.set(b, { name: b.name, kills: 0, deaths: 0 });
  }
  // ---------- caméra ----------
  camBasis() {
    const P = this.player.p, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fwd = [-sy * cp, sp, -cy * cp], right = [cy, 0, -sy], up = [sy * sp, cp, cy * sp];
    const L = this.lean || 0;                                            // penché en avant (accroupi, regard vers le sol) : yeux et épaules plus bas
    return { eye: [P.x - sy * 0.12 * L, P.y + (this.player.h - 0.13) - 0.22 * L, P.z - cy * 0.12 * L], fwd, right, up, bfwd: [-sy, 0, -cy], bright: [cy, 0, -sy] };
  }
  // accroupi et regardant vers le sol, on se penche (genou à terre) : les mains atteignent un adversaire allongé, pour le plaquer
  // séparation des capsules (corps qui se touchent) : chacun recule de la moitié du recouvrement, sauf contre un mur (celui qui y
  // est adossé ne bouge pas, l'autre prend tout le recul ; si aucun ne peut reculer, rien ne bouge) : on ne pousse jamais
  // personne DANS le décor (sinon le moteur de déplacement le « remonte » sur la boîte, à travers le plafond)
  separate(caps) {
    const free = (c, x, z) => !this.phys.hit(x, c.p.y + 0.02, z, PLAYER.radius, c.h || PLAYER.height);
    for (let i = 0; i < caps.length; i++) for (let j = i + 1; j < caps.length; j++) {
      const A = caps[i], B = caps[j], a = A.p, b = B.p, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = 0.62;
      if (!(d < m && d > 1e-4 && Math.abs(a.y - b.y) < 1.5)) continue;
      const ux = dx / d, uz = dz / d, o = m - d;
      let ka = free(A, a.x - ux * o / 2, a.z - uz * o / 2) ? 0.5 : 0, kb = free(B, b.x + ux * o / 2, b.z + uz * o / 2) ? 0.5 : 0;
      if (!ka && kb && free(B, b.x + ux * o, b.z + uz * o)) kb = 1; else if (!kb && ka && free(A, a.x - ux * o, a.z - uz * o)) ka = 1;
      a.x -= ux * o * ka; a.z -= uz * o * ka; b.x += ux * o * kb; b.z += uz * o * kb;
    }
  }
  leanTo(dt) { const t = this.me.alive && this.player.crouching ? Math.max(0, Math.min(1, (-this.pitch - 0.55) / 0.45)) : 0; this.lean = (this.lean || 0) + (t - (this.lean || 0)) * Math.min(1, dt * 6); }
  // ---------- boucle ----------
  frame(dt) {
    if ((!this.paused || this.net) && !this.over) {
      this.acc += dt; let n = 0;
      while (this.acc >= DT && n < 4) { if (this.host) this.tick(DT); else this.gtick(DT); this.acc -= DT; n++; }
      if (n === 4) this.acc = 0;
    }
    if (this.net) this.netFrame(dt);
    this.draw(dt);
  }
  tick(dt) {
    this.time += dt; this.left = Math.max(0, this.roundT - this.time);
    if (this.time > 30 && !this.helpHidden) { this.helpHidden = true; $('mhelp').hidden = true; }
    if (this.left <= 0) return this.end();
    const P = this.player, k = (c) => this.keys.has(c), me = this.me;
    // joueur : déplacement
    if (me.alive) {
      const vB = Math.hypot(P.v.x, P.v.z);
      const legs = (0.5 + 0.5 * me.health.legs()) * this.strain();     // jambe blessée : on avance moins vite ; on traîne ce qu'on tient
      P.update(dt, { fwd: ((k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0)) * legs, right: ((k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0)) * legs, yaw: this.yaw, pitch: this.pitch, jump: k('Space'), sprint: k('ShiftLeft') || k('ShiftRight'), crouch: k('KeyC') || k('ControlLeft') });
      this.leanTo(dt);
      if (this.time - (me.pushT || 0) < 1 && vB > 5) { const lost = vB - Math.hypot(P.v.x, P.v.z); if (lost > 4) { const dmg = (lost - 4) * 7; me.pushT = 0; this.playerHurt({ dmg, dir: [0, 0, 0], part: 'torso' }, me.lastHit && this.time - (me.lastHitT || 0) < 3 ? me.lastHit : null); this.sound('thud', 0.8); } }   // plaqué contre un mur
      if (me.health.step(dt) === 'fatal' || me.health.dead) this.playerDie();
    } else { this.deadT -= dt; if (this.deadT <= 0) this.spawnPlayer(); }
    this.stepRemotes(dt);
    // séparation des corps (capsules)
    const caps = [this.player, ...[...this.remotes.values()].filter((r) => r.alive).map((r) => r.cap), ...this.bots.filter((b) => b.alive && b.state !== 'down').map((b) => b.cap)];
    this.separate(caps);
    this.stepMyHands(dt);
    // saisies : la main tient un point précis du corps (là où elle l'a touché) ; tirer, pousser, plaquer
    this.handTouch(dt);
    for (const h of this.hands.h) if (h.grab) this.pullGrab(h, this.me, dt, true);
    for (const r of this.remotes.values()) for (const h of r.hands) if (h.grab) { if (!r.alive) h.grab = null; else this.pullGrab(h, r, dt, false); }
    // adversaires
    for (const b of this.bots) {
      b.step(dt);
      for (const h of b.hands) if (h.item && h.item.hand === h) { const gp = b.gripPoint(h); if (!gp) { b.drop(h.side); continue; } const hit = h.item.step(dt, this.phys, { p: gp, dir: h.dir, edge: h.edge, k: b.state === 'down' ? 0.15 : 1 }); if (hit > 0.06) this.clang(h.item, hit / dt); }
      this.impacts(b, dt);                                               // chocs du corps contre le décor (sol, murs, meubles)
    }
    this.bleedFx(dt);
    // portes : poussées par les corps (capsules), les mains, les morceaux et les adversaires au sol
    const circ = [{ x: this.player.p.x, z: this.player.p.z, r: 0.38, vx: this.player.v.x, vz: this.player.v.z }];
    for (const h of this.hands.h) circ.push({ x: h.p[0], z: h.p[2], r: 0.06, vx: h.v[0], vz: h.v[2] });
    for (const r of this.remotes.values()) if (r.alive) circ.push({ x: r.cap.p.x, z: r.cap.p.z, r: 0.38, vx: r.cap.v.x, vz: r.cap.v.z });
    for (const b of this.bots) { if (b.state !== 'down' && b.alive) circ.push({ x: b.cap.p.x, z: b.cap.p.z, r: 0.38, vx: b.cap.v.x, vz: b.cap.v.z }); else { const c2 = b.f.center(); circ.push({ x: c2[0], z: c2[2], r: 0.3, vx: 0, vz: 0 }); } }
    this.doors.step(dt, circ);
    // objets libres et morceaux
    for (const it of this.items) if (!it.hand) { const hit = it.step(dt, this.phys, null); if (hit > 0.08 && it.def.breaks && hit / dt > 5) this.breakItem(it); }
    for (const d of this.debris) { d.age += dt; if (d.age < 30) d.step(dt, this.phys); }
    // COMBAT : chaque arme (et chaque poing) qui bouge contre chaque corps à portée
    const bodies = [...this.bots.map((b) => b.f), ...this.debris];
    const swing = (it, owner) => { if (Math.hypot(...it.vT) + Math.hypot(...it.vG) < 3 || it.pickT > this.time) return; sweepHits(it, bodies, (body, bone, h, G, T) => this.hit(it, owner, body, bone, h, G, T)); };
    if (me.alive) for (const h of this.hands.h) { const it = h.item || (!h.grab ? h.fist : null); if (it && (it.hand === h || it === h.fist)) { it.owner = 'player'; swing(it, this.me); } }
    for (const r of this.remotes.values()) if (r.alive) for (const h of r.hands) { const it = h.item || (!h.grab ? h.fist : null); if (it && (it.hand === h || it === h.fist)) swing(it, r); }
    this.pvp(dt);
    for (const b of this.bots) if (b.alive) for (const h of b.hands) {
      const it = h.item; if (!it || it.hand !== h) continue; it.owner = b.f; swing(it, b);
      if (b.state !== 'down') for (const H of this.humans()) { const r = hitPlayerCapsule(it, this.capOf(H), dt), T = (b.hitT ||= new Map()); if (r && this.time - (T.get(H) || 0) > 0.35) { T.set(H, this.time); this.humanHurt(H, r, b); } }
    }
    // poings des adversaires désarmés
    for (const b of this.bots) if (b.alive && b.atk && b.state !== 'down') for (const h of b.hands) if (!h.item && b.atk.h === h.side) { const gp = b.gripPoint(h); if (!gp) continue; for (const H of this.humans()) { const P2 = this.capOf(H), dx = gp[0] - P2.x, dz = gp[2] - P2.z, T = (b.hitT ||= new Map()); if (Math.hypot(dx, dz) < 0.42 && gp[1] > P2.y + 0.8 && gp[1] < P2.y + 1.9 && Math.hypot(...h.v) > 2.5 && this.time - (T.get(H) || 0) > 0.4) { T.set(H, this.time); this.humanHurt(H, { dmg: 6 + Math.hypot(...h.v), dir: vec.norm(h.v), part: gp[1] > P2.y + 1.5 ? 'head' : 'torso' }, b); } } }
    // objets lancés
    for (const it of this.items) if (!it.hand && it.thrownBy && Math.hypot(...it.vT) > 5) sweepHits(it, bodies, (body, bone, h, G, T) => this.hit(it, it.thrownBy, body, bone, h, G, T));
    // apparitions : de plus en plus d'adversaires au fil de la manche
    this.navT -= dt; if (this.navT <= 0) { this.navT = 0.4; this.nav.flow(this.player.p.x, this.player.p.z); }
    const alive = this.bots.filter((b) => b.alive).length, want = this.botsOn ? Math.min(this.botN, 2 + Math.floor(this.time / 30)) : 0;
    this.spawnT -= dt; if (alive < want && this.spawnT <= 0) { this.spawnBot(); this.spawnT = 2.5 + Math.random() * 3; }
    // nettoyage : vieux corps et morceaux
    this.bots = this.bots.filter((b) => { if (!b.alive && this.time - b.deadT > 25) { removeBody(b.f); return false; } return true; });
    if (this.debris.length > 40) { const d = this.debris.shift(); removeBody(d); }
    this.debris = this.debris.filter((d) => { if (d.age > 45) { removeBody(d); return false; } return true; });
    if (this.items.length > 90) { const i = this.items.findIndex((x) => !x.hand && x.sleep > 5); if (i >= 0) { this.scene.remove(this.items[i].mesh); this.items.splice(i, 1); } }
    // série d'éliminations
    if (this.stats.comboT > 0) { this.stats.comboT -= dt; if (this.stats.comboT <= 0) this.stats.combo = 0; }
    this.fx.update(dt);
  }
  stepMyHands(dt) {
    const me = this.me;
    const c = this.camBasis(), pp = this.player.p, last = this.lastBody || { x: pp.x, y: pp.y, z: pp.z, yaw: this.yaw };
    const move = { d: [pp.x - last.x, pp.y - last.y, pp.z - last.z], yaw: this.yaw - last.yaw, pivot: [pp.x, 0, pp.z] }; this.lastBody = { x: pp.x, y: pp.y, z: pp.z, yaw: this.yaw };
    if (Math.hypot(...move.d) > 1.5) move.d = [0, 0, 0];   // téléportation : les mains sont replacées à part
    if (me.alive) this.hands.step(dt, c, move);
    for (const h of this.hands.h) {
      const it = h.item || (me.alive && !h.grab ? h.fist : null); if (!it) continue;
      if (it === h.fist) { const d = vec.norm([h.p[0] - h.S[0], h.p[1] - h.S[1], h.p[2] - h.S[2]]); it.step(dt, this.phys, { p: [h.p[0] + d[0] * 0.02, h.p[1] + d[1] * 0.02, h.p[2] + d[2] * 0.02], dir: d, edge: c.right }); }
      else if (h === it.hand) {
        let gp = h.p; if (it.pickT > this.time) { const u = 1 - (it.pickT - this.time) / 0.25, s = it.pick0; gp = [s[0] + (h.p[0] - s[0]) * u, s[1] + (h.p[1] - s[1]) * u, s[2] + (h.p[2] - s[2]) * u]; }
        const hit = it.step(dt, this.phys, { p: gp, dir: this.hands.prefDir(h, c), edge: this.hands.prefEdge(h, it, c), k: it.pickT > this.time ? 0.4 : 1 }); if (hit > 0.06) this.clang(it, hit / dt);
      }
    }
  }
  // ---------- multijoueur ----------
  netSetup() {
    const so = this.net.sock;
    if (this.host) {
      const fx = this.fx, b0 = fx.blood.bind(fx), s0 = fx.sparks.bind(fx);
      fx.blood = (p, d, v, n) => { b0(p, d, v, n); if (this.remotes.size && this.evq.length < 80) this.evq.push(['b', r3(p), r3(d), v, n]); };
      fx.sparks = (p, n) => { s0(p, n); if (this.remotes.size && this.evq.length < 80) this.evq.push(['k', r3(p), n]); };
      for (const pl of this.net.players || []) if (pl.id !== this.net.id) this.addRemote(pl.id, pl.name);
      so.on('mjoined', (d) => { if (this.remotes.has(d.id)) return; this.addRemote(d.id, d.name); this.send(d.id, { t: 'sync', bots: this.botMeta(), log: this.cutLog }); this.feed(`${d.name} a rejoint la partie`, 'info'); this.bcast({ t: 'feed', txt: `${d.name} a rejoint la partie`, ex: [d.id] }); });
      so.on('mleft', (d) => this.dropRemote(d.id));
      so.on('min', (m) => this.onMin(m.id, m.d));
    } else {
      so.on('mout', (d) => { if (d && d.b) this.applySnap(d); else if (d) this.onEvent(d); });
      so.on('mev', (d) => d && this.onEvent(d));
      so.on('mclosed', (m) => { this.center(m || 'La partie est terminée', 3); setTimeout(() => this.net && this.quit(), 2500); });
    }
    so.on('disconnect', () => { if (!this.net) return; this.center('Connexion perdue avec le salon', 3); setTimeout(() => this.net && this.quit(), 2500); });
  }
  send0(d) { if (this.net) this.net.sock.emit('min', d); }
  send(id, d) { if (this.net) this.net.sock.emit('mout', d, id); }
  bcast(d) { if (this.net && this.remotes.size) this.net.sock.emit('mev', d); }
  isMe(r) { return !!(r.me || (this.net && r.id && r.id === this.net.id)); }
  rows() { return (this.host ? [...this.board.values()] : this.gBoard.slice()).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths); }
  addRemote(id, name) {
    const col = ++this.colN, cap = { p: { x: 0, y: -50, z: 0 }, v: { x: 0, y: 0, z: 0 }, h: PLAYER.height };
    const r = { id, name: String(name || 'Joueur'), remote: true, isPlayer: true, alive: false, hp: 100, kills: 0, deaths: 0, col, cap, st: null, pup: new Puppet(col), get pos() { return cap.p; } };
    r.hands = [0, 1].map((side) => { const fist = new Item('fist', 0, -50, 0); fist.owner = 'remote'; return { side, remote: r, p: [0, -50, 0], v: [0, 0, 0], item: null, grab: null, fist }; });
    this.remotes.set(id, r); this.board.set(r, { name: r.name, kills: 0, deaths: 0, id });
    return r;
  }
  dropRemote(id) {
    const r = this.remotes.get(id); if (!r) return;
    for (const h of r.hands) { if (h.item) { h.item.release(); h.item = null; } h.grab = null; }
    removeBody(r.pup.f); this.remotes.delete(id); this.board.delete(r); this.feed(`${r.name} a quitté la partie`, 'info');
  }
  botMeta() { return this.bots.map((b) => [b.f.nid, b.name, b.cols, b.alive ? 1 : 0]); }
  bodyByNid(id) { for (const b of this.bots) if (b.f.nid === id) return b.f; for (const d of this.debris) if (d.nid === id) return d; return null; }
  // commandes d'un invité (sa position et ses mains, ou une action)
  onMin(id, d) {
    const r = this.remotes.get(id); if (!r || !d) return;
    if (!d.a) { if (Array.isArray(d.h) && d.h.length === 2 && Number.isFinite(d.x)) r.st = d; return; }
    const h = r.hands[d.s === 1 ? 1 : 0];
    if (d.a === 'pick') { const it = this.items.find((x) => nid(x) === d.id); if (it && !it.hand && !h.item && !h.grab && r.alive) { h.item = it; it.hand = h; it.owner = 'remote'; it.thrownBy = null; it.sleep = 0; it.pickT = this.time + 0.25; this.send(id, { t: 'own', id: d.id, s: h.side }); } else this.send(id, { t: 'deny' }); }
    else if (d.a === 'rel') { const it = h.item; if (it && nid(it) === d.id) { if (d.p && d.p.length === 9) { it.p.set(d.p); it.o.set(d.o && d.o.length === 9 ? d.o : d.p); } it.release(); it.thrownBy = r; h.item = null; } }
    else if (d.a === 'grab') {
      if (h.item || h.grab || !r.alive) return;
      if (Array.isArray(d.hp) && d.hp.length === 3 && d.hp.every(Number.isFinite)) h.p = d.hp.slice();
      if (d.hum) { const T = d.hum === this.net.id ? this.me : this.remotes.get(d.hum); if (T && T !== r && T.alive && Array.isArray(d.off)) h.grab = { hum: T, off: d.off.slice(0, 3), bn: String(d.bn || '') }; return; }
      const B = this.bodyByNid(d.id); if (!B) return; const bone = B.bones.find((x) => x.name === d.bn && !x.gone);
      if (bone && B.live[bone.a] && B.live[bone.b]) { h.grab = makeGrab(B, bone, +d.t || 0, r, h.side, h.p); this.onGrab(h.grab, r); }
    }
    else if (d.a === 'ungrab') { if (h.grab) { if (Array.isArray(d.v)) h.v = d.v; this.letGo(h, r, true); } }
    else if (d.a === 'die') {
      if (!r.alive && !r.st) return; r.alive = false; if (r.st) r.st.al = 0; r.deaths++; const e = this.board.get(r); if (e) e.deaths++;
      for (const q of r.hands) { if (q.item) { q.item.release(); q.item = null; } q.grab = null; }
      const k = r.lastHit && this.time - (r.lastHitT || 0) < 15 ? r.lastHit : null; r.lastHit = null; this.creditKill(k, r.name, [r.id]);
    }
  }
  // les invités, chez l'hôte : capsule, mains, armes et corps suivent ce qu'ils envoient
  stepRemotes(dt) {
    for (const r of this.remotes.values()) {
      const s = r.st; if (!s) continue; const c = r.cap;
      const jump = Math.hypot(s.x - c.p.x, s.z - c.p.z) > 3 || !r.alive && s.al, k = jump ? 1 : 0.5;
      r.alive = !!s.al;
      const nx = c.p.x + (s.x - c.p.x) * k, ny = c.p.y + (s.y - c.p.y) * k, nz = c.p.z + (s.z - c.p.z) * k;
      c.v.x = jump ? 0 : (nx - c.p.x) / dt; c.v.z = jump ? 0 : (nz - c.p.z) / dt; c.p.x = nx; c.p.y = ny; c.p.z = nz; r.yaw = s.yaw;
      for (const h of r.hands) {
        const t = s.h[h.side], np = h.p.map((v, i) => v + (t[i] - v) * k); h.v = jump ? [0, 0, 0] : np.map((v, i) => (v - h.p[i]) / dt); h.p = np;
        if (h.item && h.item.hand === h) { const p9 = s.it && s.it[h.side]; if (p9 && p9.length === 9) this.drive(h.item, p9, k, dt); }
        else if (r.alive && !h.grab) { const S = [c.p.x, c.p.y + 1.45, c.p.z], d = vec.norm([h.p[0] - S[0], h.p[1] - S[1] + 0.2, h.p[2] - S[2]]); h.fist.step(dt, this.phys, { p: h.p, dir: d }); }
      }
      r.pup.update(dt, s, this.phys);
    }
  }
  drive(it, p9, k, dt) {
    it.prevG = it.G; it.prevT = it.T; it.o.set(it.p);
    for (let i = 0; i < 9; i++) it.p[i] += (p9[i] - it.p[i]) * k;
    it.vT = [(it.p[3] - it.prevT[0]) / dt, (it.p[4] - it.prevT[1]) / dt, (it.p[5] - it.prevT[2]) / dt]; it.vG = [(it.p[0] - it.prevG[0]) / dt, (it.p[1] - it.prevG[1]) / dt, (it.p[2] - it.prevG[2]) / dt]; it.sleep = 0;
  }
  // ---------- prises à mains nues ----------
  // corps qu'une main peut toucher : adversaires, morceaux, et les autres joueurs (leur corps tel qu'on le voit)
  touchBodies() {
    const out = [];
    for (const b of this.bots) out.push({ B: b.f });
    for (const d of this.debris) out.push({ B: d });
    if (this.host) { for (const r of this.remotes.values()) if (r.alive && r.pup.s) out.push({ B: r.pup.f, hum: r }); }
    else for (const [id, p] of this.pups) if (p.alive && p.s) out.push({ B: p.f, hum: id });
    return out;
  }
  // le point d'un os le plus proche de la main, s'il la touche (tol : marge au-delà de l'épaisseur du membre)
  contactAt(P, tol) {
    let best = null;
    for (const { B, hum } of this.touchBodies()) for (const bone of B.bones) {
      if (bone.gone || !B.live[bone.a] || !B.live[bone.b]) continue;
      const A = B.get(bone.a), C = B.get(bone.b), ab = vec.sub(C, A), L2 = vec.dot(ab, ab) || 1e-6;
      const t = Math.max(0, Math.min(1, vec.dot(vec.sub(P, A), ab) / L2)), Q = [A[0] + ab[0] * t, A[1] + ab[1] * t, A[2] + ab[2] * t];
      const d = Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]) - (bone.r || Math.max(B.rad[bone.a], B.rad[bone.b])) - 0.045;
      if (d < tol && (!best || d < best.d)) best = { B, hum, bone, t, d, Q };
    }
    return best;
  }
  grabContact(h, ct) {
    { const c = this.camBasis(), d = [h.p[0] - c.eye[0], h.p[1] - c.eye[1], h.p[2] - c.eye[2]]; h.view = [vec.dot(d, c.right), vec.dot(d, c.up), Math.max(0.18, Math.min(0.72, vec.dot(d, c.fwd)))]; }   // la main reste là où elle a saisi (elle ne repart pas en garde)
    const { B, hum, bone, t } = ct, part = bone.name.replace(/ (gauche|droite?)$/, '');
    const label = hum ? (this.host ? hum.name : (this.pups.get(hum) && this.pups.get(hum).name) || 'un joueur') : B.debris ? 'un morceau' : (B.owner && B.owner.name) || '?';
    if (hum) {
      const base = this.host ? [hum.cap.p.x, hum.cap.p.y, hum.cap.p.z] : (() => { const p = this.pups.get(hum); return [p.x, p.y, p.z]; })();
      const off = [ct.Q[0] - base[0], ct.Q[1] - base[1], ct.Q[2] - base[2]];
      h.grab = { hum, off, bn: bone.name, label, age: 0, F: [0, 0, 0], sat: 0 };
      if (!this.host) this.send0({ a: 'grab', hum, off: r3(off), bn: bone.name, s: h.side, hp: r3(h.p) });
    } else {
      h.grab = makeGrab(B, bone, t, this.me, h.side, h.p); h.grab.label = label;
      if (!this.host) this.send0({ a: 'grab', id: B.nid, bn: bone.name, t: Math.round(t * 100) / 100, s: h.side, hp: r3(h.p) });
      else this.onGrab(h.grab, this.me);
    }
    this.feed(B.debris ? 'Tu ramasses un morceau' : `Tu agrippes ${label} (${part})`, 'info'); this.sound('thud', 0.25);
  }
  // l'adversaire vivant et debout ou à terre qui possède ce corps (null : morceau, cadavre, autre joueur)
  ctrlOf(B) { const o = B && B.owner; return o && o.alive && o.f === B && o.applyForce ? o : null; }
  // effort : traîner ou retenir un corps lourd ralentit la marche (selon la force que la poigne doit fournir et le poids tenu)
  strain() {
    let s = 0; for (const h of this.hands.h) { const g = h.grab; if (!g || !g.body) continue; const kg = this.ctrlOf(g.body) ? g.body.kg : g.body.debris ? g.body.kg : g.body.kg * 0.6; s += Math.min(1, kg / 75) * (0.35 + 0.65 * (g.sat || 0)); }
    return Math.max(0.3, 1 - 0.6 * Math.min(1, s));
  }
  // ÉVÉNEMENT DE PRISE (identifiable, pour la synchronisation) ; l'adversaire sent qu'on l'attrape
  onGrab(g, who) {
    g.who = who; const o = this.ctrlOf(g.body);
    if (o) { o.balance -= 0.1 * Math.abs(g.lev); o.grabbedBy = who; o.grabT = this.time; if (o.atk && (g.lev >= 1 || o.atk.h === (/droit/.test(g.bn) ? 1 : 0))) o.atk = null; }
    this.emit({ t: 'grab', g: g.id, b: g.body.nid, bn: g.bn, tt: Math.round(g.t * 100) / 100, by: (who && who.id) || 'host', s: g.side ?? 0 });
  }
  // point tenu, dans le monde
  grabPoint(g) {
    if (g.body) return pointOf(g.body, g);
    if (this.host) { const T = g.hum; if (!T) return null; const c = T === this.me ? this.player.p : T.cap.p; return [c.x + g.off[0], c.y + g.off[1], c.z + g.off[2]]; }
    const p = this.pups.get(g.hum); return p ? [p.x + g.off[0], p.y + g.off[1], p.z + g.off[2]] : null;
  }
  // PHYSIQUE D'UNE PRISE (chez l'hôte) : voir grab.js. local : la main est simulée ici (joueur local), elle subit la réaction et
  // le bras tendu transmet la traction au corps du joueur (on est entraîné par ce qu'on tire, on recule en poussant fort).
  pullGrab(h, who, dt, local) {
    const g = h.grab;
    if (g.hum) return this.pullHuman(h, who, dt, local);
    const ctrl = this.ctrlOf(g.body), r = stepGrab(h, g, dt, ctrl, { hand: local });
    if (r.torn) return this.dropGrab(h, who, r.why);
    if (ctrl) { ctrl.grabbedBy = who; ctrl.grabT = this.time; this.disarm(ctrl, g, h, who, dt); }
    if (local) {
      const S = h.S, d = Math.hypot(h.p[0] - S[0], h.p[1] - S[1], h.p[2] - S[2]), taut = d > HAND.reach - 0.03 ? 1 : 0.3, M = GRIP.Mholder;
      this.player.v.x -= g.F[0] / M * dt * taut; this.player.v.z -= g.F[2] / M * dt * taut;
      // bras tendu et poigne saturée : on ne s'éloigne pas plus vite que le point tenu (ses pieds ne tirent pas plus que la poigne)
      if (taut === 1 && g.sat > 0.6 && g.body) {
        const Q = pointOf(g.body, g), ux = S[0] - Q[0], uz = S[2] - Q[2], ul = Math.hypot(ux, uz);
        if (ul > 0.05) { const V = velOf(g.body, g, dt), vq = (V[0] * ux + V[2] * uz) / ul, vp = (this.player.v.x * ux + this.player.v.z * uz) / ul, ex = vp - vq - 0.15;
          if (ex > 0) { const k = ex * Math.min(1, (g.sat - 0.6) * 2.5); this.player.v.x -= ux / ul * k; this.player.v.z -= uz / ul * k; } }
      }
      const lim = HAND.reach + 0.05; if (d > lim) { const k = lim / d; for (let i = 0; i < 3; i++) h.p[i] = S[i] + (h.p[i] - S[i]) * k; }   // le bras ne s'allonge pas
    }
  }
  // un autre joueur tenu : sa capsule reçoit la force de la prise (bornée par la poigne), il garde ses commandes mais la sent
  pullHuman(h, who, dt, local) {
    const g = h.grab, T = g.hum;
    if (!T || !T.alive || (T !== this.me && !this.remotes.has(T.id))) return this.dropGrab(h, who, 'lost');
    const P = this.grabPoint(g); if (!P) return this.dropGrab(h, who, 'lost');
    g.age = (g.age || 0) + dt; const e = [h.p[0] - P[0], h.p[1] - P[1], h.p[2] - P[2]], el = Math.hypot(...e), hv = Math.hypot(...h.v);
    let F = e.map((v) => v * GRIP.K); const fl = Math.hypot(...F); if (fl > GRIP.Fmax) F = F.map((v) => v * GRIP.Fmax / fl); g.F = F; g.sat = Math.min(1, fl / GRIP.Fmax);
    g.far = el > 0.5 ? (g.far || 0) + dt : 0;
    if (g.age > 0.5 && (el > 0.85 || g.far > 0.35)) return this.dropGrab(h, who, 'slip');
    const dv = [F[0] / GRIP.Mholder * dt * 0.9, F[2] / GRIP.Mholder * dt * 0.9];
    if (T === this.me) { this.player.v.x += dv[0]; this.player.v.z += dv[1]; this.player.stun = Math.max(this.player.stun, 0.2); this.me.pushT = this.time; }
    else { T.push = T.push || [0, 0]; T.push[0] += dv[0]; T.push[1] += dv[1]; }
    if (hv > 5 && this.time - (g.stagT || 0) > 0.8) { g.stagT = this.time; if (T === this.me) this.punch = [0.04, (Math.random() - 0.5) * 0.06]; else this.send(T.id, { t: 'stag' }); }
    if (local) { h.v[0] -= F[0] / GRIP.mHand * dt; h.v[1] -= F[1] / GRIP.mHand * dt; h.v[2] -= F[2] / GRIP.mHand * dt; }
  }
  // tenir le poignet ou l'avant-bras armé et le tordre (traction à fond ou geste brusque) fait lâcher l'arme
  disarm(ctrl, g, h, who, dt) {
    if (!/main|avant-bras/.test(g.bn)) return; const side = /droit/.test(g.bn) ? 1 : 0, it = ctrl.hands[side] && ctrl.hands[side].item; if (!it) return;
    g.twist = g.sat > 0.95 || Math.hypot(...h.v) > 5 ? (g.twist || 0) + dt : Math.max(0, (g.twist || 0) - dt);
    if (g.twist > 0.3) { ctrl.drop(side); g.twist = 0; if (who === this.me) this.feed(`Tu désarmes ${ctrl.name}`, 'good'); this.emit({ t: 'disarm', b: ctrl.f.nid, s: side }); }
  }
  dropGrab(h, who, why) {
    const g = h.grab; h.grab = null; if (g && g.id) this.emit({ t: 'ungrab', g: g.id, why: why || 'release' });
    const torn = why === 'slip' || why === 'torn';
    if (who === this.me) { if (torn) this.feed('Ta prise a lâché', 'info'); else if (why === 'cut') this.feed('Le membre que tu tenais est tombé', 'info'); }
    else if (who && who.remote) this.send(who.id, { t: 'ungrabbed', s: h.side, torn });
  }
  // lâcher : ce qu'on tenait garde la vitesse que la prise lui a donnée (rien n'est ajouté). Un autre joueur reçoit l'élan de la main.
  letGo(h, who, toss) {
    const g = h.grab, v = h.v; if (!g) return; this.dropGrab(h, null, 'release'); const sp = Math.hypot(...v);
    if (g.hum && toss && sp > 2) {
      const T = g.hum, dv = [v[0] * 0.5, v[2] * 0.5];
      if (T === this.me) { this.player.v.x += dv[0]; this.player.v.z += dv[1]; this.me.pushT = this.time; } else if (T.id) { T.push = T.push || [0, 0]; T.push[0] += dv[0]; T.push[1] += dv[1]; }
      T.lastHit = who; T.lastHitT = this.time;
    } else if (g.body) { const o = this.ctrlOf(g.body); if (o) { o.grabbedBy = who; o.grabT = this.time; } }
  }
  // MAINS VIDES CONTRE LES CORPS : la main ne passe pas à travers ; elle repousse ce qu'elle touche (voir grab.js)
  handTouch(dt) {
    if (!this.me.alive) return;
    const list = []; for (const b of this.bots) list.push({ B: b.f, ctrl: this.ctrlOf(b.f) }); for (const d of this.debris) list.push({ B: d, ctrl: null });
    for (const h of this.hands.h) {
      if (h.item || h.grab) continue;
      const c = handContact(h, list, dt);
      if (c && c.ctrl) { c.ctrl.pushedBy = this.me; c.ctrl.pushT = this.time; }
    }
  }
  // CHOCS DU CORPS CONTRE LE DÉCOR : l'articulation qui frappe le plus fort ce pas-ci, sa vitesse vers la surface et la normale de
  // la surface donnent la zone touchée, les dégâts, la réaction (la tête rebondit) et la trace de sang au bon endroit
  impacts(b, dt) {
    const f = b.f; if (!b.alive || f.impI < 0) return;
    const v = f.hit / dt, i = f.impI; if (v < 6 || FEET.has(i) || this.time - (b.impT || 0) < 0.25) return;
    b.impT = this.time;
    const zone = JZONE[i] || JZONE[f.par[i]] || 'torso', dmg = (v - 6) * 7 * (zone === 'head' ? 1.3 : zone === 'torso' ? 1 : 0.8), n = f.impN, p = f.get(i), r = f.rad[i];
    const w = b.health.wound({ zone, kind: 'blunt', dmg });
    if (zone === 'head') f.kick(J.HEAD, n.map((x) => x * v * 0.2), dt);
    if (dmg > 5) this.fx.blood(p, n, 1.2, Math.min(12, dmg * 0.5));
    if (dmg > 10) this.fx.decal(p[0] - n[0] * r, p[1] - n[1] * r, p[2] - n[2] * r, 0.08 + Math.min(0.25, dmg * 0.01), n);
    this.sound('thud', Math.min(1, v / 12));
    const who = this.recentHolder(b); if (who) { b.lastHit = who; this.pts(who, 10, 'Projeté contre le décor', 'slams'); }
    this.injury(b, w, who);
  }
  // capsule d'un adversaire debout qui s'écrase contre un mur (poussé, tiré, projeté)
  slam(b, dv, n) {
    if (this.time - (b.impT || 0) < 0.3) return; const dmg = (dv - 2.5) * 11; if (dmg <= 0) return;
    b.impT = this.time;
    const f = b.f, head = b.grabs.some((g) => g.lev > 1.2), zone = head ? 'head' : 'torso', w = b.health.wound({ zone, kind: 'blunt', dmg: head ? dmg * 1.2 : dmg });
    f.kick(J.HEAD, n.map((v) => v * dv * 0.6), DT); f.kick(J.CHEST, n.map((v) => v * dv * 0.3), DT);   // le corps rebondit sur le mur, la tête part en arrière
    b.swayV[0] += n[0] * dv * 0.25; b.swayV[1] += n[2] * dv * 0.25; b.balance -= dv * 0.08;
    const c = f.get(head ? J.HEAD : J.CHEST), wp = [c[0] - n[0] * 0.22, c[1], c[2] - n[2] * 0.22];
    if (dmg > 8) { this.fx.blood(wp, n, 1.2, Math.min(10, dmg * 0.4)); if (dmg > 14) this.fx.decal(wp[0], wp[1], wp[2], 0.1 + Math.min(0.2, dmg * 0.008), n); }
    this.sound('thud', Math.min(1, dv / 6));
    const who = this.recentHolder(b); if (who) { b.lastHit = who; this.pts(who, 10, 'Plaqué contre le mur', 'slams'); }
    this.injury(b, w, who);
  }
  recentHolder(b) { return b.grabbedBy && this.time - (b.grabT || 0) < 1.5 ? b.grabbedBy : b.pushedBy && this.time - (b.pushT || 0) < 1.5 ? b.pushedBy : null; }
  // conséquences d'une blessure : élimination, KO, message (graves seulement), événement pour la synchronisation
  injury(b, w, by) {
    if (!w || w.sev === 'none' || w.sev === 'minor') return;
    if (b.f.nid != null) this.emit({ t: 'inj', b: b.f.nid, z: w.zone, s: w.sev });
    if (w.sev === 'fatal') return this.kill(b, by || b.lastHit, b.health.cause);
    if (b.health.ko > 0 && b.state !== 'down') b.knock(b.health.ko);
    if (by !== this.me || this.time - (b.injT || 0) < 0.8) return; b.injT = this.time;
    const txt = w.sev === 'critical' ? (b.health.ko > 0 ? `${b.name} est assommé` : w.zone === 'torso' ? `${b.name} : touché gravement au torse` : `${b.name} : état critique`) : w.lost || b.health.sev.has(w.zone) ? `${b.name} : ${ZONE_NAME[w.zone]} hors d'usage` : `${b.name} saigne abondamment`;
    this.feed(txt, 'good');
  }
  feedInjury(b, txt) { if (this.recentHolder(b) === this.me || b.lastHit === this.me) this.feed(`${b.name} ${txt}`, 'good'); }
  // SANG : les moignons giclent au rythme du cœur (tant qu'il bat), dans l'axe du membre coupé ; les morceaux saignent par la coupe
  bleedFx(dt) {
    for (const b of this.bots) {
      const f = b.f, beat = b.alive ? 1.2 + (100 - b.health.blood) * 0.012 : 0;
      for (const bone of f.bones) {
        if (!bone.stump || bone.gone || !f.live[bone.b]) continue;
        const rate = b.alive ? b.health.wounds.reduce((a, w) => a + (w.zone === bone.limb ? w.rate : 0), 0) : Math.max(0, 0.6 - (this.time - b.deadT) * 0.06);
        if (rate <= 0.05) continue;
        bone.ph = (bone.ph || Math.random()) + dt * (beat || 0.8); if (bone.ph < 1) continue; bone.ph -= 1;
        const E = f.get(bone.b), A = f.get(bone.a), d = vec.norm(vec.sub(E, A));
        this.fx.blood(E, d, b.alive ? 1.2 + Math.min(2.5, rate * 0.7) : 0.3, Math.min(9, 1 + rate * (b.alive ? 2.2 : 1)));
      }
    }
    for (const d of this.debris) {
      if (!(d.bleed > 0) || d.n < 2 || !d.live[0] || !d.live[1]) continue; d.bleed -= dt * 0.25;
      if (Math.random() < dt * 5 * d.bleed) { const q = d.get(0), o = vec.norm(vec.sub(q, d.get(1))); this.fx.blood(q, o, 0.6 + d.bleed * 0.3, 1); }
    }
  }
  // journal d'événements (coupes, entailles, blessures, prises) : rejoué chez les invités et pour ceux qui arrivent en cours de partie
  emit(ev) {
    if (KEEP.has(ev.t)) { this.cutLog.push(ev); if (this.cutLog.length > 400) this.cutLog.shift(); }
    if (this.net && this.host) this.bcast(ev);
  }
  // état sérialisable des prises et de la santé (multijoueur, session suivante)
  netState() {
    const grabs = []; for (const h of this.hands.h) if (h.grab && h.grab.id) grabs.push({ by: 'me', ...grabState(h.grab) });
    for (const r of this.remotes.values()) for (const h of r.hands) if (h.grab && h.grab.id) grabs.push({ by: r.id, ...grabState(h.grab) });
    return { grabs, health: this.bots.map((b) => [b.f.nid, b.health.toJSON()]), me: this.me.health.toJSON() };
  }

  humans() { const out = this.me.alive ? [this.me] : []; for (const r of this.remotes.values()) if (r.alive && r.st) out.push(r); return out; }
  capOf(H) { if (H === this.me) { const P = this.player; return { x: P.p.x, y: P.p.y, z: P.p.z, h: P.h, vx: P.v.x, vz: P.v.z }; } const c = H.cap; return { x: c.p.x, y: c.p.y, z: c.p.z, h: c.h, vx: c.v.x, vz: c.v.z }; }
  humanHurt(H, r, by) {
    if (H === this.me) return this.playerHurt(r, by);
    H.lastHit = by; H.lastHitT = this.time; this.send(H.id, { t: 'hurt', dmg: Math.round(r.dmg * 10) / 10, dir: r3(r.dir), part: r.part, kind: r.kind, by: by && by.name || '' });
  }
  // joueurs entre eux : chaque arme (ou poing) tenue contre la capsule des autres joueurs
  pvp(dt) {
    const hs = this.humans(); if (hs.length < 2) return;
    for (const A of hs) for (const h of A === this.me ? this.hands.h : A.hands) {
      const it = h.item || (!h.grab ? h.fist : null); if (!it || !(it.hand === h || it === h.fist) || it.pickT > this.time) continue;
      for (const B of hs) {
        if (B === A) continue; const m = (B.pvpT ||= new Map()); if (this.time - (m.get(A) || 0) < 0.4) continue;
        const r = hitPlayerCapsule(it, this.capOf(B), dt); if (!r) continue;
        m.set(A, this.time); this.humanHurt(B, r, A); this.mark(A, false);
      }
    }
  }
  hstate() {
    const P = this.player.p, me = this.me;
    return { id: this.net.id, n: this.playerName, c: 0, al: me.alive ? 1 : 0, x: r3([P.x])[0], y: r3([P.y])[0], z: r3([P.z])[0], yaw: Math.round(this.yaw * 1000) / 1000, pitch: Math.round(this.pitch * 1000) / 1000, cr: this.player.crouching ? 1 : 0, h: this.hands.h.map((h) => r3(h.p)) };
  }
  netFrame(dt) {
    if (this.host) {
      this.snapT -= dt; if (this.snapT > 0 || !this.remotes.size) return; this.snapT = 0.05;
      for (const r of this.remotes.values()) if (r.push && (r.push[0] || r.push[1])) { this.send(r.id, { t: 'push', v: r3(r.push) }); r.push[0] = r.push[1] = 0; }
      const hum = [this.hstate()];
      for (const r of this.remotes.values()) if (r.st) { const s = r.st; hum.push({ id: r.id, n: r.name, c: r.col, al: r.alive ? 1 : 0, x: s.x, y: s.y, z: s.z, yaw: s.yaw, cr: s.cr, h: s.h }); }
      const j = { L: Math.round(this.left * 10) / 10, hum, bots: this.botMeta(), e: this.evq.splice(0) };
      if (this.snapN++ % 5 === 0) j.bd = this.rows().map((r) => ({ name: r.name, kills: r.kills, deaths: r.deaths, id: r.id }));
      this.net.sock.volatile.emit('mout', { j, b: packSnap(this.items, [...this.bots.map((b) => b.f), ...this.debris]) });
      return;
    }
    // invité : lissage de ce que l'hôte envoie, et envoi de sa propre position 30 fois par seconde
    for (const it of this.items) if (!it.mine) interp(it, dt);
    for (const b of this.bots) interp(b.f, dt);
    for (const d of this.debris) interp(d, dt);
    this.sendT -= dt; if (this.sendT > 0) return; this.sendT = 1 / 30;
    const st = this.hstate(); delete st.id; delete st.n; delete st.c;
    st.it = this.hands.h.map((h) => (h.item && h.item.hand === h && h.item.mine ? r3(h.item.p) : null));
    this.send0(st);
  }
  // invité : état du monde reçu
  applySnap({ j, b }) {
    if (!j) return; this.left = j.L;
    const seen = new Set();
    for (const [id, name, cols, al] of j.bots || []) { let bt = this.bots.find((x) => x.nid === id); if (!bt) bt = this.gBot(id, name, cols); bt.alive = !!al; seen.add(bt); }
    this.bots = this.bots.filter((x) => { if (seen.has(x)) return true; removeBody(x.f); return false; });
    const hs = new Set();
    for (const s of j.hum || []) { if (s.id === this.net.id) continue; let p = this.pups.get(s.id); if (!p) this.pups.set(s.id, p = new Puppet(s.c)); p.st = s; p.name = s.n; hs.add(s.id); }
    for (const [id, p] of this.pups) if (!hs.has(id)) { removeBody(p.f); this.pups.delete(id); }
    if (j.bd) this.gBoard = j.bd;
    for (const e of j.e || []) { if (e[0] === 'b') this.fx.blood(e[1], e[2], e[3], e[4]); else if (e[0] === 'k') this.fx.sparks(e[1], e[2]); else if (e[0] === 's') this.sound(e[1], e[2] * 0.7); }
    if (!b) return; const S = unpackSnap(b), keep = new Set(), byId = new Map();
    for (const it of this.items) byId.set(it.nid, it);
    for (const s of S.items) {
      let it = byId.get(s.id); if (!s.kind) continue;
      if (!it) { it = this.addItem(s.kind, s.p[0], s.p[1], s.p[2], 0); it.nid = s.id; it.p.set(s.p); it.o.set(s.p); }
      else if (it.kind !== s.kind) this.setKind(it, s.kind);
      it.netHeld = !!s.held && !it.mine; if (!it.mine) setTarget(it, s.p); keep.add(it);
    }
    this.items = this.items.filter((it) => { if (keep.has(it) || it.mine) return true; this.scene.remove(it.mesh); return false; });
    const kb = new Set();
    for (const s of S.bodies) { const B = this.bodyByNid(s.id); if (!B) continue; kb.add(B); if (s.n && s.n === B.n) setTarget(B, s.p); }
    this.debris = this.debris.filter((d) => { if (kb.has(d)) return true; removeBody(d); return false; });
  }
  gBot(id, name, cols) { const f = new Fighter(palette(...cols)); f.nid = id; const bt = { f, nid: id, name, alive: true, hands: [] }; f.owner = bt; this.bots.push(bt); return bt; }
  setKind(it, kind) { const h = it.hand; it.kind = kind; it.def = ITEMS[kind]; it.L = it.def.L; it.TS = Math.hypot(it.L, it.S); this.scene.remove(it.mesh); it.mesh = itemMesh(kind); it.bloodMesh = null; this.scene.add(it.mesh); if (h) it.hand = h; }
  applyCut(d) {
    const B = this.bodyByNid(d.b); if (!B) return; const bone = B.bones.find((x) => x.name === d.bn && !x.gone); if (!bone) return;
    const F = B.frame(bone), X = [0, 1, 2].map((i) => F.o[i] + F.x[i] * d.X[0] + F.y[i] * d.X[1] + F.z[i] * d.X[2]), N = vec.norm([0, 1, 2].map((i) => F.x[i] * d.N[0] + F.y[i] * d.N[1] + F.z[i] * d.N[2]));
    const piece = B.cut(bone, X, N, null, DT); if (!piece) return; piece.nid = d.pid; piece.bleed = 0; this.debris.push(piece); if (B.lost && piece.limb) B.lost.add(piece.limb);
  }
  applyWound(d) { const B = this.bodyByNid(d.b); if (!B) return; const bone = B.bones.find((x) => x.name === d.bn && !x.gone); if (bone && Array.isArray(d.l)) addWound(bone, d.l, +d.sz || 0.05, d.n || [0, 0, 1], d.k); }
  // entaille reçue de l'hôte : même géométrie, au même endroit du membre
  applyNotch(d) {
    const B = this.bodyByNid(d.b); if (!B) return; const bone = B.bones.find((x) => x.name === d.bn && !x.gone); if (!bone || ![d.X, d.N, d.U].every((v) => Array.isArray(v) && v.length === 3)) return;
    if (B.notchLocal(bone, d.X, d.N, d.U, +d.dm || 0.01, +d.ang || 0.12)) { const g = (bone.gashes ||= []).find((q) => Math.abs(q.X[1] - d.X[1]) < 0.01); if (g) g.dep = Math.max(g.dep, d.dm / (2 * bone.r)); else bone.gashes.push({ X: d.X, N: d.N, U: d.U, dep: d.dm / (2 * bone.r) }); }
  }
  onEvent(d) {
    const me = this.me;
    switch (d.t) {
      case 'sync': for (const [id, name, cols, al] of d.bots || []) { let bt = this.bots.find((x) => x.nid === id); if (!bt) bt = this.gBot(id, name, cols); bt.alive = !!al; } for (const c of d.log || []) { if (c.t === 'wd') this.applyWound(c); else if (c.t === 'notch') this.applyNotch(c); else this.applyCut(c); } this.synced = true; break;
      case 'cut': if (this.synced) this.applyCut(d); break;
      case 'notch': if (this.synced) this.applyNotch(d); break;
      case 'wd': if (this.synced) this.applyWound(d); break;
      case 'hurt': if (me.alive) this.playerHurt({ dmg: d.dmg, dir: d.dir, part: d.part, kind: d.kind }, { name: d.by }); break;
      case 'pts': if (d.s) this.stats[d.s]++; if (d.n || d.txt) this.addScore(d.n || 0, d.txt); break;
      case 'hm': this.hitmark(!!d.big); break;
      case 'push': if (me.alive && Array.isArray(d.v)) { this.player.v.x += +d.v[0] || 0; this.player.v.z += +d.v[1] || 0; this.player.stun = Math.max(this.player.stun, 0.2); me.pushT = this.time; } break;
      case 'ungrabbed': { const h = this.hands.h[d.s === 1 ? 1 : 0]; if (h.grab) { h.grab = null; if (d.torn) this.feed('Ta prise a lâché', 'info'); } break; }
      case 'stag': this.punch = [0.04, (Math.random() - 0.5) * 0.06]; break;
      case 'kill': this.myKill(d.name); break;
      case 'feed': if (!d.ex || !d.ex.includes(this.net && this.net.id)) this.feed(d.txt, 'info'); break;
      case 'own': { const it = this.items.find((x) => x.nid === d.id), h = this.hands.h[d.s === 1 ? 1 : 0]; if (it && !h.item && !h.grab && me.alive) { it.mine = true; it.netHeld = false; it.nb = null; this.take(h, it); } else if (it) this.send0({ a: 'rel', id: d.id, s: d.s, p: r3(it.p), o: r3(it.p) }); break; }
      case 'deny': this.center('Quelqu\'un l\'a déjà pris', 0.8); break;
      case 'end': this.end(d.rows); break;
      case 'reset': this.reset(); this.synced = true; if (!this.paused) $('mpause').hidden = true; break;
    }
  }
  gRelease(h) {
    if (h.grab) { this.send0({ a: 'ungrab', s: h.side, v: r3(h.v) }); h.grab = null; return; }
    const it = h.item; if (!it) return; h.item = null; const o = this.hands.h.find((q) => q.item && q.item.hand2 === h); if (o) o.item.hand2 = null;
    it.release(); it.mine = false; this.send0({ a: 'rel', id: it.nid, s: h.side, p: r3(it.p), o: r3(it.o) });
  }
  // invité : un pas de simulation (son corps, ses mains ; le reste vient de l'hôte)
  gtick(dt) {
    this.time += dt;
    if (this.time > 30 && !this.helpHidden) { this.helpHidden = true; $('mhelp').hidden = true; }
    const P = this.player, k = (c) => this.keys.has(c), me = this.me;
    if (me.alive) {
      const vB = Math.hypot(P.v.x, P.v.z);
      const legs = (0.5 + 0.5 * me.health.legs()) * this.strain();     // jambe blessée : on avance moins vite ; on traîne ce qu'on tient
      P.update(dt, { fwd: ((k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0)) * legs, right: ((k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0)) * legs, yaw: this.yaw, pitch: this.pitch, jump: k('Space'), sprint: k('ShiftLeft') || k('ShiftRight'), crouch: k('KeyC') || k('ControlLeft') });
      this.leanTo(dt);
      if (this.time - (me.pushT || 0) < 1 && vB > 5) { const lost = vB - Math.hypot(P.v.x, P.v.z); if (lost > 4) { const dmg = (lost - 4) * 7; me.pushT = 0; this.playerHurt({ dmg, dir: [0, 0, 0], part: 'torso' }, me.lastHit && this.time - (me.lastHitT || 0) < 3 ? me.lastHit : null); this.sound('thud', 0.8); } }   // plaqué contre un mur
      if (me.health.step(dt) === 'fatal' || me.health.dead) this.playerDie();
    } else { this.deadT -= dt; if (this.deadT <= 0) this.spawnPlayer(); }
    // on ne traverse ni les autres joueurs ni les adversaires
    const pts = []; for (const p of this.pups.values()) if (p.alive) pts.push([p.x, p.y, p.z]); for (const b of this.bots) if (b.alive && b.f.live[J.PELV]) { const q = b.f.get(J.PELV); pts.push([q[0], q[1] - 0.95, q[2]]); }
    for (const o of pts) { const dx = P.p.x - o[0], dz = P.p.z - o[2], d = Math.hypot(dx, dz); if (d < 0.62 && d > 1e-4 && Math.abs(P.p.y - o[1]) < 1.5) { const x = P.p.x + dx / d * (0.62 - d), z = P.p.z + dz / d * (0.62 - d); if (!this.phys.hit(x, P.p.y + 0.02, z, PLAYER.radius, P.h)) { P.p.x = x; P.p.z = z; } } }   // jamais dans un mur
    this.stepMyHands(dt);
    for (const h of this.hands.h) if (h.grab) { const g = h.grab; if (!me.alive || (g.body && (!g.body.live[g.a] || !g.body.live[g.b])) || (g.hum && !this.pups.has(g.hum))) { this.gRelease(h); continue; } const P = this.grabPoint(g); if (P) { h.p[0] += (P[0] - h.p[0]) * 0.2; h.p[1] += (P[1] - h.p[1]) * 0.2; h.p[2] += (P[2] - h.p[2]) * 0.2; } }
    for (const p of this.pups.values()) p.update(dt, p.st, this.phys);
    const circ = [{ x: P.p.x, z: P.p.z, r: 0.38, vx: P.v.x, vz: P.v.z }];
    for (const h of this.hands.h) circ.push({ x: h.p[0], z: h.p[2], r: 0.06, vx: h.v[0], vz: h.v[2] });
    for (const o of pts) circ.push({ x: o[0], z: o[2], r: 0.38, vx: 0, vz: 0 });
    this.doors.step(dt, circ);
    if (this.stats.comboT > 0) { this.stats.comboT -= dt; if (this.stats.comboT <= 0) this.stats.combo = 0; }
    this.fx.update(dt);
  }
  // ---------- contacts ----------
  // CONTACT ARME / CORPS (résolu physiquement dans combat.js) : géométrie modifiée (section ou entaille au point d'impact),
  // blessure par zone (santé), réactions, effets proportionnés et événements de synchronisation
  hit(it, attacker, body, bone, h, G, T) {
    const owner = body.owner, alive = owner && owner.alive && owner.f === body ? owner : null, res = resolveHit(this, it, body, bone, h, G, T, DT); if (!res) return;
    const p = h.b, dir = res.dir;
    if (res.cut) { const piece = res.piece; piece.bleed = 3; piece.nid = nid(piece); this.debris.push(piece); if (body.lost) body.lost.add(res.zone); res.ev.pid = piece.nid; for (const g of this.allGrabs()) if (g.body === body && (!body.live[g.a] || !body.live[g.b])) g.cutOff = true; }
    if (res.ev && body.nid != null) this.emit({ ...res.ev, b: body.nid, X: r3(res.ev.X), N: r3(res.ev.N), ...(res.ev.U ? { U: r3(res.ev.U), dm: Math.round(res.ev.dm * 1000) / 1000, ang: res.ev.ang } : {}) });
    // effets : quantité de sang selon la profondeur réellement atteinte ; l'arme se couvre de sang si elle a entamé la chair
    if (res.cut) { this.fx.blood(p, dir, 3.5, 22); this.fx.blood(p, [0, 1, 0], 2, 8); it.blood = 1; }
    else if (res.notch) { this.fx.blood(p, dir, 1.5 + res.depth * 2.5, Math.round(3 + res.depth * 16)); it.blood = Math.min(1, (it.blood || 0) + 0.3 + res.depth); }
    else if (res.kind !== 'blunt') {
      this.fx.blood(p, dir, 2.5, Math.min(12, 2 + res.dmg * 0.4)); it.blood = Math.min(1, (it.blood || 0) + 0.3);
      const F = body.frame(bone), wl = [vec.dot(vec.sub(p, F.o), F.x), vec.dot(vec.sub(p, F.o), F.y), vec.dot(vec.sub(p, F.o), F.z)], wsz = 0.04 + Math.min(0.06, res.dmg * 0.002), wn = [vec.dot(dir, F.x) * -1, 0, vec.dot(dir, F.z) * -1]; addWound(bone, wl, wsz, wn);
      if (body.nid != null) this.emit({ t: 'wd', b: body.nid, bn: bone.name, l: r3(wl), sz: Math.round(wsz * 1000) / 1000, n: r3(wn) });
    } else if (res.dmg > 6) {                                           // contusion : la peau marque là où le coup a porté
      const F = body.frame(bone), wl = [vec.dot(vec.sub(p, F.o), F.x), vec.dot(vec.sub(p, F.o), F.y), vec.dot(vec.sub(p, F.o), F.z)], wsz = 0.05 + Math.min(0.07, res.dmg * 0.003), wn = [-vec.dot(dir, F.x), 0, -vec.dot(dir, F.z)]; addWound(bone, wl, wsz, wn, 'bruise');
      if (body.nid != null) this.emit({ t: 'wd', b: body.nid, bn: bone.name, l: r3(wl), sz: Math.round(wsz * 1000) / 1000, n: r3(wn), k: 'bruise' });
      if (res.dmg > 14 && res.zone === 'head') this.fx.blood(p, dir, 1.2, Math.min(6, res.dmg * 0.2));
    }
    if (alive) {
      alive.lastHit = attacker; body.soften([bone.a, bone.b], 0.6);       // le membre touché encaisse (il cède un instant)
      const w = alive.health.wound(res.wound);
      alive.hurt(res.cut ? res.E * 0.6 : res.E, alive.health.ko > 0, dir);
      if (res.cut) { this.pts(attacker, 0, null, 'cuts'); if (res.zone === 'neck') this.pts(attacker, 60, 'DÉCAPITATION !', 'heads'); else this.pts(attacker, 20, bone.name.replace(/ (gauche|droite?)$/, '') + ' tranché'); this.mark(attacker, true); }
      else { this.mark(attacker, res.notch && res.depth > 0.5); this.pts(attacker, Math.round((res.wound.dmg || 0) / 4), null); }
      this.injury(alive, w, attacker);
    } else this.mark(attacker, false);
    this.sound(res.cut ? 'cut' : res.kind === 'blunt' ? 'thud' : 'slash', Math.min(1, res.E / (res.cut ? 60 : 50)));
    if (it.def.breaks && res.kind === 'blunt' && res.E > 12) this.breakItem(it);
  }
  allGrabs() { const out = []; for (const h of this.hands.h) if (h.grab) out.push(h.grab); for (const r of this.remotes.values()) for (const h of r.hands) if (h.grab) out.push(h.grab); return out; }
  playerHurt(r, b) {
    const me = this.me; me.hurtT = this.time; me.lastHit = b;
    const zone = r.part === 'legs' ? (Math.random() < 0.5 ? 'legL' : 'legR') : r.part === 'head' ? 'head' : 'torso', sharp = r.kind === 'slash' || r.kind === 'stab';
    me.health.wound({ zone, kind: r.kind === 'blunt' || !r.kind ? 'blunt' : r.kind === 'stab' ? 'stab' : 'cut', dmg: zone === 'torso' || zone === 'head' ? r.dmg : r.dmg * 1.4, bleed: r.dmg > 12 || sharp ? r.dmg * (sharp ? 0.04 : 0.02) : 0 });
    this.player.v.x += r.dir[0] * Math.min(5, r.dmg * 0.25); this.player.v.z += r.dir[2] * Math.min(5, r.dmg * 0.25);
    this.shake = Math.min(0.5, 0.12 + r.dmg * 0.012); this.flash = Math.min(1, 0.3 + r.dmg / 40); this.punch = [Math.max(-0.08, Math.min(0.08, -(r.dir ? r.dir[1] : 0) * r.dmg * 0.002 + r.dmg * 0.0015)), (Math.random() - 0.5) * Math.min(0.08, r.dmg * 0.003)];   // coup reçu : la tête bascule un peu puis revient (le regard du joueur n'est pas modifié)
    const c = this.camBasis(); this.fx.blood([c.eye[0] + c.fwd[0] * 0.4, c.eye[1] - 0.3, c.eye[2] + c.fwd[2] * 0.4], r.dir, 2, Math.min(10, r.dmg * 0.4));
    this.sound(r.part === 'head' ? 'thud' : 'slash', 0.6);
    if (me.health.ko > 0) { this.player.stun = Math.max(this.player.stun, Math.min(1.2, me.health.ko)); me.health.ko = 0; this.shake = 0.5; }   // sonné : on contrôle mal un instant
    if (me.health.dead || me.health.hp <= 0) this.playerDie(b);
  }
  playerDie(b) {
    const me = this.me; if (!me.alive) return; me.alive = false; this.deadT = 3.2; this.stats.deaths++; this.board.get('me').deaths++;
    const k = b || me.lastHit; if (k && k.name) { k.kills = (k.kills || 0) + 1; const e = this.board.get(k); if (e) e.kills++; this.feed(`${k.name} t'a éliminé`, 'bad'); }
    if (this.net && !this.host) this.send0({ a: 'die' });
    else if (this.net) { if (k && k.remote) this.send(k.id, { t: 'kill', name: this.playerName }); this.bcast({ t: 'feed', txt: k && k.name ? `${k.name} a éliminé ${this.playerName}` : `${this.playerName} est mort`, ex: [k && k.id] }); }
    for (const h of this.hands.h) { if (h.item) this.release(h); h.grab = null; }
    this.center('Tu es mort… retour dans 3 s');
  }
  kill(bot, by, cause) {
    if (!bot.alive) return; bot.alive = false; bot.deadT = this.time; bot.f.dead = true; bot.f.strength = 0; for (const h of bot.hands) bot.drop(h.side);
    bot.health.die(cause); const e = this.board.get(bot); if (e) e.deaths++;
    if (bot.f.nid != null) this.emit({ t: 'dead', b: bot.f.nid, c: bot.health.cause });
    this.creditKill(by, bot.name, [], bot.health.cause);
  }
  myKill(vname) {
    this.stats.kills++; const e = this.board.get('me'); if (e) e.kills++; this.stats.combo++; this.stats.comboT = 5; this.stats.best = Math.max(this.stats.best, this.stats.combo);
    const bonus = this.stats.combo > 1 ? ` · série x${this.stats.combo}` : ''; this.addScore(100 * Math.max(1, this.stats.combo), null); this.feed(`Tu as éliminé ${vname}${bonus}`, 'good');
  }
  creditKill(by, vname, ex, cause) {
    if (by === this.me) this.myKill(cause && cause !== 'blessures' ? `${vname} (${cause})` : vname);
    else if (by && by.name) { by.kills = (by.kills || 0) + 1; const be = this.board.get(by); if (be) be.kills++; if (by.remote) this.send(by.id, { t: 'kill', name: vname }); this.feed(`${by.name} a éliminé ${vname}`, 'info'); }
    else this.feed(`${vname} a succombé${cause && cause !== 'blessures' ? ` (${cause})` : ' à ses blessures'}`, 'info');
    if (this.net) this.bcast({ t: 'feed', txt: by && by.name ? `${by === this.me ? this.playerName : by.name} a éliminé ${vname}` : `${vname} a succombé à ses blessures`, ex: [by && by.remote ? by.id : null, ...ex] });
  }
  clang(it, v) { if (v < 4) return; if (it.def.edge > 0.3 || it.kind === 'pipe' || it.kind === 'pan') this.fx.sparks(it.T, Math.min(10, v)); this.sound('clang', Math.min(1, v / 12)); if (it.def.breaks && v > 6) this.breakItem(it); }
  breakItem(it) {
    if (it.kind !== 'bottle') return; this.fx.sparks(it.T, 6); this.sound('glass', 1);
    const h = it.hand; it.kind = 'broken'; it.def = ITEMS.broken; it.L = it.def.L; it.TS = Math.hypot(it.L, it.S); this.scene.remove(it.mesh); it.mesh = itemMesh('broken'); it.bloodMesh = null; this.scene.add(it.mesh); if (h) it.hand = h;
  }
  drip(bot) { const c = bot.f.center(); this.fx.blood([c[0], c[1] - 0.3, c[2]], [0, -1, 0], 0.4, 1); }
  pts(att, n, txt, stat) { if (!att) return; if (att === this.me) { if (stat) this.stats[stat]++; if (n || txt) this.addScore(n, txt); } else if (att.remote) this.send(att.id, { t: 'pts', n, txt, s: stat }); }
  mark(att, big) { if (att === this.me) this.hitmark(big); else if (att && att.remote) this.send(att.id, { t: 'hm', big }); }
  addScore(n, txt) { this.stats.score += n; if (txt) this.feed(txt + (n ? ` +${n}` : ''), 'good'); }
  // ---------- saisir / lâcher ----------
  grabOrPick(side) {
    const me = this.me; if (!me.alive) return; const H = this.hands.h, c = this.camBasis();
    let h = side != null ? H[side] : H[1].item || H[1].grab ? H[0] : H[1]; if (h.item || h.grab) h = H.find((q) => !q.item && !q.grab) || h;
    if (h.item || h.grab) return this.center('Les deux mains sont prises (R pour lâcher)', 1.2);
    // la main est posée sur un corps : on l'agrippe à cet endroit
    { const ct0 = this.contactAt(h.p, 0.07); if (ct0) { this.grabContact(h, ct0); return; } }
    // un objet : celui que vise le regard (rayon de 2,2 m), ou à défaut le plus proche de la main
    const ray = [c.eye, [c.eye[0] + c.fwd[0] * 2.2, c.eye[1] + c.fwd[1] * 2.2, c.eye[2] + c.fwd[2] * 2.2]];
    let best = null, bs = 1e9;
    for (const it of this.items) {
      if (it.hand || it.netHeld) continue; const q = segSeg(ray[0], ray[1], it.G, it.T), dh = Math.hypot(it.p[0] - h.p[0], it.p[1] - h.p[1], it.p[2] - h.p[2]);
      const s1 = q.d < 0.45 ? q.d + q.s * 0.25 : dh < 0.5 ? dh + 0.2 : 1e9; if (s1 < bs) { bs = s1; best = it; }
    }
    if (best) { if (!this.host) { this.send0({ a: 'pick', id: best.nid, s: h.side }); return; } this.take(h, best); return; }
    // un adversaire, un autre joueur ou un morceau : seulement là où la main le touche vraiment
    const ct = this.contactAt(h.p, 0.09);
    if (ct) { this.grabContact(h, ct); return; }
    this.center('Ta main ne touche rien : approche-la d\'un adversaire (clic maintenu) puis E', 1.4);
  }
  take(h, it) {
    if (it.def.two && !it.def.prop) { /* une main d'abord ; F pour la prendre à deux mains */ }
    h.item = it; it.hand = h; it.owner = 'player'; it.thrownBy = null; it.sleep = 0; it.pickT = this.time + 0.25; it.pick0 = it.G;
    if (it.def.prop) { const o = this.hands.h[1 - h.side]; if (!o.item && !o.grab) it.hand2 = o; }
    this.feed(`${it.def.name} en main ${h.side ? 'droite' : 'gauche'}`, 'info'); this.sound('pick', 0.5);
  }
  release(h, toss = true) {
    if (!this.host) return this.gRelease(h);
    if (h.grab) return this.letGo(h, this.me, toss);
    const it = h.item; if (!it) return; h.item = null; const o = this.hands.h.find((q) => q.item && q.item.hand2 === h); if (o) o.item.hand2 = null;
    it.release(); if (toss) it.thrownBy = this.me;
    // l'objet garde la vitesse de la main : on peut le lancer
  }
  dropKey() { const H = this.hands.h, ctrl = H.find((h) => h.ctrl && (h.item || h.grab)); const h = ctrl || (H[1].item || H[1].grab ? H[1] : H[0]); this.release(h); }
  gripKey() {
    const H = this.hands.h, a = H.find((h) => h.item && h.item.hand === h); if (!a) return;
    const it = a.item, o = H[1 - a.side];
    if (!it.hand2 && !o.item && !o.grab) { it.hand2 = o; this.center('Prise à deux mains', 0.8); }
    else if (it.hand2) { it.hand2 = null; a.item = null; o.item = it; it.hand = o; this.center(`Arme en main ${o.side ? 'droite' : 'gauche'}`, 0.8); }
  }
  // ---------- fin de manche ----------
  end(rowsIn) {
    if (this.over) return; this.over = true; document.exitPointerLock?.();
    const rows = rowsIn || this.rows(), rank = rows.findIndex((r) => this.isMe(r)) + 1;
    if (this.net && this.host) this.bcast({ t: 'end', rows: rows.map((r) => ({ name: r.name, kills: r.kills, deaths: r.deaths, id: r.id })) });
    $('mreplay').hidden = !this.host; $('mwait').hidden = this.host;
    const rec = store.get('records', []); rec.push({ score: this.stats.score, kills: this.stats.kills, date: Date.now() }); rec.sort((a, b) => b.score - a.score); store.set('records', rec.slice(0, 5));
    const bestScore = rec[0].score;
    $('mresTitle').textContent = rank === 1 && this.stats.kills > 0 ? 'Victoire !' : rank === 1 ? 'Égalité en tête' : `${rank}ᵉ sur ${rows.length}`;
    $('mresBody').innerHTML = `<div class="mstats"><b>${this.stats.kills}</b> éliminations · <b>${this.stats.cuts}</b> membres tranchés · <b>${this.stats.heads}</b> décapitations · <b>${this.stats.slams}</b> projections · série max <b>x${this.stats.best}</b> · morts <b>${this.stats.deaths}</b></div>
      <div class="mscore">Score <b>${this.stats.score}</b>${this.stats.score >= bestScore ? ' · nouveau record !' : ` · record ${bestScore}`}</div>
      <table class="mrank"><tr><th>#</th><th>Combattant</th><th>Élim.</th><th>Morts</th></tr>${rows.slice(0, 12).map((r, i) => `<tr class="${this.isMe(r) ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.kills}</td><td>${r.deaths}</td></tr>`).join('')}</table>`;
    $('mres').hidden = false;
  }
  // ---------- interface ----------
  ui() {
    if (!$('mhud')) {
      const d = document.createElement('div'); d.id = 'mhud'; d.className = 'mhud';
      d.innerHTML = `<div class="mtop" id="mtop"></div><div class="mcross" id="mcross"></div><div class="mhit" id="mhit"></div><div class="mflash" id="mflash"></div>
        <div class="mfeed" id="mfeed"></div><div class="mcenter" id="mcenter"></div><div class="mbl" id="mbl"></div><div class="mbr" id="mbr"></div>
        <div class="mhelp" id="mhelp"><b>Clic gauche maintenu</b> : bouger la main droite · <b>clic droit</b> : la main gauche · <b>molette</b> : plus près / plus loin<br><b>E</b> ramasser / attraper · <b>R</b> lâcher (ou lancer) · <b>F</b> prise à deux mains · <b>ZQSD</b> se déplacer · <b>Espace</b> sauter · <b>Maj</b> courir · <b>Tab</b> classement</div>
        <div class="mboard" id="mboard" hidden></div>
        <div class="overlay" id="mpause" hidden><div class="panel"><p class="kicker" id="mkick">Mêlée · solo</p><h1>Pause</h1><button type="button" id="mresume" class="play">Cliquer pour jouer</button>
          <label class="mset">Effets (sang, particules) <select id="mfx">${QUALITY.map((q, i) => `<option value="${i}">${q.name}</option>`).join('')}</select></label>
          <label class="mset">Vitesse des mains <input id="msens" type="range" min="0.5" max="2" step="0.1"></label>
          <button type="button" id="mrestart" class="ghost">Recommencer la manche</button><button type="button" id="mquit" class="ghost">Quitter</button></div></div>
        <div class="overlay results" id="mres" hidden><div class="panel wide"><p class="kicker">Fin de la manche</p><h1 id="mresTitle"></h1><div id="mresBody"></div><div class="actions"><button type="button" id="mreplay" class="play">Rejouer</button><span id="mwait" class="mwait" hidden>L'hôte peut relancer une manche…</span><button type="button" id="mquit2" class="ghost">Quitter</button></div></div></div>`;
      document.body.appendChild(d);
    }
    $('mkick').textContent = this.net ? `Mêlée · salon ${this.net.code}${this.host ? ' (tu es l\'hôte : donne ce code à tes potes)' : ''}` : 'Mêlée · solo'; $('mrestart').hidden = !this.host;
    $('mhud').hidden = false; $('mfx').value = String(this.q); $('msens').value = String(this.sens);
  }
  bind() {
    const H = this.handlers = {
      mousemove: (e) => {
        if (!this.locked() || this.paused) return;
        const dx = e.movementX, dy = e.movementY, s = this.sens;
        if (this.btn[0] || this.btn[1]) {
          for (const side of [0, 1]) if (this.btn[side === 1 ? 0 : 1]) this.hands.move(side, dx * s, dy * s);   // la souris guide le bras seulement : la vue ne bouge pas (la tête est indépendante des bras)
        } else { this.yaw -= dx * 0.0022; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * 0.0022)); }
      },
      mousedown: (e) => { if (!this.locked()) return; if (e.button === 0) { this.btn[0] = true; this.hands.h[1].ctrl = true; } if (e.button === 2) { this.btn[1] = true; this.hands.h[0].ctrl = true; } },
      mouseup: (e) => { if (e.button === 0) { this.btn[0] = false; this.hands.h[1].ctrl = false; } if (e.button === 2) { this.btn[1] = false; this.hands.h[0].ctrl = false; } },
      wheel: (e) => { if (!this.locked()) return; const dz = -Math.sign(e.deltaY) * 0.05; for (const h of this.hands.h) if (h.ctrl) this.hands.move(h.side, 0, 0, dz); },
      keydown: (e) => {
        if (e.code === 'Tab') { e.preventDefault(); this.showBoard(true); return; }
        if (!this.locked() || this.paused) return;
        if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
        if (e.repeat) return; this.keys.add(e.code);
        if (e.code === 'KeyE') this.grabOrPick(this.hands.h[1].ctrl ? 1 : this.hands.h[0].ctrl ? 0 : null);
        if (e.code === 'KeyR') this.dropKey();
        if (e.code === 'KeyF') this.gripKey();
        if (e.code === 'KeyH') $('mhelp').hidden = !$('mhelp').hidden;
      },
      keyup: (e) => { this.keys.delete(e.code); if (e.code === 'Tab') this.showBoard(false); },
      blur: () => { this.keys.clear(); this.btn = [false, false]; for (const h of this.hands.h) h.ctrl = false; },
      ctx: (e) => e.preventDefault(),
      plc: () => { if (this.over) return; if (this.locked()) { this.paused = false; $('mpause').hidden = true; } else { this.paused = true; $('mpause').hidden = false; this.btn = [false, false]; for (const h of this.hands.h) h.ctrl = false; this.keys.clear(); } },
    };
    document.addEventListener('mousemove', H.mousemove); this.canvas.addEventListener('mousedown', H.mousedown); window.addEventListener('mouseup', H.mouseup); window.addEventListener('wheel', H.wheel, { passive: true });
    window.addEventListener('keydown', H.keydown); window.addEventListener('keyup', H.keyup); window.addEventListener('blur', H.blur); this.canvas.addEventListener('contextmenu', H.ctx); document.addEventListener('pointerlockchange', H.plc);
    $('mresume').onclick = () => this.lock(); $('mquit').onclick = $('mquit2').onclick = () => this.quit(); $('mrestart').onclick = () => { this.reset(); this.lock(); }; $('mreplay').onclick = () => { this.reset(); this.lock(); };
    $('mfx').onchange = () => { this.q = +$('mfx').value; store.set('fx', this.q); this.fx.setQuality(this.q, this.scene); };
    $('msens').oninput = () => { this.sens = +$('msens').value; store.set('sens', this.sens); };
    this.paused = true; $('mpause').hidden = false;
  }
  locked() { return this.forceLock || document.pointerLockElement === this.canvas; }
  lock() { try { const r = this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* refusé */ } }
  quit() {
    const H = this.handlers; document.removeEventListener('mousemove', H.mousemove); this.canvas.removeEventListener('mousedown', H.mousedown); window.removeEventListener('mouseup', H.mouseup); window.removeEventListener('wheel', H.wheel);
    window.removeEventListener('keydown', H.keydown); window.removeEventListener('keyup', H.keyup); window.removeEventListener('blur', H.blur); this.canvas.removeEventListener('contextmenu', H.ctx); document.removeEventListener('pointerlockchange', H.plc);
    if (this.net) { const so = this.net.sock; this.net = null; try { so.emit('mleave'); so.disconnect(); } catch { /* déjà fermé */ } }
    if (document.pointerLockElement) document.exitPointerLock(); $('mhud').hidden = true; $('mpause').hidden = true; $('mres').hidden = true; this.onQuit && this.onQuit();
  }
  showBoard(v) { const el = $('mboard'); el.hidden = !v; if (!v) return; const rows = this.rows(); el.innerHTML = `<table><tr><th>Combattant</th><th>Élim.</th><th>Morts</th></tr>${rows.slice(0, 12).map((r) => `<tr class="${this.isMe(r) ? 'me' : ''}"><td>${esc(r.name)}</td><td>${r.kills}</td><td>${r.deaths}</td></tr>`).join('')}</table>`; }
  feed(txt, cls) { const el = $('mfeed'), d = document.createElement('div'); d.className = cls || ''; d.textContent = txt; el.prepend(d); while (el.children.length > 6) el.lastChild.remove(); setTimeout(() => d.remove(), 4200); }
  center(txt, t = 2) { const el = $('mcenter'); el.textContent = txt; clearTimeout(this.ct); this.ct = setTimeout(() => { el.textContent = ''; }, t * 1000); }
  hitmark(big) { const el = $('mhit'); el.className = 'mhit on' + (big ? ' big' : ''); clearTimeout(this.ht); this.ht = setTimeout(() => { el.className = 'mhit'; }, 140); }
  sound(kind, vol) { if (this.net && this.host && this.remotes.size && this.evq.length < 80) this.evq.push(['s', kind, Math.round(vol * 100) / 100]); const a = this.audio || (this.audio = window.AudioContext ? new AudioContext() : null); if (!a || a.state !== 'running') { a?.resume?.(); return; } const t = a.currentTime, g = a.createGain(), v = Math.min(0.5, 0.08 + vol * 0.35); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'glass' ? 0.4 : 0.22)); g.connect(a.destination);
    if (kind === 'thud' || kind === 'cut' || kind === 'slash') { const len = Math.floor(a.sampleRate * 0.2), b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, kind === 'thud' ? 3 : 1.5); const s = a.createBufferSource(); s.buffer = b; const f = a.createBiquadFilter(); f.type = kind === 'thud' ? 'lowpass' : 'bandpass'; f.frequency.value = kind === 'thud' ? 380 : kind === 'cut' ? 1600 : 2600; s.connect(f); f.connect(g); s.start(t); }
    else { const o = a.createOscillator(); o.type = kind === 'glass' ? 'triangle' : 'square'; o.frequency.setValueAtTime(kind === 'clang' ? 1900 : kind === 'glass' ? 2600 : 600, t); o.frequency.exponentialRampToValueAtTime(kind === 'pick' ? 900 : 300, t + 0.2); o.connect(g); o.start(t); o.stop(t + 0.3); } }
  // ---------- dessin ----------
  draw(dt) {
    const c = this.camBasis(), cam = this.cam, P = this.player;
    this.shake = Math.max(0, (this.shake || 0) - dt); this.flash = Math.max(0, (this.flash || 0) - dt * 1.5);
    // CAMÉRA : position = les yeux (la capsule du corps), orientation = la souris. Les bras n'ont aucun effet sur la vue.
    // Seuls les chocs reçus la font réagir : une petite bascule lissée qui revient d'elle-même, et un léger tremblement amorti.
    const pu = this.punch || (this.punch = [0, 0]), kp = Math.min(1, dt * 7); pu[0] -= pu[0] * kp; pu[1] -= pu[1] * kp;
    this.shN = this.shN || [0, 0, 0]; for (let i = 0; i < 3; i++) this.shN[i] += ((Math.random() - 0.5) * this.shake - this.shN[i]) * Math.min(1, dt * 18);
    const bob = this.player.grounded ? Math.sin(this.time * 9) * Math.min(1, Math.hypot(P.v.x, P.v.z) / 6) * 0.012 : 0;   // très léger balancement de la marche
    if (this.me.alive) { cam.position.set(c.eye[0] + this.shN[0] * 0.03, c.eye[1] + this.shN[1] * 0.03 + bob, c.eye[2] + this.shN[2] * 0.03); cam.rotation.set(this.pitch + pu[0], this.yaw + pu[1], 0); }
    else { cam.position.y += (P.p.y + 0.35 - cam.position.y) * Math.min(1, dt * 3); cam.rotation.z += (0.6 - cam.rotation.z) * Math.min(1, dt * 3); }
    cam.fov = 78; cam.near = 0.03; cam.updateProjectionMatrix();
    const shadows = this.q > 0;
    for (const b of this.bots) drawBody(this.scene, b.f, shadows);
    for (const d of this.debris) drawBody(this.scene, d, false);
    for (const r of this.remotes.values()) if (r.pup.s) drawBody(this.scene, r.pup.f, shadows);
    for (const p of this.pups.values()) if (p.s) drawBody(this.scene, p.f, shadows);
    for (const it of this.items) placeItem(it);
    // mes bras : épaule → coude → main ; la main se ferme sur ce qu'elle tient
    for (const h of this.hands.h) {
      const it = h.item, dir = it ? (it.hand === h ? it.axis() : it.axis()) : vec.norm(vec.sub([h.p[0], h.p[1], h.p[2]], h.E)), up = it ? it.side() : c.up;
      this.arms.set(h.side, h.S, h.E, [h.p[0], h.p[1], h.p[2]], dir, up, h.grip, this.me.alive);
    }
    this.r.shadowMap.enabled = shadows; this.r.clear(); this.r.render(this.scene, cam);
    this.hud();
  }
  hud() {
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, me = this.me, hp = Math.max(0, Math.round(me.hp));
    $('mtop').innerHTML = `<span class="mtime${this.left < 20 ? ' low' : ''}">${fmt(this.left)}</span><span class="mkills">${this.stats.kills} élim.</span><span class="mscore2">${this.stats.score} pts</span>${this.net ? `<span class="mcode">Salon ${this.net.code} · ${this.remotes.size + this.pups.size + 1} joueur(s)</span>` : ''}`;
    $('mbl').innerHTML = `<div class="mhp${hp < 35 ? ' low' : ''}"><i style="width:${hp}%"></i></div><div class="mlab">${hp} PV${me.bleed > 0.3 ? ' · <span class="bleed">tu saignes</span>' : ''}</div>`;
    const hand = (h) => { const it = h.item, two = this.hands.h.some((q) => q.item && q.item.hand2 === h); return `<div class="mhand${h.ctrl ? ' on' : ''}"><small>${h.side ? 'Main droite (clic G)' : 'Main gauche (clic D)'}</small>${it ? esc(it.def.name) + (it.hand2 ? ' · 2 mains' : '') : two ? 'tient le manche' : h.grab ? (h.grab.label === 'un morceau' ? 'un morceau' : 'agrippe ' + esc(h.grab.label || '?')) + this.grabInfo(h.grab) : 'vide (poing)'}</div>`; };
    $('mbr').innerHTML = hand(this.hands.h[0]) + hand(this.hands.h[1]);
    $('mflash').style.opacity = String(Math.min(0.75, this.flash || 0) + (hp < 30 && me.alive ? 0.25 : 0));
  }
  // état de ce qu'on tient (affiché sous la main) : force de la poigne utilisée, et ce qu'on fait subir à l'adversaire
  grabInfo(g) {
    const o = g.body && this.ctrlOf(g.body), f = `<br><span class="mgrip"><i style="width:${Math.round((g.sat || 0) * 100)}%"></i></span>`;
    if (!o) return f;
    const st = o.state === 'down' ? (o.downPin > 0 ? 'plaqué au sol' : 'au sol') : o.pinT > 0.2 ? 'plaqué au mur' : Math.hypot(...o.sway) > 0.14 ? 'déséquilibré' : o.strF ? 'se débat' : '';
    return (st ? ` · <b>${st}</b>` : '') + f;
  }
  dispose() { this.quit(); }
}
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
