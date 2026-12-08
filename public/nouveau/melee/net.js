// MÊLÉE — multijoueur entre potes. L'hôte (celui qui crée le salon) fait tourner toute la simulation : adversaires, objets libres,
// morceaux, coups et dégâts. Chaque invité déplace lui-même son corps et ses mains (réponse immédiate) et envoie à l'hôte sa
// position, ses mains et la pose des armes qu'il tient ; l'hôte renvoie 20 fois par seconde l'état du monde (positions compressées
// en centimètres) et, à part, les événements qui doivent arriver à coup sûr (coupes, coups reçus, éliminations, fin de manche).
import { Fighter, J } from './body.js';
import { ITEMS } from './items.js';
import { palette } from './render.js';

export const KINDS = Object.keys(ITEMS);
export const SKINS = [0xe8b894, 0xc68e64, 0x8d5a3b, 0xf1c9a5, 0x6b4430], SHIRTS = [0x2f6db0, 0xb03a2e, 0x2e8b57, 0x8e44ad, 0xd68910, 0x34495e, 0x16a085, 0x7f8c8d], PANTS = [0x2c3e50, 0x34302b, 0x1b2631, 0x5d4037, 0x283747];
export const humanPal = (i) => palette(SKINS[(i * 3) % 5], SHIRTS[(i + 5) % 8], PANTS[(i * 2) % 5]);
export const nid = (o) => o.id % 32000;
const q = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 100)));
export const r3 = (a) => Array.from(a, (v) => Math.round(v * 1000) / 1000);

// état du monde → binaire : [nb objets, (id, type, tenu, 9 coordonnées)…, nb corps, (id, nb points ou 0, coordonnées)…]
export function packSnap(items, bodies) {
  let n = 2 + items.length * 12; for (const b of bodies) n += 2 + (b.send ? b.n * 3 : 0);
  const A = new Int16Array(n); let k = 0;
  A[k++] = items.length;
  for (const it of items) { A[k++] = nid(it); A[k++] = KINDS.indexOf(it.kind); A[k++] = it.hand ? 1 : 0; for (let i = 0; i < 9; i++) A[k++] = q(it.p[i]); }
  A[k++] = bodies.length;
  for (const b of bodies) { A[k++] = b.nid; if (!b.send) { A[k++] = 0; continue; } A[k++] = b.n; for (let i = 0; i < b.n * 3; i++) A[k++] = q(b.p[i]); }
  return A.buffer;
}
export function unpackSnap(buf) {
  const A = new Int16Array(buf instanceof ArrayBuffer ? buf : buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf); let k = 0;
  const items = [], bodies = [], ni = A[k++];
  for (let j = 0; j < ni; j++) { const id = A[k++], kind = KINDS[A[k++]], held = A[k++], p = new Float32Array(9); for (let i = 0; i < 9; i++) p[i] = A[k++] / 100; items.push({ id, kind, held, p }); }
  const nb = A[k++];
  for (let j = 0; j < nb; j++) { const id = A[k++], n = A[k++]; let p = null; if (n > 0) { p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = A[k++] / 100; } bodies.push({ id, n, p }); }
  return { items, bodies };
}
// lissage entre deux états reçus (20 par seconde) : l'objet glisse de l'ancienne position vers la nouvelle
export function setTarget(o, arr) {
  if (!o.nb || o.nb.length !== arr.length || o.p.length !== arr.length) { o.na = new Float32Array(arr); o.nb = new Float32Array(arr); o.nt = 1; o.p.set(arr); if (o.o) o.o.set(arr); return; }
  o.na.set(o.p); o.nb.set(arr); o.nt = 0;
}
export function interp(o, dt) {
  if (!o.nb || o.nt >= 1 || o.p.length !== o.nb.length) return; o.nt = Math.min(1, o.nt + dt * 20);
  const a = o.na, b = o.nb, p = o.p, t = o.nt; for (let i = 0; i < p.length; i++) p[i] = a[i] + (b[i] - a[i]) * t;
  if (o.o) o.o.set(p);
}
// un autre joueur, vu de chez soi : un corps complet posé d'après sa position et ses mains
export class Puppet {
  constructor(col) { this.f = new Fighter(humanPal(col)); this.col = col; this.s = null; this.x = 0; this.y = -50; this.z = 0; this.yaw = 0; this.alive = false; this.hands = [[0, -50, 0], [0, -50, 0]]; }
  // s : { x, y, z, yaw, cr, al, h: [[x, y, z], [x, y, z]] }
  update(dt, s, phys) {
    if (!s) return; this.s = s; const f = this.f, k = Math.min(1, dt * 18), was = this.alive; this.alive = !!s.al;
    const dx = s.x - this.x, dz = s.z - this.z, jump = Math.hypot(dx, dz) > 3;
    const spd = jump ? 0 : Math.hypot(dx, dz) / Math.max(dt, 1e-3) * k;
    if (jump) { this.x = s.x; this.y = s.y; this.z = s.z; } else { this.x += dx * k; this.y += (s.y - this.y) * k; this.z += dz * k; }
    let dy = s.yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw += dy * k;
    for (let i = 0; i < 2; i++) { const h = this.hands[i], t = s.h[i]; if (jump) { h[0] = t[0]; h[1] = t[1]; h[2] = t[2]; } else for (let j = 0; j < 3; j++) h[j] += (t[j] - h[j]) * k; }
    if (!this.alive) { f.strength = Math.max(0, f.strength - dt * 4); f.step(dt, phys); return; }
    f.strength = 1;
    const sh = (side) => [this.x + Math.cos(this.yaw) * 0.2 * side, this.y + 1.45, this.z - Math.sin(this.yaw) * 0.2 * side];
    const hands = this.hands.map((p, i) => { const S = sh(i ? 1 : -1), d = [p[0] - S[0], p[1] - S[1] + 0.3, p[2] - S[2]], l = Math.hypot(...d) || 1; return { p, dir: [d[0] / l, d[1] / l, d[2] / l] }; });
    f.pose({ x: this.x, y: this.y, z: this.z, yaw: this.yaw, spd: Math.min(8, spd), crouch: s.cr ? 0.35 : 0.05, lean: 0, hands }, dt);
    if (!was || jump) f.snap(); else f.step(dt, phys);
  }
  center() { return this.f.live[J.CHEST] ? this.f.get(J.CHEST) : [this.x, this.y + 1.2, this.z]; }
}
