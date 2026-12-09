// MÊLÉE — armes et objets. Chaque objet est un corps rigide fait de 3 particules (poignée G, bout T, côté S pour l'orientation de
// la lame) : posé sur une table il tombe, roule et rebondit ; en main, la poignée suit la main et le reste de l'arme suit avec
// son propre poids : le bout traîne derrière un geste rapide puis fouette (inertie), une arme lourde part plus loin et revient
// plus lentement. Les dégâts viennent de la vitesse réelle de la partie de l'arme qui touche (voir combat.js).
import { collide } from './body.js';

// L : longueur poignée → bout ; grip : longueur du manche (zone de prise) ; mT / mG : masse au bout / à la poignée (kg)
// edge : tranchant (0..1) à partir de « blade » (fraction de la longueur) ; blunt : contondant ; point : estoc ; swing : masse
// effective d'un coup ; wrist : force du poignet (raideur du ressort qui oriente l'arme) ; wedge : demi-ouverture (rad) de l'entaille
// que laisse la lame (épaisseur du fil) ; shape : dessin
export const ITEMS = {
  sword: { name: 'Épée', L: 0.98, grip: 0.2, mT: 0.6, mG: 0.7, edge: 1, blade: 0.22, blunt: 0.15, point: 0.8, swing: 1.4, wrist: 0.16, two: true, shape: 'sword', wedge: 0.09 },
  machete: { name: 'Machette', L: 0.62, grip: 0.15, mT: 0.4, mG: 0.3, edge: 0.95, blade: 0.25, blunt: 0.15, point: 0.3, swing: 0.95, wrist: 0.2, shape: 'machete', wedge: 0.12 },
  knife: { name: 'Couteau', L: 0.3, grip: 0.12, mT: 0.1, mG: 0.15, edge: 0.55, blade: 0.4, blunt: 0.05, point: 1, swing: 0.4, wrist: 0.3, shape: 'knife', wedge: 0.07 },
  cleaver: { name: 'Couperet', L: 0.33, grip: 0.13, mT: 0.45, mG: 0.15, edge: 0.85, blade: 0.4, blunt: 0.3, point: 0.1, swing: 0.85, wrist: 0.24, shape: 'cleaver', wedge: 0.16 },
  axe: { name: 'Hache', L: 0.82, grip: 0.5, mT: 1.6, mG: 0.6, edge: 1, blade: 0.85, blunt: 0.4, point: 0, swing: 2.4, wrist: 0.09, two: true, shape: 'axe', wedge: 0.22 },
  staff: { name: 'Bâton', L: 1.45, grip: 0.6, mT: 0.5, mG: 0.6, edge: 0, blade: 1, blunt: 0.8, point: 0.2, swing: 1.1, wrist: 0.12, two: true, shape: 'staff' },
  club: { name: 'Massue', L: 0.78, grip: 0.3, mT: 1.3, mG: 0.4, edge: 0, blade: 1, blunt: 1, point: 0, swing: 1.9, wrist: 0.1, two: true, shape: 'club' },
  bat: { name: 'Batte', L: 0.84, grip: 0.3, mT: 0.6, mG: 0.35, edge: 0, blade: 1, blunt: 1, point: 0, swing: 1.3, wrist: 0.14, two: true, shape: 'bat' },
  pipe: { name: 'Tuyau en fer', L: 0.9, grip: 0.3, mT: 0.8, mG: 0.8, edge: 0, blade: 1, blunt: 1, point: 0.1, swing: 1.5, wrist: 0.12, two: true, shape: 'pipe' },
  pan: { name: 'Poêle', L: 0.46, grip: 0.2, mT: 1.0, mG: 0.25, edge: 0, blade: 1, blunt: 1, point: 0, swing: 1.3, wrist: 0.14, shape: 'pan' },
  // objets du décor (improvisés)
  bottle: { name: 'Bouteille', L: 0.3, grip: 0.12, mT: 0.5, mG: 0.2, edge: 0, blade: 1, blunt: 0.6, point: 0, swing: 0.6, wrist: 0.25, shape: 'bottle', breaks: 'broken' },
  broken: { name: 'Bouteille cassée', L: 0.24, grip: 0.12, mT: 0.15, mG: 0.2, edge: 0.45, blade: 0.5, blunt: 0.1, point: 0.9, swing: 0.4, wrist: 0.3, shape: 'broken', wedge: 0.14 },
  chair: { name: 'Chaise', L: 0.85, grip: 0.12, mT: 2.4, mG: 0.6, edge: 0, blade: 0.5, blunt: 1, point: 0, swing: 2.4, wrist: 0.07, two: true, shape: 'chair', prop: true },
  stool: { name: 'Tabouret', L: 0.6, grip: 0.12, mT: 1.5, mG: 0.4, edge: 0, blade: 0.6, blunt: 1, point: 0, swing: 1.6, wrist: 0.09, shape: 'stool', prop: true },
  plank: { name: 'Planche', L: 1.2, grip: 0.4, mT: 0.9, mG: 0.6, edge: 0, blade: 1, blunt: 0.8, point: 0, swing: 1.3, wrist: 0.11, two: true, shape: 'plank', prop: true },
  fist: { name: 'Poing', L: 0.08, grip: 0.08, mT: 0.3, mG: 0.3, edge: 0, blade: 0, blunt: 0.7, point: 0, swing: 0.9, wrist: 0.5, shape: 'none' },
};
export const WEAPON_IDS = ['sword', 'machete', 'knife', 'cleaver', 'axe', 'staff', 'club', 'bat', 'pipe', 'pan'];

