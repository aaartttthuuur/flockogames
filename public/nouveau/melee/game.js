// MÊLÉE — mode solo de Flocko Ops : combat physique à la première personne contre des adversaires qui arrivent sans cesse.
// Modules : body (ragdoll actif + découpe), slice (maillages), items (armes et objets physiques), hands (mains du joueur),
// combat (contacts et dégâts), bots (adversaires), nav (déplacements), fx (sang, traces), render (dessin). Ici : la partie.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildWorld } from '../world3d.js';
import { World, Player, PLAYER } from '../physics.js';
import { J, vec, segSeg } from './body.js';
import { Item, ITEMS, WEAPON_IDS } from './items.js';
import { PlayerHands, HAND } from './hands.js';
import { sweepHits, resolveHit, hitPlayerCapsule } from './combat.js';
import { Bot } from './bots.js';
import { Nav } from './nav.js';
import { Fx, QUALITY } from './fx.js';
import { Doors } from './doors.js';
import { drawBody, removeBody, itemMesh, placeItem, FirstPersonArms, palette, addWound } from './render.js';

const ROUND = 180, DT = 1 / 60;
const SKINS = [0xe8b894, 0xc68e64, 0x8d5a3b, 0xf1c9a5, 0x6b4430], SHIRTS = [0x2f6db0, 0xb03a2e, 0x2e8b57, 0x8e44ad, 0xd68910, 0x34495e, 0x16a085, 0x7f8c8d], PANTS = [0x2c3e50, 0x34302b, 0x1b2631, 0x5d4037, 0x283747];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem('melee-' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('melee-' + k, JSON.stringify(v)); } catch { /* stockage indisponible */ } } };

