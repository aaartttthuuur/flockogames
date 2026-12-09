// MÊLÉE — prises physiques et contacts des mains avec les corps.
// Une main qui tient un point d'un corps y est reliée par un ressort amorti (raideur K, amortissement C) dont la force est bornée
// par la force de la poigne (Fmax). Cette force, et seulement elle, déplace ce qu'on tient :
//  - un corps à terre, un cadavre ou un morceau : elle s'applique aux articulations tenues (masse réelle de chaque articulation),
//    les contraintes du ragdoll entraînent le reste ; le décor (sol, murs) freine et arrête le corps — rien n'est téléporté ;
//  - un adversaire debout : elle pousse sa capsule de déplacement (F/M) et fait basculer son buste (pendule inversé : plus la prise
//    est haute, plus le bras de levier est grand ; tirer une jambe fait partir le haut du corps dans l'autre sens). Trop de
//    déséquilibre : il tombe, dans le sens où il penchait. Le membre tenu se relâche et suit la main.
// En retour la main est retenue par ce qu'elle tient (même force, sur la masse du bras) : on ne soulève pas 75 kg d'une main.
// Si l'adversaire se débat plus fort que la poigne ne peut tenir, ou si la main est arrachée loin du point tenu, la prise lâche.
// Une main vide qui touche un corps le repousse (choc de la main, puis appui continu) : on peut écarter quelqu'un à la paume.
import { vec } from './body.js';
const { sub, dot, norm } = vec;

// Fmax : force de la poigne (tirer, tordre) ; Fpush : force du bras quand on appuie DANS le corps (la poigne ne glisse pas quand
// on pousse) ; slipD : étirement au-delà de la saturation (Fmax/K) à partir duquel la poigne glisse
export const GRIP = { K: 2600, C: 70, Fmax: 600, Fpush: 760, mHand: 2.4, slip: 0.45, slipD: 0.15, tear: 0.5, mu: 0.8, Mholder: 80, grace: 0.25 };

// bras de levier d'une prise selon l'endroit tenu (tête et cou : on contrôle tout le corps ; jambe : on lui fauche l'appui)
export function lever(bn) { return /tête|cou/.test(bn) ? 1.35 : /torse|bassin/.test(bn) ? 1.0 : /cuisse|tibia|pied/.test(bn) ? -0.8 : 0.65; }
// articulations du membre tenu (elles se relâchent pour suivre la main)
const CHAINS = [[/bras gauche|main gauche/, [4, 5, 6, 7]], [/bras droit|main droite/, [8, 9, 10, 11]], [/gauche/, [12, 13, 14, 15]], [/droit/, [16, 17, 18, 19]], [/tête|cou/, [0, 1]], [/torse/, [1, 2]]];
export function chain(bn, a, b) { for (const [re, l] of CHAINS) if (re.test(bn)) return l; return [a, b]; }

const axisPoint = (B, a, b, t) => { const P = B.p; return [P[a * 3] + (P[b * 3] - P[a * 3]) * t, P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t, P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t]; };
// décalage du point tenu (repère de l'os → monde) : la main tient la SURFACE là où elle a touché, pas l'axe du membre
function offWorld(B, g) { if (!g.off || !g.bone) return [0, 0, 0]; const F = B.frame(g.bone), o = g.off; return [F.x[0] * o[0] + F.y[0] * o[1] + F.z[0] * o[2], F.x[1] * o[0] + F.y[1] * o[1] + F.z[1] * o[2], F.x[2] * o[0] + F.y[2] * o[1] + F.z[2] * o[2]]; }
export function pointOf(B, g) { const Q = axisPoint(B, g.a, g.b, g.t), o = offWorld(B, g); return [Q[0] + o[0], Q[1] + o[1], Q[2] + o[2]]; }
export function velOf(B, g, dt) { const va = B.vel(g.a, dt), vb = B.vel(g.b, dt), t = g.t; return [va[0] + (vb[0] - va[0]) * t, va[1] + (vb[1] - va[1]) * t, va[2] + (vb[2] - va[2]) * t]; }

