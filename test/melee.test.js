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
