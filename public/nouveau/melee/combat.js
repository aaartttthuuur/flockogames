// MÊLÉE — contacts arme / corps et dégâts. Tout part de la physique réelle : la lame est un segment qui balaie l'espace entre deux
// pas de simulation ; s'il croise la capsule d'un membre, on calcule au point de contact la vitesse relative (arme − membre), la
// masse effective de l'arme à cet endroit et l'alignement du tranchant. Énergie suffisante pour l'épaisseur et la résistance du
// membre → il est coupé À CET ENDROIT (le plan de coupe suit la lame) ; sinon blessure (PV, saignement), choc et déséquilibre.
import { segSeg, vec } from './body.js';
const { sub, dot, cross, norm } = vec;

// énergie de coupe (J) par unité de résistance (membre de 5 cm de rayon), dégâts, saignements
export const TUNE = { cutJ: 17, dmgK: 0.55, bluntK: 0.6, bleedCut: { neck: 99, armL: 3.2, armR: 3.2, legL: 4.5, legR: 4.5 }, minNotch: 0.06 };
// dégâts reçus par la zone pour une même énergie (les membres deviennent vite inutilisables, la tête est fragile)
const ZMUL = { head: 0.95, neck: 1.4, torso: 0.85, armL: 1.3, armR: 1.3, legL: 1.0, legR: 1.0 };
// profondeur maximale d'une entaille (fraction de l'épaisseur) sur les zones qu'on ne peut pas trancher
const NOTCH_MAX = { torso: 0.35, head: 0.3 };
// balayage : la lame entre sa position précédente et l'actuelle, échantillonnée (pas de traversée à grande vitesse)
export function sweepHits(item, bodies, onHit, steps = 3) {
  const d = item.def, G0 = item.prevG, T0 = item.prevT, G1 = item.G, T1 = item.T;
  for (const b of bodies) {
    if (b === item.owner || b.dead && b.debris && b.age > 8) continue;
    const c = b.center(); if (Math.hypot(c[0] - G1[0], c[2] - G1[2]) > 2.6) continue;
    let best = null;
    for (const bone of b.bones) {
      if (bone.gone) continue;
      const [A, B] = b.seg(bone), r = bone.r + (d.edge ? 0.012 : 0.03);
      for (let k = 1; k <= steps; k++) {
        const u = k / steps, G = [G0[0] + (G1[0] - G0[0]) * u, G0[1] + (G1[1] - G0[1]) * u, G0[2] + (G1[2] - G0[2]) * u], T = [T0[0] + (T1[0] - T0[0]) * u, T0[1] + (T1[1] - T0[1]) * u, T0[2] + (T1[2] - T0[2]) * u];
        const h = segSeg(G, T, A, B);
        if (h.d < r && (!best || h.d < best.h.d)) { best = { bone, h, G, T }; break; }
      }
    }
    if (best) onHit(b, best.bone, best.h, best.G, best.T);
  }
}