export class MeleeGame {
  constructor({ renderer, camera, canvas, touch, name, onQuit }) {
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
    this.bots = []; this.debris = []; this.items = []; this.fx.clear(); this.time = 0; this.left = ROUND; this.over = false; this.spawnT = 1.2; this.navT = 0;
    this.stats = { kills: 0, deaths: 0, cuts: 0, heads: 0, slams: 0, score: 0, combo: 0, comboT: 0, best: 0 };
    this.board = new Map(); this.board.set('me', { name: this.playerName, kills: 0, deaths: 0, me: true });
    this.spawnItems();
    const P = this.player = new Player(this.phys, 0, 0.1, 0); P.fallY = -30;
    this.me = { isPlayer: true, alive: true, hp: 100, bleed: 0, get pos() { return P.p; }, name: this.playerName, kills: 0 };
    this.hands = new PlayerHands(this.phys); this.spawnPlayer();
    $('mres').hidden = true; this.helpHidden = false; $('mhelp').hidden = false; this.feed('Survis et élimine un maximum d\'adversaires avant la fin du temps !', 'info');
  }
  spawnPlayer() {
    const zones = [[-31, 0], [31, 0], [0, -22], [0, 22], [-17, -26], [17, 26]], z = pick(zones), k = this.nav.near(z[0], z[1], 8), c = k >= 0 ? this.nav.center(k) : z;
    this.player.teleport(c[0], 0.1, c[1]); this.yaw = Math.random() * 6.28; this.pitch = -0.1; this.me.alive = true; this.me.hp = 100; this.me.bleed = 0; this.deadT = 0;
    for (const h of this.hands.h) { if (h.item) this.release(h); h.grab = null; }
    this.hands.place(this.camBasis()); this.lastBody = null;
  }
  fighters() { return [this.me, ...this.bots.filter((b) => b.alive)]; }
  nearestFreeItem(x, z, r, bot) { let best = null, bd = r; for (const it of this.items) { if (it.hand || it.def.prop && bot || it.kind === 'broken' && bot) continue; const d = Math.hypot(it.p[0] - x, it.p[2] - z); if (d < bd && it.p[1] < 1.3) { bd = d; best = it; } } return best; }
  onPick() {}
  spawnBot() {
    const P = this.player.p, test = (c) => this.phys.raycast([P.x, P.y + 1.6, P.z], vec.norm([c[0] - P.x, 1.0 - 1.6 - P.y, c[1] - P.z]), Math.hypot(c[0] - P.x, c[1] - P.z)) < Infinity;
    if (this.nav.dist[this.nav.near(P.x, P.z)] !== 0) this.nav.flow(P.x, P.z);
    let k = this.nav.spawnCell(24, 60, test); if (k < 0) k = this.nav.spawnCell(18, 90); if (k < 0) k = this.nav.spawnCell(8, 400); if (k < 0) return;
    const [x, z] = this.nav.center(k), b = new Bot(this, palette(pick(SKINS), pick(SHIRTS), pick(PANTS)), x, z, Math.atan2(-(P.x - x), -(P.z - z)));
    if (Math.random() < 0.45) { const it = this.addItem(pick(WEAPON_IDS), x, 1, z, 0); b.pickUp(it); }
    this.bots.push(b); this.board.set(b, { name: b.name, kills: 0, deaths: 0 });
  }
  // ---------- caméra ----------
  camBasis() {
    const P = this.player.p, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fwd = [-sy * cp, sp, -cy * cp], right = [cy, 0, -sy], up = [sy * sp, cp, cy * sp];
    return { eye: [P.x, P.y + (this.player.h - 0.13), P.z], fwd, right, up, bfwd: [-sy, 0, -cy], bright: [cy, 0, -sy] };
  }
  // ---------- boucle ----------
  frame(dt) {
    if (!this.paused && !this.over) {
      this.acc += dt; let n = 0;
      while (this.acc >= DT && n < 4) { this.tick(DT); this.acc -= DT; n++; }
      if (n === 4) this.acc = 0;
    }
    this.draw(dt);
  }
  tick(dt) {
    this.time += dt; this.left = Math.max(0, ROUND - this.time);
    if (this.time > 30 && !this.helpHidden) { this.helpHidden = true; $('mhelp').hidden = true; }
    if (this.left <= 0) return this.end();
    const P = this.player, k = (c) => this.keys.has(c), me = this.me;
    // joueur : déplacement
    if (me.alive) {
      P.update(dt, { fwd: (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0), right: (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0), yaw: this.yaw, pitch: this.pitch, jump: k('Space'), sprint: k('ShiftLeft') || k('ShiftRight'), crouch: k('KeyC') || k('ControlLeft') });
      me.hp -= me.bleed * dt; me.bleed = Math.max(0, me.bleed - dt * 0.15); if (me.hp < 100 && me.bleed <= 0 && this.time - (me.hurtT || 0) > 6) me.hp = Math.min(100, me.hp + dt * 4);
      if (me.hp <= 0) this.playerDie();
    } else { this.deadT -= dt; if (this.deadT <= 0) this.spawnPlayer(); }
    // séparation des corps (capsules)
    const caps = [this.player, ...this.bots.filter((b) => b.alive && b.state !== 'down').map((b) => b.cap)];
    for (let i = 0; i < caps.length; i++) for (let j = i + 1; j < caps.length; j++) { const a = caps[i].p, b = caps[j].p, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = 0.62; if (d < m && d > 1e-4 && Math.abs(a.y - b.y) < 1.5) { const px = dx / d * (m - d) / 2, pz = dz / d * (m - d) / 2; a.x -= px; a.z -= pz; b.x += px; b.z += pz; } }
    // mains du joueur et objets tenus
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
    // saisie : la partie du corps attrapée suit la main
    for (const h of this.hands.h) if (h.grab) {
      const g = h.grab, B = g.body; if (!B.live[g.i] || (B.owner && !B.owner.alive && !B.debris && false)) { h.grab = null; continue; }
      const j = g.i * 3, kk = B.debris ? 0.55 : 0.35;
      B.p[j] += (h.p[0] - B.p[j]) * kk; B.p[j + 1] += (h.p[1] - B.p[j + 1]) * kk; B.p[j + 2] += (h.p[2] - B.p[j + 2]) * kk;
      if (B.owner && B.owner.alive) {
        // on tire l'adversaire : tout son corps suit (sa capsule est entraînée), il perd l'équilibre d'autant plus vite qu'on le secoue
        const o = B.owner, px = h.p[0] - B.p[j], pz = h.p[2] - B.p[j + 2];
        if (o.state !== 'down') { o.cap.v.x += px * 40 * dt; o.cap.v.z += pz * 40 * dt; }
        o.balance -= dt * (0.8 + Math.hypot(...h.v) * 0.45); o.f.strength = Math.min(o.f.strength, 0.3); o.atk = null;
        if (o.balance < 0) o.knock(1.4); o.grabbedBy = this.me; o.grabT = this.time;
      }
      // le poids de l'adversaire retient la main
      h.p[0] += (B.p[j] - h.p[0]) * 0.25; h.p[1] += (B.p[j + 1] - h.p[1]) * 0.25; h.p[2] += (B.p[j + 2] - h.p[2]) * 0.25;
    }
    // adversaires
    for (const b of this.bots) {
      b.step(dt);
      for (const h of b.hands) if (h.item && h.item.hand === h) { const gp = b.gripPoint(h); if (!gp) { b.drop(h.side); continue; } const hit = h.item.step(dt, this.phys, { p: gp, dir: h.dir, edge: h.edge, k: b.state === 'down' ? 0.15 : 1 }); if (hit > 0.06) this.clang(h.item, hit / dt); }
      // chocs contre le décor (projeté, poussé contre un mur) : dégâts selon la violence
      const v = (b.f.hit || 0) / dt; if (b.alive && v > 3.2 && this.time - (b.slamT || 0) > 0.4 && (b.state === 'down' || b.grabbedBy)) { b.slamT = this.time; const dmg = (v - 3.2) * 9; b.hp -= dmg; b.hurt(dmg * 2, false); this.fx.blood(b.f.center(), [0, 1, 0], 2, Math.min(14, dmg)); const who = b.grabbedBy && this.time - (b.grabT || 0) < 1.5 ? this.me : null; if (who) { b.lastHit = who; this.stats.slams++; this.addScore(10, 'Projeté contre le décor'); } }
    }
    // portes : poussées par les corps (capsules), les mains, les morceaux et les adversaires au sol
    const circ = [{ x: this.player.p.x, z: this.player.p.z, r: 0.38, vx: this.player.v.x, vz: this.player.v.z }];
    for (const h of this.hands.h) circ.push({ x: h.p[0], z: h.p[2], r: 0.06, vx: h.v[0], vz: h.v[2] });
    for (const b of this.bots) { if (b.state !== 'down' && b.alive) circ.push({ x: b.cap.p.x, z: b.cap.p.z, r: 0.38, vx: b.cap.v.x, vz: b.cap.v.z }); else { const c2 = b.f.center(); circ.push({ x: c2[0], z: c2[2], r: 0.3, vx: 0, vz: 0 }); } }
    this.doors.step(dt, circ);
    // objets libres et morceaux
    for (const it of this.items) if (!it.hand) { const hit = it.step(dt, this.phys, null); if (hit > 0.08 && it.def.breaks && hit / dt > 5) this.breakItem(it); }
    for (const d of this.debris) { d.age += dt; if (d.age < 30) d.step(dt, this.phys); if (d.bleed > 0 && Math.random() < dt * 6 * d.bleed) { const q = d.get(0); this.fx.blood(q, [0, -1, 0], 0.5, 1); d.bleed -= dt * 0.3; } }
    // COMBAT : chaque arme (et chaque poing) qui bouge contre chaque corps à portée
    const bodies = [...this.bots.map((b) => b.f), ...this.debris];
    const swing = (it, owner) => { if (Math.hypot(...it.vT) + Math.hypot(...it.vG) < 3 || it.pickT > this.time) return; sweepHits(it, bodies, (body, bone, h, G, T) => this.hit(it, owner, body, bone, h, G, T)); };
    if (me.alive) for (const h of this.hands.h) { const it = h.item || (!h.grab ? h.fist : null); if (it && (it.hand === h || it === h.fist)) { it.owner = 'player'; swing(it, this.me); } }
    for (const b of this.bots) if (b.alive) for (const h of b.hands) {
      const it = h.item; if (!it || it.hand !== h) continue; it.owner = b.f; swing(it, b);
      if (me.alive && b.state !== 'down') { const r = hitPlayerCapsule(it, { x: this.player.p.x, y: this.player.p.y, z: this.player.p.z, h: this.player.h, vx: this.player.v.x, vz: this.player.v.z }, dt); if (r && this.time - (b.hitMeT || 0) > 0.35) { b.hitMeT = this.time; this.playerHurt(r, b); } }
    }
    // poings des adversaires désarmés
    for (const b of this.bots) if (b.alive && b.atk && b.state !== 'down') for (const h of b.hands) if (!h.item && b.atk.h === h.side) { const gp = b.gripPoint(h); if (!gp || !me.alive) continue; const P2 = this.player.p, dx = gp[0] - P2.x, dz = gp[2] - P2.z; if (Math.hypot(dx, dz) < 0.42 && gp[1] > P2.y + 0.8 && gp[1] < P2.y + 1.9 && Math.hypot(...h.v) > 2.5 && this.time - (b.hitMeT || 0) > 0.4) { b.hitMeT = this.time; this.playerHurt({ dmg: 6 + Math.hypot(...h.v), dir: vec.norm(h.v), part: gp[1] > P2.y + 1.5 ? 'head' : 'torso' }, b); } }
    // objets lancés
    for (const it of this.items) if (!it.hand && it.thrownBy && Math.hypot(...it.vT) > 5) sweepHits(it, bodies, (body, bone, h, G, T) => this.hit(it, it.thrownBy, body, bone, h, G, T));
    // apparitions : de plus en plus d'adversaires au fil de la manche
    this.navT -= dt; if (this.navT <= 0) { this.navT = 0.4; this.nav.flow(this.player.p.x, this.player.p.z); }
    const alive = this.bots.filter((b) => b.alive).length, want = Math.min(6, 3 + Math.floor(this.time / 45));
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
  // ---------- contacts ----------
  hit(it, attacker, body, bone, h, G, T) {
    const owner = body.owner, res = resolveHit(this, it, body, bone, h, G, T, DT); if (!res) return;
    const p = h.b, dir = vec.norm(vec.sub(it.vel(h.s), [0, 0, 0]));
    if (res.cut) {
      const piece = res.piece; piece.bleed = 3; this.debris.push(piece);
      this.fx.blood(p, dir, 3.5, 22); this.fx.blood(p, [0, 1, 0], 2, 8);
      if (owner) {
        owner.hp -= res.dmg; owner.lastHit = attacker; owner.hurt(res.E * 0.6, false);
        if (attacker === this.me) { this.stats.cuts++; if (res.zone === 'neck') { this.stats.heads++; this.addScore(60, 'DÉCAPITATION !'); } else this.addScore(20, bone.name.replace(/ (gauche|droite?)$/, '') + ' tranché'); this.hitmark(true); }
        if (res.zone === 'neck') { owner.hp = -1; this.kill(owner, attacker); }
      } else if (attacker === this.me) this.hitmark(false);
      this.sound('cut', Math.min(1, res.E / 60));
      return;
    }
    if (owner) {
      owner.hp -= res.dmg; owner.lastHit = attacker; owner.hurt(res.E, res.ko);
      if (res.kind !== 'blunt') { this.fx.blood(p, dir, 2.5, Math.min(12, 2 + res.dmg * 0.4)); const F = body.frame(bone); addWound(bone, [vec.dot(vec.sub(p, F.o), F.x), vec.dot(vec.sub(p, F.o), F.y), vec.dot(vec.sub(p, F.o), F.z)], 0.04 + Math.min(0.06, res.dmg * 0.002), [vec.dot(dir, F.x) * -1, 0, vec.dot(dir, F.z) * -1]); }
      else if (res.dmg > 8) this.fx.blood(p, dir, 1.5, Math.min(6, res.dmg * 0.2));
      if (attacker === this.me) { this.hitmark(false); this.addScore(Math.round(res.dmg / 4), null); if (res.ko) this.feed(`${owner.name} est assommé`, 'info'); }
      this.sound(res.kind === 'blunt' ? 'thud' : 'slash', Math.min(1, res.E / 50));
    } else { this.fx.blood(p, dir, 1, 3); this.sound('thud', 0.3); }
    if (it.def.breaks && res.kind === 'blunt' && res.E > 12) this.breakItem(it);
  }
  playerHurt(r, b) {
    const me = this.me; me.hp -= r.dmg; me.hurtT = this.time; me.lastHit = b; if (r.dmg > 12) me.bleed += r.dmg * 0.02;
    this.player.v.x += r.dir[0] * Math.min(5, r.dmg * 0.25); this.player.v.z += r.dir[2] * Math.min(5, r.dmg * 0.25);
    this.shake = Math.min(0.5, 0.12 + r.dmg * 0.012); this.flash = Math.min(1, 0.3 + r.dmg / 40); this.pitch += (Math.random() - 0.5) * r.dmg * 0.006; this.yaw += (Math.random() - 0.5) * r.dmg * 0.008;
    const c = this.camBasis(); this.fx.blood([c.eye[0] + c.fwd[0] * 0.4, c.eye[1] - 0.3, c.eye[2] + c.fwd[2] * 0.4], r.dir, 2, Math.min(10, r.dmg * 0.4));
    this.sound(r.part === 'head' ? 'thud' : 'slash', 0.6);
    if (me.hp <= 0) this.playerDie(b);
  }
  playerDie(b) {
    const me = this.me; if (!me.alive) return; me.alive = false; this.deadT = 3.2; this.stats.deaths++; this.board.get('me').deaths++;
    const k = b || me.lastHit; if (k && k.name) { k.kills++; const e = this.board.get(k); if (e) e.kills++; this.feed(`${k.name} t'a éliminé`, 'bad'); }
    for (const h of this.hands.h) { if (h.item) this.release(h); h.grab = null; }
    this.center('Tu es mort… retour dans 3 s');
  }
  kill(bot, by) {
    if (!bot.alive) return; bot.alive = false; bot.deadT = this.time; bot.f.dead = true; bot.f.strength = 0; for (const h of bot.hands) bot.drop(h.side);
    const e = this.board.get(bot); if (e) e.deaths++;
    if (by === this.me) {
      this.stats.kills++; this.board.get('me').kills++; this.stats.combo++; this.stats.comboT = 5; this.stats.best = Math.max(this.stats.best, this.stats.combo);
      const bonus = this.stats.combo > 1 ? ` · série x${this.stats.combo}` : ''; this.addScore(100 * Math.max(1, this.stats.combo), null); this.feed(`Tu as éliminé ${bot.name}${bonus}`, 'good');
    } else if (by && by.name) { by.kills++; const be = this.board.get(by); if (be) be.kills++; this.feed(`${by.name} a éliminé ${bot.name}`, 'info'); }
    else this.feed(`${bot.name} a succombé à ses blessures`, 'info');
  }
  clang(it, v) { if (v < 4) return; if (it.def.edge > 0.3 || it.kind === 'pipe' || it.kind === 'pan') this.fx.sparks(it.T, Math.min(10, v)); this.sound('clang', Math.min(1, v / 12)); if (it.def.breaks && v > 6) this.breakItem(it); }
  breakItem(it) {
    if (it.kind !== 'bottle') return; this.fx.sparks(it.T, 6); this.sound('glass', 1);
    const h = it.hand; it.kind = 'broken'; it.def = ITEMS.broken; it.L = it.def.L; it.TS = Math.hypot(it.L, it.S); this.scene.remove(it.mesh); it.mesh = itemMesh('broken'); this.scene.add(it.mesh); if (h) it.hand = h;
  }
  drip(bot) { const c = bot.f.center(); this.fx.blood([c[0], c[1] - 0.3, c[2]], [0, -1, 0], 0.4, 1); }
  addScore(n, txt) { this.stats.score += n; if (txt) this.feed(txt + (n ? ` +${n}` : ''), 'good'); }
  // ---------- saisir / lâcher ----------
  grabOrPick(side) {
    const me = this.me; if (!me.alive) return; const H = this.hands.h, c = this.camBasis();
    let h = side != null ? H[side] : H[1].item || H[1].grab ? H[0] : H[1]; if (h.item || h.grab) h = H.find((q) => !q.item && !q.grab) || h;
    if (h.item || h.grab) return this.center('Les deux mains sont prises (R pour lâcher)', 1.2);
    // un objet : celui que vise le regard (rayon de 2,2 m), ou à défaut le plus proche de la main
    const ray = [c.eye, [c.eye[0] + c.fwd[0] * 2.2, c.eye[1] + c.fwd[1] * 2.2, c.eye[2] + c.fwd[2] * 2.2]];
    let best = null, bs = 1e9;
    for (const it of this.items) {
      if (it.hand) continue; const q = segSeg(ray[0], ray[1], it.G, it.T), dh = Math.hypot(it.p[0] - h.p[0], it.p[1] - h.p[1], it.p[2] - h.p[2]);
      const s1 = q.d < 0.45 ? q.d + q.s * 0.25 : dh < 0.5 ? dh + 0.2 : 1e9; if (s1 < bs) { bs = s1; best = it; }
    }
    if (best) { this.take(h, best); return; }
    // un adversaire (ou un morceau) : la partie du corps visée la plus proche
    let bb = null, bi = -1, bd = 0.5;
    for (const B of [...this.bots.map((b) => b.f), ...this.debris]) for (let i = 0; i < B.n; i++) {
      if (!B.live[i]) continue; const q = B.get(i), d = vec.sub(q, c.eye), along = Math.max(0, Math.min(1.8, vec.dot(d, c.fwd))), off = Math.hypot(d[0] - c.fwd[0] * along, d[1] - c.fwd[1] * along, d[2] - c.fwd[2] * along);
      if (vec.dot(d, c.fwd) < 0 || Math.hypot(...d) > 1.9) continue; const s1 = off + along * 0.05; if (s1 < bd) { bd = s1; bb = B; bi = i; }
    }
    if (bb && bb.owner && bb.owner.alive) { bb.owner.balance -= 0.35; bb.owner.atk = null; }
    if (bb) { h.grab = { body: bb, i: bi }; this.feed(bb.debris ? 'Tu ramasses un morceau' : `Tu attrapes ${bb.owner.name}`, 'info'); return; }
    this.center('Rien à prendre ici', 0.8);
  }
  take(h, it) {
    if (it.def.two && !it.def.prop) { /* une main d'abord ; F pour la prendre à deux mains */ }
    h.item = it; it.hand = h; it.owner = 'player'; it.thrownBy = null; it.sleep = 0; it.pickT = this.time + 0.25; it.pick0 = it.G;
    if (it.def.prop) { const o = this.hands.h[1 - h.side]; if (!o.item && !o.grab) it.hand2 = o; }
    this.feed(`${it.def.name} en main ${h.side ? 'droite' : 'gauche'}`, 'info'); this.sound('pick', 0.5);
  }
  release(h, toss = true) {
    if (h.grab) {
      // lâcher en plein geste : l'élan de la main passe dans le corps attrapé (on le projette)
      const B = h.grab.body, k = B.debris ? 0.9 : 0.55, v = h.v; h.grab = null;
      if (toss && Math.hypot(...v) > 2) for (let i = 0; i < B.n; i++) if (B.live[i]) B.kick(i, [v[0] * k, v[1] * k * 0.6 + 0.8, v[2] * k], DT);
      if (B.owner && B.owner.alive && Math.hypot(...v) > 3) B.owner.knock(1.6);
      return;
    }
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
  end() {
    if (this.over) return; this.over = true; document.exitPointerLock?.();
    const rows = [...this.board.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths), rank = rows.findIndex((r) => r.me) + 1;
    const rec = store.get('records', []); rec.push({ score: this.stats.score, kills: this.stats.kills, date: Date.now() }); rec.sort((a, b) => b.score - a.score); store.set('records', rec.slice(0, 5));
    const bestScore = rec[0].score;
    $('mresTitle').textContent = rank === 1 && this.stats.kills > 0 ? 'Victoire !' : rank === 1 ? 'Égalité en tête' : `${rank}ᵉ sur ${rows.length}`;
    $('mresBody').innerHTML = `<div class="mstats"><b>${this.stats.kills}</b> éliminations · <b>${this.stats.cuts}</b> membres tranchés · <b>${this.stats.heads}</b> décapitations · <b>${this.stats.slams}</b> projections · série max <b>x${this.stats.best}</b> · morts <b>${this.stats.deaths}</b></div>
      <div class="mscore">Score <b>${this.stats.score}</b>${this.stats.score >= bestScore ? ' · nouveau record !' : ` · record ${bestScore}`}</div>
      <table class="mrank"><tr><th>#</th><th>Combattant</th><th>Élim.</th><th>Morts</th></tr>${rows.slice(0, 12).map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.kills}</td><td>${r.deaths}</td></tr>`).join('')}</table>`;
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
        <div class="overlay" id="mpause" hidden><div class="panel"><p class="kicker">Mêlée · solo</p><h1>Pause</h1><button type="button" id="mresume" class="play">Cliquer pour jouer</button>
          <label class="mset">Effets (sang, particules) <select id="mfx">${QUALITY.map((q, i) => `<option value="${i}">${q.name}</option>`).join('')}</select></label>
          <label class="mset">Vitesse des mains <input id="msens" type="range" min="0.5" max="2" step="0.1"></label>
          <button type="button" id="mrestart" class="ghost">Recommencer la manche</button><button type="button" id="mquit" class="ghost">Quitter</button></div></div>
        <div class="overlay results" id="mres" hidden><div class="panel wide"><p class="kicker">Fin de la manche</p><h1 id="mresTitle"></h1><div id="mresBody"></div><div class="actions"><button type="button" id="mreplay" class="play">Rejouer</button><button type="button" id="mquit2" class="ghost">Quitter</button></div></div></div>`;
      document.body.appendChild(d);
    }
    $('mhud').hidden = false; $('mfx').value = String(this.q); $('msens').value = String(this.sens);
  }
  bind() {
    const H = this.handlers = {
      mousemove: (e) => {
        if (!this.locked() || this.paused) return;
        const dx = e.movementX, dy = e.movementY, s = this.sens;
        if (this.btn[0] || this.btn[1]) {
          for (const side of [0, 1]) if (this.btn[side === 1 ? 0 : 1]) { const [ox, oy] = this.hands.move(side, dx * s, dy * s); this.yaw -= ox * 1.4; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + oy * 1.2)); }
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
    if (document.pointerLockElement) document.exitPointerLock(); $('mhud').hidden = true; $('mpause').hidden = true; $('mres').hidden = true; this.onQuit && this.onQuit();
  }
  showBoard(v) { const el = $('mboard'); el.hidden = !v; if (!v) return; const rows = [...this.board.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths); el.innerHTML = `<table><tr><th>Combattant</th><th>Élim.</th><th>Morts</th></tr>${rows.slice(0, 12).map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${esc(r.name)}</td><td>${r.kills}</td><td>${r.deaths}</td></tr>`).join('')}</table>`; }
  feed(txt, cls) { const el = $('mfeed'), d = document.createElement('div'); d.className = cls || ''; d.textContent = txt; el.prepend(d); while (el.children.length > 6) el.lastChild.remove(); setTimeout(() => d.remove(), 4200); }
  center(txt, t = 2) { const el = $('mcenter'); el.textContent = txt; clearTimeout(this.ct); this.ct = setTimeout(() => { el.textContent = ''; }, t * 1000); }
  hitmark(big) { const el = $('mhit'); el.className = 'mhit on' + (big ? ' big' : ''); clearTimeout(this.ht); this.ht = setTimeout(() => { el.className = 'mhit'; }, 140); }
  sound(kind, vol) { const a = this.audio || (this.audio = window.AudioContext ? new AudioContext() : null); if (!a || a.state !== 'running') { a?.resume?.(); return; } const t = a.currentTime, g = a.createGain(), v = Math.min(0.5, 0.08 + vol * 0.35); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'glass' ? 0.4 : 0.22)); g.connect(a.destination);
    if (kind === 'thud' || kind === 'cut' || kind === 'slash') { const len = Math.floor(a.sampleRate * 0.2), b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, kind === 'thud' ? 3 : 1.5); const s = a.createBufferSource(); s.buffer = b; const f = a.createBiquadFilter(); f.type = kind === 'thud' ? 'lowpass' : 'bandpass'; f.frequency.value = kind === 'thud' ? 380 : kind === 'cut' ? 1600 : 2600; s.connect(f); f.connect(g); s.start(t); }
    else { const o = a.createOscillator(); o.type = kind === 'glass' ? 'triangle' : 'square'; o.frequency.setValueAtTime(kind === 'clang' ? 1900 : kind === 'glass' ? 2600 : 600, t); o.frequency.exponentialRampToValueAtTime(kind === 'pick' ? 900 : 300, t + 0.2); o.connect(g); o.start(t); o.stop(t + 0.3); } }
  // ---------- dessin ----------
  draw(dt) {
    const c = this.camBasis(), cam = this.cam, P = this.player;
    this.shake = Math.max(0, (this.shake || 0) - dt); this.flash = Math.max(0, (this.flash || 0) - dt * 1.5);
    // le haut du corps suit les bras : un geste rapide (surtout avec une arme lourde) entraîne un peu la vue
    let sw = 0, sp = 0; for (const h of this.hands.h) { const m = 0.4 + (h.item ? h.item.def.mT + h.item.def.mG : 0); sw += vec.dot(h.v, c.right) * m; sp += h.v[1] * m; }
    this.sway = (this.sway || 0) + (Math.max(-1, Math.min(1, sw * 0.012)) - (this.sway || 0)) * Math.min(1, dt * 6); this.swayP = (this.swayP || 0) + (Math.max(-1, Math.min(1, sp * 0.008)) - (this.swayP || 0)) * Math.min(1, dt * 6);
    if (this.me.alive) { cam.position.set(c.eye[0] + (Math.random() - 0.5) * this.shake * 0.08 + c.right[0] * this.sway * 0.04, c.eye[1] + (Math.random() - 0.5) * this.shake * 0.08, c.eye[2] + c.right[2] * this.sway * 0.04); cam.rotation.set(this.pitch + this.swayP * 0.05, this.yaw - this.sway * 0.06, -this.sway * 0.05); }
    else { cam.position.y += (P.p.y + 0.35 - cam.position.y) * Math.min(1, dt * 3); cam.rotation.z += (0.6 - cam.rotation.z) * Math.min(1, dt * 3); }
    cam.fov = 78; cam.near = 0.03; cam.updateProjectionMatrix();
    const shadows = this.q > 0;
    for (const b of this.bots) drawBody(this.scene, b.f, shadows);
    for (const d of this.debris) drawBody(this.scene, d, false);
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
    $('mtop').innerHTML = `<span class="mtime${this.left < 20 ? ' low' : ''}">${fmt(this.left)}</span><span class="mkills">${this.stats.kills} élim.</span><span class="mscore2">${this.stats.score} pts</span>`;
    $('mbl').innerHTML = `<div class="mhp${hp < 35 ? ' low' : ''}"><i style="width:${hp}%"></i></div><div class="mlab">${hp} PV${me.bleed > 0.3 ? ' · <span class="bleed">tu saignes</span>' : ''}</div>`;
    const hand = (h) => { const it = h.item, two = this.hands.h.some((q) => q.item && q.item.hand2 === h); return `<div class="mhand${h.ctrl ? ' on' : ''}"><small>${h.side ? 'Main droite (clic G)' : 'Main gauche (clic D)'}</small>${it ? esc(it.def.name) + (it.hand2 ? ' · 2 mains' : '') : two ? 'tient le manche' : h.grab ? (h.grab.body.debris ? 'un morceau' : 'agrippe ' + esc(h.grab.body.owner.name)) : 'vide (poing)'}</div>`; };
    $('mbr').innerHTML = hand(this.hands.h[0]) + hand(this.hands.h[1]);
    $('mflash').style.opacity = String(Math.min(0.75, this.flash || 0) + (hp < 30 && me.alive ? 0.25 : 0));
  }
  dispose() { this.quit(); }
}
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