let GID = 1;
// nouvelle prise sur l'os « bone » du corps B, à la fraction t (là où la main l'a touché). État sérialisable (voir state()).
// handP : position de la main au moment de la saisie (le point de surface tenu, gardé dans le repère de l'os)
export function makeGrab(B, bone, t, holder, side, handP) {
  t = Math.max(0, Math.min(1, t)); const g = { id: GID++, body: B, bone, a: bone.a, b: bone.b, t, bn: bone.name, lev: lever(bone.name), chain: chain(bone.name, bone.a, bone.b), holder, side, slip: 0, age: 0, F: [0, 0, 0], sat: 0, off: null };
  if (handP) {
    const Q = axisPoint(B, bone.a, bone.b, t), F = B.frame(bone); let d = sub([handP[0], handP[1], handP[2]], Q); const l = Math.hypot(...d), r = bone.r + 0.04;
    if (l > r) d = d.map((v) => v * r / l);
    g.off = [dot(d, F.x), dot(d, F.y), dot(d, F.z)];
  }
  return g;
}
export const grabState = (g) => ({ id: g.id, b: g.body.nid, bn: g.bn, t: Math.round(g.t * 100) / 100, side: g.side, F: g.F.map((v) => Math.round(v)), slip: Math.round(g.slip * 100) / 100 });

// UN PAS D'UNE PRISE. h : la main { p, v } ; ctrl : l'adversaire vivant qui possède ce corps (ou null) ; opt.hand : la main est
// simulée ici (on lui applique la réaction) ; opt.grip : force de la poigne (1 = normale). Renvoie { torn } et remplit g.F (N).
// Appuyer DANS le corps est un contact (la main reste à sa surface, la force est celle du bras) ; tirer, tordre, cisailler passe
// par la poigne, bornée par Fmax : si on lui en demande trop alors que le point s'éloigne de la main, elle glisse puis lâche.
export function stepGrab(h, g, dt, ctrl, opt = {}) {
  const B = g.body; g.age += dt;
  if (!B.live[g.a] || !B.live[g.b] || (g.bone && g.bone.gone)) return { torn: true, why: 'cut' };
  const standing = !!(ctrl && ctrl.standing && ctrl.standing());
  // appui : la main ne s'enfonce pas dans ce qu'elle tient (elle reste sur la surface qu'elle a saisie, sans glisser autour)
  const c = g.bone ? (g.off ? contactPlane(h, B, g, ctrl, dt) : contactBone(h, B, g.bone, ctrl, dt)) : null, Fc = c ? c.F : [0, 0, 0];
  const P = pointOf(B, g), V = velOf(B, g, dt), e = sub(h.p, P), ev = sub(h.v, V), el = Math.hypot(...e);
  let F = [GRIP.K * e[0] + GRIP.C * ev[0], GRIP.K * e[1] + GRIP.C * ev[1], GRIP.K * e[2] + GRIP.C * ev[2]];
  const Q = axisPoint(B, g.a, g.b, g.t), qh = sub(Q, h.p), ql = Math.hypot(...qh);
  if (ql > 0.02) { const n = qh.map((v) => v / ql), p = dot(F, n); if (p > 0) F = F.map((v, i) => v - n[i] * p); }   // la part « appui » est déjà passée par le contact
  // frottement : plus on appuie, mieux la main tient (μ·N s'ajoute à la poigne)
  const fl = Math.hypot(...F), fmax = GRIP.Fmax * (opt.grip ?? 1) + GRIP.mu * Math.hypot(...Fc), k = fl > fmax ? fmax / fl : 1;
  F = F.map((v) => v * k);
  if (k < 1 && el > fmax / GRIP.K + GRIP.slipD) g.slip += dt;     // glisse si l'on demande nettement plus que la poigne ne donne else g.slip = Math.max(0, g.slip - dt * 2);
  g.F = [F[0] + Fc[0], F[1] + Fc[1], F[2] + Fc[2]]; g.sat = Math.min(1, Math.max(fl / fmax, c ? Math.hypot(...Fc) / GRIP.Fpush : 0)); g.el = el;
  if (g.age > GRIP.grace && (g.slip > GRIP.slip || el > GRIP.tear)) return { torn: true, why: 'slip' };
  // sur le corps tenu
  if (standing) {
    ctrl.applyForce(F, P, g.lev, g);                                    // tout le corps : capsule et équilibre
    B.soften(g.chain, 0.8);                                             // le membre tenu suit la main
    B.force(g.a, g.b, g.t, F.map((v) => v * 0.35), dt);                 // et se déforme localement
  } else {
    B.force(g.a, g.b, g.t, F, dt);
    if (ctrl && ctrl.applyForce) ctrl.applyForce(F, P, g.lev, g);       // à terre : il sent qu'on le tient
  }
  if (ctrl && c && ctrl.applyForce) { if (!standing) ctrl.applyForce(Fc, P, g.lev, g); else ctrl.grabs.includes(g) || ctrl.grabs.push(g); }
  // la main est retenue par ce qu'elle tient
  if (opt.hand) { const m = GRIP.mHand; h.v[0] -= F[0] / m * dt; h.v[1] -= F[1] / m * dt; h.v[2] -= F[2] / m * dt; }
  return { torn: false, F: g.F, P };
}

