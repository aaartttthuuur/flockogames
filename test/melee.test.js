// Mode Mêlée de Flocko Ops : découpe des maillages, corps physiques, coups réels (sans navigateur).
const test = require('node:test');
const assert = require('node:assert');

const load = (p) => import('../public/nouveau/' + p);

test('découpe : morceaux fermés, volume conservé, coupes successives', async () => {
  const { makeFrustum, makeBall, slicePart, volume, isClosed, extent } = await load('melee/slice.js');
  for (const P of [makeFrustum(0.05, 0.04, 0.28, 8), makeBall(0.11, 0.13, 0.12, 0)]) {
    assert.ok(isClosed(P));
    const V = volume(P); let part = P, sum = 0;
    for (let k = 0; k < 3; k++) {
      const [lo, hi] = extent(part), y = lo + (hi - lo) * 0.4, n = [0.3, 1, 0.2], l = Math.hypot(...n), nn = n.map((v) => v / l);
      const [front, back] = slicePart(part, nn, nn[1] * y);
      assert.ok(front && back && isClosed(front) && isClosed(back));
      sum += volume(front); part = back;
    }
    sum += volume(part);
    assert.ok(Math.abs(sum - V) / V < 0.01, `volume ${V} → ${sum}`);
  }
});

async function setup() {
  const { buildMap } = await load('map.js');
  const { World } = await load('physics.js');
  const body = await load('melee/body.js'), items = await load('melee/items.js'), combat = await load('melee/combat.js');
  const slice = await load('melee/slice.js');
  return { phys: new World(buildMap('melee').boxes), ...body, ...items, ...combat, ...slice };
}
const pal = [[1, 0.8, 0.6], [0.2, 0.4, 0.8], [0.2, 0.2, 0.3], [0.1, 0.1, 0.1]], dt = 1 / 60;
function fighter(M, z) { const f = new M.Fighter(pal); f.bleed = 0; f.torsoDmg = 0; f.pose({ x: -31, y: 0, z, yaw: 0, spd: 0, hands: [null, null] }, dt); f.snap(); return f; }
function swing(M, f, kind, y, speed, tilt = 0, dist = 0.8) {
  const fz = f.get(M.J.PELV)[2], it = new M.Item(kind, -29.8, y, fz - dist, Math.PI), dir = [0, tilt, 1].map((v, k, a) => v / Math.hypot(...a));
  for (let i = 0; i < 40; i++) it.step(dt, M.phys, { p: [-29.8, y, fz - dist], dir, edge: [-1, 0, 0] });
  for (let i = 0; i < 70; i++) {
    it.step(dt, M.phys, { p: [-29.8 - speed * i * dt, y, fz - dist], dir, edge: [-1, 0, 0] });
    f.pose({ x: -31, y: 0, z: fz, yaw: 0, spd: 0, hands: [null, null] }, dt); f.step(dt, M.phys);
    let res = null; M.sweepHits(it, [f], (b, bone, h, G, T) => { res = res || M.resolveHit({ time: i * dt }, it, b, bone, h, G, T, dt); });
    if (res) return res;
  }
  return null;
}

test('corps : debout sur ses jambes, ragdoll qui s\'effondre sans exploser', async () => {
  const M = await setup(), f = fighter(M, 2);
  for (let i = 0; i < 120; i++) { f.pose({ x: -31, y: 0, z: 2, yaw: 0, spd: 0, hands: [null, null] }, dt); f.step(dt, M.phys); }
  assert.ok(f.get(M.J.HEAD)[1] > 1.5);
  f.strength = 0; for (let i = 0; i < 180; i++) f.step(dt, M.phys);
  assert.ok(f.get(M.J.HEAD)[1] < 0.5 && ![...f.p].some(Number.isNaN));
});

test('coups : l\'épée rapide coupe l\'avant-bras au point d\'impact, lente elle blesse seulement', async () => {
  const M = await setup();
  const slow = swing(M, fighter(M, 6), 'sword', 0.95, 3);
  assert.ok(slow && !slow.cut);
  const f = fighter(M, 6), fast = swing(M, f, 'sword', 0.95, 9);
  assert.ok(fast && fast.cut && fast.bone.limb === 'armR');
  assert.ok(fast.bone.len > 0.05 && fast.bone.len < 0.26, 'moignon raccourci jusqu\'à la coupe');
  assert.ok(fast.piece.bones.length === 2, 'avant-bras + main détachés ensemble');
  for (let i = 0; i < 120; i++) fast.piece.step(dt, M.phys);
  assert.ok(fast.piece.center()[1] < 0.3, 'le morceau tombe au sol');
});

