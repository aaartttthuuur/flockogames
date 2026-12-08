'use strict';
// Salons de Conquête sur Socket.IO : paramètres de la partie (durée, joueurs max), partie rapide, relance par l'hôte.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const { attachOps } = require('../lib/ops-server');

async function boot(t) {
  const server = http.createServer(), io = new Server(server), ops = attachOps(io);
  await ops.ready;
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/ops`, socks = [];
  const client = () => { const s = connect(url, { transports: ['websocket'], forceNew: true }); socks.push(s); return s; };
  t.after(() => { socks.forEach((s) => s.close()); ops.close(); io.close(); server.close(); });
  return { client, ops };
}
const once = (s, e) => new Promise((r) => s.once(e, r));

test('Conquête en ligne : durée et joueurs max choisis avant le lancement', async (t) => {
  const { client } = await boot(t), a = client();
  a.emit('create', { name: 'Ana', settings: { duration: 600, maxPlayers: 4 } });
  const w = await once(a, 'welcome');
  assert.equal(w.mode, 'conquest');
  assert.equal(w.settings.duration, 600);
  assert.equal(w.settings.maxPlayers, 4);
  assert.equal(w.settings.bots, false);
  assert.equal(w.settings.scoreToWin, 310);
  assert.equal(w.hud.left, 600);
  assert.equal(w.hud.host, w.you);
});

test('Conquête en ligne : partie rapide ne rejoint qu\'un salon aux mêmes paramètres', async (t) => {
  const { client, ops } = await boot(t);
  const a = client(); a.emit('quick', { name: 'Ana', settings: { duration: 180, maxPlayers: 6 } });
  const wa = await once(a, 'welcome');
  const b = client(); b.emit('quick', { name: 'Ben', settings: { duration: 180, maxPlayers: 6 } });
  const wb = await once(b, 'welcome');
  assert.equal(wb.code, wa.code, 'mêmes paramètres : même salon');
  const c = client(); c.emit('quick', { name: 'Cid', settings: { duration: 900, maxPlayers: 6 } });
  const wc = await once(c, 'welcome');
  assert.notEqual(wc.code, wa.code, 'autre durée : autre salon');
  assert.equal(wc.settings.duration, 900);
  assert.equal(ops.rooms.size, 2);
});

test('Conquête en ligne : salon plein refusé, seul l\'hôte relance', async (t) => {
  const { client } = await boot(t);
  const a = client(); a.emit('create', { name: 'Ana', settings: { maxPlayers: 2 } });
  const wa = await once(a, 'welcome');
  const b = client(); b.emit('join', { code: wa.code, name: 'Ben' }); await once(b, 'welcome');
  const c = client(); c.emit('join', { code: wa.code, name: 'Cid' });
  assert.equal(await once(c, 'opsError'), 'Salon plein');
  // l'invité ne peut pas relancer, l'hôte oui
  let started = 0; a.on('start', () => started++);
  b.emit('restart');
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(started, 0);
  a.emit('restart');
  await once(a, 'start');
  assert.equal(started, 1);
});

test('Conquête en ligne : paramètres absents ou hostiles → valeurs par défaut', async (t) => {
  const { client } = await boot(t);
  const a = client(); a.emit('create', { name: 'Ana', mode: 'brawl', settings: { duration: 1, maxPlayers: 99, bots: true } });
  const w = await once(a, 'welcome');
  assert.equal(w.mode, 'conquest', 'Baston n\'existe plus');
  assert.deepEqual([w.settings.duration, w.settings.maxPlayers, w.settings.bots], [300, 12, false]);
});
