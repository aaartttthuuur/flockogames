'use strict';

// FLOCKO BASTON — simulation serveur.
// Chaque combattant est un ragdoll de 15 particules (intégration de Verlet + contraintes de distance).
// Conscient, des « muscles » (ressorts vers une pose animée) le tiennent debout, le font marcher, lever les bras,
// frapper. Assommé, les muscles lâchent : le corps devient une poupée de chiffon qu'on peut traîner, soulever et jeter.
// Les mains peuvent agripper le décor (s'accrocher, grimper) ou n'importe quelle partie d'un autre combattant.

const { KILL_Y, levelById } = require('./levels');

const DT = 1 / 60, SUB = 2, HS = DT / SUB, GRAV = 19;
const HEAD = 0, NE = 1, PE = 2, LS = 3, LE = 4, LH = 5, RS = 6, RE = 7, RH = 8, LHP = 9, LK = 10, LF = 11, RHP = 12, RK = 13, RF = 14;
const NJ = 15;
// pose de repos locale (x droite, y haut, z avant), origine au sol sous le bassin
const REST = [
  [0, 1.58, 0.02], [0, 1.2, 0], [0, 0.8, 0],
  [-0.32, 1.22, 0], [-0.44, 0.96, 0.06], [-0.48, 0.72, 0.12],
  [0.32, 1.22, 0], [0.44, 0.96, 0.06], [0.48, 0.72, 0.12],
  [-0.16, 0.68, 0], [-0.17, 0.38, 0.04], [-0.18, 0.1, 0.06],
  [0.16, 0.68, 0], [0.17, 0.38, 0.04], [0.18, 0.1, 0.06],
];
const RAD = [0.27, 0.3, 0.3, 0.13, 0.1, 0.13, 0.13, 0.1, 0.13, 0.15, 0.11, 0.12, 0.15, 0.11, 0.12];
const STAND = 0.8;   // hauteur du bassin debout
const LINKS = [[HEAD, NE], [NE, PE], [NE, LS], [NE, RS], [LS, RS], [PE, LHP], [PE, RHP], [LHP, RHP], [LS, LHP], [RS, RHP], [LS, RHP], [RS, LHP], [HEAD, LS], [HEAD, RS], [HEAD, PE], [LS, LE], [LE, LH], [RS, RE], [RE, RH], [LHP, LK], [LK, LF], [RHP, RK], [RK, RF]]
  .map(([a, b]) => [a, b, Math.hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1], REST[a][2] - REST[b][2])]);
const MINL = [[LS, LH, 0.25], [RS, RH, 0.25], [LHP, LF, 0.36], [RHP, RF, 0.36], [LF, RF, 0.18], [LH, RH, 0.12]];
const TORSO = [HEAD, NE, PE, LS, RS, LHP, RHP];
const HANDS = [LH, RH], ELBOWS = [LE, RE], SHOULDERS = [LS, RS];

// entrées (bits)
const B = { run: 1, jump: 2, armL: 4, armR: 8, punch: 16, kick: 32 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- décor ----------
class World {
  constructor(levelId) {
    this.level = levelById(levelId);
    this.t = 0;
    this.boxes = this.level.boxes.filter(o => !o.deco).map((o) => {
      const [cx, cy, cz, sx, sy, sz] = o.b;
      return { c0: [cx, cy, cz], c: [cx, cy, cz], h: [sx / 2, sy / 2, sz / 2], v: [0, 0, 0], move: o.move || null, belt: o.belt || null, fr: o.fr ?? 1 };
    });
    this.dyn = this.boxes.filter(b => b.move);
  }
  step(dt) {
    this.t += dt;
    for (const b of this.dyn) {
      const m = b.move, i = m.ax === 'x' ? 0 : m.ax === 'y' ? 1 : 2, w = 2 * Math.PI / m.period;
      const prev = b.c[i];
      b.c[i] = b.c0[i] + Math.sin(this.t * w + m.phase) * m.amp;
      b.v = [0, 0, 0]; b.v[i] = (b.c[i] - prev) / dt;
    }
  }
  // dessus le plus haut sous (x, z) et sous yMax
  groundAt(x, z, yMax, pad = 0.12) {
    let best = null;
    for (const b of this.boxes) {
      const top = b.c[1] + b.h[1];
      if (top > yMax) continue;
      if (Math.abs(x - b.c[0]) > b.h[0] + pad || Math.abs(z - b.c[2]) > b.h[2] + pad) continue;
      if (!best || top > best.y) best = { y: top, box: b };
    }
    return best;
  }
  closest(p) {
    let best = null;
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      const q = [0, 1, 2].map(k => clamp(p[k], b.c[k] - b.h[k], b.c[k] + b.h[k]));
      const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (!best || d < best.d) best = { d, q, i };
    }
    return best;
  }
}

