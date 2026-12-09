// MÊLÉE — adversaires. Chacun est un vrai corps (ragdoll actif) piloté par une capsule de déplacement ; ses mains suivent des
// trajectoires de coup (armé, frappe, retour) et c'est son arme, avec sa physique, qui touche ou non. Il ramasse les armes qui
// traînent, se bat contre tout le monde (le joueur en priorité), tombe quand il est sonné, se relève si ses jambes le portent.
import { Fighter, J, ik2 } from './body.js';
import { Player } from '../physics.js';
import { Health } from './health.js';

// ÉQUILIBRE (debout) : le haut du corps est un pendule inversé au-dessus des pieds. sway = décalage horizontal du buste (m).
// La gravité l'écarte (G/H), les jambes le ramènent (raideur selon la force et l'état des jambes). Les forces extérieures (prise,
// poussée, coup) agissent avec leur bras de levier. Au-delà de la limite, il tombe dans le sens où il penchait.
export const BAL = { G: 17, H: 1.0, legK: 24, damp: 0.7, limit: 0.34, M: 75, feet: 200 };

const NAMES = ['Rémi', 'Sofiane', 'Kevin', 'Nadia', 'Bruno', 'Inès', 'Malik', 'Chloé', 'Yanis', 'Léa', 'Hakim', 'Jordan', 'Manon', 'Tarek', 'Océane', 'Dylan', 'Samir', 'Lucas', 'Zoé', 'Moussa'];
let nameI = Math.floor(Math.random() * NAMES.length);
export const nextName = () => NAMES[nameI++ % NAMES.length];

// trajectoires de la main armée, repère du corps : [x droite, y hauteur depuis les pieds, z avant], temps en secondes
const GUARD = [0.24, 1.22, 0.38], GUARD_L = [-0.24, 1.15, 0.3];
const ATTACKS = {
  slash: [[0, GUARD], [0.3, [0.6, 1.55, -0.05]], [0.5, [-0.45, 1.15, 0.62]], [0.8, GUARD]],
  back: [[0, GUARD], [0.28, [-0.5, 1.5, 0.05]], [0.48, [0.55, 1.2, 0.6]], [0.78, GUARD]],
  over: [[0, GUARD], [0.32, [0.15, 2.0, -0.1]], [0.52, [0.0, 0.95, 0.62]], [0.85, GUARD]],
  rise: [[0, GUARD], [0.26, [-0.3, 0.75, 0.25]], [0.44, [0.45, 1.75, 0.5]], [0.72, GUARD]],
  thrust: [[0, GUARD], [0.24, [0.25, 1.25, -0.15]], [0.38, [0.02, 1.3, 0.82]], [0.62, GUARD]],
  jab: [[0, GUARD], [0.12, [0.18, 1.42, 0.1]], [0.24, [0.04, 1.45, 0.66]], [0.42, GUARD]],
};
const smooth = (u) => u * u * (3 - 2 * u);
function sample(keys, t) {
  for (let i = 0; i < keys.length - 1; i++) { const [t0, a] = keys[i], [t1, b] = keys[i + 1]; if (t <= t1) { const u = smooth(Math.max(0, (t - t0) / (t1 - t0))); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; } }
  return keys[keys.length - 1][1];
}