test('coups : la hache tranche une cuisse, le couteau ne peut pas', async () => {
  const M = await setup();
  const axe = swing(M, fighter(M, 10), 'axe', 0.75, 8, -0.2);
  assert.ok(axe && axe.cut && axe.zone === 'legR');
  const knife = swing(M, fighter(M, 10), 'knife', 0.75, 9, -0.2, 0.3);   // le couteau touche bien la cuisse…
  assert.ok(knife && !knife.cut && knife.zone === 'legR');                   // … mais ne la tranche pas
});

test('découpe au point de contact : un même membre coupé à deux hauteurs donne des morceaux de tailles différentes', async () => {
  const M = await setup(), lens = [];
  for (const frac of [0.25, 0.75]) {
    const f = fighter(M, 0), bone = f.bones.find((b) => b.name === 'avant-bras droit'), A = f.get(bone.a), B = f.get(bone.b);
    const X = A.map((v, i) => v + (B[i] - v) * frac), ax = M.vec.norm(M.vec.sub(B, A));
    const piece = f.cut(bone, X, ax, null, dt);
    assert.ok(piece, 'coupe effectuée');
    const stump = bone.len, cutLen = piece.bones[0].len;
    lens.push(cutLen);
    assert.ok(Math.abs(stump + cutLen - Math.hypot(...M.vec.sub(B, A))) < 0.03, 'moignon + morceau = os entier');
    assert.ok(bone.stump && !bone.gone, 'le moignon reste sur le corps');
  }
  assert.ok(lens[0] > lens[1] + 0.05, `morceau coupé près du coude plus long (${lens.map((v) => v.toFixed(2))})`);
});