// ---------- combattant ----------
class Fighter {
  constructor(id, x, y, z, yaw = 0) {
    this.id = id;
    this.P = new Float64Array(NJ * 3); this.O = new Float64Array(NJ * 3); this.T = new Float64Array(NJ * 3);
    this.inp = { mx: 0, mz: 0, b: 0 }; this.prevB = 0;
    this.spawn(x, y, z, yaw);
  }
  spawn(x, y, z, yaw) {
    this.yaw = yaw; this.alive = true; this.ko = 0; this.koN = 0; this.dizzy = 0; this.lastHit = -9; this.stagger = 0;
    this.grips = [null, null]; this.punch = null; this.kick = null; this.lift = false; this.ph = 0; this.jumpCd = 0; this.grounded = null;
    this.nextHand = 0; this.hitBy = null; this.hitByT = -9; this.bal = 1; this.airT = 0; this.bot = this.bot || null;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < NJ; i++) {
      const [lx, ly, lz] = REST[i];
      this.P[i * 3] = x + lx * c + lz * s; this.P[i * 3 + 1] = y + ly + 0.05; this.P[i * 3 + 2] = z - lx * s + lz * c;
    }
    this.O.set(this.P);
  }
  get(i) { return [this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]]; }
  vel(i) { return [(this.P[i * 3] - this.O[i * 3]) / HS, (this.P[i * 3 + 1] - this.O[i * 3 + 1]) / HS, (this.P[i * 3 + 2] - this.O[i * 3 + 2]) / HS]; }
  addVel(i, vx, vy, vz) { this.O[i * 3] -= vx * HS; this.O[i * 3 + 1] -= vy * HS; this.O[i * 3 + 2] -= vz * HS; }
  conscious() { return this.alive && this.ko <= 0; }
  holding() { return this.grips.some(g => g && g.kind === 'f'); }
  release(h) { this.grips[h] = null; if (!this.holding()) this.lift = false; }
}

class Sim {
  constructor(levelId) {
    this.world = new World(levelId);
    this.fighters = [];
    this.t = 0; this.tick = 0; this.events = [];
    this.respawn = false;   // salon d'attente : on réapparaît après une chute
  }
  get level() { return this.world.level; }
  add(id, slot) {
    const sp = this.level.spawns[slot % this.level.spawns.length];
    const yaw = Math.atan2(-sp[0], -sp[2]);
    const f = new Fighter(id, sp[0] + rnd(-0.2, 0.2), sp[1], sp[2] + rnd(-0.2, 0.2), yaw);
    this.fighters.push(f); return f;
  }
  remove(id) {
    const f = this.fighters.find(q => q.id === id); if (!f) return;
    this.dropGripsOn(f);
    this.fighters.splice(this.fighters.indexOf(f), 1);
  }
  dropGripsOn(f) { for (const o of this.fighters) for (let h = 0; h < 2; h++) if (o.grips[h] && o.grips[h].f === f) o.release(h); f.grips = [null, null]; f.lift = false; }
  ev(e) { if (this.events.length < 64) this.events.push(e); }
  alive() { return this.fighters.filter(f => f.alive); }

  step() {
    this.t += DT; this.tick++;
    this.world.step(DT);
    for (const f of this.fighters) if (f.alive) this.control(f);
    for (let s = 0; s < SUB; s++) {
      for (const f of this.fighters) if (f.alive) this.integrate(f);
      for (let it = 0; it < 4; it++) {
        for (const f of this.fighters) if (f.alive) this.constrain(f);
        this.grips();
      }
      this.collideFighters();
      for (const f of this.fighters) if (f.alive) this.collideWorld(f);
    }
    for (const f of this.fighters) if (f.alive) this.after(f);
  }

