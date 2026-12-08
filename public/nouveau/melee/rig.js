// MÊLÉE — rig de la vue à la première personne. Quatre couches séparées, de la plus stable à la plus libre :
//   1. VISÉE (aim)  : lacet / tangage, contrôlés uniquement par la souris (et, de façon volontaire, par une main maintenue
//                     contre le bord du champ). Rien d'autre ne la modifie : un coup reçu ou un geste ne déplace pas la visée.
//   2. TORSE        : suit la visée en lacet, se penche et pivote un peu avec l'élan des bras (poids de l'arme compris).
//                     Les épaules (et donc les bras) partent du torse ; la caméra n'en reçoit qu'une fraction minime en position.
//   3. TÊTE         : hauteur des yeux lissée (accroupi, marches), réactions amorties aux coups reçus (ressort), secousse douce.
//                     Ne s'applique qu'à la caméra : les mains restent dans le repère stable de la visée.
//   4. BRAS         : chaque main a sa cible dans le repère « bras » (visée + torse) — voir hands.js. Les bras ne pilotent jamais
//                     la caméra : ni leur vitesse, ni leurs chocs, ni leurs débordements rapides.
// Sans dépendance (testable sous Node). Les prises d'adversaires et le multijoueur peuvent lire `torso` et `head`.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const RIG = {
  eyeDrop: 0.13,          // yeux sous le sommet de la capsule
  pitchMax: 1.45,
  look: 0.0022,           // rad par pixel de souris
  spike: 240,             // pixels : au-delà, mouvement de souris aberrant (navigateur) ignoré
  edgeDelay: 0.18,        // s : une main doit pousser contre le bord aussi longtemps avant que la vue tourne
  edgeRate: 2.4,          // rad/s : rotation maximale par débordement de la main
  heightT: 0.09,          // s : lissage de la hauteur des yeux (accroupi)
  stepT: 0.08,            // s : lissage d'une marche montée
  leanMax: 0.05,          // m : penché du torse
  twistMax: 0.12,         // rad : pivot du torse
  camLean: 0.18,          // part du penché du torse transmise à la caméra (position seulement)
  shoulderW: 0.18, shoulderDrop: 0.21, shoulderBack: 0.04,
};

