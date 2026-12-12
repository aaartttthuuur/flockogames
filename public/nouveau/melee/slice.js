// MÊLÉE — découpe dynamique de maillages convexes.
// Chaque membre est un polyèdre convexe décrit par ses faces (polygones). Une coupe par un plan (point de contact + orientation
// de la lame) donne deux polyèdres convexes : on découpe chaque face, puis on referme chaque morceau avec une surface de coupe
// (polygone formé par les points d'intersection, trié autour de son centre). Les morceaux peuvent être recoupés autant de fois
// qu'on veut, à n'importe quel endroit : la géométrie restante est conservée exactement.
// Repère d'un membre : axe y le long de l'os (de l'articulation parent vers l'enfant), unités en mètres.

const EPS = 1e-7;

// face : { p: [[x,y,z], ...] (convexe, sens direct vu de l'extérieur), cap: bool (chair coupée), c: indice de couleur }
export function makeFrustum(r0, r1, len, sides = 8, y0 = 0, c = 0, sx = 1, sz = 1) {
  const F = [], ring = (r, y) => Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2; return [Math.cos(a) * r * sx, y, Math.sin(a) * r * sz]; });
  const A = ring(r0, y0), B = ring(r1, y0 + len);
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; F.push({ p: [A[i], B[i], B[j], A[j]], cap: false, c }); }
  F.push({ p: A.slice(), cap: false, c }); F.push({ p: B.slice().reverse(), cap: false, c });
  return { F };
}
export function makeBox(w, h, d, y0 = 0, c = 0, taper = 1) {
  const x = w / 2, z = d / 2, xt = x * taper, zt = z * taper, y1 = y0 + h;
  const v = [[-x, y0, -z], [x, y0, -z], [x, y0, z], [-x, y0, z], [-xt, y1, -zt], [xt, y1, -zt], [xt, y1, zt], [-xt, y1, zt]];
  const q = (a, b, cc, d2) => ({ p: [v[a], v[b], v[cc], v[d2]], cap: false, c });
  return { F: [q(0, 1, 2, 3), q(4, 7, 6, 5), q(0, 4, 5, 1), q(1, 5, 6, 2), q(2, 6, 7, 3), q(3, 7, 4, 0)] };
}
// tête : polyèdre « boule » basse définition (convexe)
export function makeBall(rx, ry, rz, y0, c = 0, lat = 5, lon = 8) {
  const F = [], P = [];
  for (let i = 0; i <= lat; i++) {
    const t = (i / lat) * Math.PI, row = [];
    for (let j = 0; j < lon; j++) { const a = (j / lon) * Math.PI * 2; row.push([Math.sin(t) * Math.cos(a) * rx, y0 + ry - Math.cos(t) * ry, Math.sin(t) * Math.sin(a) * rz]); }
    P.push(row);
  }
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
    const j2 = (j + 1) % lon, a = P[i][j], b = P[i][j2], cc = P[i + 1][j2], d = P[i + 1][j];
    if (i === 0) F.push({ p: [a, d, cc], cap: false, c }); else if (i === lat - 1) F.push({ p: [a, d, b], cap: false, c }); else F.push({ p: [a, d, cc, b], cap: false, c });
  }
  return { F };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// coupe : plan n·x = d (n normalisé). Renvoie [devant (n·x > d), derrière] ; null si le morceau est vide