  // ---------- intentions du combattant (une fois par image) ----------
  control(f) {
    const t = this.t, inp = f.inp, b = inp.b, pressed = b & ~f.prevB; f.prevB = b;
    if (f.ko > 0) {
      f.ko -= DT * (pressed ? 1 : 1) + (pressed ? 0.12 : 0);
      if (f.ko <= 0) { f.ko = 0; f.dizzy = 35; f.stagger = 0.6; this.ev({ e: 'wake', id: f.id }); }
    }
    if (t - f.lastHit > 1.4) f.dizzy = Math.max(0, f.dizzy - DT * 9);
    f.stagger = Math.max(0, f.stagger - DT);
    const cons = f.conscious();
    f.bal = !cons ? 0 : f.stagger > 0 ? 0.25 + 0.75 * (1 - f.stagger / 0.8) : 1;
    f.bal = clamp(f.bal, 0, 1);

    // sol sous le bassin
    const pe = f.get(PE);
    const g = this.world.groundAt(pe[0], pe[2], pe[1] + 0.25);
    f.grounded = g && pe[1] - g.y < 1.2 && !(t < f.noSup) ? g : null;
    f.airT = f.grounded ? 0 : f.airT + DT;

    const mv = Math.hypot(inp.mx, inp.mz);
    if (cons && mv > 0.15 && !(f.grips[0]?.kind === 'w' && f.grips[1]?.kind === 'w' && !f.grounded)) {
      const target = Math.atan2(inp.mx, inp.mz);
      let d = target - f.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      f.yaw += clamp(d, -DT * (f.lift ? 4 : 9), DT * (f.lift ? 4 : 9));
    }
    if (!cons) { f.grips = [null, null]; f.lift = false; f.punch = null; f.kick = null; return; }

    // bras : agripper (bouton maintenu), sinon lâcher
    for (let h = 0; h < 2; h++) {
      const held = b & (h ? B.armR : B.armL);
      if (!held && f.grips[h]) f.release(h);
      if (held && !f.grips[h] && !(f.punch && f.punch.h === h)) this.tryGrip(f, h);
    }
    // soulever : sauter en tenant quelqu'un
    f.lift = !!((b & B.jump) && f.holding() && f.grounded);
    // coups
    if (pressed & B.punch) {
      if (f.lift) this.throwHeld(f);
      else if (!f.punch) {
        let h = f.nextHand; if (f.grips[h]) h = 1 - h;
        if (!f.grips[h]) { f.punch = { h, t: 0, hit: new Set(), run: !!(b & B.run) && mv > 0.5 }; f.nextHand = 1 - h; this.ev({ e: 'swing', id: f.id }); }
      }
    }
    if ((pressed & B.kick) && !f.kick) {
      const drop = !f.grounded && f.airT < 0.6;
      f.kick = { t: 0, hit: new Set(), drop };
      if (drop) { const fw = this.fwd(f); for (let i = 0; i < NJ; i++) f.addVel(i, fw[0] * 3, 1, fw[2] * 3); }
    }
    if (f.punch) { f.punch.t += DT; if (f.punch.t > 0.36) f.punch = null; }
    if (f.kick) { f.kick.t += DT; if (f.kick.t > (f.kick.drop ? 0.7 : 0.42)) { if (f.kick.drop) f.stagger = 0.8; f.kick = null; } }

    // saut
    if ((pressed & B.jump) && !f.holding() && f.grounded && t > f.jumpCd) {
      f.jumpCd = t + 0.45; f.noSup = t + 0.3;
      for (let i = 0; i < NJ; i++) f.addVel(i, 0, 5.6, 0);
      this.ev({ e: 'jump', id: f.id });
    }

    // déplacement : on ajoute de la vitesse au tronc vers la vitesse voulue
    const run = (b & B.run) && !f.lift, sp = (f.lift ? 2 : run ? 5.6 : 3.4) * clamp(mv, 0, 1) * (0.4 + 0.6 * f.bal);
    const wantX = mv > 0.01 ? inp.mx / Math.max(1, mv) * sp : 0, wantZ = mv > 0.01 ? inp.mz / Math.max(1, mv) * sp : 0;
    const v = f.vel(PE);
    let acc = f.grounded ? 30 : 5;
    if (f.grounded) acc *= Math.max(0.15, f.grounded.box.fr);
    const hanging = !f.grounded && f.grips.some(q => q && q.kind === 'w');
    if (hanging) acc = 2;
    const gv = f.grounded ? f.grounded.box.v : [0, 0, 0], belt = f.grounded?.box.belt || [0, 0];
    const relX = v[0] - gv[0] - belt[0], relZ = v[2] - gv[2] - belt[1];
    const dvx = clamp(wantX - relX, -acc * DT, acc * DT), dvz = clamp(wantZ - relZ, -acc * DT, acc * DT);
    if (f.grounded || mv > 0.01) for (const i of TORSO) f.addVel(i, dvx, 0, dvz);
    // grimper : sauter pendu à une prise
    if (hanging && (b & B.jump)) {
      const a = this.gripAnchor(f);
      if (a) {
        const dx = a[0] - pe[0], dz = a[2] - pe[2], dl = Math.hypot(dx, dz) || 1;
        f.climb = [a[0] + dx / dl * 0.45, a[1] + 0.95, a[2] + dz / dl * 0.45];
        if (pe[1] > a[1] + 0.15) { f.grips = [null, null]; f.addVel(PE, dx / dl * 2, 2, dz / dl * 2); }
      }
    } else f.climb = null;

    const spd = Math.hypot(relX, relZ);
    f.ph += DT * (2.2 + spd * 2.4);
    f.spd = spd;
  }

