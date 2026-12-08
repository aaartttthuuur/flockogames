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
  return { phys: new World(buildMap('melee').boxes), ...body, ...items, ...combat };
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

test('rig de la vue : les bras ne pilotent jamais la caméra, la tête encaisse sans changer la visée', async () => {
  const { ViewRig } = await load('melee/rig.js');
  const r = new ViewRig(); r.reset(0.7, -0.1, 1.75);
  const P = { x: 2, y: 0, z: -3 }, dt = 1 / 60;
  // gestes violents (hache lourde, sens alterné) : visée et rotation caméra inchangées, torse borné
  for (let i = 0; i < 240; i++) {
    const s = i % 10 < 5 ? 1 : -1;
    r.step(dt, { y: 0, height: 1.75, grounded: true, hands: [{ v: [15 * s, 8 * s, -15 * s], m: 3, side: 1 }, { v: [-15 * s, 0, 15 * s], m: 3, side: 0 }] });
    const V = r.view(P);
    assert.strictEqual(r.yaw, 0.7); assert.strictEqual(r.pitch, -0.1);
    assert.deepStrictEqual([V.rot[0], V.rot[1], V.rot[2]], [-0.1, 0.7, 0]);
    assert.ok(Math.abs(r.torso.lean[0]) <= 0.05 && Math.abs(r.torso.twist) <= 0.12);
    assert.ok(Math.hypot(V.pos[0] - P.x, V.pos[2] - P.z) < 0.011, 'la caméra ne suit qu\'une infime part du torse');
  }
  // débordement bref d'une main contre le bord : absorbé ; poussée maintenue : rotation lente et bornée
  for (let i = 0; i < 6; i++) { r.edgePush(0.2, 0); r.step(dt, { y: 0, height: 1.75, grounded: true }); }
  assert.strictEqual(r.yaw, 0.7);
  for (let i = 0; i < 12; i++) r.step(dt, { y: 0, height: 1.75, grounded: true });
  for (let i = 0; i < 60; i++) { r.edgePush(0.2, 0); r.step(dt, { y: 0, height: 1.75, grounded: true }); }
  assert.ok(r.yaw < 0.7 && 0.7 - r.yaw <= 2.4 * 1.0 + 1e-9);
  // coup reçu : la visée reste, la tête bouge puis revient au neutre
  const y = r.yaw; r.hurt([1, 0, 0], 40); let peak = 0;
  for (let i = 0; i < 90; i++) { r.step(dt, { y: 0, height: 1.75, grounded: true }); const V = r.view(P); peak = Math.max(peak, Math.abs(V.rot[2])); }
  assert.strictEqual(r.yaw, y); assert.ok(peak > 0.005 && peak < 0.13);
  assert.ok(Math.abs(r.view(P).rot[2]) < 0.002);
  // accroupi : hauteur des yeux lissée, sans saut
  let prev = r.view(P).pos[1];
  for (let i = 0; i < 40; i++) { r.step(dt, { y: 0, height: 1.15, grounded: true }); const h = r.view(P).pos[1]; assert.ok(Math.abs(h - prev) < 0.06); prev = h; }
  assert.ok(Math.abs(prev - (1.15 - 0.13)) < 0.01);
  // repère des bras : épaules de part et d'autre, sous les yeux
  const A = r.arms(P); assert.ok(A.shoulders[0][1] < A.eye[1] && Math.hypot(A.shoulders[0][0] - A.shoulders[1][0], A.shoulders[0][2] - A.shoulders[1][2]) > 0.3);
});