export function slicePart(part, n, d) {
  const front = [], back = [], cut = [];
  for (const f of part.F) {
    const s = f.p.map((q) => dot(n, q) - d), A = [], B = [];
    for (let i = 0; i < f.p.length; i++) {
      const p = f.p[i], q = f.p[(i + 1) % f.p.length], sp = s[i], sq = s[(i + 1) % f.p.length];
      if (sp >= -EPS) A.push(p); if (sp <= EPS) B.push(p);
      if ((sp > EPS && sq < -EPS) || (sp < -EPS && sq > EPS)) { const x = lerp3(p, q, sp / (sp - sq)); A.push(x); B.push(x); cut.push(x); }
      else if (Math.abs(sp) <= EPS) cut.push(p);
    }
    if (A.length >= 3) front.push({ p: A, cap: f.cap, c: f.c });
    if (B.length >= 3) back.push({ p: B, cap: f.cap, c: f.c });
  }
  if (!front.length) return [null, part];
  if (!back.length) return [part, null];
  // surface de coupe : points d'intersection triés autour de leur centre, dans le plan
  const pts = dedupe(cut);
  if (pts.length >= 3) {
    const c = pts.reduce((a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length, a[2] + q[2] / pts.length], [0, 0, 0]);
    const u = norm(Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0])), v = cross(n, u);
    pts.sort((a, b) => Math.atan2(dot(sub(a, c), v), dot(sub(a, c), u)) - Math.atan2(dot(sub(b, c), v), dot(sub(b, c), u)));
    // le devant est fermé par une face tournée vers -n, le derrière par une face tournée vers +n
    back.push({ p: pts.slice(), cap: true, c: -1 });
    front.push({ p: pts.slice().reverse(), cap: true, c: -1 });
  }
  return [{ F: front }, { F: back }];
}
function dedupe(pts) { const out = []; for (const p of pts) if (!out.some((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) < 1e-5)) out.push(p); return out; }
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// étendue le long d'un axe (pour placer les articulations d'un morceau)
export function extent(part, axis = 1) { let lo = Infinity, hi = -Infinity; for (const f of part.F) for (const q of f.p) { lo = Math.min(lo, q[axis]); hi = Math.max(hi, q[axis]); } return [lo, hi]; }
// volume approché (pour la masse) : somme des tétraèdres depuis le centre
export function volume(part) {
  let n = 0; const c = [0, 0, 0]; for (const f of part.F) for (const q of f.p) { c[0] += q[0]; c[1] += q[1]; c[2] += q[2]; n++; }
  c[0] /= n; c[1] /= n; c[2] /= n; let V = 0;
  for (const f of part.F) for (let i = 1; i + 1 < f.p.length; i++) { const a = sub(f.p[0], c), b = sub(f.p[i], c), d = sub(f.p[i + 1], c); V += Math.abs(dot(a, cross(b, d))) / 6; }
  return V;
}
export function isClosed(part) {
  // chaque arête doit appartenir à deux faces (vérification des tests)
  const key = (a, b) => [a, b].map((q) => q.map((x) => Math.round(x * 1e4) + 0).join(',')).sort().join('|'), m = new Map();
  for (const f of part.F) for (let i = 0; i < f.p.length; i++) { const k = key(f.p[i], f.p[(i + 1) % f.p.length]); m.set(k, (m.get(k) || 0) + 1); }
  for (const v of m.values()) if (v !== 2) return false;
  return true;
}

// géométrie de rendu (triangles, normales plates, couleurs : peau / vêtement / chair et os au centre des coupes)
export function partArrays(part, palette, flesh = [0.62, 0.06, 0.07], bone = [0.93, 0.89, 0.8]) {
  let nt = 0; for (const f of part.F) nt += f.cap ? f.p.length : f.p.length - 2;
  const P = new Float32Array(nt * 9), N = new Float32Array(nt * 9), C = new Float32Array(nt * 9); let o = 0;
  const put = (q, n, col) => { P[o] = q[0]; P[o + 1] = q[1]; P[o + 2] = q[2]; N[o] = n[0]; N[o + 1] = n[1]; N[o + 2] = n[2]; C[o] = col[0]; C[o + 1] = col[1]; C[o + 2] = col[2]; o += 3; };
  for (const f of part.F) {
    const p = f.p, n = norm(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    if (f.cap) {                                                        // coupe : éventail depuis le centre (os) vers le bord (chair)
      const c = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length, a[2] + q[2] / p.length], [0, 0, 0]);
      for (let i = 0; i < p.length; i++) { put(c, n, bone); put(p[i], n, flesh); put(p[(i + 1) % p.length], n, flesh); }
    } else {
      const col = palette[f.c] || palette[0];
      for (let i = 1; i + 1 < p.length; i++) { put(p[0], n, col); put(p[i], n, col); put(p[i + 1], n, col); }
    }
  }
  return { P, N, C };
}