let NEXT = 1;
export class Item {
  constructor(kind, x, y, z, yaw = 0) {
    this.id = NEXT++; this.kind = kind; this.def = ITEMS[kind]; this.hand = null; this.hand2 = null; this.sleep = 0; this.age = 0; this.mesh = null; this.owner = null;
    const d = this.def, c = Math.cos(yaw), s = Math.sin(yaw);
    // posé à plat : poignée, bout le long de yaw, côté à plat (la lame couchée)
    this.p = new Float32Array([x, y, z, x - s * d.L, y, z - c * d.L, x + c * 0.1, y, z - s * 0.1]);
    this.o = new Float32Array(this.p); this.m = [d.mG, d.mT, 0.15 * (d.mG + d.mT)]; this.r = [0.04, 0.05, 0.03];
    this.L = d.L; this.S = 0.1; this.TS = Math.hypot(d.L, 0.1); this.cool = new Map(); this.vT = [0, 0, 0]; this.vG = [0, 0, 0];
    this.prevT = [this.p[3], this.p[4], this.p[5]]; this.prevG = [x, y, z];
  }
  get G() { return [this.p[0], this.p[1], this.p[2]]; }
  get T() { return [this.p[3], this.p[4], this.p[5]]; }
  axis() { const a = [this.p[3] - this.p[0], this.p[4] - this.p[1], this.p[5] - this.p[2]], l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  side() { const y = this.axis(); let x = [this.p[6] - this.p[0], this.p[7] - this.p[1], this.p[8] - this.p[2]]; const d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; x = [x[0] - y[0] * d, x[1] - y[1] * d, x[2] - y[2] * d]; const l = Math.hypot(...x) || 1; return [x[0] / l, x[1] / l, x[2] / l]; }
  // un pas : h = { p: position de la main, v: vitesse, dir: direction voulue de l'arme, edge: direction voulue du tranchant, k: force }
  step(dt, world, held, g = 17) {
    const P = this.p, O = this.o;
    this.prevT = [P[3], P[4], P[5]]; this.prevG = [P[0], P[1], P[2]];
    if (!held && this.sleep > 0.6) return;
    for (let i = held ? 1 : 0; i < 3; i++) {
      const j = i * 3, damp = held ? 0.985 : 0.995, vx = (P[j] - O[j]) * damp, vy = (P[j + 1] - O[j + 1]) * damp, vz = (P[j + 2] - O[j + 2]) * damp;
      O[j] = P[j]; O[j + 1] = P[j + 1]; O[j + 2] = P[j + 2];
      P[j] += vx; P[j + 1] += vy - g * dt * dt; P[j + 2] += vz;
    }
    if (held) {
      // la poignée suit la main (point imposé) ; le poignet oriente l'arme par un ressort dont la force dépend du poids de l'arme
      O[0] = P[0]; O[1] = P[1]; O[2] = P[2]; P[0] = held.p[0]; P[1] = held.p[1]; P[2] = held.p[2];
      const k = Math.min(0.6, this.def.wrist * (this.hand2 ? 1.8 : 1) * (held.k ?? 1)), L = this.L, D = held.dir;
      P[3] += (P[0] + D[0] * L - P[3]) * k; P[4] += (P[1] + D[1] * L - P[4]) * k; P[5] += (P[2] + D[2] * L - P[5]) * k;
      if (held.edge) { const E = held.edge; P[6] += (P[0] + E[0] * this.S - P[6]) * k * 0.8; P[7] += (P[1] + E[1] * this.S - P[7]) * k * 0.8; P[8] += (P[2] + E[2] * this.S - P[8]) * k * 0.8; }
    }
    for (let it = 0; it < 3; it++) { this.fix(0, 1, this.L, held); this.fix(0, 2, this.S, held); this.fix(1, 2, this.TS, held); }
    let hit = 0;
    for (let i = held ? 1 : 0; i < 3; i++) hit = Math.max(hit, collide(world, P, O, i, this.r[i]));
    // milieu de la lame : il ne traverse pas les murs non plus (on repousse le bout)
    const mid = [(P[0] + P[3]) / 2, (P[1] + P[4]) / 2, (P[2] + P[5]) / 2], M = new Float32Array(mid), MO = new Float32Array(mid);
    if (collide(world, M, MO, 0, 0.03) || M[0] !== mid[0] || M[1] !== mid[1] || M[2] !== mid[2]) { P[3] += (M[0] - mid[0]) * 2; P[4] += (M[1] - mid[1]) * 2; P[5] += (M[2] - mid[2]) * 2; }
    if (!held) for (let it = 0; it < 2; it++) { this.fix(0, 1, this.L, held); this.fix(0, 2, this.S, held); this.fix(1, 2, this.TS, held); }
    this.vT = [(P[3] - this.prevT[0]) / dt, (P[4] - this.prevT[1]) / dt, (P[5] - this.prevT[2]) / dt]; this.vG = [(P[0] - this.prevG[0]) / dt, (P[1] - this.prevG[1]) / dt, (P[2] - this.prevG[2]) / dt];
    const sp = Math.hypot(...this.vT) + Math.hypot(...this.vG);
    this.sleep = !held && sp < 0.08 ? this.sleep + dt : 0;
    this.lastHit = hit;
    return hit;
  }
  fix(a, b, len, held) {
    const P = this.p, ja = a * 3, jb = b * 3, dx = P[jb] - P[ja], dy = P[jb + 1] - P[ja + 1], dz = P[jb + 2] - P[ja + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
    let wa = 1 / this.m[a], wb = 1 / this.m[b]; if (held && a === 0) wa = 0;                    // la poignée tenue ne bouge pas
    const k = (d - len) / d / (wa + wb);
    P[ja] += dx * k * wa; P[ja + 1] += dy * k * wa; P[ja + 2] += dz * k * wa; P[jb] -= dx * k * wb; P[jb + 1] -= dy * k * wb; P[jb + 2] -= dz * k * wb;
  }
  // vitesse d'un point de l'arme (u : 0 poignée → 1 bout)
  vel(u) { return [this.vG[0] + (this.vT[0] - this.vG[0]) * u, this.vG[1] + (this.vT[1] - this.vG[1]) * u, this.vG[2] + (this.vT[2] - this.vG[2]) * u]; }
  // lâcher : l'objet garde sa vitesse (on peut le lancer)
  release() { this.hand = null; this.hand2 = null; this.owner = null; this.sleep = 0; }
  // impulsion sur le bout (rebond, coupe qui freine la lame)
  slow(k) { const P = this.p, O = this.o; for (const i of [1, 2]) { const j = i * 3; O[j] = P[j] - (P[j] - O[j]) * k; O[j + 1] = P[j + 1] - (P[j + 1] - O[j + 1]) * k; O[j + 2] = P[j + 2] - (P[j + 2] - O[j + 2]) * k; } }
  bounce(n, k = 0.4) { const P = this.p, O = this.o, j = 3, vx = P[j] - O[j], vy = P[j + 1] - O[j + 1], vz = P[j + 2] - O[j + 2], vn = vx * n[0] + vy * n[1] + vz * n[2]; if (vn < 0) { O[j] -= -n[0] * vn * (1 + k); O[j + 1] -= -n[1] * vn * (1 + k); O[j + 2] -= -n[2] * vn * (1 + k); } }
}
