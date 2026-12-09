'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../public/tycoon/data.js');

test('Flocko Factory : état de départ et sauvegarde non fiable', async () => {
  const D = await load();
  const S = D.freshState();
  assert.equal(S.inv[0], 1); assert.equal(S.stations[0], 0); assert.equal(S.slots, 2);
  const bad = D.loadState({ v: 2, cash: -5, slots: 99, inv: [2, 'x', 99999], stations: [5, 0, 0, 0, 0, 0, 0, 0] });
  assert.equal(bad.slots, D.NS);
  assert.equal(bad.inv[0], 2); assert.equal(bad.inv[2], 9999);
  assert.deepEqual(bad.stations.slice(0, 4), [-1, 0, 0, -1], 'on ne place que ce qu’on possède');
  assert.equal(D.loadState({ v: 1, cash: 1e9 }).cash, 150, 'ancienne sauvegarde ignorée');
});

test('Flocko Factory : capsules, raretés et chances d’obtention', async () => {
  const D = await load();
  const S = D.freshState(); S.cash = 1e9;
  const count = (pack, n = 4000) => { const c = Array(6).fill(0); for (let i = 0; i < n; i++) c[D.VARIANTS[D.rollPack(S, pack)].rar]++; return c; };
  const bois = count(D.PACKS[0]), cosmo = count(D.PACKS[2]);
  assert.ok(bois[0] > bois[1] && bois[4] === 0 && bois[5] === 0);
  assert.equal(cosmo[0], 0); assert.ok(cosmo[2] > cosmo[1]);
  const r = D.openPack(S, D.PACKS[1]); assert.ok(r && r.isNew); assert.equal(S.cash, 1e9 - 5000); assert.equal(S.stats.opened, 1);
  const poor = D.freshState(); assert.equal(D.openPack(poor, D.PACKS[2]), null);
  assert.ok(D.openPack(poor, D.PACKS[2], { free: true }));
  S.up.luck = 12; const lucky = count(D.PACKS[0], 6000); assert.ok(lucky[1] / 6000 > 0.19);
});

test('Flocko Factory : affecter les pets, vendre les doublons et produire des colis', async () => {
  const D = await load();
  const S = D.freshState();
  const gold = D.VARIANTS.findIndex((v) => v.id === 'dore'), blue = D.VARIANTS.findIndex((v) => v.id === 'bleu');
  assert.equal(D.equip(S, gold), -1, 'pas possédé');
  S.inv[blue] = 2; S.inv[gold] = 1;
  assert.equal(D.equip(S, blue), 1);                       // toilette n°2 libre
  assert.equal(D.equip(S, gold), 0 + (D.VARIANTS[0].mult < D.VARIANTS[blue].mult ? 0 : 1));   // remplace le moins rentable (Flocko ×1)
  assert.equal(D.equip(S, blue), -1, 'deux exemplaires, tous les emplacements ont mieux ou égal');
  assert.equal(D.sellable(S, blue), 1); assert.ok(D.sellValue(blue) > 0);
  const before = D.incomePerSec(S);
  D.autoEquip(S); assert.ok(D.incomePerSec(S) >= before);
  assert.equal(S.stations.filter((v) => v >= 0).length, 2);
  const rb = D.rebirth(S); assert.equal(rb.inv[gold], 1); assert.equal(rb.rebirths, 1); assert.equal(rb.slots, D.START_SLOTS); assert.equal(rb.cash, 150);
});

test('Flocko Factory : les pets pilotent des lignes de production et les récompenses quotidiennes sont limitées', async () => {
  const D = await load();
  const S = D.freshState();
  assert.ok(D.VARIANTS.length >= 28);
  assert.ok(D.productionCycle(S,0) > 0);
  assert.ok(D.productValue(S,0) > 0);
  assert.ok(D.incomePerSec(S) > 0);
  const first = D.claimDailyReward(S, 1_000_000);
  assert.ok(first && first.cash > 0);
  assert.equal(D.claimDailyReward(S, 1_000_001), null);
  const next = D.claimDailyReward(S, 1_000_000 + 24*60*60*1000 + 1);
  assert.ok(next && next.streak === 2);
});
