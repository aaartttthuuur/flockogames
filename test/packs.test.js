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
  assert.equal(D.equip(S, blue), 1);                       // ligne n°2 libre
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

test('Flocko Factory : ouverture ×N, récompenses et surcadence', async () => {
  const D = await load();
  const S = D.freshState(); S.cash = 800;
  assert.equal(D.openPacks(D.freshState(), D.PACKS[0], 5), null, 'sans argent on ne peut rien ouvrir');
  const res = D.openPacks(S, D.PACKS[0], 5); assert.equal(res.length, 3, 'limité par l’argent : 800 / 250');
  assert.equal(S.cash, 50); assert.equal(S.stats.opened, 3);
  assert.ok(D.bestOf(res));
  const now = 1e12; S.boostUntil = 0;
  D.extendBoost(S, 120000, now); assert.equal(S.boostUntil, now + 120000);
  D.extendBoost(S, 120000, now); assert.equal(S.boostUntil, now + 240000, 'cumulable');
  D.extendBoost(S, 99 * 3600e3, now); assert.equal(S.boostUntil, now + 30 * 60000, 'plafonnée à 30 min');
  const rw = D.makeReward(D.freshState(), { secs: 60, min: 120, packs: ['bois'], boost: 60000 });
  assert.ok(rw.cash >= 120); assert.deepEqual(rw.packs, ['bois']); assert.match(D.rewardText(rw), /Surcadence/);
});

test('Flocko Factory : roue de la chance et jeux de la place', async () => {
  const D = await load();
  const S = D.freshState();
  assert.ok(D.wheelReady(S));
  const seen = new Set(); for (let i = 0; i < 400; i++) seen.add(D.spinWheel(S).idx);
  assert.equal(seen.size, D.WHEEL.length, 'tous les secteurs sont atteignables');
  assert.equal(D.spinWheel(S, () => 0).idx, 0); assert.equal(D.spinWheel(S, () => 0.999999).idx, D.WHEEL.length - 1);
  S.mg.wheelAt = Date.now() + 1000; assert.ok(!D.wheelReady(S));
  assert.equal(D.catchStars(5), 0); assert.equal(D.catchStars(12), 1); assert.equal(D.catchStars(30), 2); assert.equal(D.catchStars(50), 3);
  const c0 = D.catchReward(S, 3), c3 = D.catchReward(S, 50);
  assert.deepEqual(c0.reward.packs, []); assert.deepEqual(c3.reward.packs, ['bois', 'or']); assert.ok(c3.reward.boost > 0);
  assert.equal(D.memStars(0), 0); assert.equal(D.memStars(30), 3); assert.ok(D.memReward(S, 0, 4).reward.cash >= 0);
  assert.ok(D.memReward(S, 30, 6).reward.cash > D.memReward(S, 5, 6).reward.cash, 'plus vite = plus de gains');
});

test('Flocko Factory : succès à récupérer une seule fois', async () => {
  const D = await load();
  const S = D.freshState();
  assert.equal(D.achClaimable(S).length, 0);
  S.stats.opened = 12;
  assert.deepEqual(D.achClaimable(S).map((a) => a.id), ['open1']);
  const rw = D.claimAch(S, 'open1'); assert.ok(rw && rw.cash > 0);
  assert.equal(D.claimAch(S, 'open1'), null, 'pas deux fois'); assert.equal(D.claimAch(S, 'inconnu'), null); assert.equal(D.claimAch(S, 'open2'), null, 'non atteint');
  assert.ok(D.ACHIEVEMENTS.length >= 20 && new Set(D.ACHIEVEMENTS.map((a) => a.id)).size === D.ACHIEVEMENTS.length);
  for (const a of D.ACHIEVEMENTS) assert.ok(a.goal > 0 && typeof a.val(S) === 'number', a.id);
});

test('Flocko Factory : fusion 3→1 et vente de doublons', async () => {
  const D = await load();
  const S = D.freshState();                       // 1 Flocko de base, déjà affecté à une ligne
  assert.ok(!D.canFuse(S, 0));
  S.inv[0] = 6;                                   // 1 affecté + 5 doublons
  assert.ok(D.canFuse(S, 0));
  let n = 0; const r = D.fuse(S, 0, () => 0); assert.ok(r); n++;
  assert.equal(S.inv[0], 3); assert.equal(D.VARIANTS[r.v].rar, D.VARIANTS[0].rar + 1); assert.equal(S.stats.fused, 1);
  assert.ok(D.placedCount(S, 0) <= S.inv[0], 'on ne fusionne jamais un pet affecté');
  const all = D.fuseAll(S, () => 0); assert.ok(all.length >= 0);
  for (let v = 0; v < D.NV; v++) assert.ok(S.inv[v] >= D.placedCount(S, v));
  const T = D.freshState(); T.inv[0] = 4; T.inv[1] = 3;
  const cash = D.sellAll(T); assert.equal(cash, 3 * D.sellValue(0) + 2 * D.sellValue(1), 'on garde toujours un exemplaire de chaque pet');
  assert.equal(T.inv[0], 1); assert.equal(T.inv[1], 1); assert.equal(T.stats.sold, 5);
  const top = D.freshState(); const last = D.VARIANTS.findIndex((v) => v.rar === D.RARITIES.length - 1); top.inv[last] = 9; assert.ok(!D.canFuse(top, last), 'rien au-dessus de la rareté max');
});

test('Flocko Factory : les nouveaux champs survivent à la sauvegarde et à la renaissance', async () => {
  const D = await load();
  const S = D.freshState(); S.ach = ['open1']; S.autoSell = true; S.mg.bestCatch = 33; S.mg.wheelAt = 5e11; S.stats.fused = 4;
  const L = D.loadState(JSON.parse(JSON.stringify(S)));
  assert.deepEqual(L.ach, ['open1']); assert.equal(L.autoSell, true); assert.equal(L.mg.bestCatch, 33); assert.equal(L.mg.wheelAt, 5e11); assert.equal(L.stats.fused, 4);
  const bad = D.loadState({ v: 2, ach: ['open1', 'faux', 7], mg: { bestCatch: 'x', catchAt: 1e99 }, autoSell: 'oui' });
  assert.deepEqual(bad.ach, ['open1']); assert.equal(bad.mg.bestCatch, 0); assert.ok(bad.mg.catchAt <= 4e12);
  const R = D.rebirth(S);
  assert.deepEqual(R.ach, ['open1']); assert.equal(R.autoSell, true); assert.equal(R.mg.bestCatch, 33); assert.equal(R.stats.fused, 4);
});
