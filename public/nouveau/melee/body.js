// MÊLÉE — corps physiques : « ragdoll actif » (intégration de Verlet + contraintes) dont chaque membre est un maillage convexe
// découpable. Debout, chaque articulation est tirée vers la pose animée par un ressort (force musculaire) : les coups déforment
// vraiment le corps, une grosse frappe coupe les muscles (chute en ragdoll complet), puis il se relève si ses jambes le portent.
// Couper un membre au point d'impact : l'os est raccourci jusqu'à la coupe (moignon) et tout ce qui est au-delà devient un
// morceau indépendant (son propre corps physique, avec collisions), qui peut lui-même être recoupé.
import { makeFrustum, makeBox, makeBall, sliceParts, notchParts, extent, volumeOf } from './slice.js';

// articulations
export const J = { HEAD: 0, NECK: 1, CHEST: 2, PELV: 3, LSH: 4, LEL: 5, LWR: 6, LHA: 7, RSH: 8, REL: 9, RWR: 10, RHA: 11, LHIP: 12, LKN: 13, LAN: 14, LTO: 15, RHIP: 16, RKN: 17, RAN: 18, RTO: 19 };
const NP = 20;
const PARENT = [1, 2, 3, -1, 2, 4, 5, 6, 2, 8, 9, 10, 3, 12, 13, 14, 3, 16, 17, 18];
// pose de repos (repère local : x droite, y haut, z avant), en mètres
const REST = [[0, 1.66, 0], [0, 1.52, 0], [0, 1.36, 0], [0, 0.98, 0], [-0.2, 1.46, 0], [-0.25, 1.17, 0.02], [-0.26, 0.92, 0.06], [-0.26, 0.83, 0.08],
  [0.2, 1.46, 0], [0.25, 1.17, 0.02], [0.26, 0.92, 0.06], [0.26, 0.83, 0.08], [-0.1, 0.93, 0], [-0.11, 0.5, 0.03], [-0.11, 0.08, 0], [-0.11, 0.04, 0.17],
  [0.1, 0.93, 0], [0.11, 0.5, 0.03], [0.11, 0.08, 0], [0.11, 0.04, 0.17]];
const RAD = [0.12, 0.06, 0.1, 0.1, 0.06, 0.05, 0.045, 0.045, 0.06, 0.05, 0.045, 0.045, 0.07, 0.06, 0.05, 0.04, 0.07, 0.06, 0.05, 0.04];
// os visibles : [nom, a, b, forme, rayon (épaisseur pour la découpe), coupable, résistance, PV, membre]
// couleurs des faces : 0 peau, 1 haut (maillot), 2 bas (pantalon), 3 chaussure
const BONES = [
  ['tête', 1, 0, 'head', 0.12, false, 0, 'head'], ['cou', 2, 1, 'neck', 0.055, true, 1.0, 'neck'], ['torse', 3, 2, 'torso', 0.16, false, 0, 'torso'],
  ['bras gauche', 4, 5, 'uarm', 0.055, true, 1.0, 'armL'], ['avant-bras gauche', 5, 6, 'farm', 0.045, true, 0.8, 'armL'], ['main gauche', 6, 7, 'hand', 0.04, true, 0.5, 'armL'],
  ['bras droit', 8, 9, 'uarm', 0.055, true, 1.0, 'armR'], ['avant-bras droit', 9, 10, 'farm', 0.045, true, 0.8, 'armR'], ['main droite', 10, 11, 'hand', 0.04, true, 0.5, 'armR'],
  ['cuisse gauche', 12, 13, 'thigh', 0.075, true, 1.6, 'legL'], ['tibia gauche', 13, 14, 'shin', 0.055, true, 1.2, 'legL'], ['pied gauche', 14, 15, 'foot', 0.045, true, 0.6, 'legL'],
  ['cuisse droite', 16, 17, 'thigh', 0.075, true, 1.6, 'legR'], ['tibia droit', 17, 18, 'shin', 0.055, true, 1.2, 'legR'], ['pied droit', 18, 19, 'foot', 0.045, true, 0.6, 'legR'],
];
// contraintes de structure (sans maillage) : torse rigide, bassin, pieds
const LINKS = [[2, 4], [2, 8], [4, 8], [3, 12], [3, 16], [12, 16], [1, 4], [1, 8], [4, 3], [8, 3], [2, 12], [2, 16], [4, 12], [8, 16], [1, 3], [0, 2], [13, 15], [17, 19], [0, 4], [0, 8]];
// limites (distance minimale) : genoux et coudes ne se replient pas à l'infini, les jambes ne se croisent pas trop
const MINL = [[12, 14, 0.45], [16, 18, 0.45], [4, 6, 0.24], [8, 10, 0.24], [14, 18, 0.1], [0, 3, 0.5], [13, 17, 0.12]];