// ---------- session 4 : prises physiques, entailles, santé par zones ----------
async function arena() {
  const M = await setup(), { buildMap } = await load('map.js'), bots = await load('melee/bots.js'), grab = await load('melee/grab.js'), health = await load('melee/health.js');
  return { ...M, ...bots, ...grab, ...health, boxes: buildMap('melee').boxes.filter((b) => b.solid) };
}
function fakeGame(M) {
  const G = { phys: M.phys, time: 0, me: { pos: { x: 0, y: 0, z: 0 } }, ev: [], fighters: () => [], nearestFreeItem: () => null, nav: { dir: () => null }, drip() {}, feedInjury() {}, onPick() {} };
  G.kill = (b, by, c) => { b.alive = false; G.ev.push(['kill', c]); };
  G.slam = (b, dv) => { G.ev.push(['slam', dv]); b.health.wound({ zone: 'torso', kind: 'blunt', dmg: (dv - 2.5) * 11 }); };
  return G;
}
function bot(M, x, z, yaw = 0) { PHYS = { collide: M.collide, world: M.phys }; const G = fakeGame(M), b = new M.Bot(G, pal, x, z, yaw); for (let i = 0; i < 30; i++) { b.step(dt); G.time += dt; } return { G, b }; }
// une main simulée comme celles du joueur : ressort vers une cible, accélération limitée
const hand = (p) => ({ p: Float32Array.from(p), v: [0, 0, 0] });
let PHYS = null;
function drive(h, T) {
  const k = 760, c = 2 * Math.sqrt(k) * 0.92; let a = [0, 1, 2].map((i) => k * (T[i] - h.p[i]) - c * h.v[i]); const l = Math.hypot(...a); if (l > 300) a = a.map((x) => x * 300 / l);
  const o = Float32Array.from(h.p); for (let i = 0; i < 3; i++) { h.v[i] += a[i] * dt; h.p[i] += h.v[i] * dt; }
  if (PHYS && PHYS.collide(PHYS.world, h.p, o, 0, 0.045) > 0) h.v = [0, 1, 2].map((i) => (h.p[i] - o[i]) / dt);   // la main ne traverse pas le décor
}
// la main saisit l'os à la fraction t, sur la surface du côté « side » (repère de l'os : -z = devant)
function seize(M, b, name, t, side = [0, 0, -1]) {
  const bone = b.f.bones.find((q) => q.name === name), A = b.f.get(bone.a), B = b.f.get(bone.b), Q = A.map((v, i) => v + (B[i] - v) * t), F = b.f.frame(bone);
  const d = [0, 1, 2].map((i) => F.x[i] * side[0] + F.z[i] * side[2]), H0 = Q.map((v, i) => v + d[i] * (bone.r + 0.03)), h = hand(H0);
  return { h, g: M.makeGrab(b.f, bone, t, {}, 1, H0), H0 };
}
// simulation : les mains suivent leurs cibles (fonction du temps), les prises agissent, l'adversaire réagit
function sim(M, G, b, holds, secs, each) {
  const prev = new Float32Array(b.f.p); let maxJump = 0, torn = null;
  for (let i = 0; i < secs * 60; i++) {
    const t = i * dt;
    for (const H of holds) { if (H.torn) continue; drive(H.h, H.target(t)); const r = M.stepGrab(H.h, H.g, dt, b, { hand: true }); if (r.torn) { H.torn = r.why; torn = torn || r.why; } }
    b.step(dt); G.time += dt;
    for (let k = 0; k < Math.min(prev.length, b.f.p.length); k += 3) maxJump = Math.max(maxJump, Math.hypot(b.f.p[k] - prev[k], b.f.p[k + 1] - prev[k + 1], b.f.p[k + 2] - prev[k + 2]));
    prev.set(b.f.p.subarray(0, prev.length));
    if (each) each(t);
  }
  return { maxJump, torn };
}
const insideAny = (M, P, n, live) => { for (let i = 0; i < n; i++) { if (live && !live[i]) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; for (const q of M.boxes) if (x > q.x0 + 0.01 && x < q.x1 - 0.01 && y > q.y0 + 0.01 && y < q.y1 - 0.01 && z > q.z0 + 0.01 && z < q.z1 - 0.01) return q; } return null; };
// un mur (fin, vertical) avec de la place libre à l'ouest
function findWall(M) {
  for (const q of M.boxes) {
    if (!(q.y1 > 2.2 && q.x1 - q.x0 < 0.5 && q.z1 - q.z0 > 3 && q.y0 < 0.1)) continue;
    const x = q.x0 - 0.75, z = (q.z0 + q.z1) / 2;
    if (!M.phys.hit(x, 0.05, z, 0.4, 1.8) && !M.phys.hit(x - 1.2, 0.05, z, 0.4, 1.8) && M.phys.support(x, 0.1, z, 0.1, 0.3) !== null) return { q, x, z };
  }
  return null;
}

test('prise : tirer un adversaire vers soi le déplace progressivement (ni saut, ni téléportation)', async () => {
  const M = await arena(), { G, b } = bot(M, -31, 2), x0 = b.cap.p.x, { h, g, H0 } = seize(M, b, 'torse', 0.7);
  const r = sim(M, G, b, [{ h, g, target: (t) => [H0[0] + Math.min(1.2, t * 0.7), H0[1], H0[2]] }], 2.5);
  assert.ok(!r.torn, 'la prise tient');
  assert.ok(b.cap.p.x - x0 > 0.6, `il est entraîné vers la main (${(b.cap.p.x - x0).toFixed(2)} m)`);
  assert.ok(r.maxJump < 0.12, `aucune articulation ne saute (${r.maxJump.toFixed(3)} m par pas)`);
  assert.ok(b.state !== 'down', 'une traction modérée à une main ne le fait pas tomber');
});

test('prise : pousser à la paume le fait reculer, la main ne traverse pas le corps', async () => {
  const M = await arena(), { G, b } = bot(M, -31, 2), z0 = b.cap.p.z, chest = b.f.get(M.J.CHEST), h = hand([chest[0], chest[1], chest[2] - 0.5]);
  let minGap = 1;
  for (let i = 0; i < 120; i++) {
    drive(h, [chest[0], chest[1], chest[2] + 0.5]);                  // la cible de la main est derrière lui : on appuie
    M.handContact(h, [{ B: b.f, ctrl: b }], dt); b.step(dt); G.time += dt;
    const torso = b.f.bones.find((q) => q.name === 'torse'), s = M.segSeg(h.p, h.p, ...b.f.seg(torso)); minGap = Math.min(minGap, s.d - torso.r);
  }
  assert.ok(b.cap.p.z - z0 > 0.15, `il recule (${(b.cap.p.z - z0).toFixed(2)} m)`);
  assert.ok(minGap > -0.01, `la main reste à la surface (${minGap.toFixed(3)})`);
});