export class Bot {
  constructor(game, pal, x, z, yaw) {
    this.g = game; this.name = nextName(); this.f = new Fighter(pal); this.f.owner = this; this.cap = new Player(game.phys, x, 0.1, z); this.cap.fallY = -30;
    this.yaw = yaw; this.health = new Health(); this.state = 'chase'; this.kills = 0; this.deaths = 0; this.lastHit = null; this.downT = 0; this.atk = null; this.think = 0; this.stuck = 0; this.side = Math.random() < 0.5 ? -1 : 1;
    this.hands = [0, 1].map((s) => ({ side: s, p: [x, 1.1, z], v: [0, 0, 0], item: null }));
    this.balance = 1; this.alive = true; this.pace = 0.85 + Math.random() * 0.3; this.aggr = 0.6 + Math.random() * 0.5;
    this.sway = [0, 0]; this.swayV = [0, 0]; this.Fext = [0, 0, 0]; this.Flev = [0, 0]; this.press = 0; this.pinT = 0; this.pinN = null; this.grabs = []; this.strT = 0.6; this.strF = null; this.downPin = 0;
    this.f.pose(this.poseArgs(0), 1 / 60); this.f.snap();
  }
  get pos() { return this.cap.p; }
  get hp() { return this.health.hp; }
  standing() { return this.alive && this.state !== 'down'; }
  // force extérieure (N) appliquée au point P avec un bras de levier lev ; consommée au pas suivant
  applyForce(F, P, lev, g) { this.Fext[0] += F[0]; this.Fext[1] += F[1]; this.Fext[2] += F[2]; this.Flev[0] += F[0] * lev; this.Flev[1] += F[2] * lev; if (g) { g.live = true; if (!this.grabs.includes(g)) this.grabs.push(g); } }
  // tenu par quelqu'un (au moins une prise active ce pas-ci)
  held() { return this.grabs.length > 0; }
  basis() { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return { R: [c, 0, -s], F: [-s, 0, -c] }; }
  toWorld(l) { const { R, F } = this.basis(), p = this.cap.p; return [p.x + l[0] * R[0] + l[2] * F[0], p.y + l[1], p.z + l[0] * R[2] + l[2] * F[2]]; }
  armHand() { return this.f.hasLimb('armR') && this.health.canHold(1) ? 1 : this.f.hasLimb('armL') && this.health.canHold(0) ? 0 : -1; }
  poseArgs(dt) {
    const p = this.cap.p, hands = this.hands.map((h) => (this.f.hasLimb(h.side ? 'armR' : 'armL') && this.health.fn(h.side ? 'armR' : 'armL') > 0.2 ? { p: h.p, dir: h.dir } : null));
    const limp = 1 - this.health.legs();
    return { x: p.x, y: p.y, z: p.z, yaw: this.yaw, spd: Math.hypot(this.cap.v.x, this.cap.v.z), crouch: Math.min(0.8, (this.atk ? 0.15 : 0.05) + this.press * 0.9 + limp * 0.25), lean: this.atk ? 0.12 : 0, hands, sway: this.sway };
  }
  // ---- cerveau ----
  ai(dt) {
    const G = this.g, p = this.cap.p;
    this.think -= dt;
    if (this.think <= 0) {
      this.think = 0.25 + Math.random() * 0.15;
      const hand = this.armHand();
      // une arme à portée et rien en main : on va la chercher
      if (hand >= 0 && !this.hands[hand].item) { this.wantItem = G.nearestFreeItem(p.x, p.z, 9, this); } else this.wantItem = null;
      // cible : le plus proche (le joueur compte comme plus proche : il est la cible favorite)
      let best = null, bd = 32;
      for (const o of G.fighters()) { if (o === this || !o.alive) continue; const op = o.pos, d = Math.hypot(op.x - p.x, op.z - p.z) * (o.isPlayer ? 0.6 : 1); if (d < bd) { bd = d; best = o; } }
      this.target = best;
    }
    let goal = null, face = null, run = false;
    const T = this.target;
    if (this.wantItem && !this.wantItem.hand) { const it = this.wantItem; goal = [it.p[0], it.p[2]]; if (Math.hypot(it.p[0] - p.x, it.p[2] - p.z) < 1.1 && it.p[1] < p.y + 1.5) this.pickUp(it); }
    else if (T) {
      const tp = T.pos, d = Math.hypot(tp.x - p.x, tp.z - p.z), reach = this.reach();
      face = Math.atan2(-(tp.x - p.x), -(tp.z - p.z));
      if (this.health.hp < 30 && this.health.bleed > 1.2) { goal = [p.x - (tp.x - p.x), p.z - (tp.z - p.z)]; run = true; }            // en fuite, il se vide de son sang
      else if (d > reach * 0.85) { goal = [tp.x, tp.z]; run = d > 6; }
      else if (d < reach * 0.45) goal = [p.x - (tp.x - p.x) * 0.5 + Math.cos(face) * this.side, p.z - (tp.z - p.z) * 0.5];     // trop près : recule un peu
      else goal = [p.x + Math.cos(face) * this.side * 0.6, p.z - Math.sin(face) * this.side * 0.6];                         // tourne autour
      if (d < reach + 0.15 && !this.atk && this.armHand() >= 0 && Math.random() < dt * 2.2 * this.aggr * (this.held() ? 0.5 : 1)) this.attack();
    }
    // tenu : il essaie de se dégager (recule face à celui qui le tient) ; plaqué contre un mur, il ne peut plus avancer
    const gb = this.grabbedBy && this.held() ? this.grabbedBy.pos : null;
    if (gb) { const dx = p.x - gb.x, dz = p.z - gb.z, l = Math.hypot(dx, dz) || 1; goal = [p.x + dx / l, p.z + dz / l]; run = false; }
    if (this.pinT > 0.1) goal = null;
    // déplacement : ligne droite si elle est libre, sinon le champ de route vers le joueur, sinon on contourne
    let mx = 0, mz = 0;
    if (goal) {
      let dx = goal[0] - p.x, dz = goal[1] - p.z; const dl = Math.hypot(dx, dz);
      if (dl > 0.25) {
        dx /= dl; dz /= dl;
        if (G.phys.raycast([p.x, p.y + 0.6, p.z], [dx, 0, dz], Math.min(dl, 2.5)) < Math.min(dl, 2.5)) { const f = G.nav.dir(p.x, p.z, T === G.me && !this.wantItem); if (f) { dx = f[0]; dz = f[1]; } else { const a = Math.atan2(dz, dx) + this.side * 1.1; dx = Math.cos(a); dz = Math.sin(a); } }
        mx = dx; mz = dz;
      }
    }
    // coincé contre un mur : on part de côté un moment
    const sp = Math.hypot(this.cap.v.x, this.cap.v.z);
    if ((mx || mz) && sp < 0.4) { this.stuck += dt; if (this.stuck > 1.2) { this.side = -this.side; this.stuck = -0.8; } } else if (this.stuck > 0) this.stuck = 0;
    if (this.stuck < 0) { const a = Math.atan2(mz, mx) + this.side * 1.6; mx = Math.cos(a); mz = Math.sin(a); this.stuck += dt; if (this.stuck > 0) this.stuck = 0; }
    if (face == null && (mx || mz)) face = Math.atan2(-mx, -mz);
    if (face != null) { let d = face - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * (this.atk ? 4 : 7)); }
    // entrée de la capsule dans son repère (avance / pas de côté)
    const { R, F } = this.basis(), legs = this.f.hasLimb('legL') && this.f.hasLimb('legR');
    const spd = legs ? (run ? 1 : 0.62) * this.pace * (0.3 + 0.7 * this.health.legs()) * (this.held() ? 0.5 : 1) : 0;
    const vb = [this.cap.v.x, this.cap.v.z], sb = Math.hypot(vb[0], vb[1]);
    this.cap.update(dt, { fwd: (mx * F[0] + mz * F[2]) * spd, right: (mx * R[0] + mz * R[2]) * spd, yaw: this.yaw, pitch: 0, jump: false, sprint: run && legs, crouch: false });
    // projeté contre un mur : la capsule perd d'un coup plus de la moitié de sa vitesse
    const sa = Math.hypot(this.cap.v.x, this.cap.v.z);
    if (sb > 3 && sa < sb * 0.5 && this.cap.stun > 0) G.slam(this, sb - sa, [-vb[0] / sb, 0, -vb[1] / sb]);
  }
  reach() { const h = this.armHand(), it = h >= 0 ? this.hands[h].item : null; return 0.75 + (it ? it.def.L * 0.85 : 0.25); }
  attack() {
    const h = this.armHand(); if (h < 0) return; const it = this.hands[h].item, k = it ? it.def : null;
    const list = !it ? ['jab'] : k.point > 0.7 && k.edge < 0.7 ? ['thrust', 'thrust', 'slash'] : k.edge > 0.5 ? ['slash', 'back', 'over', 'rise', 'thrust'] : ['over', 'slash', 'back'];
    const kind = list[Math.floor(Math.random() * list.length)], w = it ? Math.sqrt((k.mT + k.mG) / 1.2) : 0.7;
    this.atk = { keys: ATTACKS[kind].map(([t, p]) => [t * (0.8 + 0.35 * w) * (1.1 - this.aggr * 0.15), h ? p : [-p[0], p[1], p[2]]]), t: 0, h, kind };
  }
  pickUp(it) { const h = this.armHand(); if (h < 0 || it.hand) return; this.hands[h].item = it; it.hand = this.hands[h]; it.owner = this.f; it.sleep = 0; it.pickT = this.g.time + 0.3; this.wantItem = null; this.g.onPick(this, it); }
  drop(h) { const it = this.hands[h].item; if (!it) return; it.release(); this.hands[h].item = null; }
  // ---- un pas : cerveau, mains, corps ----
  step(dt) {
    const f = this.f, G = this.g, H = this.health;
    this.grabs = this.grabs.filter((g) => g.live);
    if (!this.alive) { f.strength = 0; f.step(dt, G.phys); this.clearForces(); return; }
    // saignement (chaque plaie à son débit), état critique, élimination
    if (H.step(dt) === 'fatal' || H.dead) return G.kill(this, this.lastHit, H.cause);
    if (H.bleed > 0.5 && Math.random() < dt * H.bleed * 2) G.drip(this);
    // un membre hors d'usage lâche son arme et pend ; jambes perdues ou détruites : il s'effondre ; tête sonnée : KO
    for (const h of this.hands) if (h.item && (!f.hasLimb(h.side ? 'armR' : 'armL') || !H.canHold(h.side))) { this.drop(h.side); G.feedInjury && G.feedInjury(this, 'lâche son arme'); }
    for (const [side, l] of [[0, [J.LEL, J.LWR, J.LHA]], [1, [J.REL, J.RWR, J.RHA]]]) { const fn = H.fn(side ? 'armR' : 'armL'); if (fn < 0.6) f.soften(l, 0.9 - fn); }
    const legs = f.hasLimb('legL') && f.hasLimb('legR') && H.legs() > 0.12;
    if (!legs && this.state !== 'down') this.knock(99);
    if (H.ko > 0 && this.state !== 'down') this.knock(H.ko);
    if (this.state === 'down') {
      this.downT -= dt; f.strength = Math.max(0.004, f.strength - dt * 3);   // au sol : les muscles ne le tiennent plus (il s'étale vraiment)
      // plaqué au sol : on appuie sur lui (force vers le bas), il ne se relève pas tant qu'on le maintient
      const down = -this.Fext[1]; this.downPin = down > 140 ? this.downPin + dt : Math.max(0, this.downPin - dt * 2);
      if (this.downPin > 0) this.downT = Math.max(this.downT, 0.5);
      this.struggle(dt, 0.45);
      const pv = f.get(J.PELV); this.cap.teleport(pv[0], Math.max(0.05, pv[1] - 0.95), pv[2]);
      if (this.downT <= 0 && legs && H.ko <= 0) this.getUp();
      this.handsLimp(); this.sway = [0, 0]; this.swayV = [0, 0]; f.pose(this.poseArgs(dt), dt); f.step(dt, G.phys);
      this.clearForces();
      return;
    }
    this.physics(dt);
    if (this.state === 'down') { f.pose(this.poseArgs(dt), dt); f.step(dt, G.phys); this.clearForces(); return; }
    if (this.state === 'getup') { this.upT += dt; f.strength = Math.min(1, 0.08 + this.upT * 1.1); if (this.upT > 0.95) { this.state = 'chase'; this.balance = 0.6; } }
    else { this.ai(dt); f.strength = Math.min(1, f.strength + dt * 1.4); }
    if (!this.driven) this.balance = Math.min(1, this.balance + dt * 0.5);   // il ne retrouve ses appuis qu'une fois ses pieds libres
    // mains : elles suivent le corps (déplacement, rotation), le ressort ne gère que le geste
    const pp = this.cap.p, lb = this.lastBody || { x: pp.x, y: pp.y, z: pp.z, yaw: this.yaw }, dyaw = this.yaw - lb.yaw, cs = Math.cos(dyaw), sn = Math.sin(dyaw);
    if (Math.hypot(pp.x - lb.x, pp.z - lb.z) < 1.5) for (const h of this.hands) { const x = h.p[0] - lb.x, z = h.p[2] - lb.z; h.p = [pp.x + x * cs + z * sn, h.p[1] + pp.y - lb.y, pp.z - x * sn + z * cs]; h.v = [h.v[0] * cs + h.v[2] * sn, h.v[1], -h.v[0] * sn + h.v[2] * cs]; }
    this.lastBody = { x: pp.x, y: pp.y, z: pp.z, yaw: this.yaw };
    // mains : garde ou trajectoire du coup
    const { R, F } = this.basis();
    for (const h of this.hands) {
      let L = h.side ? GUARD : GUARD_L;
      if (this.atk && this.atk.h === h.side) { this.atk.t += dt; L = sample(this.atk.keys, this.atk.t); if (this.atk.t > this.atk.keys[this.atk.keys.length - 1][0]) this.atk = null; }
      else if (!h.item) L = h.side ? [0.22, 1.15, 0.3] : [-0.22, 1.1, 0.25];
      const T = this.toWorld(L), k = 420, c = 2 * Math.sqrt(k) * 0.9;
      for (let i = 0; i < 3; i++) { h.v[i] += (k * (T[i] - h.p[i]) - c * h.v[i]) * dt; h.p[i] += h.v[i] * dt; }
      const sh = this.toWorld([h.side ? 0.2 : -0.2, 1.46, 0]), a = [h.p[0] - sh[0], h.p[1] - sh[1], h.p[2] - sh[2]], al = Math.hypot(...a) || 1;
      const d = [a[0] / al * 0.7 + 0.85 * 0 + F[0] * 0.3, a[1] / al * 0.7 + 0.85, a[2] / al * 0.7 + F[2] * 0.3], dl = Math.hypot(...d);
      h.dir = [d[0] / dl, d[1] / dl, d[2] / dl];
      // tranchant dans le sens du geste
      const v = h.v, ax = h.dir, vd = v[0] * ax[0] + v[1] * ax[1] + v[2] * ax[2], e = [v[0] - ax[0] * vd, v[1] - ax[1] * vd, v[2] - ax[2] * vd], el = Math.hypot(...e);
      h.edge = el > 1 ? e.map((x) => x / el) : R.map((x) => x * (h.side ? 1 : -1));
    }
    f.pose(this.poseArgs(dt), dt); f.step(dt, G.phys);
    this.clearForces();
  }
  clearForces() { this.Fext[0] = this.Fext[1] = this.Fext[2] = 0; this.Flev[0] = this.Flev[1] = 0; for (const g of this.grabs) g.live = false; }
  // PHYSIQUE DU CORPS DEBOUT sous les forces extérieures (prises, poussées) : capsule, équilibre, appui vers le bas, mur dans le dos
  physics(dt) {
    const H = this.health, M = Math.max(30, this.f.kg), F = this.Fext, Fh = Math.hypot(F[0], F[2]), c = this.cap;
    // ses pieds résistent jusqu'à une certaine force (appui au sol) ; au-delà, tout le corps est entraîné (F = m·a) et il trébuche
    const grip = BAL.feet * H.legs() * (this.state === 'getup' ? 0.5 : 1) * Math.max(0.4, this.balance);
    if (Fh > grip) { const k = (Fh - grip) / Fh; c.v.x += F[0] * k / M * dt; c.v.z += F[2] * k / M * dt; c.stun = Math.max(c.stun, 0.12); }
    // plaqué contre un mur : la force le pousse vers une paroi toute proche
    let wall = null;
    if (Fh > 150) { const ux = F[0] / Fh, uz = F[2] / Fh, px = c.p.x + ux * 0.47, pz = c.p.z + uz * 0.47; if (this.g.phys.hit(px, c.p.y + 0.5, pz, 0.06, 1.0)) wall = [ux, uz]; }
    this.pinT = wall ? this.pinT + dt : Math.max(0, this.pinT - dt * 3);
    this.driven = !wall && Fh > 2 * grip;                                // entraîné bien au-delà de ce que ses pieds tiennent : il recule en perdant ses appuis
    this.pinN = wall || (this.pinT > 0 ? this.pinN : null);
    if (this.driven) this.balance -= (Fh - 2 * grip) / (M * BAL.G) * dt * 3;
    // équilibre : pendule inversé
    const legs = H.legs(), str = this.state === 'getup' ? 0.45 : 1, kr = BAL.G / BAL.H + BAL.legK * legs * str * Math.max(0.3, this.balance), cd = 2 * Math.sqrt(Math.max(1, kr - BAL.G / BAL.H)) * BAL.damp;
    for (let i = 0; i < 2; i++) {
      const a = (BAL.G / BAL.H - kr) * this.sway[i] - cd * this.swayV[i] + this.Flev[i] / M;
      this.swayV[i] += a * dt; this.sway[i] += this.swayV[i] * dt;
    }
    if (wall && this.pinT > 0) { const d = this.sway[0] * wall[0] + this.sway[1] * wall[1]; if (d > 0.1) { this.sway[0] -= wall[0] * (d - 0.1); this.sway[1] -= wall[1] * (d - 0.1); const vd = this.swayV[0] * wall[0] + this.swayV[1] * wall[1]; if (vd > 0) { this.swayV[0] -= wall[0] * vd; this.swayV[1] -= wall[1] * vd; } } }   // le mur l'empêche de basculer
    // appui vers le bas (on pèse sur ses épaules) : il plie, puis cède
    const down = Math.max(0, -F[1]) / (M * BAL.G); this.press += (Math.min(0.7, down) - this.press) * Math.min(1, dt * 6);
    if (down > 0.2) this.balance -= (down - 0.15) * dt * 4 * (this.state === 'getup' ? 4 : 1);   // en train de se relever : il n'a pas encore ses appuis
    // on lui tire ou lève la jambe : il perd son appui
    for (const g of this.grabs) if (g.lev < 0) { const f = Math.hypot(g.F[0], g.F[2]) + Math.max(0, g.F[1]) * 1.5; if (f > 120) this.balance -= f / (M * BAL.G) * dt * 4; }
    if (this.pinT > 0.3) this.balance -= dt * 0.12;
    this.struggle(dt, 1);
    const sw = Math.hypot(this.sway[0], this.sway[1]), lim = BAL.limit * (0.55 + 0.45 * legs);
    if (sw > lim || this.balance < 0) { const d = sw > 1e-3 ? [this.sway[0] / sw, this.sway[1] / sw] : null; this.knock(1.4 + Math.min(1.5, sw), d && [d[0], 0, d[1]]); }
  }
  // se débattre : par à-coups, il tire le membre tenu dans l'autre sens que la main (force selon son état) ; si sa force dépasse
  // la poigne, la prise glisse (voir grab.js)
  struggle(dt, k) {
    this.strF = null; if (!this.held() || this.health.ko > 0) { this.strT = 0.5; return; }
    this.strT -= dt; if (this.strT > 0.15) return; if (this.strT < 0) this.strT = 0.45 + Math.random() * 0.4;
    // écrasé (on pèse sur lui) : il a beaucoup moins de prise pour se dégager
    const crush = Math.min(0.8, Math.max(0, -this.Fext[1]) / (BAL.M * BAL.G) * 2.5);
    const H = this.health, S = 480 * k * (1 - crush) * (0.35 + 0.65 * Math.min(H.legs(), Math.max(H.fn('armL'), H.fn('armR')))) * Math.min(1, H.blood / 60 + 0.3) / this.grabs.length;
    for (const g of this.grabs) {
      const d = g.F, l = Math.hypot(...d) || 1, r = () => (Math.random() - 0.5) * 0.6, dir = [-d[0] / l + r(), -d[1] / l * 0.3 + r() * 0.3, -d[2] / l + r()], dl = Math.hypot(...dir) || 1;
      const Fs = dir.map((v) => v / dl * S); this.f.force(g.a, g.b, g.t, Fs, dt);
      if (this.state !== 'down') { this.cap.v.x += Fs[0] / BAL.M * dt * 0.6; this.cap.v.z += Fs[2] / BAL.M * dt * 0.6; }
      this.strF = Fs;
    }
  }
  // se relever : la capsule (invisible) reprend une place libre près du bassin, le corps se redresse progressivement
  getUp() {
    const pv = this.f.get(J.PELV), P = this.g.phys, y = Math.max(0.05, pv[1] - 0.95);
    let best = null;
    for (let r = 0; r <= 0.9 && !best; r += 0.15) for (let a = 0; a < 6.28 && !best; a += r ? 0.7 : 7) { const x = pv[0] + Math.cos(a) * r, z = pv[2] + Math.sin(a) * r; if (!P.hit(x, y + 0.02, z, 0.35, 1.7)) best = [x, z]; }
    if (!best) { this.downT = 0.5; return; }                             // pas la place de se relever (coincé) : il reste au sol
    this.cap.teleport(best[0], y, best[1]); this.state = 'getup'; this.upT = 0; this.yaw = this.facingFromBody(); this.sway = [0, 0]; this.swayV = [0, 0];
  }
  handsLimp() { for (const h of this.hands) { const i = h.side ? J.RHA : J.LHA; if (this.f.live[i]) { const q = this.f.get(i); h.p = q; h.v = [0, 0, 0]; } } }
  facingFromBody() { const l = this.f.get(J.LSH), r = this.f.get(J.RSH); return Math.atan2(-(r[2] - l[2]), (r[0] - l[0])) ; }
  // coup encaissé : déséquilibre ; s'il n'en a plus, il tombe (ragdoll complet)
  hurt(E, ko, dir) {
    this.balance -= E * 0.012 + (ko ? 1 : 0); this.f.strength = Math.max(0.12, this.f.strength - E * 0.008); this.atk = null;
    if (dir) { const k = Math.min(1.2, E * 0.006); this.swayV[0] += dir[0] * k; this.swayV[1] += dir[2] * k; }   // le coup le fait vaciller dans son sens
    if (this.balance < 0) this.knock(1.6 + Math.min(2, E * 0.02) + (ko ? 1.5 : 0), dir);
  }
  // chute : les muscles lâchent en quelques dixièmes de seconde (il ne devient pas mou d'un coup), le buste part dans le sens du
  // déséquilibre
  knock(t, dir) {
    if (this.state === 'down') { this.downT = Math.max(this.downT, t); return; }
    this.state = 'down'; this.downT = t; this.atk = null; this.f.strength = Math.min(this.f.strength, 0.6);
    if (dir) for (const [i, k] of [[J.CHEST, 1], [J.HEAD, 1.2], [J.NECK, 1.1], [J.PELV, 0.4]]) this.f.kick(i, [dir[0] * 2.2 * k, -0.4, dir[2] * 2.2 * k], 1 / 60);
    for (const h of this.hands) if (h.item && Math.random() < 0.5) this.drop(h.side);
  }
  // poignée de l'arme : la main réelle du ragdoll (si le bras est mou, l'arme l'est aussi)
  gripPoint(h) { const i = h.side ? J.RHA : J.LHA, w = h.side ? J.RWR : J.LWR, f = this.f; if (!f.live[i]) return null; const a = f.get(w), b = f.get(i); return [a[0] * 0.4 + b[0] * 0.6, a[1] * 0.4 + b[1] * 0.6, a[2] * 0.4 + b[2] * 0.6]; }
}
export { ik2 };