function shape(kind, len, pal) {
  switch (kind) {
    case 'head': return makeBall(0.105, 0.125, 0.115, len - 0.125, 0, 5, 8);
    case 'neck': return makeFrustum(0.055, 0.05, len, 8, 0, 0);
    case 'torso': return makeBox(0.36, len + 0.2, 0.21, -0.1, 1, 0.92);
    case 'uarm': return makeFrustum(0.055, 0.046, len, 8, 0, pal.sleeve ? 1 : 0);
    case 'farm': return makeFrustum(0.045, 0.037, len, 8, 0, 0);
    case 'hand': return makeBox(0.085, len + 0.02, 0.035, -0.01, 0, 0.85);
    case 'thigh': return makeFrustum(0.075, 0.058, len, 8, 0, 2);
    case 'shin': return makeFrustum(0.056, 0.044, len, 8, 0, 2);
    case 'foot': return makeBox(0.09, len + 0.03, 0.07, -0.03, 3, 0.85);
  }
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const vec = { sub, dot, cross, norm };

let NEXT = 1;
// CORPS : particules + os (avec maillage) + liens. Sert pour les combattants et pour les morceaux coupés.
export class Body {
  constructor(n) {
    this.id = NEXT++; this.n = n; this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.tg = new Float32Array(n * 3);
    this.live = new Uint8Array(n); this.rad = new Float32Array(n).fill(0.05); this.par = new Int16Array(n).fill(-1); this.mass = new Float32Array(n).fill(1);
    this.bones = []; this.links = []; this.minl = []; this.strength = 0; this.k = new Float32Array(n);   // force musculaire par articulation
    this.soft = new Float32Array(n);                                    // relâchement local (0..1) : membre tenu, coup encaissé
    this.ground = 0; this.dead = false; this.age = 0; this.debris = false; this.rest = 0; this.kg = 75; this.hit = 0; this.impI = -1; this.impN = [0, 1, 0];
  }
  get(i) { return [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]; }
  vel(i, dt) { return [(this.p[i * 3] - this.o[i * 3]) / dt, (this.p[i * 3 + 1] - this.o[i * 3 + 1]) / dt, (this.p[i * 3 + 2] - this.o[i * 3 + 2]) / dt]; }
  // impulsion (changement de vitesse dv en m/s) sur une articulation
  kick(i, dv, dt) { this.o[i * 3] -= dv[0] * dt; this.o[i * 3 + 1] -= dv[1] * dt; this.o[i * 3 + 2] -= dv[2] * dt; }
  // masse réelle (kg) d'une articulation : la masse du corps répartie selon les poids des articulations vivantes
  massKg(i) { let s = 0; for (let k = 0; k < this.n; k++) if (this.live[k]) s += this.mass[k]; return this.kg * this.mass[i] / (s || 1); }
  // force F (N) appliquée pendant dt au point situé entre les articulations a et b (fraction t) : changement de vitesse réel
  force(a, b, t, F, dt) {
    for (const [i, w] of [[a, 1 - t], [b, t]]) { if (w <= 0 || !this.live[i]) continue; const m = this.massKg(i) / w; this.kick(i, [F[0] * dt / m, F[1] * dt / m, F[2] * dt / m], dt); }
  }
  // relâche localement les muscles (membre tenu à pleine main, coup encaissé) ; revient tout seul
  soften(list, amt) { for (const i of list) if (i < this.n) this.soft[i] = Math.max(this.soft[i], amt); }
  // un pas de physique : Verlet, muscles, contraintes, monde
  step(dt, world, gravity = 17, iters = 4) {
    const P = this.p, O = this.o, T = this.tg, n = this.n, damp = this.debris ? 0.995 : 0.985;
    for (let i = 0; i < n; i++) {
      if (!this.live[i]) continue;
      const j = i * 3, vx = (P[j] - O[j]) * damp, vy = (P[j + 1] - O[j + 1]) * damp, vz = (P[j + 2] - O[j + 2]) * damp;
      O[j] = P[j]; O[j + 1] = P[j + 1]; O[j + 2] = P[j + 2];
      P[j] += vx; P[j + 1] += vy - gravity * dt * dt; P[j + 2] += vz;
      const k = this.k[i] * this.strength * (1 - this.soft[i]); this.soft[i] = Math.max(0, this.soft[i] - dt * 2.5);   // muscles : l'articulation est tirée vers la pose
      if (k > 0) { P[j] += (T[j] - P[j]) * k; P[j + 1] += (T[j + 1] - P[j + 1]) * k; P[j + 2] += (T[j + 2] - P[j + 2]) * k; }
    }
    for (let it = 0; it < iters; it++) {
      for (const b of this.bones) if (!b.gone) this.fix(b.a, b.b, b.len, 1);
      for (const l of this.links) this.fix(l[0], l[1], l[2], l[3] ?? 1);
      for (const m of this.minl) this.fixMin(m[0], m[1], m[2]);
    }
    // monde : d'abord un balayage (une articulation rapide ne passe pas à travers un mur fin), puis le contact ; on garde le
    // choc le plus violent du pas (articulation, normale de la surface) pour les dégâts et les réactions
    this.hit = 0; this.impI = -1;
    for (let i = 0; i < n; i++) if (this.live[i]) {
      const s0 = sweep(world, P, O, i, this.rad[i]); if (s0 > this.hit) { this.hit = s0; this.impI = i; this.impN = CONTACT.n.slice(); }
      const h = collide(world, P, O, i, this.rad[i]); if (h > this.hit) { this.hit = h; this.impI = i; this.impN = CONTACT.n.slice(); }
    }
  }
  fix(a, b, len, w) {
    if (!this.live[a] || !this.live[b]) return;
    const P = this.p, ja = a * 3, jb = b * 3, dx = P[jb] - P[ja], dy = P[jb + 1] - P[ja + 1], dz = P[jb + 2] - P[ja + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
    const ma = 1 / this.mass[a], mb = 1 / this.mass[b], k = ((d - len) / d) * w / (ma + mb);
    P[ja] += dx * k * ma; P[ja + 1] += dy * k * ma; P[ja + 2] += dz * k * ma; P[jb] -= dx * k * mb; P[jb + 1] -= dy * k * mb; P[jb + 2] -= dz * k * mb;
  }
  fixMin(a, b, m) {
    if (!this.live[a] || !this.live[b]) return;
    const P = this.p, d = Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]); if (d < m) this.fix(a, b, m, 1);
  }
  // repère d'un os : y le long de l'os, x de référence (épaules / transport parallèle)
  frame(b, ref) {
    const A = this.get(b.a), B = this.get(b.b); let y = sub(B, A); const L = Math.hypot(...y) || 1e-6; y = [y[0] / L, y[1] / L, y[2] / L];
    let x = ref || b.xr || [1, 0, 0]; const d = dot(x, y); x = [x[0] - y[0] * d, x[1] - y[1] * d, x[2] - y[2] * d];
    if (Math.hypot(...x) < 1e-4) x = Math.abs(y[0]) < 0.9 ? cross(y, [0, 0, 1]) : cross(y, [0, 1, 0]);
    x = norm(x); const z = cross(x, y); b.xr = x;
    return { o: A, x, y, z, L };
  }
  // segment de l'os pour les collisions (capsule)
  seg(b) { return [this.get(b.a), this.get(b.b)]; }
  // descendants d'une articulation (dans l'arbre des parents)
  subtree(i) { const out = [i]; for (let k = 0; k < out.length; k++) for (let j = 0; j < this.n; j++) if (this.par[j] === out[k] && this.live[j]) out.push(j); return out; }
  // passage monde → repère de l'os (point et direction)
  toLocal(b, X, N) {
    const F = this.frame(b), r = sub(X, F.o); const out = { F, X: [dot(r, F.x), dot(r, F.y), dot(r, F.z)] };
    if (N) out.N = [dot(N, F.x), dot(N, F.y), dot(N, F.z)]; return out;
  }
  // ENTAILLE de l'os b (coup qui n'a pas tranché) : X point d'entrée sur la surface, N normale du plan de la lame, U sens de
  // pénétration (monde) ; depth en mètres. La géométrie du membre perd réellement ce coin de matière (voir slice.js).
  notch(b, X, N, U, depth, ang) {
    if (b.gone) return false;
    const F = this.frame(b), r = sub(X, F.o), Xl = [dot(r, F.x), dot(r, F.y), dot(r, F.z)], Nl = [dot(N, F.x), dot(N, F.y), dot(N, F.z)], Ul = [dot(U, F.x), dot(U, F.y), dot(U, F.z)];
    return this.notchLocal(b, Xl, Nl, Ul, depth, ang);
  }
  notchLocal(b, Xl, Nl, Ul, depth, ang) {
    if (b.gone || b.parts.length > 10) return false;
    const before = b.parts, after = notchParts(before, Xl, Nl, Ul, depth, ang);
    if (after === before) return false;
    b.parts = after; b.dirty = true; return true;
  }
  // COUPE de l'os b au point X (monde), plan de coupe de normale N (monde). Renvoie le morceau détaché (Body) ou null.
  cut(b, X, N, impulse, dt) {
    if (b.gone) return null;
    const F = this.frame(b), Xl = [dot(sub(X, F.o), F.x), dot(sub(X, F.o), F.y), dot(sub(X, F.o), F.z)];
    let n = [dot(N, F.x), dot(N, F.y), dot(N, F.z)]; n = norm(n);
    // le plan ne doit pas être presque parallèle à l'os (une lame ne fend pas un bras dans sa longueur)
    if (Math.abs(n[1]) < 0.35) { n[1] = n[1] < 0 ? -0.35 : 0.35; n = norm(n); }
    const [lo, hi] = extent(b.parts), s = clamp(Xl[1], lo + 0.02, Math.min(hi, F.L) - 0.02);
    const Xc = [Xl[0] * 0.3, s, Xl[2] * 0.3], d = dot(n, Xc);
    let [front, back] = sliceParts(b.parts, n, d);
    if (!front.length || !back.length) return null;
    if (dot(n, [0, F.L, 0]) < d) [front, back] = [back, front];         // « devant » = côté de l'enfant
    if (volumeOf(front) < 4e-6 || volumeOf(back) < 4e-6) return null;
    // moignon : l'os se termine au point de coupe (nouvelle articulation c), la géométrie restante est conservée
    const C = [F.o[0] + F.y[0] * s, F.o[1] + F.y[1] * s, F.o[2] + F.y[2] * s];
    const child = b.b, keep = this.subtree(child);
    const piece = new Debris(keep.length + 1, this);
    // morceau : articulation 0 = point de coupe, puis l'enfant et ses descendants (positions et vitesses copiées)
    const map = new Map(); map.set(-1, 0);
    piece.setP(0, C, this.vel(child, dt), dt); piece.rad[0] = b.r * 0.8; piece.live[0] = 1;
    keep.forEach((j, k) => { map.set(j, k + 1); piece.setP(k + 1, this.get(j), this.vel(j, dt), dt); piece.rad[k + 1] = this.rad[j]; piece.live[k + 1] = 1; piece.mass[k + 1] = this.mass[j]; piece.par[k + 1] = j === child ? 0 : map.get(this.par[j]) ?? 0; piece.name[k + 1] = j; });
    // os coupé : la partie de l'enfant, ramenée dans le repère du point de coupe
    const cutParts = front.map((P) => ({ F: P.F.map((f) => ({ ...f, p: f.p.map((q) => [q[0], q[1] - s, q[2]]) })) }));
    const kgCut = volumeOf(front) * DENSITY;
    piece.addBone({ ...b, a: 0, b: map.get(child), len: F.L - s, parts: cutParts, xr: F.x.slice(), gone: false, mesh: null, wounds: [], gashes: (b.gashes || []).filter((g) => g.X[1] > s).map((g) => ({ ...g, X: [g.X[0], g.X[1] - s, g.X[2]] })) });
    let kg = kgCut;
    for (const o of this.bones) if (!o.gone && o !== b && keep.includes(o.a) && keep.includes(o.b)) { kg += volumeOf(o.parts) * DENSITY; piece.addBone({ ...o, a: map.get(o.a), b: map.get(o.b), xr: (o.xr || [1, 0, 0]).slice(), mesh: o.mesh, wounds: o.wounds }); o.gone = true; o.mesh = null; }
    piece.kg = Math.max(0.2, kg);                                       // masse réelle du morceau (volume × densité)
    for (const l of this.links) if (keep.includes(l[0]) && keep.includes(l[1])) piece.links.push([map.get(l[0]), map.get(l[1]), l[2], l[3] ?? 1]);
    for (const m of this.minl) if (keep.includes(m[0]) && keep.includes(m[1])) piece.minl.push([map.get(m[0]), map.get(m[1]), m[2]]);
    // dans le corps d'origine : l'enfant et ses descendants disparaissent, l'os devient le moignon
    for (const j of keep) this.live[j] = 0;
    this.links = this.links.filter((l) => this.live[l[0]] && this.live[l[1]]); this.minl = this.minl.filter((m) => this.live[m[0]] && this.live[m[1]]);
    const cj = this.addParticle(C, this.vel(b.a, dt), dt, b.r * 0.8, b.a);
    b.orig = b.orig ?? child; b.b = cj; b.len = s; b.parts = back; b.gashes = (b.gashes || []).filter((g) => g.X[1] <= s); b.dirty = true; b.stump = true; b.cutN = n.slice(); piece.bones[0].dirty = true; piece.bones[0].stump = true;
    if (!this.debris) this.kg = Math.max(20, this.kg - piece.kg);
    if (impulse) { piece.kick(0, impulse, dt); for (let k = 1; k < piece.n; k++) piece.kick(k, impulse.map((v) => v * 0.7), dt); }
    piece.from = this; piece.limb = b.limb; piece.cutS = s;
    return piece;
  }
  setP(i, x, v, dt) { const j = i * 3; this.p[j] = x[0]; this.p[j + 1] = x[1]; this.p[j + 2] = x[2]; this.o[j] = x[0] - v[0] * dt; this.o[j + 1] = x[1] - v[1] * dt; this.o[j + 2] = x[2] - v[2] * dt; this.tg[j] = x[0]; this.tg[j + 1] = x[1]; this.tg[j + 2] = x[2]; }
  addParticle(x, v, dt, r, parent) {
    const n = this.n + 1, grow = (A, k = 3) => { const B = new A.constructor(n * k); B.set(A); return B; };
    this.p = grow(this.p); this.o = grow(this.o); this.tg = grow(this.tg); this.live = grow(this.live, 1); this.rad = grow(this.rad, 1); this.par = grow(this.par, 1); this.mass = grow(this.mass, 1); this.k = grow(this.k, 1); this.soft = grow(this.soft, 1);
    if (this.name) this.name = grow(this.name, 1);
    this.n = n; const i = n - 1; this.setP(i, x, v, dt); this.live[i] = 1; this.rad[i] = r; this.par[i] = parent; this.mass[i] = 0.5; this.k[i] = this.k[parent] * 0.5;
    return i;
  }
  addBone(b) { this.bones.push(b); return b; }
  // centre de masse approché
  center() { let x = 0, y = 0, z = 0, c = 0; for (let i = 0; i < this.n; i++) if (this.live[i]) { x += this.p[i * 3]; y += this.p[i * 3 + 1]; z += this.p[i * 3 + 2]; c++; } return [x / c, y / c, z / c]; }
}

