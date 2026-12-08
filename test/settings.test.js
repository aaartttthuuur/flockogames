'use strict';
// Paramètres de partie partagés (rules.js) et salons de Mêlée (relais) : durées, joueurs max, bots désactivés par défaut.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const { attachMelee } = require('../lib/melee-relay');

const rules = () => import('../public/nouveau/rules.js');

test('paramètres : durées 3/5/10/15 minutes, valeurs invalides ramenées au défaut', async () => {
  const R = await rules();
  assert.deepEqual(R.DURATIONS, [180, 300, 600, 900]);
  for (const d of R.DURATIONS) for (const m of ['conquest', 'melee']) assert.equal(R.normalizeSettings(m, { duration: d }).duration, d);
  assert.equal(R.normalizeSettings('melee', { duration: 42 }).duration, 300);
  assert.equal(R.normalizeSettings('melee', { duration: '600' }).duration, 600);
  assert.equal(R.normalizeSettings('melee', null).duration, 300);
  assert.equal(R.normalizeSettings('melee', { maxPlayers: 99 }).maxPlayers, 8);
  assert.equal(R.normalizeSettings('melee', { maxPlayers: 0 }).maxPlayers, 2);
  assert.equal(R.normalizeSettings('conquest', { maxPlayers: 99 }).maxPlayers, 12);
  assert.equal(R.normalizeSettings('melee', { maxPlayers: 'abc' }).maxPlayers, 8);
});

test('paramètres : bots désactivés par défaut, activables seulement par un vrai booléen, nombre borné', async () => {
  const R = await rules();
  assert.equal(R.normalizeSettings('melee').bots, false);
  assert.equal(R.normalizeSettings('melee', {}).bots, false);
  assert.equal(R.normalizeSettings('melee', { bots: 'true' }).bots, false);
  assert.equal(R.normalizeSettings('melee', { bots: true }).bots, true);
  assert.equal(R.normalizeSettings('conquest', { bots: true }).bots, false, 'Conquête n\'a pas de bots');
  assert.equal(R.normalizeSettings('melee', { botCount: 5 }).botCount, 5);
  assert.equal(R.normalizeSettings('melee', { botCount: 50 }).botCount, 8);
  assert.equal(R.normalizeSettings('melee', { botCount: 0 }).botCount, 1);
});

test('paramètres : objectif de Conquête proportionnel à la durée', async () => {
  const R = await rules();
  assert.deepEqual(R.DURATIONS.map(R.scoreToWin), [95, 155, 310, 470]);
});

test('Baston supprimé : plus de mode, de gants ni de coups dans les règles', async () => {
  const R = await rules();
  assert.deepEqual(Object.keys(R.MODES).sort(), ['conquest', 'melee']);
  assert.equal(R.GLOVES, undefined);
  assert.equal(R.PUNCH, undefined);
});

async function relay(t) {
  const server = http.createServer(), io = new Server(server), m = attachMelee(io);
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/melee`;
  const socks = [];
  const client = () => { const s = connect(url, { transports: ['websocket'], forceNew: true }); socks.push(s); return s; };
  t.after(() => { socks.forEach((s) => s.close()); m.close(); io.close(); server.close(); });
  return client;
}
const once = (s, e) => new Promise((r) => s.once(e, r));

test('salon Mêlée : sans paramètres, aucun bot (jouer uniquement contre de vrais joueurs)', async (t) => {
  const client = await relay(t), a = client();
  a.emit('mcreate', { name: 'Ana' });
  const room = await once(a, 'mroom');
  assert.equal(room.bots, false);
  assert.equal(room.settings.bots, false);
  assert.equal(room.settings.duration, 300);
  assert.equal(room.settings.maxPlayers, 8);
  const b = client();
  b.emit('mjoin', { code: room.code, name: 'Ben' });
  const joined = await once(b, 'mroom');
  assert.equal(joined.bots, false, 'l\'invité reçoit aussi « pas de bots »');
  assert.deepEqual(joined.settings, room.settings, 'mêmes paramètres pour tous');
});

test('salon Mêlée : l\'hôte choisit durée, joueurs max et bots ; les invités les reçoivent', async (t) => {
  const client = await relay(t), a = client();
  a.emit('mcreate', { name: 'Ana', settings: { duration: 900, maxPlayers: 2, bots: true, botCount: 4 } });
  const room = await once(a, 'mroom');
  assert.deepEqual(room.settings, { duration: 900, maxPlayers: 2, bots: true, botCount: 4 });
  assert.equal(room.bots, true);
  const b = client();
  b.emit('mjoin', { code: room.code, name: 'Ben' });
  assert.deepEqual((await once(b, 'mroom')).settings, room.settings);
});

test('salon Mêlée : nombre de joueurs max respecté', async (t) => {
  const client = await relay(t), a = client();
  a.emit('mcreate', { name: 'Ana', settings: { maxPlayers: 2 } });
  const room = await once(a, 'mroom');
  const b = client(); b.emit('mjoin', { code: room.code, name: 'Ben' }); await once(b, 'mroom');
  const c = client(); c.emit('mjoin', { code: room.code, name: 'Cid' });
  assert.match(await once(c, 'merr'), /plein \(2 joueurs\)/);
  b.emit('mleave');
  await once(a, 'mleft');
  const d = client(); d.emit('mjoin', { code: room.code, name: 'Dan' });
  assert.equal((await once(d, 'mroom')).players.length, 2, 'la place libérée est reprise');
});

test('salon Mêlée : paramètres hostiles ignorés', async (t) => {
  const client = await relay(t), a = client();
  a.emit('mcreate', { name: 'Ana', settings: { duration: -5, maxPlayers: 1e9, bots: 'oui', botCount: 'x' } });
  const room = await once(a, 'mroom');
  assert.deepEqual(room.settings, { duration: 300, maxPlayers: 8, bots: false, botCount: 3 });
});
