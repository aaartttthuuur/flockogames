'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

let MODE = 'explore';
const load = async () => {
  const { buildMap, BOUNDS } = await import('../public/nouveau/map.js');
  const { World, Player, PLAYER } = await import('../public/nouveau/physics.js');
  return { map: buildMap(MODE), BOUNDS, World, Player, PLAYER };
};

const E = 1e-6;
const overlap3 = (a, b) => a.x0 < b.x1 - E && b.x0 < a.x1 - E && a.y0 < b.y1 - E && b.y0 < a.y1 - E && a.z0 < b.z1 - E && b.z0 < a.z1 - E;
const touch3 = (a, b) => a.x0 <= b.x1 + E && b.x0 <= a.x1 + E && a.y0 <= b.y1 + E && b.y0 <= a.y1 + E && a.z0 <= b.z1 + E && b.z0 <= a.z1 + E;
const fmt = (b) => `[${b.x0},${b.y0},${b.z0} → ${b.x1},${b.y1},${b.z1}]`;

function walk(world, Player, from, yaw, seconds) {
  const p = new Player(world, ...from);
  for (let t = 0; t < seconds; t += 1 / 60) p.update(1 / 60, { fwd: 1, right: 0, yaw, jump: false, sprint: false, crouch: false });
  return p.p;
}

for (const mode of ['explore', 'conquest', 'brawl']) {
test(`carte FPS [${mode}] : aucune boîte ne traverse une autre (pas de z-fighting ni de clipping)`, async () => {
  MODE = mode;
  const { map } = await load();
  const boxes = map.boxes.filter((b) => b.x1 - b.x0 < 100);
  const bad = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      // les boîtes de collision invisibles (arbres, tonneaux) recouvrent un rendu cylindrique : ignorées entre elles et leur propre visuel
      if (!a.render && !b.render) continue;
      if (overlap3(a, b)) bad.push(`${fmt(a)} / ${fmt(b)}`);
    }
  }
  assert.deepEqual(bad.slice(0, 10), []);
});

test(`carte FPS [${mode}] : rien ne flotte (chaque boîte est reliée au sol)`, async () => {
  MODE = mode;
  const { map } = await load();
  const boxes = map.boxes;
  const seen = new Uint8Array(boxes.length);
  const stack = [];
  boxes.forEach((b, i) => { if (b.y0 <= 0 + E || b.support) { seen[i] = 1; stack.push(i); } });
  while (stack.length) {
    const i = stack.pop();
    for (let j = 0; j < boxes.length; j++) {
      if (!seen[j] && touch3(boxes[i], boxes[j])) { seen[j] = 1; stack.push(j); }
    }
  }
  const floating = boxes.filter((_, i) => !seen[i]).map(fmt);
  assert.deepEqual(floating, []);
});

test(`carte FPS [${mode}] : marquages au sol sans chevauchement sur une même couche`, async () => {
  MODE = mode;
  const { map } = await load();
  const bad = [];
  const d = map.decals;
  for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) {
    const a = d[i], b = d[j];
    if (a.layer === b.layer && a.x0 < b.x1 - E && b.x0 < a.x1 - E && a.z0 < b.z1 - E && b.z0 < a.z1 - E) bad.push(`${a.x0},${a.z0} / ${b.x0},${b.z0}`);
  }
  assert.deepEqual(bad, []);
});

test(`carte FPS [${mode}] : 8 apparitions par camp, libres et dans la carte`, async () => {
  MODE = mode;
  const { map, BOUNDS, World, PLAYER } = await load();
  const world = new World(map.boxes);
  for (const team of ['A', 'B']) assert.equal(map.spawns.filter((s) => s.team === team).length, 8);
  for (const s of map.spawns) {
    assert.ok(Math.abs(s.x) < BOUNDS.x && Math.abs(s.z) < BOUNDS.z);
    assert.equal(world.hit(s.x, 0, s.z, PLAYER.radius, PLAYER.height), null, `apparition bloquée ${s.x},${s.z}`);
  }
});

test(`carte FPS [${mode}] : on peut aller d'une base à l'autre à pied`, async () => {
  MODE = mode;
  const { map, World, PLAYER } = await load();
  const world = new World(map.boxes);
  const S = 0.5, X0 = -60, Z0 = -44, NX = 240, NZ = 176;
  // hauteur praticable de chaque case au niveau du sol (0 à 0.6 m), ou -1 si bloquée
  const hgt = new Float32Array(NX * NZ).fill(-1);
  for (let ix = 0; ix < NX; ix++) for (let iz = 0; iz < NZ; iz++) {
    const x = X0 + (ix + 0.5) * S, z = Z0 + (iz + 0.5) * S;
    const top = world.support(x, 0.6, z, PLAYER.radius, 1);
    if (top !== null && !world.hit(x, top, z, PLAYER.radius, PLAYER.height)) hgt[ix * NZ + iz] = top;
  }
  const cell = (x, z) => Math.floor((x - X0) / S) * NZ + Math.floor((z - Z0) / S);
  const start = cell(-56, 0), goal = cell(56, 0);
  const seen = new Uint8Array(NX * NZ);
  const q = [start];
  seen[start] = 1;
  while (q.length) {
    const c = q.pop();
    const ix = Math.floor(c / NZ), iz = c % NZ;
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = ix + ax, nz = iz + az;
      if (nx < 0 || nz < 0 || nx >= NX || nz >= NZ) continue;
      const n = nx * NZ + nz;
      if (seen[n] || hgt[n] < 0 || Math.abs(hgt[n] - hgt[c]) > PLAYER.step) continue;
      seen[n] = 1;
      q.push(n);
    }
  }
  assert.ok(seen[goal], 'la base B est inaccessible depuis la base A');
});

test(`carte FPS [${mode}] : les escaliers mènent bien à l'étage et au toit`, async () => {
  MODE = mode;
  const { map, World, Player } = await load();
  const world = new World(map.boxes);
  // B1 : rez-de-chaussée → étage (vers +x : yaw = -PI/2)
  let p = walk(world, Player, [-59.2, 0.5, -43.1], -Math.PI / 2, 3);
  assert.ok(Math.abs(p.y - 3.4) < 0.01 && p.x > -54, `B1 : ${JSON.stringify(p)}`);
  // Mairie : étage → toit (vers -x : yaw = PI/2)
  p = walk(world, Player, [5.2, 4.5, -43.05], Math.PI / 2, 3.5);
  assert.ok(Math.abs(p.y - 7.5) < 0.01 && p.x < 0.3, `Mairie : ${JSON.stringify(p)}`);
  // Et on redescend sans tomber à travers
  p = walk(world, Player, [-1.5, 7.6, -43.05], -Math.PI / 2, 3.5);
  assert.ok(Math.abs(p.y - 3.6) < 0.01 && p.x > 5, `descente : ${JSON.stringify(p)}`);
});
}