export class Debris extends Body {
  constructor(n, from) { super(n); this.debris = true; this.strength = 0; this.name = new Int16Array(n).fill(-1); this.pal = from.pal; }
}

// COMBATTANT : corps complet, piloté par une capsule (déplacement) et des muscles
export class Fighter extends Body {
  constructor(pal) {
    super(NP);
    this.pal = pal;
    for (let i = 0; i < NP; i++) { this.par[i] = PARENT[i]; this.rad[i] = RAD[i]; this.live[i] = 1; this.mass[i] = i === J.PELV || i === J.CHEST ? 3 : i === J.HEAD ? 1.5 : 1; }
    // force musculaire par articulation (bassin ferme, bras et tête plus souples)
    const K = [0.22, 0.3, 0.45, 0.6, 0.35, 0.25, 0.3, 0.3, 0.35, 0.25, 0.3, 0.3, 0.5, 0.35, 0.4, 0.35, 0.5, 0.35, 0.4, 0.35]; K.forEach((k, i) => { this.k[i] = k; });
    for (const [name, a, b, kind, r, cuttable, resist, limb] of BONES) {
      const len = Math.hypot(...sub(REST[b], REST[a]));
      this.bones.push({ name, a, b, kind, r, cuttable, resist, limb, len, parts: [shape(kind, len, pal)], mesh: null, dirty: true, wounds: [], gashes: [] });
    }
    for (const [a, b] of LINKS) this.links.push([a, b, Math.hypot(...sub(REST[b], REST[a])), 1]);
    this.minl = MINL.map((m) => m.slice());
    this.strength = 1; this.lost = new Set(); this.yaw = 0; this.x = 0; this.y = 0; this.z = 0; this.ph = 0; this.spd = 0;
  }
  bone(name) { return this.bones.find((b) => b.name === name); }
  hasLimb(l) { return !this.lost.has(l); }
  // pose debout : écrit les cibles des articulations (monde). o : { x, y, z, yaw, spd, crouch, lean, hands: [L, R] (monde) }
  pose(o, dt) {
    const c = Math.cos(o.yaw), s = Math.sin(o.yaw), R = [c, 0, -s], Fw = [-s, 0, -c];
    const W = (l) => [o.x + l[0] * R[0] + l[2] * Fw[0], o.y + l[1], o.z + l[0] * R[2] + l[2] * Fw[2]];
    this.spd += (o.spd - this.spd) * Math.min(1, dt * 8); const amp = Math.min(1, this.spd / 5);
    this.ph += dt * (2.2 + this.spd * 1.6);
    const sn = Math.sin(this.ph), cs = Math.cos(this.ph), crouch = o.crouch || 0, legsOk = this.hasLimb('legL') && this.hasLimb('legR');
    const py = 0.98 - 0.05 * amp * Math.abs(cs) - 0.22 * crouch - (legsOk ? 0 : 0.6), lean = 0.08 + 0.2 * amp + (o.lean || 0);
    const L = REST.map((q) => q.slice());
    for (const q of L) q[1] += py - 0.98;
    // jambes : balancier de marche, genou qui plie au passage
    const leg = (hip, kn, an, to, side) => {
      const th = 0.55 * amp * (side > 0 ? sn : -sn) + 0.25 * crouch, kb = 0.12 + amp * 0.9 * Math.max(0, side > 0 ? -cs : cs) + 0.6 * crouch;
      const h = L[hip]; L[kn] = [h[0], h[1] - Math.cos(th) * 0.43, h[2] + Math.sin(th) * 0.43];
      const a2 = th - kb; L[an] = [h[0], L[kn][1] - Math.cos(a2) * 0.43, L[kn][2] + Math.sin(a2) * 0.43]; L[to] = [h[0], L[an][1] - 0.04, L[an][2] + 0.17];
      const low = Math.min(L[an][1] - 0.05, L[to][1] - 0.04); if (low < 0) for (const j of [an, to]) L[j][1] -= low;
    };
    leg(J.LHIP, J.LKN, J.LAN, J.LTO, -1); leg(J.RHIP, J.RKN, J.RAN, J.RTO, 1);
    // buste penché vers l'avant (élan, garde)
    const cl = Math.cos(lean), sl = Math.sin(lean), pv = L[J.PELV];
    for (const j of [J.HEAD, J.NECK, J.CHEST, J.LSH, J.RSH, J.LEL, J.REL, J.LWR, J.RWR, J.LHA, J.RHA]) { const dy = L[j][1] - pv[1], dz = L[j][2] - pv[2]; L[j][1] = pv[1] + dy * cl - dz * sl; L[j][2] = pv[2] + dz * cl + dy * sl; }
    // déséquilibre (o.sway : décalage horizontal du haut du corps, monde) : le corps penche réellement, d'autant plus haut qu'on monte
    const sw = o.sway || [0, 0];
    for (let i = 0; i < NP; i++) { const w = W(L[i]), f = Math.max(0, L[i][1] - 0.45) / 1.15; this.tg[i * 3] = w[0] + sw[0] * f; this.tg[i * 3 + 1] = w[1] - (sw[0] * sw[0] + sw[1] * sw[1]) * 0.6 * f; this.tg[i * 3 + 2] = w[2] + sw[1] * f; }
    this.stumpTargets();
    // bras : la main va sur sa cible (IK à deux segments), le coude part vers le bas et l'extérieur
    for (const [sh, el, wr, ha, side, H] of [[J.LSH, J.LEL, J.LWR, J.LHA, -1, o.hands && o.hands[0]], [J.RSH, J.REL, J.RWR, J.RHA, 1, o.hands && o.hands[1]]]) {
      if (!H) continue;
      const S = [this.tg[sh * 3], this.tg[sh * 3 + 1], this.tg[sh * 3 + 2]], bend = norm([R[0] * side * 0.5 - Fw[0] * 0.25, -0.8, R[2] * side * 0.5 - Fw[2] * 0.25]);
      const { e, w } = ik2(S, H.p, 0.29, 0.26, bend), dir = H.dir || norm(sub(w, e));
      this.tg[el * 3] = e[0]; this.tg[el * 3 + 1] = e[1]; this.tg[el * 3 + 2] = e[2]; this.tg[wr * 3] = w[0]; this.tg[wr * 3 + 1] = w[1]; this.tg[wr * 3 + 2] = w[2];
      this.tg[ha * 3] = w[0] + dir[0] * 0.09; this.tg[ha * 3 + 1] = w[1] + dir[1] * 0.09; this.tg[ha * 3 + 2] = w[2] + dir[2] * 0.09;
    }
    this.stumpTargets();
  }
  // moignons : la nouvelle articulation (bout coupé) vise le prolongement de l'os d'origine
  stumpTargets() {
    for (const b of this.bones) if (!b.gone && b.orig != null && b.b >= NP) {
      const a = b.a, o = b.orig, T = this.tg, dx = T[o * 3] - T[a * 3], dy = T[o * 3 + 1] - T[a * 3 + 1], dz = T[o * 3 + 2] - T[a * 3 + 2], l = Math.hypot(dx, dy, dz) || 1;
      T[b.b * 3] = T[a * 3] + dx / l * b.len; T[b.b * 3 + 1] = T[a * 3 + 1] + dy / l * b.len; T[b.b * 3 + 2] = T[a * 3 + 2] + dz / l * b.len;
    }
  }
  // place tout le corps sur sa pose (apparition)
  snap() { this.p.set(this.tg); this.o.set(this.tg); }
}