test('prise : à deux mains, pousser le buste le déséquilibre (il penche) puis le fait tomber dans ce sens', async () => {
  const M = await arena(), { G, b } = bot(M, -31, 2), x0 = b.f.get(M.J.CHEST)[0];
  const A = seize(M, b, 'torse', 0.85, [-0.6, 0, -0.8]), B = seize(M, b, 'torse', 0.85, [0.6, 0, -0.8]);
  let leaned = 0, fellAt = null;
  sim(M, G, b, [A, B].map((S) => ({ ...S, target: (t) => [S.H0[0] + Math.min(0.9, t * 1.6), S.H0[1], S.H0[2]] })), 2.5, (t) => { if (b.state !== 'down') leaned = Math.max(leaned, b.sway[0]); else if (fellAt == null) fellAt = t; });
  assert.ok(leaned > 0.12, `il penche d'abord dans le sens de la poussée (${leaned.toFixed(2)} m)`);
  assert.ok(fellAt != null, 'puis il tombe');
  for (let i = 0; i < 60; i++) { b.step(dt); G.time += dt; }
  assert.ok(b.f.get(M.J.CHEST)[0] - x0 > 0.3, 'il tombe du côté où on l\'a poussé');
});

test('prise : tirer une jambe lui retire son appui et le fait tomber', async () => {
  const M = await arena(), { G, b } = bot(M, -31, 2), S = seize(M, b, 'tibia droit', 0.5);
  sim(M, G, b, [{ ...S, target: (t) => [S.H0[0], S.H0[1] + Math.min(0.15, t), S.H0[2] - Math.min(0.5, t * 2)] }], 2);
  assert.equal(b.state, 'down');
});

test('prise : plaqué au sol, il ne se relève pas tant qu\'on appuie ; relâché, il se relève', async () => {
  const M = await arena();
  const run = (press) => {
    const { G, b } = bot(M, -31, 2); b.knock(3.5); for (let i = 0; i < 100; i++) { b.step(dt); G.time += dt; }   // il est au sol
    const S = seize(M, b, 'torse', 0.6, [0, 0, 0]), c = b.f.get(M.J.CHEST); S.h.p.set([c[0], c[1] + 0.2, c[2]]); S.g = M.makeGrab(b.f, b.f.bones.find((q) => q.name === 'torse'), 0.6, {}, 1, S.h.p);
    let pinned = 0;
    sim(M, G, b, press ? [{ ...S, target: () => [c[0], c[1] - 0.2, c[2]] }] : [], 4, () => { pinned = Math.max(pinned, b.downPin); });
    return { b, pinned };
  };
  const held = run(true), free = run(false);
  assert.ok(held.pinned > 0.5 && held.b.state === 'down', 'maintenu au sol');
  assert.notEqual(free.b.state, 'down', 'sans appui, il se relève');
});

test('prise : plaqué contre un mur, il y reste, sans jamais le traverser', async () => {
  const M = await arena(), W = findWall(M); assert.ok(W, 'un mur dégagé existe sur la carte');
  const { G, b } = bot(M, W.x - 0.1, W.z, Math.PI / 2);                // il tourne le dos au mur, à 40 cm
  const A = seize(M, b, 'torse', 0.8, [-0.5, 0, -0.8]), B = seize(M, b, 'torse', 0.8, [0.5, 0, -0.8]);
  let inside = null, maxX = -1e9, pin = 0, standing = 0;
  const r = sim(M, G, b, [A, B].map((S) => ({ ...S, target: (t) => [S.H0[0] + Math.min(1.5, t * 1.2), S.H0[1], S.H0[2]] })), 3, (t) => {
    inside = inside || insideAny(M, b.f.p, b.f.n, b.f.live); if (b.state !== 'down') { maxX = Math.max(maxX, b.cap.p.x + 0.35); standing += dt; } pin = Math.max(pin, b.pinT);
  });
  assert.ok(!inside, 'aucune articulation dans le mur');
  assert.ok(maxX <= W.q.x0 + 0.02, `la capsule s'arrête au mur (${maxX.toFixed(3)} / ${W.q.x0})`);
  assert.ok(pin > 1, `il est maintenu plaqué (${pin.toFixed(2)} s)`);
  assert.ok(standing > 2, 'le mur le retient debout (il ne bascule pas en arrière)');
  assert.ok(r.maxJump < 0.15, 'sans saut');
});

