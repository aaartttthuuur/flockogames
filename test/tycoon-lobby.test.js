'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { io: connect } = require('socket.io-client');
const { server, io, rooms, infectionReady } = require('../server');
const { cleanPlot } = require('../lib/tycoon-lobby');
const { KEY } = require('../lib/tycoon-access');

const once = (s, ev) => new Promise((r) => s.once(ev, r));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('cleanPlot : tout est borné, rien de libre', () => {
  const p = cleanPlot({ st: [0, 99, -9, 'x', 3, -1], c: 999, e: 1e30, r: -4, pet: 'oui', k: 77 });
  assert.deepEqual(p.st, [0, 31, -2, -2, 3, -1, -2, -2]);
  assert.equal(p.c, 64); assert.equal(p.e, 1e18); assert.equal(p.r, 0); assert.equal(p.pet, 1); assert.equal(p.k, 5);
});

test('salon Toilettes Tycoon : 12 joueurs max, positions et bases relayées', async (t) => {
  const runtime = await infectionReady;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/tycoon`;
  const socks = [];
  t.after(() => { socks.forEach((s) => s.close()); for (const room of rooms.values()) room.destroy(); runtime.close(); io.close(); server.close(); });
  const mk = () => { const s = connect(url, { transports: ['websocket'], forceNew: true }); socks.push(s); return s; };

  const a = mk(), b = mk();
  a.emit('join', { key: KEY, name: 'Alice<b>', mode: 'auto' });
  const ja = await once(a, 'joined');
  assert.equal(ja.slot, 0); assert.equal(ja.players[0].name, 'Aliceb');
  const gotJoin = once(a, 'pj');
  b.emit('join', { key: KEY, name: 'Bob', mode: 'auto' });
  const jb = await once(b, 'joined');
  assert.equal(jb.code, ja.code); assert.equal(jb.slot, 1); assert.equal(jb.players.length, 2);
  assert.equal((await gotJoin).name, 'Bob');

  const gotPos = once(b, 'p');
  a.emit('pos', [12.345, -3.2, 1.5, 2]);
  const [id, x, z, , m] = await gotPos;
  assert.equal(id, a.id); assert.equal(x, 12.35 === x ? x : 12.35); assert.equal(z, -3.2); assert.equal(m, 2);

  const gotPlot = once(b, 'pl');
  a.emit('plot', { name: 'Alice', plot: { st: [2, 0, -1, -2, -2, -2, -2, -2], c: 3, e: 5000, r: 1, pet: 1, k: 2 } });
  const pl = await gotPlot;
  assert.equal(pl.slot, 0); assert.equal(pl.plot.st[0], 2); assert.equal(pl.plot.e, 5000);

  // salon plein à 12, le 13e va dans un autre salon public
  const more = [];
  for (let i = 0; i < 10; i++) { const s = mk(); s.emit('join', { key: KEY, name: 'J' + i, mode: 'auto' }); more.push(await once(s, 'joined')); }
  assert.ok(more.every((j) => j.code === ja.code));
  assert.equal(new Set([ja.slot, jb.slot, ...more.map((j) => j.slot)]).size, 12);
  const c = mk(); c.emit('join', { key: KEY, name: 'Trop', mode: 'auto' });
  const jc = await once(c, 'joined');
  assert.notEqual(jc.code, ja.code); assert.equal(jc.slot, 0);
  const d = mk(); d.emit('join', { key: KEY, name: 'Code', mode: 'code', code: ja.code });
  assert.match(await once(d, 'err'), /plein/);
  const f = mk(); f.emit('join', { name: 'SansCode', mode: 'auto' });
  assert.match(await once(f, 'err'), /Code d’accès/);
  const e = mk(); e.emit('join', { key: KEY, name: 'Nul', mode: 'code', code: 'ZZZZZ' });
  assert.match(await once(e, 'err'), /introuvable/);
});

test('code d’accès : 0000 donne la clé, un mauvais code est refusé', async (t) => {
  const runtime = await infectionReady;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/api/tycoon/access`;
  t.after(() => { for (const room of rooms.values()) room.destroy(); runtime.close(); io.close(); server.close(); });
  const post = (body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const ok = await post({ code: '0000' }); assert.equal(ok.status, 200); assert.equal((await ok.json()).key, KEY);
  assert.equal((await post({ key: KEY })).status, 200);
  assert.equal((await post({ code: '1234' })).status, 403);
  assert.equal((await post({})).status, 403);
});