// contact de la main qui tient : plan tangent au point saisi (normale = côté où la main a pris le membre)
function contactPlane(h, B, g, ctrl, dt) {
  const ow = offWorld(B, g), ol = Math.hypot(...ow); if (ol < 0.02) return contactBone(h, B, g.bone, ctrl, dt);
  const n = ow.map((v) => v / ol), P = pointOf(B, g), s = dot(sub(h.p, P), n) + 0.035; if (s >= 0) return null;   // la paume est à ~3,5 cm du point tenu
  const standing = !!(ctrl && ctrl.standing && ctrl.standing()), mB = standing || B.debris ? B.kg : B.massKg(g.t < 0.5 ? g.a : g.b) * 3, mH = GRIP.mHand, mu = mH * mB / (mH + mB);
  for (let k = 0; k < 3; k++) h.p[k] -= n[k] * s * mB / (mH + mB);
  const vn = dot(sub(h.v, velOf(B, g, dt)), n); if (vn >= 0) return { F: [0, 0, 0], J: 0, Q: P, standing };
  const J = -vn * mu; for (let k = 0; k < 3; k++) h.v[k] += n[k] * J / mH;
  const F = n.map((v) => -v * J / dt);
  if (standing) { ctrl.applyForce(F, P, g.lev, null); B.force(g.a, g.b, g.t, F.map((v) => v * 0.25), dt); } else B.force(g.a, g.b, g.t, F, dt);
  return { F, J, Q: P, standing };
}
// CONTACT D'UNE MAIN AVEC UN OS : la main est ramenée à la surface ; si elle y entre, l'impulsion (masses réduites main / corps)
// passe dans le corps touché. Renvoie { F (N, sur le corps), J (N·s), Q } ou null.
export function contactBone(h, B, bone, ctrl, dt, r = 0.045) {
  if (bone.gone || !B.live[bone.a] || !B.live[bone.b]) return null;
  const A = B.get(bone.a), C = B.get(bone.b), ab = sub(C, A), L2 = dot(ab, ab) || 1e-6, t = Math.max(0, Math.min(1, dot(sub(h.p, A), ab) / L2));
  const Q = [A[0] + ab[0] * t, A[1] + ab[1] * t, A[2] + ab[2] * t], d = sub(h.p, Q), dl = Math.hypot(...d), pen = bone.r + r - dl;
  if (pen <= 0) return null;
  const n = dl > 1e-6 ? d.map((v) => v / dl) : [0, 1, 0];
  const vQ = velOf(B, { a: bone.a, b: bone.b, t }, dt), vn = dot(sub(h.v, vQ), n);
  // masse de ce qu'on touche : un adversaire debout pèse de tout son poids, un morceau son poids, un membre à terre une partie
  const standing = !!(ctrl && ctrl.standing && ctrl.standing()), mB = standing || B.debris ? B.kg : B.massKg(t < 0.5 ? bone.a : bone.b) * 3, mH = GRIP.mHand, mu = mH * mB / (mH + mB);
  const share = mB / (mH + mB);                                         // la main recule d'autant plus que l'autre est lourd
  for (let k = 0; k < 3; k++) h.p[k] += n[k] * pen * share;
  if (vn >= 0) return { F: [0, 0, 0], J: 0, Q, standing };
  const J = -vn * mu;                                                   // impulsion (N·s)
  for (let k = 0; k < 3; k++) h.v[k] += n[k] * J / mH;
  const F = n.map((v) => -v * J / dt);
  if (standing) { ctrl.applyForce(F, Q, Math.max(-0.8, Math.min(1.35, (Q[1] - ctrl.cap.p.y - 0.95) / 0.55 + 0.6)), null); B.force(bone.a, bone.b, t, F.map((v) => v * 0.25), dt); }
  else B.force(bone.a, bone.b, t, F, dt);
  return { F, J, Q, standing };
}

// MAIN CONTRE CORPS (sans prise) : la main ne traverse pas les membres ; le choc et l'appui passent dans le corps touché.
// list : [{ B, ctrl }]. Renvoie le contact le plus fort { B, bone, F, J, ctrl } ou null.
export function handContact(h, list, dt, r = 0.045) {
  let best = null;
  for (const { B, ctrl } of list) for (const bone of B.bones) { const c = contactBone(h, B, bone, ctrl, dt, r); if (c && c.J > 0 && (!best || c.J > best.J)) best = { B, bone, ctrl, ...c }; }
  return best;
}