  fwd(f) { return [Math.sin(f.yaw), 0, Math.cos(f.yaw)]; }

  gripAnchor(f) {
    const pts = f.grips.filter(q => q && q.kind === 'w').map(q => this.anchorPos(q));
    if (!pts.length) return null;
    return [0, 1, 2].map(k => pts.reduce((s, p) => s + p[k], 0) / pts.length);
  }
  anchorPos(g) { const b = this.world.boxes[g.box]; return [b.c[0] + g.l[0], b.c[1] + g.l[1], b.c[2] + g.l[2]]; }

  tryGrip(f, h) {
    const hi = HANDS[h], hp = f.get(hi);
    let best = null;
    for (const o of this.fighters) {
      if (o === f || !o.alive) continue;
      const pe = o.get(PE); if (Math.hypot(pe[0] - hp[0], pe[1] - hp[1], pe[2] - hp[2]) > 2.2) continue;
      for (let j = 0; j < NJ; j++) {
        const d = Math.hypot(o.P[j * 3] - hp[0], o.P[j * 3 + 1] - hp[1], o.P[j * 3 + 2] - hp[2]) - RAD[j] - RAD[hi];
        if (d < 0.12 && (!best || d < best.d)) best = { d, kind: 'f', f: o, j };
      }
    }
    if (!best) {
      const c = this.world.closest(hp);
      if (c && c.d < RAD[hi] + 0.1) {
        const b = this.world.boxes[c.i];
        best = { kind: 'w', box: c.i, l: [c.q[0] - b.c[0], c.q[1] - b.c[1], c.q[2] - b.c[2]] };
      }
    }
    if (best) { f.grips[h] = best.kind === 'f' ? { kind: 'f', f: best.f, j: best.j } : best; this.ev({ e: 'grab', id: f.id, w: best.kind === 'w' ? 1 : 0 }); }
  }

  throwHeld(f) {
    const fw = this.fwd(f), seen = new Set();
    for (let h = 0; h < 2; h++) {
      const g = f.grips[h]; if (!g || g.kind !== 'f') continue;
      if (!seen.has(g.f)) {
        seen.add(g.f);
        for (let i = 0; i < NJ; i++) g.f.addVel(i, fw[0] * 7.5, 4.5, fw[2] * 7.5);
        g.f.hitBy = f; g.f.hitByT = this.t;
        if (g.f.conscious()) g.f.stagger = 1;
      }
      f.grips[h] = null;
    }
    f.lift = false;
    this.ev({ e: 'throw', id: f.id });
  }