test('prise : traîner un corps à terre vers un mur ne le fait pas passer à travers (la prise lâche)', async () => {
  const M = await arena(), W = findWall(M), { G, b } = bot(M, W.x - 0.4, W.z, Math.PI / 2);
  b.knock(30); for (let i = 0; i < 120; i++) { b.step(dt); G.time += dt; }
  const S = seize(M, b, 'tête', 0.5, [0, 0, 0]), hd = b.f.get(M.J.HEAD); S.h.p.set([hd[0], hd[1] + 0.15, hd[2]]); S.g = M.makeGrab(b.f, b.f.bones.find((q) => q.name === 'tête'), 0.5, {}, 1, S.h.p);
  let inside = null;
  const r = sim(M, G, b, [{ ...S, target: (t) => [hd[0] + t * 3, hd[1] + 0.3, hd[2]] }], 2, () => { inside = inside || insideAny(M, b.f.p, b.f.n, b.f.live); });
  assert.ok(!inside, 'le corps reste de ce côté du mur');
  assert.ok(r.torn, 'la main est arrachée du corps au lieu de le tirer à travers');
  assert.ok(r.maxJump < 0.2, 'sans téléportation');
});

test('choc : projeté contre un mur, il encaisse des dégâts selon la vitesse', async () => {
  const M = await arena(), W = findWall(M), { G, b } = bot(M, W.x - 0.9, W.z, Math.PI / 2);
  b.cap.v.x = 7; b.cap.stun = 0.5;                                     // lancé vers le mur
  for (let i = 0; i < 40; i++) { b.step(dt); G.time += dt; }
  const s = G.ev.find((e) => e[0] === 'slam');
  assert.ok(s && s[1] > 3, 'choc détecté avec sa vitesse');
  assert.ok(b.health.z.torso > 5, 'dégâts au torse');
  assert.ok(b.cap.p.x + 0.35 <= W.q.x0 + 0.02, 'il ne traverse pas');
});

test('balayage : une articulation très rapide ne traverse pas un mur fin', async () => {
  const M = await arena(), W = findWall(M), P = new Float32Array([W.x, 1, W.z]), O = new Float32Array([W.x - 0.5, 1, W.z]);   // 30 m/s
  for (let i = 0; i < 4; i++) { const v = [P[0] - O[0], P[1] - O[1], P[2] - O[2]]; O.set(P); P[0] += v[0]; M.sweep(M.phys, P, O, 0, 0.05); M.collide(M.phys, P, O, 0, 0.05); }
  assert.ok(P[0] < W.q.x0, `arrêtée avant le mur (${P[0].toFixed(2)})`);
});

test('entaille : un coup trop faible pour trancher entaille réellement le membre à l\'endroit touché ; les suivants au même endroit l\'approfondissent puis le tranchent', async () => {
  const M = await setup(), f = fighter(M, 6), bone = f.bones.find((b) => b.name === 'avant-bras droit'), V0 = vol(M, bone);
  const a = swing(M, f, 'sword', 1.05, 3.2);
  assert.ok(a && a.notch && !a.cut && a.bone === bone, 'entaille, pas de coupe');
  assert.ok(a.depth > 0.1 && a.depth < 1, `profondeur partielle (${a.depth.toFixed(2)})`);
  assert.ok(bone.parts.length >= 2 && vol(M, bone) < V0 - 1e-6, 'de la matière a été retirée');
  assert.ok(bone.parts.flatMap((p) => p.F).some((q) => q.cap === 2), 'faces de chair à vif');
  assert.ok(!bone.stump && f.live[bone.b], 'le membre reste attaché');
  const b2 = swing(M, f, 'sword', 1.05, 3.2);
  assert.ok(b2 && b2.bone === bone && !b2.cut && b2.depth > a.depth + 0.15, `le deuxième coup approfondit la même entaille (${b2.depth.toFixed(2)})`);
  assert.equal(bone.gashes.length, 1, 'une seule entaille, plus profonde');
  const b3 = swing(M, f, 'sword', 1.05, 3.2);
  assert.ok(b3 && b3.cut && b3.bone === bone, 'le troisième tranche, dans l\'entaille');
  assert.ok(Math.abs(b3.Xl[1] - a.Xl[1]) < 0.06, 'à l\'endroit de l\'entaille');
});

