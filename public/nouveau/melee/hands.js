// MÊLÉE — les mains du joueur. Chaque main a une cible (dans le repère de la vue) que la souris déplace quand on tient le bouton
// (clic gauche : main droite, clic droit : main gauche, molette : plus près / plus loin), et une vraie position qui la suit avec
// inertie (ressort, accélération limitée par la force du bras et le poids de l'objet tenu). Les bras sont posés par IK de l'épaule
// à la main. Une main vide frappe (poing), saisit un objet ou un adversaire ; l'arme tenue suit la main avec son propre poids.
import { collide, ik2 } from './body.js';
import { Item } from './items.js';

// positions de repos et de garde (repère de la vue : droite, haut, avant) — basses et écartées pour dégager le centre de l'écran
const REST = { 0: [-0.21, -0.22, 0.42], 1: [0.21, -0.22, 0.42] }, GUARD = { 0: [-0.23, -0.17, 0.46], 1: [0.23, -0.17, 0.46] };
export const HAND = { sens: 0.0016, reach: 0.63, minReach: 0.16, k: 760, acc: 300, vmax: 15 };

export class PlayerHands {
  constructor(phys) {
    this.phys = phys;
    this.h = [0, 1].map((side) => ({ side, view: REST[side].slice(), p: new Float32Array(3), o: new Float32Array(3), v: [0, 0, 0], item: null, grab: null, ctrl: false, fist: new Item('fist', 0, 0, 0), grip: 0, S: [0, 0, 0], E: [0, 0, 0] }));
    for (const h of this.h) h.fist.owner = 'player';
  }
  // c : { eye, fwd, right, up, bfwd, bright } (monde)
  place(c) { for (const h of this.h) { const t = this.target(h, c); h.p.set(t); h.o.set(t); h.v = [0, 0, 0]; } }
  // cible monde d'une main : repère de la vue, ramenée dans l'enveloppe d'atteinte de l'épaule
  target(h, c) {
    const S = this.shoulder(h.side, c), V = h.view, t = [c.eye[0] + c.right[0] * V[0] + c.up[0] * V[1] + c.fwd[0] * V[2], c.eye[1] + c.right[1] * V[0] + c.up[1] * V[1] + c.fwd[1] * V[2], c.eye[2] + c.right[2] * V[0] + c.up[2] * V[1] + c.fwd[2] * V[2]];
    const d = [t[0] - S[0], t[1] - S[1], t[2] - S[2]], L = Math.hypot(...d), r = Math.max(HAND.minReach, Math.min(HAND.reach, L));
    return L > 1e-4 ? [S[0] + d[0] / L * r, S[1] + d[1] / L * r, S[2] + d[2] / L * r] : t;
  }
  // épaule : portée par le torse du rig (rig.js) ; repli sur le repère de la vue si absent
  shoulder(side, c) { if (c.shoulders) return c.shoulders[side]; const s = side ? 1 : -1; return [c.eye[0] + c.bright[0] * 0.18 * s - c.bfwd[0] * 0.04, c.eye[1] - 0.21, c.eye[2] + c.bright[2] * 0.18 * s - c.bfwd[2] * 0.04]; }
  // souris : déplace la cible de la main tenue ; renvoie le débordement au bord du champ (le rig ne tourne la vue que s'il dure)
  move(side, dx, dy, dz = 0) {
    const h = this.h[side], V = h.view; V[0] += dx * HAND.sens; V[1] -= dy * HAND.sens; V[2] = Math.max(0.18, Math.min(0.72, V[2] + dz));
    let ox = 0, oy = 0; const lim = 0.62;
    if (V[0] > lim) { ox = V[0] - lim; V[0] = lim; } if (V[0] < -lim) { ox = V[0] + lim; V[0] = -lim; }
    if (V[1] > 0.55) { oy = V[1] - 0.55; V[1] = 0.55; } if (V[1] < -0.62) { oy = V[1] + 0.62; V[1] = -0.62; }
    return [ox, oy];
  }
  // move : { d: déplacement du corps depuis le pas précédent, yaw: rotation (rad), pivot: centre de rotation }
  carry(move) {
    if (!move) return; const { d, yaw, pivot } = move, cs = Math.cos(yaw), sn = Math.sin(yaw);
    for (const h of this.h) for (const A of [h.p, h.o]) {
      let x = A[0] + d[0] - pivot[0], z = A[2] + d[2] - pivot[2]; A[0] = pivot[0] + x * cs + z * sn; A[1] += d[1]; A[2] = pivot[2] - x * sn + z * cs;
    }
    for (const h of this.h) { const v = h.v; h.v = [v[0] * cs + v[2] * sn, v[1], -v[0] * sn + v[2] * cs]; }
  }
  step(dt, c, move) {
    this.carry(move);
    for (const h of this.h) {
      // sans contrôle : la main revient en garde (ou au repos), doucement
      if (!h.ctrl && !(h.item && h.item.hand2 === h)) { const R = h.item ? GUARD[h.side] : REST[h.side], k = 1 - Math.exp(-dt * 2.6); for (let i = 0; i < 3; i++) h.view[i] += (R[i] - h.view[i]) * k; }
      let T = this.target(h, c);
      // deuxième main sur le manche : elle suit l'arme
      const two = this.h.find((q) => q !== h && q.item && q.item.hand2 === h);
      if (two) { const it = two.item, a = it.axis(); T = [it.p[0] - a[0] * 0.13, it.p[1] - a[1] * 0.13, it.p[2] - a[2] * 0.13]; }
      const m = 1 + (h.item ? (h.item.def.mT + h.item.def.mG) * (h.item.hand2 ? 0.35 : 0.6) : 0) + (h.grab ? 1.4 : 0), k = HAND.k / m, cdamp = 2 * Math.sqrt(k) * 0.92, amax = HAND.acc / Math.sqrt(m);
      let ax = k * (T[0] - h.p[0]) - cdamp * h.v[0], ay = k * (T[1] - h.p[1]) - cdamp * h.v[1], az = k * (T[2] - h.p[2]) - cdamp * h.v[2]; const al = Math.hypot(ax, ay, az);
      if (al > amax) { ax *= amax / al; ay *= amax / al; az *= amax / al; }
      h.v[0] += ax * dt; h.v[1] += ay * dt; h.v[2] += az * dt; const vl = Math.hypot(...h.v); if (vl > HAND.vmax) h.v = h.v.map((x) => x * HAND.vmax / vl);
      h.o.set(h.p); h.p[0] += h.v[0] * dt; h.p[1] += h.v[1] * dt; h.p[2] += h.v[2] * dt;
      // la main ne traverse ni les murs ni les meubles
      if (collide(this.phys, h.p, h.o, 0, 0.045) > 0) { h.v = [(h.p[0] - h.o[0]) / dt, (h.p[1] - h.o[1]) / dt, (h.p[2] - h.o[2]) / dt]; h.bump = Math.hypot(...h.v); }
      // bras (rendu et hitbox) : IK épaule → coude → poignet
      const S = this.shoulder(h.side, c), sd = h.side ? 1 : -1, bend = [c.bright[0] * sd * 0.6 - c.bfwd[0] * 0.2, -0.75, c.bright[2] * sd * 0.6 - c.bfwd[2] * 0.2];
      const { e } = ik2(S, [h.p[0], h.p[1], h.p[2]], 0.3, 0.29, bend); h.S = S; h.E = e;
      h.grip += ((h.item || h.grab ? 1 : 0.25) - h.grip) * Math.min(1, dt * 12);
    }
  }
  // direction voulue de l'arme tenue par la main h (le poignet oriente la lame : vers le haut et l'avant, le long du bras)
  prefDir(h, c) {
    const S = h.S, a = [h.p[0] - S[0], h.p[1] - S[1], h.p[2] - S[2]], L = Math.hypot(...a) || 1, hi = Math.max(0, Math.min(1, (h.p[1] - S[1]) / 0.35)), u = 0.3 + 0.7 * hi, f = 0.75 - 0.45 * hi;
    // main basse (garde) : la lame s'incline vers l'extérieur pour ne pas barrer le centre de la vue ; levée, elle se redresse
    const o = (h.side ? 1 : -1) * 0.32 * (1 - hi) * (h.item && h.item.hand2 ? 0.5 : 1);
    const d = [a[0] / L * 0.7 + c.up[0] * u + c.bfwd[0] * f + c.bright[0] * o, a[1] / L * 0.7 + u, a[2] / L * 0.7 + c.up[2] * u + c.bfwd[2] * f + c.bright[2] * o], l = Math.hypot(...d) || 1;
    return [d[0] / l, d[1] / l, d[2] / l];
  }
  // le tranchant se présente dans le sens du mouvement de la main
  prefEdge(h, item, c) {
    const a = item.axis(), v = h.v, d = v[0] * a[0] + v[1] * a[1] + v[2] * a[2]; let e = [v[0] - a[0] * d, v[1] - a[1] * d, v[2] - a[2] * d]; const l = Math.hypot(...e);
    if (l < 1.2) { const s = h.side ? 1 : -1; e = [c.right[0] * s, c.right[1] * s, c.right[2] * s]; return e; }
    return [e[0] / l, e[1] / l, e[2] / l];
  }
}