// IK à deux segments : épaule S → coude → poignet sur T (atteint au mieux), coude orienté vers « bend »
export function ik2(S, T, a, b, bend) {
  let d = sub(T, S), L = Math.hypot(...d); const max = (a + b) * 0.995, min = Math.abs(a - b) + 0.02;
  if (L > max) { d = d.map((v) => v * max / L); L = max; } else if (L < min) { d = L > 1e-5 ? d.map((v) => v * min / L) : [0, -min, 0]; L = min; }
  const u = d.map((v) => v / L), along = (a * a - b * b + L * L) / (2 * L), h = Math.sqrt(Math.max(0, a * a - along * along));
  let bx = bend[0] - u[0] * dot(bend, u), by = bend[1] - u[1] * dot(bend, u), bz = bend[2] - u[2] * dot(bend, u); const bl = Math.hypot(bx, by, bz) || 1;
  const e = [S[0] + u[0] * along + bx / bl * h, S[1] + u[1] * along + by / bl * h, S[2] + u[2] * along + bz / bl * h];
  return { e, w: [S[0] + d[0], S[1] + d[1], S[2] + d[2]] };
}

// normale de la surface du dernier choc le plus fort (écrite par collide)
export const CONTACT = { n: [0, 1, 0] };
export const DENSITY = 1050;                                            // kg/m³ (corps humain)
// balayage : entre deux pas, le trajet O→P d'une sphère rapide est testé contre les boîtes élargies de r ; au premier contact elle
// s'arrête dessus (sa vitesse vers la surface est annulée). Empêche les traversées de murs fins à grande vitesse.
export function sweep(world, P, O, i, r) {
  const j = i * 3, o = [O[j], O[j + 1], O[j + 2]], d = [P[j] - o[0], P[j + 1] - o[1], P[j + 2] - o[2]];
  if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) < r * 0.9) return 0;
  let tm = 1, ax = -1;
  for (const k of world.query(Math.min(o[0], P[j]) - r, Math.min(o[2], P[j + 2]) - r, Math.max(o[0], P[j]) + r, Math.max(o[2], P[j + 2]) + r)) {
    const b = world.b[k]; let t0 = 0, t1 = tm, a0 = -1, out = false;
    for (let a = 0; a < 3; a++) {
      const lo = b[a] - r, hi = b[a + 3] + r;
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) { out = true; break; } continue; }
      let ta = (lo - o[a]) / d[a], tb = (hi - o[a]) / d[a]; if (ta > tb) { const q = ta; ta = tb; tb = q; }
      if (ta > t0) { t0 = ta; a0 = a; } if (tb < t1) t1 = tb; if (t0 > t1) { out = true; break; }
    }
    if (!out && a0 >= 0 && t0 < tm) { tm = t0; ax = a0; }               // (départ déjà dans la boîte : le contact s'en charge)
  }
  if (ax < 0) return 0;
  const t = Math.max(0, tm - 1e-3), v = Math.abs(d[ax]);
  for (let a = 0; a < 3; a++) P[j + a] = o[a] + d[a] * t;
  O[j + ax] = P[j + ax];                                                // plus de vitesse vers la surface
  CONTACT.n[0] = CONTACT.n[1] = CONTACT.n[2] = 0; CONTACT.n[ax] = d[ax] > 0 ? -1 : 1;
  return v;
}
// collision d'une sphère (articulation) avec les boîtes du décor ; renvoie la vitesse d'impact (m/s par pas) la plus forte
export function collide(world, P, O, i, r) {
  const j = i * 3; let x = P[j], y = P[j + 1], z = P[j + 2], hit = 0;
  for (const k of world.query(x - r, z - r, x + r, z + r)) {
    const b = world.b[k]; if (y - r > b[4] || y + r < b[1]) continue;
    const cx = clamp(x, b[0], b[3]), cy = clamp(y, b[1], b[4]), cz = clamp(z, b[2], b[5]);
    let dx = x - cx, dy = y - cy, dz = z - cz; const d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r) continue;
    let nx, ny, nz, pen;
    if (d2 > 1e-12) { const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; nz = dz / d; pen = r - d; }
    else {                                                              // centre dans la boîte : on sort par la face la plus proche
      const c = [x - b[0], b[3] - x, y - b[1], b[4] - y, z - b[2], b[5] - z]; let m = 0; for (let q = 1; q < 6; q++) if (c[q] < c[m]) m = q;
      nx = m === 0 ? -1 : m === 1 ? 1 : 0; ny = m === 2 ? -1 : m === 3 ? 1 : 0; nz = m === 4 ? -1 : m === 5 ? 1 : 0; pen = c[m] + r;
    }
    x += nx * pen; y += ny * pen; z += nz * pen;
    const vx = x - O[j], vy = y - O[j + 1], vz = z - O[j + 2], vn = vx * nx + vy * ny + vz * nz;
    if (-vn > hit) { hit = -vn; CONTACT.n[0] = nx; CONTACT.n[1] = ny; CONTACT.n[2] = nz; }
    // frottement : la vitesse le long de la surface est freinée, rebond faible
    const tx = vx - nx * vn, ty = vy - ny * vn, tz = vz - nz * vn, f = 0.35;
    O[j] = x - (tx * (1 - f) - nx * vn * 0.2 * (vn < 0 ? 1 : 0)); O[j + 1] = y - (ty * (1 - f) - ny * vn * 0.2 * (vn < 0 ? 1 : 0)); O[j + 2] = z - (tz * (1 - f) - nz * vn * 0.2 * (vn < 0 ? 1 : 0));
  }
  P[j] = x; P[j + 1] = y; P[j + 2] = z;
  return hit;
}

// distance entre deux segments [p0,p1] et [q0,q1] : { d, s, t, a, b } (s,t paramètres, a,b points)
export function segSeg(p0, p1, q0, q1) {
  const d1 = sub(p1, p0), d2 = sub(q1, q0), r = sub(p0, q0), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  let s, t;
  if (a < 1e-9 && e < 1e-9) { s = t = 0; }
  else if (a < 1e-9) { s = 0; t = clamp(f / e, 0, 1); }
  else { const c = dot(d1, r); if (e < 1e-9) { t = 0; s = clamp(-c / a, 0, 1); } else { const b = dot(d1, d2), den = a * e - b * b; s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); } } }
  const A = [p0[0] + d1[0] * s, p0[1] + d1[1] * s, p0[2] + d1[2] * s], B = [q0[0] + d2[0] * t, q0[1] + d2[1] * t, q0[2] + d2[2] * t];
  return { d: Math.hypot(...sub(A, B)), s, t, a: A, b: B };
}
export { REST };