test('entaille : deux coups à des hauteurs différentes du même membre laissent deux entailles distinctes, aux bons endroits', async () => {
  const M = await setup(), f = fighter(M, 0), bone = f.bones.find((b) => b.name === 'cuisse droite'), F = f.frame(bone), ys = [];
  for (const y of [0.1, 0.3]) {
    const X = [0, 1, 2].map((i) => F.o[i] + F.y[i] * y - F.z[i] * bone.r), N = F.y.slice(), U = F.z.slice();
    assert.ok(f.notch(bone, X, N, U, 0.05, 0.12)); ys.push(y);
  }
  const caps = bone.parts.flatMap((p) => p.F).filter((q) => q.cap === 2).map((q) => q.p.reduce((a, v) => a + v[1], 0) / q.p.length);
  for (const y of ys) assert.ok(caps.some((c) => Math.abs(c - y) < 0.04), `entaille à ${y} m`);
  assert.ok(M.extent(bone.parts)[1] > 0.4, 'le membre garde sa longueur');
});

test('santé : blessures non critiques et blessures mortelles sont distinguées', async () => {
  const { Health } = await load('melee/health.js');
  let h = new Health(); const w1 = h.wound({ zone: 'armR', kind: 'cut', dmg: 30, bleed: 1, depth: 0.3 });
  assert.equal(w1.sev, 'minor'); assert.ok(!h.dead && h.canHold(1));
  const w2 = h.wound({ zone: 'armR', kind: 'cut', dmg: 45, bleed: 1, depth: 0.7 });
  assert.equal(w2.sev, 'serious'); assert.ok(!h.canHold(1) && !h.dead, 'bras hors d\'usage, pas mort');
  h = new Health(); assert.equal(h.wound({ zone: 'armL', kind: 'sever', dmg: 100, bleed: 3.2 }).sev, 'serious');
  for (let i = 0; i < 90 * 60; i++) h.step(dt);
  assert.ok(!h.dead && h.blood > 0, `bras tranché : grave, il survit si la plaie coagule (${h.blood.toFixed(0)} % de sang)`);
  h = new Health(); h.wound({ zone: 'legR', kind: 'sever', dmg: 100, bleed: 4.5 }); for (let i = 0; i < 120 * 60; i++) h.step(dt);
  assert.ok(h.dead && h.cause === 'hémorragie', 'jambe tranchée : hémorragie mortelle');
  h = new Health(); assert.equal(h.wound({ zone: 'neck', kind: 'sever', dmg: 100 }).sev, 'fatal'); assert.equal(h.cause, 'décapité');
  h = new Health(); const k = h.wound({ zone: 'head', kind: 'blunt', dmg: 32 }); assert.equal(k.sev, 'critical'); assert.ok(h.ko > 0 && !h.dead, 'assommé');
  h = new Health(); h.wound({ zone: 'torso', kind: 'stab', dmg: 60 }); assert.ok(!h.dead); assert.equal(h.wound({ zone: 'torso', kind: 'stab', dmg: 45 }).sev, 'fatal');
  const j = JSON.parse(JSON.stringify(h)), h2 = Health.fromJSON(j); assert.ok(h2.dead && h2.z.torso === 100, 'état sérialisable');
});

test('santé : un bras hors d\'usage lâche son arme, une jambe détruite le fait tomber', async () => {
  const M = await arena(), { G, b } = bot(M, -31, 2), it = new M.Item('machete', -31, 1, 2);
  b.pickUp(it); assert.ok(b.hands[1].item === it);
  b.health.wound({ zone: 'armR', kind: 'cut', dmg: 80, bleed: 1 }); b.step(dt);
  assert.ok(!b.hands[1].item && !it.hand, 'arme lâchée');
  b.health.wound({ zone: 'legL', kind: 'cut', dmg: 95, bleed: 1 }); b.step(dt);
  assert.equal(b.state, 'down'); assert.ok(b.alive);
});
function vol(M, bone) { let v = 0; for (const p of bone.parts) v += M.volume(p); return v; }