export class ViewRig {
  constructor() { this.reset(0, -0.1, 1.75); }
  reset(yaw, pitch, height) {
    this.yaw = yaw; this.pitch = pitch;
    this.eyeH = height - RIG.eyeDrop; this.eyeV = 0; this.stepOff = 0; this.lastY = null;
    this.torso = { lean: [0, 0], leanV: [0, 0], twist: 0, twistV: 0 };          // lean : [droite, avant] (m)
    this.head = { a: [0, 0, 0], v: [0, 0, 0], shake: 0, t: 0 };                // a : [tangage, lacet, roulis] (rad)
    this.edge = { ox: 0, oy: 0, held: 0, free: 1 };
  }
  // ---------- 1. visée ----------
  look(dx, dy, sens = 1) {
    dx = clamp(dx, -RIG.spike, RIG.spike); dy = clamp(dy, -RIG.spike, RIG.spike);
    this.yaw -= dx * RIG.look * sens; this.pitch = clamp(this.pitch - dy * RIG.look * sens, -RIG.pitchMax, RIG.pitchMax);
  }
  // une main tenue arrive au bord du champ (ox, oy : débordement en m, repère de la vue). Le débordement est mis en attente et
  // traité au pas suivant (stepEdge) : un geste rapide est absorbé, seule une poussée maintenue tourne la vue, à vitesse limitée.
  edgePush(ox, oy) { this.edge.ox += ox; this.edge.oy += oy; }
  stepEdge(dt) {
    const E = this.edge, ox = E.ox, oy = E.oy; E.ox = E.oy = 0;
    if (!ox && !oy) { E.free += dt; if (E.free > 0.07) E.held = 0; return; }
    E.free = 0; E.held += dt; if (E.held < RIG.edgeDelay) return;
    const m = RIG.edgeRate * dt, k = RIG.look / 0.0016;
    this.yaw -= clamp(ox * k, -m, m); this.pitch = clamp(this.pitch + clamp(oy * k, -m, m), -RIG.pitchMax, RIG.pitchMax);
  }
  // ---------- 2 et 3 : torse et tête (une fois par pas de simulation) ----------
  // s : { y: pieds, height: capsule, grounded, hands: [{ v, m }] (vitesse monde et masse portée) }
  step(dt, s) {
    this.stepEdge(dt);
    // hauteur des yeux : accroupi lissé (ressort critique), marches montées absorbées
    const goal = s.height - RIG.eyeDrop, w = 1 / RIG.heightT;
    this.eyeV += (w * w * (goal - this.eyeH) - 2 * w * this.eyeV) * dt; this.eyeH += this.eyeV * dt;
    if (Math.abs(goal - this.eyeH) > 0.8) { this.eyeH = goal; this.eyeV = 0; }
    if (this.lastY != null) { const dy = s.y - this.lastY; if (s.grounded && dy > 0.04 && dy < 0.7) this.stepOff -= dy; }
    this.lastY = s.y; this.stepOff *= Math.exp(-dt / RIG.stepT); if (Math.abs(this.stepOff) < 1e-4) this.stepOff = 0;
    // torse : l'élan des bras le penche et le fait pivoter (ressort amorti, borné) — jamais la visée
    const R = this.right(), F = this.bfwd(); let lr = 0, lf = 0, tw = 0;
    for (const h of s.hands || []) { const vr = h.v[0] * R[0] + h.v[2] * R[2], vf = h.v[0] * F[0] + h.v[2] * F[2]; lr += vr * h.m; lf += vf * h.m; tw -= vr * h.m; }
    const T = this.torso, k = 90, c = 2 * Math.sqrt(k) * 0.9;
    const gl = [clamp(lr * 0.004, -RIG.leanMax, RIG.leanMax), clamp(lf * 0.004, -RIG.leanMax, RIG.leanMax)], gt = clamp(tw * 0.01, -RIG.twistMax, RIG.twistMax);
    for (let i = 0; i < 2; i++) { T.leanV[i] += (k * (gl[i] - T.lean[i]) - c * T.leanV[i]) * dt; T.lean[i] = clamp(T.lean[i] + T.leanV[i] * dt, -RIG.leanMax, RIG.leanMax); }
    T.twistV += (k * (gt - T.twist) - c * T.twistV) * dt; T.twist = clamp(T.twist + T.twistV * dt, -RIG.twistMax, RIG.twistMax);
    // tête : réaction aux coups (ressort sous-amorti, revient au neutre en ~0,4 s), secousse qui s'éteint
    const H = this.head, hk = 140, hc = 2 * Math.sqrt(hk) * 0.65;
    for (let i = 0; i < 3; i++) { H.v[i] += (-hk * H.a[i] - hc * H.v[i]) * dt; H.a[i] = clamp(H.a[i] + H.v[i] * dt, -0.12, 0.12); }
    H.shake = Math.max(0, H.shake - dt * 1.6); H.t += dt;
  }
  // coup reçu : la tête encaisse (dans le sens du coup), la visée ne bouge pas
  hurt(dir, dmg) {
    const R = this.right(), F = this.bfwd(), s = clamp(dmg / 30, 0.15, 1), dr = dir[0] * R[0] + dir[2] * R[2], df = dir[0] * F[0] + dir[2] * F[2];
    const H = this.head; H.v[0] += (0.6 + Math.max(0, -df) * 0.6) * s; H.v[1] -= dr * 0.7 * s; H.v[2] -= dr * 0.9 * s; H.shake = Math.min(0.6, H.shake + 0.15 + dmg * 0.01);
  }
  // ---------- repères ----------
  right() { return [Math.cos(this.yaw), 0, -Math.sin(this.yaw)]; }
  bfwd() { return [-Math.sin(this.yaw), 0, -Math.cos(this.yaw)]; }
  eyeHeight() { return this.eyeH + this.stepOff; }
  // repère des bras : visée pure (sans réaction de la tête), épaules portées par le torse.
  // { eye, fwd, right, up, bfwd, bright, shoulders: [gauche, droite] }
  arms(P) {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fwd = [-sy * cp, sp, -cy * cp], right = [cy, 0, -sy], up = [sy * sp, cp, cy * sp], eye = [P.x, P.y + this.eyeHeight(), P.z];
    const T = this.torso, ty = this.yaw + T.twist, tc = Math.cos(ty), ts = Math.sin(ty), bright = [tc, 0, -ts], bfwd = [-ts, 0, -tc];
    const base = [eye[0] + right[0] * T.lean[0] - sy * T.lean[1], eye[1] - RIG.shoulderDrop, eye[2] + right[2] * T.lean[0] - cy * T.lean[1]];
    const shoulders = [-1, 1].map((s) => [base[0] + bright[0] * RIG.shoulderW * s - bfwd[0] * RIG.shoulderBack, base[1], base[2] + bright[2] * RIG.shoulderW * s - bfwd[2] * RIG.shoulderBack]);
    return { eye, fwd, right, up, bfwd, bright, shoulders };
  }
  // caméra : visée + réaction de la tête + une infime part du penché du torse (pas de rotation venant des bras)
  view(P) {
    const H = this.head, T = this.torso, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), t = H.t, sh = H.shake * H.shake;
    const n = (f, ph) => Math.sin(t * f + ph) * 0.6 + Math.sin(t * f * 2.3 + ph * 1.7) * 0.4;   // bruit lisse, pas d'aléa par image
    const lr = T.lean[0] * RIG.camLean, lf = T.lean[1] * RIG.camLean;
    return {
      pos: [P.x + cy * lr - sy * lf, P.y + this.eyeHeight(), P.z - sy * lr - cy * lf],
      rot: [clamp(this.pitch + H.a[0] + n(23, 0) * sh * 0.02, -1.55, 1.55), this.yaw + H.a[1] + n(19, 2) * sh * 0.02, H.a[2] + n(17, 4) * sh * 0.015],
    };
  }
}