// résolution d'un contact. La lame pénètre selon l'énergie disponible (vitesse relative au point touché, masse effective de l'arme,
// alignement du tranchant) rapportée à l'énergie qu'il faut pour traverser ce membre (épaisseur², résistance) :
//  - profondeur ≥ épaisseur : le membre est TRANCHÉ à cet endroit (plan de la lame) ;
//  - sinon : ENTAILLE réelle dans la géométrie, de la profondeur atteinte, orientée comme la lame ; une nouvelle entaille au même
//    endroit s'ajoute à l'ancienne (deux coups moyens au même endroit finissent par trancher) ;
//  - pointe : perforation ; contondant : contusion et choc.
// Renvoie { cut, piece, notch, depth, kind, zone, E, wound: { zone, dmg, bleed, kind, depth }, ev (données de synchronisation) }
export function resolveHit(game, item, body, bone, h, G, T, dt) {
  const d = item.def, key = body.id + ':' + bone.name, now = game.time;
  if ((item.cool.get(key) || 0) > now) return null;
  const u = h.s, axis = norm(sub(T, G)), vw = item.vel(u), vb = boneVel(body, bone, h.t, dt), vr = sub(vw, vb), sp = Math.hypot(...vr);
  if (sp < 1.6) return null;                                            // simple frôlement
  item.cool.set(key, now + 0.28);
  const mEff = d.swing * (0.45 + 0.55 * u), E = 0.5 * mEff * sp * sp;
  // tranchant : seulement sur la lame, et quand le mouvement est perpendiculaire à la lame (pas en la faisant glisser)
  const along = dot(vr, axis), perp = Math.sqrt(Math.max(0, sp * sp - along * along)), onBlade = u >= d.blade - 0.02;
  const align = onBlade ? perp / sp : 0, stab = d.point * Math.max(0, along) / sp;
  const cutE = E * d.edge * align * align;
  const zone = bone.limb, thick = (bone.r / 0.05) ** 2, need = TUNE.cutJ * (bone.cuttable ? bone.resist : 1.4) * thick * (zone === 'neck' ? 1.1 : 1);
  const res = { E, cut: false, piece: null, notch: false, depth: 0, dmg: 0, kind: d.edge > 0.3 && align > 0.5 ? 'slash' : stab > 0.6 ? 'stab' : 'blunt', zone, bone, sp };
  // impulsion sur le membre (le corps encaisse le coup)
  const mPart = 2.5, J = Math.min(14, (mEff / (mEff + mPart)) * sp * 1.25) * (d.blunt * 0.6 + 0.5), dir = norm(vr);
  res.dir = dir; res.impulse = J;
  // plan de la lame (il contient la lame et son mouvement) et sens de pénétration, dans le repère de l'os
  let N = cross(axis, dir); if (Math.hypot(...N) < 0.2) N = cross(axis, [0, 1, 0]); N = norm(N);
  const F0 = body.frame(bone), Xr = sub(h.b, F0.o), Xl = [dot(Xr, F0.x), dot(Xr, F0.y), dot(Xr, F0.z)];
  let Nl = norm([dot(N, F0.x), dot(N, F0.y), dot(N, F0.z)]); if (Math.abs(Nl[1]) < 0.35) { Nl[1] = Nl[1] < 0 ? -0.35 : 0.35; Nl = norm(Nl); }   // une lame ne fend pas un membre dans sa longueur
  if (res.kind === 'slash' && cutE > 0) {
    let dep = cutE / need;
    // pénétration : perpendiculaire à l'os, dans le plan de la lame ; point d'entrée sur la surface, côté d'où vient la lame
    const dl = [dot(dir, F0.x), 0, dot(dir, F0.z)]; let Ul = sub(dl, Nl.map((v) => v * dot(dl, Nl))); if (Math.hypot(...Ul) < 0.2) Ul = [-Xl[0] || 0.01, 0, -Xl[2] || 1]; Ul = norm(Ul);
    const off = dot(sub(h.a, h.b), N), Xc = [Nl[0] * off * 0.8, Xl[1], Nl[2] * off * 0.8];
    const Xs = [Xc[0] - Ul[0] * bone.r * 1.05, Xl[1], Xc[2] - Ul[2] * bone.r * 1.05];
    // une entaille déjà là (même endroit, même orientation) : la lame y rentre plus loin
    const old = (bone.gashes || []).find((g) => Math.abs(g.X[1] - Xl[1]) < 0.05 && Math.abs(dot(g.N, Nl)) > 0.6), prev = old ? old.dep : 0;
    if (old) dep += prev * 0.9;
    if (bone.cuttable && dep >= 1) {
      // TRANCHÉ au point de contact (ou dans l'entaille existante)
      const Xw = old ? toWorld(F0, old.X) : h.b, Nw = old ? toWorldDir(F0, old.N) : N;
      const XlC = old ? old.X : Xl, NlC = old ? old.N : Nl;
      const piece = body.cut(bone, Xw, Nw, dir.map((v) => v * Math.min(6, J * 0.8)), dt);
      if (piece) {
        res.cut = true; res.piece = piece; res.Xl = XlC; res.Nl = NlC; res.depth = 1; item.slow(0.72);
        res.wound = { zone, kind: 'sever', dmg: 100, bleed: TUNE.bleedCut[zone] || 2, depth: 1 };
        res.ev = { t: 'cut', bn: bone.name, X: XlC, N: NlC };
        return res;
      }
    }
    const cap = bone.cuttable ? 0.85 : NOTCH_MAX[zone] ?? 0.3;
    if (dep >= TUNE.minNotch) {
      const dc = Math.min(cap, dep), depthM = dc * 2 * bone.r, ang = d.wedge ?? 0.12;
      const X = old ? old.X : Xs, Nn = old ? old.N : Nl, Un = old ? old.U : Ul;
      if (body.notchLocal(bone, X, Nn, Un, depthM, ang)) {
        res.notch = true; res.depth = dc; res.Xl = X; res.Nl = Nn; res.Ul = Un; res.dm = depthM; res.ang = ang;
        if (old) old.dep = dc; else (bone.gashes ||= []).push({ X, N: Nn, U: Un, dep: dc });
        res.ev = { t: 'notch', bn: bone.name, X, N: Nn, U: Un, dm: depthM, ang };
      }
      res.depth = dc;
      const add = Math.max(0.04, dc - prev);                            // ce que ce coup a réellement ajouté
      res.wound = zone === 'torso' || zone === 'head'
        ? { zone, kind: 'cut', dmg: add * (zone === 'torso' ? 150 : 120) + E * 0.05, bleed: 0.4 + add * 4, depth: dc }
        : { zone, kind: 'cut', dmg: add * 95, bleed: 0.3 + add * 2.4, depth: dc };
      item.slow(0.5 - dc * 0.2);
      for (const [i, w] of [[bone.a, 1 - h.t], [bone.b, h.t]]) body.kick(i, dir.map((v) => v * J * (0.3 + w)), dt);
      return res;
    }
  }
  // perforation, entaille superficielle ou coup contondant
  const dmgE = res.kind === 'blunt' ? E * d.blunt * TUNE.bluntK : E * (0.35 + 0.65 * Math.max(d.edge * align, stab)) * TUNE.dmgK;
  res.dmg = Math.min(95, dmgE * (ZMUL[zone] ?? 1) * (res.kind === 'blunt' && zone === 'torso' ? 0.7 : 1));
  res.wound = { zone, kind: res.kind === 'blunt' ? 'blunt' : res.kind === 'stab' ? 'stab' : 'cut', dmg: res.dmg, bleed: res.kind === 'blunt' ? 0 : Math.min(2.5, (cutE / need) * 1.5 + stab * 1.2 + (zone === 'torso' && res.kind === 'stab' ? 0.8 : 0)), depth: res.kind === 'stab' ? Math.min(1, stab * E / need) : 0 };
  item.slow(res.kind === 'blunt' ? 0.35 : 0.5);
  if (res.kind === 'blunt') item.bounce(norm(sub(G, h.b)).map((v) => -v), 0.3);
  for (const [i, w] of [[bone.a, 1 - h.t], [bone.b, h.t]]) body.kick(i, dir.map((v) => v * J * (0.4 + w)), dt);
  return res;
}
const toWorld = (F, l) => [0, 1, 2].map((i) => F.o[i] + F.x[i] * l[0] + F.y[i] * l[1] + F.z[i] * l[2]);
const toWorldDir = (F, l) => [0, 1, 2].map((i) => F.x[i] * l[0] + F.y[i] * l[1] + F.z[i] * l[2]);
function boneVel(body, bone, t, dt) { const a = body.vel(bone.a, dt), b = body.vel(bone.b, dt); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// coup sur le joueur (capsule) : renvoie { dmg, dir, part } ou null
export function hitPlayerCapsule(item, pl, dt) {
  const d = item.def, A = [pl.x, pl.y + 0.35, pl.z], B = [pl.x, pl.y + pl.h - 0.18, pl.z];
  const h = segSeg(item.G, item.T, A, B); if (h.d > 0.34) return null;
  const vr = sub(item.vel(h.s), [pl.vx, 0, pl.vz]), sp = Math.hypot(...vr); if (sp < 2.2) return null;
  const mEff = d.swing * (0.45 + 0.55 * h.s), E = 0.5 * mEff * sp * sp, part = h.t > 0.82 ? 'head' : h.t < 0.35 ? 'legs' : 'torso';
  const dmg = Math.min(42, 4 + E * (d.edge ? 0.2 : 0.16) * (part === 'head' ? 1.5 : part === 'legs' ? 0.7 : 1));
  item.slow(0.45);
  return { dmg, dir: norm(vr), part, E, kind: d.edge > 0.3 ? 'slash' : d.point > 0.7 ? 'stab' : 'blunt' };
}