  // pose cible du corps (monde), raideur par articulation
  pose(f) {
    const T = f.T, pe = f.get(PE), c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    const baseY = f.grounded ? f.grounded.y : pe[1] - STAND;
    const spd = clamp((f.spd || 0) / 5, 0, 1), ph = f.ph, stride = 0.12 + 0.28 * spd;
    const L = REST.map(p => p.slice());
    const moving = spd > 0.06;
    // marche : pieds alternés, bras balancés, buste penché
    const sw = Math.sin(ph), cw = Math.cos(ph);
    if (moving && f.grounded) {
      L[LF][2] += stride * sw; L[LF][1] += Math.max(0, cw) * 0.2 * (0.4 + spd);
      L[RF][2] -= stride * sw; L[RF][1] += Math.max(0, -cw) * 0.2 * (0.4 + spd);
      L[LK][2] += stride * sw * 0.5 + 0.06; L[RK][2] -= stride * sw * 0.5 - 0.06;
      L[LH][2] -= 0.22 * sw * (0.3 + spd); L[RH][2] += 0.22 * sw * (0.3 + spd);
      for (const i of [HEAD, NE, LS, RS]) L[i][2] += 0.1 * spd;
    } else if (!f.grounded) {
      L[LF][2] += 0.15; L[LK][2] += 0.2; L[RF][2] -= 0.1; L[RK][1] += 0.05;
      for (const i of [LH, RH]) { L[i][1] += 0.35; L[i][0] *= 1.3; }
    } else {
      const br = Math.sin(this.t * 2.1 + f.id) * 0.015;
      for (const i of [HEAD, NE, LS, RS]) L[i][1] += br;
    }
    // bras levés pour agripper / soulever
    for (let h = 0; h < 2; h++) {
      const raised = f.inp.b & (h ? B.armR : B.armL), sh = SHOULDERS[h], el = ELBOWS[h], ha = HANDS[h], sx = h ? 1 : -1;
      if (f.lift) { L[ha] = [sx * 0.25, 2.15, 0.2]; L[el] = [sx * 0.35, 1.7, 0.12]; }
      else if (f.climb) { L[ha] = [sx * 0.25, 2.1, 0.35]; L[el] = [sx * 0.35, 1.7, 0.2]; }
      else if (raised) { L[ha] = [sx * 0.2, 1.32, 0.62]; L[el] = [sx * 0.33, 1.28, 0.32]; }
      void sh;
    }
    // coup de poing : armé, détente, retour
    if (f.punch) {
      const p = f.punch, h = p.h, sx = h ? 1 : -1, k = p.t;
      let z, y;
      if (k < 0.08) { z = -0.1; y = 1.2; }
      else if (k < 0.2) { z = 0.85; y = 1.3; }
      else { z = 0.4; y = 1.1; }
      L[HANDS[h]] = [sx * 0.12, y, z]; L[ELBOWS[h]] = [sx * 0.32, y - 0.05, z * 0.5];
      L[NE][2] += k > 0.08 && k < 0.2 ? 0.08 : 0;
    }
    if (f.kick) {
      const k = f.kick.t;
      if (f.kick.drop) {
        const w = k < 0.12 ? k / 0.12 : 1;
        L[LF] = [-0.15, 0.85, 0.15 + 0.85 * w]; L[RF] = [0.15, 0.85, 0.15 + 0.85 * w]; L[LK] = [-0.16, 0.85, 0.5 * w]; L[RK] = [0.16, 0.85, 0.5 * w];
        for (const i of [HEAD, NE, LS, RS, LH, RH, LE, RE]) { L[i][2] -= 0.45 * w; L[i][1] -= 0.25 * w; }
      } else {
        const z = k < 0.1 ? -0.3 : k < 0.24 ? 0.8 : 0.3, y = k < 0.1 ? 0.25 : k < 0.24 ? 0.75 : 0.3;
        L[RF] = [0.14, y, z]; L[RK] = [0.16, 0.55 + y * 0.2, z * 0.6];
        for (const i of [HEAD, NE, LS, RS]) L[i][2] -= 0.08;
      }
    }
    for (let i = 0; i < NJ; i++) {
      const [lx, ly, lz] = L[i];
      T[i * 3] = pe[0] + (lx - REST[PE][0]) * c + (lz - REST[PE][2]) * s;
      T[i * 3 + 1] = baseY + ly;
      T[i * 3 + 2] = pe[2] - (lx - REST[PE][0]) * s + (lz - REST[PE][2]) * c;
    }
    if (!f.grounded) for (let i = 0; i < NJ; i++) T[i * 3 + 1] = pe[1] + (L[i][1] - REST[PE][1]);
  }

