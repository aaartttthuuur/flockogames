// MÊLÉE — contacts arme / corps et dégâts. Tout part de la physique réelle : la lame est un segment qui balaie l'espace entre deux
// pas de simulation ; s'il croise la capsule d'un membre, on calcule au point de contact la vitesse relative (arme − membre), la
// masse effective de l'arme à cet endroit et l'alignement du tranchant. Énergie suffisante pour l'épaisseur et la résistance du
// membre → il est coupé À CET ENDROIT (le plan de coupe suit la lame) ; sinon blessure (PV, saignement), choc et déséquilibre.
import { segSeg, vec } from './body.js';
const { sub, dot, cross, norm } = vec;

// multiplicateurs de dégâts par zone et seuil d'énergie de coupe (J) par unité de résistance
export const TUNE = { cutJ: 17, dmgK: 0.55, bluntK: 0.6, bleedCut: { neck: 99, armL: 3.2, armR: 3.2, legL: 4.5, legR: 4.5 }, koHead: 34, torsoCrit: 85 };
const ZONE = { head: 1.7, neck: 1.5, torso: 1.0, armL: 0.45, armR: 0.45, legL: 0.55, legR: 0.55 };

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

// résolution d'un contact. Renvoie { cut, piece, dmg, E, kind }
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
  const zone = bone.limb, need = TUNE.cutJ * bone.resist * (bone.r / 0.05) ** 2;
  const res = { E, cut: false, piece: null, dmg: 0, kind: d.edge > 0.3 && align > 0.5 ? 'slash' : stab > 0.6 ? 'stab' : 'blunt', zone, bone, sp };
  const fighter = body.debris ? null : body;
  // impulsion sur le membre (le corps encaisse le coup)
  const mPart = 2.5, J = Math.min(14, (mEff / (mEff + mPart)) * sp * 1.25) * (d.blunt * 0.6 + 0.5), dir = norm(vr);
  if (bone.cuttable && cutE >= need && (zone !== 'neck' || cutE >= need * 1.1)) {
    // COUPE au point de contact : le plan contient la lame et son mouvement
    let N = cross(axis, dir); if (Math.hypot(...N) < 0.2) N = cross(axis, [0, 1, 0]); N = norm(N);
    const F0 = body.frame(bone), Xr = sub(h.b, F0.o), Xl = [dot(Xr, F0.x), dot(Xr, F0.y), dot(Xr, F0.z)], Nl = [dot(N, F0.x), dot(N, F0.y), dot(N, F0.z)];
    const piece = body.cut(bone, h.b, N, dir.map((v) => v * Math.min(6, J * 0.8)), dt);
    if (piece) {
      res.cut = true; res.piece = piece; res.Xl = Xl; res.Nl = Nl; item.slow(0.72);
      if (fighter) { fighter.lost.add(zone); res.dmg = zone === 'neck' ? 999 : 18 + E * 0.15; fighter.bleed += TUNE.bleedCut[zone] || 2; }
      return res;
    }
  }
  // blessure / coup contondant
  const mult = ZONE[zone] ?? 0.5, dmgE = res.kind === 'blunt' ? E * d.blunt * TUNE.bluntK : E * (0.35 + 0.65 * Math.max(d.edge * align, stab)) * TUNE.dmgK;
  res.dmg = Math.min(95, dmgE * mult * 0.6);
  if (fighter) {
    fighter.bleed += res.kind === 'blunt' ? 0 : Math.min(2.5, (cutE / need) * 1.5 + stab * 1.2);
    if (zone === 'torso') fighter.torsoDmg += res.dmg;
    if (zone === 'head' && res.kind === 'blunt' && E * d.blunt > TUNE.koHead) res.ko = true;
  }
  item.slow(res.kind === 'blunt' ? 0.35 : 0.5);
  if (res.kind === 'blunt') item.bounce(norm(sub(G, h.b)).map((v) => -v), 0.3);
  for (const [i, w] of [[bone.a, 1 - h.t], [bone.b, h.t]]) body.kick(i, dir.map((v) => v * J * (0.4 + w)), dt);
  res.impulse = J;
  return res;
}
function boneVel(body, bone, t, dt) { const a = body.vel(bone.a, dt), b = body.vel(bone.b, dt); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// coup sur le joueur (capsule) : renvoie { dmg, dir, part } ou null
export function hitPlayerCapsule(item, pl, dt) {
  const d = item.def, A = [pl.x, pl.y + 0.35, pl.z], B = [pl.x, pl.y + pl.h - 0.18, pl.z];
  const h = segSeg(item.G, item.T, A, B); if (h.d > 0.34) return null;
  const vr = sub(item.vel(h.s), [pl.vx, 0, pl.vz]), sp = Math.hypot(...vr); if (sp < 2.2) return null;
  const mEff = d.swing * (0.45 + 0.55 * h.s), E = 0.5 * mEff * sp * sp, part = h.t > 0.82 ? 'head' : h.t < 0.35 ? 'legs' : 'torso';
  const dmg = Math.min(42, 4 + E * (d.edge ? 0.2 : 0.16) * (part === 'head' ? 1.5 : part === 'legs' ? 0.7 : 1));
  item.slow(0.45);
  return { dmg, dir: norm(vr), part, E };
}
