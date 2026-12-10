'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../public/tycoon/data.js');

test('Flocko Packs : état de départ et sauvegarde non fiable', async () => {
  const D = await load();
  const S = D.freshState();
  assert.equal(S.inv[0], 1); assert.equal(S.stations[0], 0); assert.equal(S.slots, 2);
  const bad = D.loadState({ v: 2, cash: -5, slots: 99, inv: [2, 'x', 99999], stations: [5, 0, 0, 0, 0, 0, 0, 0] });
  assert.equal(bad.slots, D.NS);
  assert.equal(bad.inv[0], 2); assert.equal(bad.inv[2], 9999);
  assert.deepEqual(bad.stations.slice(0, 4), [-1, 0, 0, -1], 'on ne place que ce qu’on possède');
  assert.equal(D.loadState({ v: 1, cash: 1e9 }).cash, 150, 'ancienne sauvegarde ignorée');
});

test('Flocko Packs : tirage selon les raretés du pack, la chance et les packs payants', async () => {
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

test('Flocko Packs : placer, remplacer le moins bon, vendre les doublons, gains', async () => {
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

test('Flocko Packs : ouverture ×N limitée par l’argent, meilleur résultat', async () => {
  const D = await load();
  const S = D.freshState(); S.cash = D.PACKS[0].cost * 3 + 5;
  const res = D.openPacks(S, D.PACKS[0], 10); assert.equal(res.length, 3); assert.equal(S.cash, 5); assert.equal(S.stats.opened, 3);
  assert.equal(D.openPacks(S, D.PACKS[0], 5), null, 'plus assez pour un seul pack');
  const best = D.bestOf([{ v: 0 }, { v: 12 }, { v: 3 }]); assert.equal(best.v, 12);
});

test('Flocko Packs : boost temporaire (le plus fort gagne, même niveau = durée cumulée) et gains', async () => {
  const D = await load();
  const S = D.freshState(), now = 1e12, base = D.cashMult(S);
  assert.equal(D.boostActive(S, now), false);
  D.addBoost(S, 2, 60000, now); assert.equal(D.boostActive(S, now + 1000), true);
  assert.equal(D.boostLeft(S, now + 10000), 50000);
  D.addBoost(S, 2, 60000, now + 10000); assert.equal(S.boost.until, now + 120000, 'même niveau : on additionne');
  D.addBoost(S, 3, 30000, now + 20000); assert.equal(S.boost.m, 3, 'plus fort : remplace');
  D.addBoost(S, 2, 600000, now + 21000); assert.equal(S.boost.m, 3, 'plus faible : ignoré');
  assert.equal(D.boostActive(S, now + 60000), false, 'terminé');
  S.boost = { m: 2, until: Date.now() + 60000 }; assert.ok(Math.abs(D.cashMult(S) - base * 2) < 1e-9);
});

test('Flocko Packs : roue de la chance (poids, temps de recharge) et récompenses', async () => {
  const D = await load();
  const S = D.freshState(); const n = 6000, c = Array(D.WHEEL.length).fill(0);
  for (let i = 0; i < n; i++) c[D.spinWheel(S).idx]++;
  const tot = D.WHEEL.reduce((a, w) => a + w.w, 0);
  D.WHEEL.forEach((w, i) => assert.ok(Math.abs(c[i] / n - w.w / tot) < 0.03, w.id));
  assert.equal(D.spinWheel(S, () => 0).seg.id, 'miettes'); assert.equal(D.spinWheel(S, () => 0.9999).seg.id, 'jackpot');
  assert.equal(D.wheelReady(S, 0), true); S.mg.wheelAt = 1000; assert.equal(D.wheelReady(S, 999), false); assert.equal(D.wheelIn(S, 400), 600);
  const r = D.makeReward(S, { secs: 60, min: 120, packs: ['or'] }); assert.ok(r.cash >= 120); assert.deepEqual(r.packs, ['or']);
  assert.match(D.rewardText({ cash: 5000, packs: ['bois'], boost: { m: 2, ms: 120000 } }), /\$5,00K.*Pack Bois.*×2 pendant 2 min/);
});

test('Flocko Packs : mini-jeux (étoiles, récompenses croissantes)', async () => {
  const D = await load();
  const S = D.freshState();
  assert.deepEqual([0, 12, 28, 45].map(D.catchStars), [0, 1, 2, 3]);
  const lo = D.catchReward(S, 0), hi = D.catchReward(S, 50);
  assert.equal(lo.stars, 0); assert.deepEqual(lo.reward.packs, []); assert.deepEqual(hi.reward.packs, ['bois', 'or']); assert.ok(hi.reward.boost && hi.reward.cash > lo.reward.cash);
  assert.equal(D.memStars(0), 0); assert.equal(D.memStars(30), 3); assert.equal(D.memStars(5), 1);
  const win = D.memReward(S, 30, 6), lose = D.memReward(S, 0, 2);
  assert.equal(win.stars, 3); assert.ok(win.reward.cash > lose.reward.cash); assert.deepEqual(lose.reward.packs, []);
});

test('Flocko Packs : série quotidienne', async () => {
  const D = await load();
  const S = D.freshState(), day = 86400000, t0 = new Date(2026, 5, 10, 12).getTime();
  assert.equal(D.dailyReady(S, t0), true);
  const a = D.claimDaily(S, t0); assert.equal(a.n, 1); assert.equal(D.claimDaily(S, t0 + 3600000), null, 'une fois par jour');
  assert.equal(D.claimDaily(S, t0 + day).n, 2, 'jour suivant : la série continue');
  assert.equal(D.claimDaily(S, t0 + 4 * day).n, 1, 'un jour manqué : la série repart de 1');
  S.streak.n = 7; S.streak.day = D.dayKey(t0 - day); assert.equal(D.claimDaily(S, t0).n, 8); assert.equal(D.DAILY.length, 7);
});

test('Flocko Packs : succès (progression, récupération unique)', async () => {
  const D = await load();
  const S = D.freshState(); const eat1 = D.ACHIEVEMENTS.find((a) => a.id === 'eat1');
  assert.equal(D.achClaimable(S).length, 0); assert.equal(D.claimAch(S, 'eat1'), null);
  S.stats.eaten = 100; assert.ok(D.achClaimable(S).some((a) => a.id === 'eat1'));
  const rw = D.claimAch(S, 'eat1'); assert.ok(rw && rw.cash > 0); assert.equal(D.claimAch(S, 'eat1'), null, 'une seule fois');
  assert.equal(D.achClaimed(S, eat1), true); assert.equal(D.claimAch(S, 'nope'), null);
  assert.equal(new Set(D.ACHIEVEMENTS.map((a) => a.id)).size, D.ACHIEVEMENTS.length, 'identifiants uniques');
  const L = D.loadState(JSON.parse(JSON.stringify({ ...S, ach: ['eat1', 'fake', 'eat1'] }))); assert.deepEqual(L.ach, ['eat1']);
});

test('Flocko Packs : fusion de doublons, vente en masse', async () => {
  const D = await load();
  const S = D.freshState();
  assert.equal(D.canFuse(S, 0), false); assert.equal(D.fuse(S, 0), null);
  S.inv[0] = 7;                                            // 1 gardé + 1 placé : 5 vendables... 1 placé suffit (le gardé est le même)
  assert.equal(D.sellable(S, 0), 6);
  const r = D.fuse(S, 0, () => 0); assert.ok(r); assert.equal(D.VARIANTS[r.v].rar, 1); assert.equal(S.inv[0], 4); assert.equal(S.inv[r.v], 1); assert.equal(S.stats.fused, 1);
  const all = D.fuseAll(S); assert.equal(all.length, 1); assert.equal(S.inv[0], 1);
  const secret = D.VARIANTS.findIndex((v) => v.rar === 5); S.inv[secret] = 9; assert.equal(D.canFuse(S, secret), false, 'rien au-dessus de Secret');
  S.inv[1] = 3; const gain = D.sellAll(S); assert.ok(gain > 0); assert.equal(S.inv[1], 1); assert.ok(S.inv[secret] === 1);
});

test('Flocko Packs : sauvegarde des nouveaux champs bornée et conservée à la renaissance', async () => {
  const D = await load();
  const L = D.loadState({ v: 2, boost: { m: 99, until: 5 }, mg: { wheelAt: -3, catchAt: 'x', bestCatch: 1e12, bestMem: 20 }, streak: { day: 'nimporte quoi', n: 3 }, autoSell: 1 });
  assert.equal(L.boost.m, 10); assert.equal(L.mg.wheelAt, 0); assert.equal(L.mg.bestCatch, 1e6); assert.equal(L.mg.bestMem, 20); assert.equal(L.streak.day, ''); assert.equal(L.autoSell, true);
  L.ach = ['eat1']; L.streak = { day: '2026-06-10', n: 4 }; L.mg.bestCatch = 30; L.autoSell = true;
  const rb = D.rebirth(L); assert.deepEqual(rb.ach, ['eat1']); assert.equal(rb.streak.n, 4); assert.equal(rb.mg.bestCatch, 30); assert.equal(rb.autoSell, true);
});