  integrate(f) {
    const P = f.P, O = f.O, cons = f.conscious();
    const lifted = this.fighters.some(o => o.lift && o.grips.some(g => g && g.f === f));
    const grav = GRAV * HS * HS * (lifted ? 0.2 : 1);
    const damp = cons && f.grounded ? 0.985 : 0.996;
    for (let i = 0; i < NJ; i++) {
      const j = i * 3;
      const vx = (P[j] - O[j]) * damp, vy = (P[j + 1] - O[j + 1]) * damp, vz = (P[j + 2] - O[j + 2]) * damp;
      O[j] = P[j]; O[j + 1] = P[j + 1]; O[j + 2] = P[j + 2];
      P[j] += vx; P[j + 1] += vy - grav; P[j + 2] += vz;
    }
    if (!cons || f.bal <= 0) return;
    this.pose(f);
    const T = f.T, bal = f.bal, gr = !!f.grounded;
    for (let i = 0; i < NJ; i++) {
      if (i === PE) continue;
      let k;
      if (i === HEAD || i === NE || i === LS || i === RS) k = 0.22 * bal;
      else if (i === LHP || i === RHP) k = 0.2 * bal;
      else if (i === LK || i === RK) k = (gr ? 0.12 : 0.06) * bal;
      else if (i === LF || i === RF) k = (gr ? 0.16 : 0.05) * bal * (f.kick ? 2.5 : 1);
      else if (i === LE || i === RE) k = 0.06 * bal;
      else {
        const h = i === LH ? 0 : 1, raised = f.inp.b & (h ? B.armR : B.armL);
        k = (f.punch && f.punch.h === h ? 0.42 : f.lift ? 0.35 : raised ? 0.16 : 0.05) * bal;
      }
      if (f.climb && (i === NE || i === HEAD)) continue;
      const j = i * 3;
      P[j] += (T[j] - P[j]) * k; P[j + 1] += (T[j + 1] - P[j + 1]) * k; P[j + 2] += (T[j + 2] - P[j + 2]) * k;
    }
    // soutien : le bassin est porté à hauteur debout au-dessus du sol
    if (gr) {
      const j = PE * 3, ty = f.grounded.y + STAND, k = 0.22 * bal;
      for (const i of [PE, NE]) { const q = i * 3; P[q + 1] += (ty + (i === NE ? 0.4 : 0) - P[q + 1]) * k; }
      if (P[j + 1] < ty) O[j + 1] += (P[j + 1] - O[j + 1]) * 0.3;
    }
    if (f.climb) {
      const c = f.climb;
      for (const i of [PE, NE, HEAD]) { const q = i * 3, oy = i === PE ? 0 : i === NE ? 0.4 : 0.78; P[q] += (c[0] - P[q]) * 0.03; P[q + 1] += (c[1] + oy - P[q + 1]) * 0.045; P[q + 2] += (c[2] - P[q + 2]) * 0.03; }
    }
  }

  constrain(f) {
    const P = f.P;
    for (let k = 0; k < LINKS.length; k++) fix(P, LINKS[k][0], LINKS[k][1], LINKS[k][2], 0);
    for (let k = 0; k < MINL.length; k++) fix(P, MINL[k][0], MINL[k][1], MINL[k][2], 1);
  }

  grips() {
    for (const f of this.fighters) {
      if (!f.alive) continue;
      for (let h = 0; h < 2; h++) {
        const g = f.grips[h]; if (!g) continue;
        const hi = HANDS[h], j = hi * 3, P = f.P;
        if (g.kind === 'w') {
          const a = this.anchorPos(g), d = Math.hypot(a[0] - P[j], a[1] - P[j + 1], a[2] - P[j + 2]);
          if (d > 0.9) { f.release(h); continue; }
          P[j] = a[0]; P[j + 1] = a[1]; P[j + 2] = a[2];
        } else {
          const o = g.f; if (!o.alive) { f.release(h); continue; }
          const q = g.j * 3, Q = o.P;
          const dx = Q[q] - P[j], dy = Q[q + 1] - P[j + 1], dz = Q[q + 2] - P[j + 2], d = Math.hypot(dx, dy, dz);
          const rest = RAD[g.j] * 0.6;
          if (d > 1.1) { f.release(h); this.ev({ e: 'slip', id: f.id }); continue; }
          if (d <= rest) continue;
          const e = (d - rest) / d, wa = f.lift ? 0.1 : o.conscious() ? 0.5 : 0.35, wb = 1 - wa;
          P[j] += dx * e * wa; P[j + 1] += dy * e * wa; P[j + 2] += dz * e * wa;
          Q[q] -= dx * e * wb; Q[q + 1] -= dy * e * wb; Q[q + 2] -= dz * e * wb;
        }
      }
    }
  }

  collideFighters() {
    const F = this.fighters.filter(f => f.alive);
    for (let a = 0; a < F.length; a++) for (let b = a + 1; b < F.length; b++) {
      const A = F[a], Bf = F[b], pa = A.get(PE), pb = Bf.get(PE);
      if (Math.abs(pa[0] - pb[0]) > 2.6 || Math.abs(pa[1] - pb[1]) > 2.6 || Math.abs(pa[2] - pb[2]) > 2.6) continue;
      // deux corps reliés par une prise ne se repoussent pas (sinon la victime soulevée propulse son porteur)
      if (A.grips.some(g => g && g.f === Bf) || Bf.grips.some(g => g && g.f === A)) continue;
      const strikes = A.punch || A.kick || Bf.punch || Bf.kick;
      for (let i = 0; i < NJ; i++) for (let j = 0; j < NJ; j++) {
        const ia = i * 3, jb = j * 3, P = A.P, Q = Bf.P;
        const dx = Q[jb] - P[ia], dy = Q[jb + 1] - P[ia + 1], dz = Q[jb + 2] - P[ia + 2], r = RAD[i] + RAD[j];
        const d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r) continue;
        const d = Math.sqrt(d2) || 1e-4;
        if (strikes) { this.strike(A, i, Bf, j, dx / d, dy / d, dz / d); this.strike(Bf, j, A, i, -dx / d, -dy / d, -dz / d); }
        const e = (r - d) / d * 0.35;
        P[ia] -= dx * e; P[ia + 1] -= dy * e; P[ia + 2] -= dz * e;
        Q[jb] += dx * e; Q[jb + 1] += dy * e; Q[jb + 2] += dz * e;
      }
    }
  }

  // A frappe B avec la particule i (poing ou pied) en touchant la particule j
  strike(A, i, Bf, j, nx, ny, nz) {
    if (!A.conscious()) return;
    let pow = 0, act = null;
    if (A.punch && i === HANDS[A.punch.h] && A.punch.t > 0.06 && A.punch.t < 0.24 && !A.punch.hit.has(Bf)) { act = A.punch; pow = act.run ? 21 : 14; }
    else if (A.kick && (i === RF || (A.kick.drop && i === LF)) && A.kick.t > 0.06 && A.kick.t < (A.kick.drop ? 0.5 : 0.28) && !A.kick.hit.has(Bf)) { act = A.kick; pow = act.drop ? 34 : 16; }
    if (!act) return;
    const v = A.vel(i), sp = Math.hypot(v[0], v[1], v[2]);
    if (sp < 2.2 && !A.kick?.drop) return;
    act.hit.add(Bf);
    this.hit(Bf, j, nx, ny, nz, pow * clamp(sp / 6, 0.7, 1.3), A);
  }

  hit(f, j, nx, ny, nz, pow, by) {
    const head = j === HEAD;
    const dz = pow * (head ? 1.7 : 1) * (f.ko > 0 ? 0.25 : 1);
    f.dizzy += dz; f.lastHit = this.t; f.hitBy = by; f.hitByT = this.t;
    const imp = pow * 0.2;
    f.addVel(j, nx * imp, ny * imp * 0.5 + 0.5, nz * imp);
    for (const i of TORSO) f.addVel(i, nx * imp * 0.35, 0.3, nz * imp * 0.35);
    if (pow > 25 && f.conscious()) f.stagger = 0.8;
    if (dz > 12) for (let h = 0; h < 2; h++) if (f.grips[h] && Math.random() < 0.5) f.release(h);
    const p = f.get(j);
    this.ev({ e: 'hit', id: f.id, by: by ? by.id : 0, x: +p[0].toFixed(2), y: +p[1].toFixed(2), z: +p[2].toFixed(2), p: Math.round(pow), h: head ? 1 : 0 });
    if (f.dizzy >= 100 && f.ko <= 0) {
      f.ko = Math.min(6.5, 3.6 + f.koN * 0.6); f.koN++; f.dizzy = 100; f.grips = [null, null]; f.lift = false; f.punch = f.kick = null;
      this.ev({ e: 'ko', id: f.id, by: by ? by.id : 0 });
    }
    f.dizzy = Math.min(f.dizzy, 100);
  }

  collideWorld(f) {
    const P = f.P, O = f.O, W = this.world;
    for (let i = 0; i < NJ; i++) {
      const j = i * 3, r = RAD[i];
      for (const b of W.boxes) {
        const cx = b.c[0], cy = b.c[1], cz = b.c[2], hx = b.h[0], hy = b.h[1], hz = b.h[2];
        const px = P[j], py = P[j + 1], pz = P[j + 2];
        if (px < cx - hx - r || px > cx + hx + r || py < cy - hy - r || py > cy + hy + r || pz < cz - hz - r || pz > cz + hz + r) continue;
        const qx = clamp(px, cx - hx, cx + hx), qy = clamp(py, cy - hy, cy + hy), qz = clamp(pz, cz - hz, cz + hz);
        let nx, ny, nz, pen;
        const dx = px - qx, dy = py - qy, dz = pz - qz, d = Math.hypot(dx, dy, dz);
        if (d > 1e-6) { if (d >= r) continue; nx = dx / d; ny = dy / d; nz = dz / d; pen = r - d; }
        else {
          // centre dans la boîte : sortie par la face la plus proche
          const ox = hx - Math.abs(px - cx), oy = hy - Math.abs(py - cy), oz = hz - Math.abs(pz - cz);
          nx = ny = nz = 0;
          if (oy <= ox && oy <= oz) { ny = Math.sign(py - cy) || 1; pen = oy + r; }
          else if (ox <= oz) { nx = Math.sign(px - cx) || 1; pen = ox + r; }
          else { nz = Math.sign(pz - cz) || 1; pen = oz + r; }
        }
        P[j] += nx * pen; P[j + 1] += ny * pen; P[j + 2] += nz * pen;
        // frottement et surface mobile
        const sx = (b.v[0] + (ny > 0.5 && b.belt ? b.belt[0] : 0)) * HS, sy = b.v[1] * HS, sz = (b.v[2] + (ny > 0.5 && b.belt ? b.belt[1] : 0)) * HS;
        const vx = P[j] - O[j] - sx, vy = P[j + 1] - O[j + 1] - sy, vz = P[j + 2] - O[j + 2] - sz;
        const vn = vx * nx + vy * ny + vz * nz;
        const fr = clamp(0.55 * b.fr, 0, 0.9);
        const tx = vx - nx * vn, ty = vy - ny * vn, tz = vz - nz * vn;
        O[j] += tx * fr; O[j + 1] += ty * fr; O[j + 2] += tz * fr;
        if (vn < 0) { O[j] += nx * vn; O[j + 1] += ny * vn; O[j + 2] += nz * vn; }
      }
    }
  }

  after(f) {
    if (f.P[PE * 3 + 1] < KILL_Y) {
      const by = f.hitBy && this.t - f.hitByT < 8 ? f.hitBy : null;
      this.dropGripsOn(f);
      for (const o of this.fighters) for (let h = 0; h < 2; h++) if (o.grips[h] && o.grips[h].f === f) o.release(h);
      if (this.respawn) {
        const sp = this.level.spawns[Math.floor(Math.random() * this.level.spawns.length)];
        f.spawn(sp[0], sp[1] + 2, sp[2], Math.atan2(-sp[0], -sp[2]));
        this.ev({ e: 'out', id: f.id, by: by ? by.id : 0, re: 1 });
      } else {
        f.alive = false;
        this.ev({ e: 'out', id: f.id, by: by ? by.id : 0 });
      }
    }
    // sécurité numérique
    for (let i = 0; i < NJ * 3; i++) if (!Number.isFinite(f.P[i])) { const sp = this.level.spawns[0]; f.spawn(sp[0], sp[1] + 1, sp[2], 0); break; }
  }

  // ---------- état compact pour le réseau (Int16) ----------
  snapshot(head = []) {
    const F = this.fighters, D = this.world.dyn;
    const out = new Int16Array(head.length + 2 + F.length * 48 + D.length * 3);
    let k = 0;
    for (const h of head) out[k++] = h;
    out[k++] = F.length; out[k++] = D.length;
    for (const f of F) {
      const g0 = f.grips[0], g1 = f.grips[1];
      const flags = (f.alive ? 1 : 0) | (f.ko > 0 ? 2 : 0) | (g0 ? 4 : 0) | (g1 ? 8 : 0) | (f.punch ? 16 : 0) | (f.lift ? 32 : 0) | (f.kick ? 64 : 0) | (f.climb ? 128 : 0) | (Math.round(clamp(f.dizzy, 0, 100) / 100 * 63) << 8);
      out[k++] = f.id; out[k++] = flags; out[k++] = Math.round(Math.atan2(Math.sin(f.yaw), Math.cos(f.yaw)) * 1000);
      for (let i = 0; i < NJ * 3; i++) out[k++] = Math.round(clamp(f.P[i], -320, 320) * 100);
    }
    for (const b of D) for (let i = 0; i < 3; i++) out[k++] = Math.round(b.c[i] * 100);
    return out;
  }
}

function fix(P, a, b, len, min) {
  const ja = a * 3, jb = b * 3, dx = P[jb] - P[ja], dy = P[jb + 1] - P[ja + 1], dz = P[jb + 2] - P[ja + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
  if (min && d >= len) return;
  const k = (d - len) / d * 0.5;
  P[ja] += dx * k; P[ja + 1] += dy * k; P[ja + 2] += dz * k; P[jb] -= dx * k; P[jb + 1] -= dy * k; P[jb + 2] -= dz * k;
}

module.exports = { Sim, Fighter, World, B, DT, NJ, J: { HEAD, NE, PE, LS, LE, LH, RS, RE, RH, LHP, LK, LF, RHP, RK, RF }, STAND };
