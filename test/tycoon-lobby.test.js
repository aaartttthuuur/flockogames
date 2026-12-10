'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { io: connect } = require('socket.io-client');
process.env.FLOCKO_MINI_FIRST_DELAY_MS = '150';
process.env.FLOCKO_MINI_START_DELAY_MS = '100';
process.env.FLOCKO_MINI_DURATION_MS = '12000';
process.env.FLOCKO_MINI_INTERVAL_MS = '60000';
process.env.FLOCKO_MINI_MIN_WIN_MS = '100';
const { server, io, rooms, infectionReady } = require('../server');
const { cleanPlot } = require('../lib/tycoon-lobby');
const { KEY } = require('../lib/tycoon-access');

const once = (socket, event) => new Promise((resolve) => socket.once(event, resolve));

test('cleanPlot : état public borné et inventaire normalisé', () => {
  const p = cleanPlot({ st: [0, 99, -9, 'x', 3, -1], inv: [2, -1, 10000], c: 999, e: 1e30, r: -4, pet: 'oui', k: 77 });
  assert.deepEqual(p.st, [0, 27, -2, -2, 3, -1, -2, -2]);
  assert.equal(p.inv.length, 28);
  assert.deepEqual(p.inv.slice(0, 3), [2, 0, 9999]);
  assert.equal(p.c, 64);
  assert.equal(p.e, 1e18);
  assert.equal(p.r, 0);
  assert.equal(p.pet, 1);
  assert.equal(p.k, 5);
});

test('mini-jeux : tous les joueurs d’un salon reçoivent le même départ', async (t) => {
  const runtime = await infectionReady;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/tycoon';
  const sockets = [];
  t.after(() => {
    sockets.forEach((socket) => socket.close());
    for (const room of rooms.values()) room.destroy();
    runtime.close(); io.close(); server.close();
  });
  const mk = () => {
    const socket = connect(url, { transports: ['websocket'], forceNew: true });
    sockets.push(socket);
    return socket;
  };
  const a = mk(), b = mk();
  const startedA = once(a, 'miniGameStarted'), joinedA = once(a, 'miniGameJoined');
  const startedB = once(b, 'miniGameStarted'), joinedB = once(b, 'miniGameJoined');
  a.emit('join', { key: KEY, name: 'Alice', mode: 'auto' });
  const ja = await once(a, 'joined');
  b.emit('join', { key: KEY, name: 'Bob', mode: 'auto' });
  const jb = await once(b, 'joined');
  assert.equal(ja.code, jb.code);
  const [gameA, gameB, playerA, playerB] = await Promise.all([startedA, startedB, joinedA, joinedB]);
  assert.equal(gameA.id, gameB.id);
  assert.equal(gameA.mode, 'sky-run');
  assert.equal(playerA.id, gameA.id);
  assert.equal(playerB.id, gameA.id);
  assert.equal(playerA.mode, 'sky-run');
  assert.equal(playerB.mode, 'sky-run');

  await new Promise((resolve) => setTimeout(resolve, Math.max(0, gameA.startsAt - Date.now() + 25)));
  const acceptedStep = once(a, 'miniGameActionResult');
  a.emit('pos', [-27, -14, 0, 0, 0, 0, true]);
  a.emit('miniGameAction', { id: gameA.id, kind: 'step', step: 2 });
  const accepted = await acceptedStep;
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.step, 2);

  await new Promise((resolve) => setTimeout(resolve, 90));
  const rejectedStep = once(a, 'miniGameActionResult');
  a.emit('pos', [0, 0, 0, 0, 0, 0, true]);
  a.emit('miniGameAction', { id: gameA.id, kind: 'step', step: 3 });
  const rejected = await rejectedStep;
  assert.equal(rejected.accepted, false);

  const left = once(a, 'miniGameLeft');
  a.emit('miniGameLeave', { id: gameA.id });
  assert.equal((await left).id, gameA.id);
});

test('salon Flocko Factory : 12 joueurs max, positions et bases relayées', async (t) => {
  const runtime = await infectionReady;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/tycoon';
  const sockets = [];
  t.after(() => {
    sockets.forEach((socket) => socket.close());
    for (const room of rooms.values()) room.destroy();
    runtime.close(); io.close(); server.close();
  });
  const mk = () => { const socket = connect(url, { transports: ['websocket'], forceNew: true }); sockets.push(socket); return socket; };

  const a = mk(), b = mk();
  a.emit('join', { key: KEY, name: 'Alice<b>', mode: 'auto', plot: { inv: [1, 2] } });
  const ja = await once(a, 'joined');
  assert.equal(ja.slot, 0);
  assert.equal(ja.players[0].name, 'Aliceb');
  const arrived = once(a, 'pj');
  b.emit('join', { key: KEY, name: 'Bob', mode: 'auto', plot: { inv: [0, 1] } });
  const jb = await once(b, 'joined');
  assert.equal(jb.code, ja.code);
  assert.equal(jb.slot, 1);
  assert.equal(jb.players.length, 2);
  assert.equal((await arrived).name, 'Bob');

  const position = once(b, 'p');
  a.emit('pos', [12.345, -3.2, 1.5, 2, 4.75, 8.5]);
  const [id, x, z, , movement, y, vy] = await position;
  assert.equal(id, a.id);
  assert.equal(x, 12.35);
  assert.equal(z, -3.2);
  assert.equal(movement, 2);
  assert.equal(y, 4.75);
  assert.equal(vy, 8.5);

  const update = once(b, 'pl');
  a.emit('plot', { name: 'Alice', plot: { st: [2, 0, -1, -2, -2, -2, -2, -2], inv: [1, 2], c: 3, e: 5000, r: 1, pet: 1, k: 2 } });
  const publicPlot = await update;
  assert.equal(publicPlot.slot, 0);
  assert.equal(publicPlot.plot.st[0], 2);
  assert.equal(publicPlot.plot.e, 5000);
  assert.equal(publicPlot.plot.inv[1], 2);

  const more = [];
  for (let i = 0; i < 10; i++) {
    const socket = mk();
    socket.emit('join', { key: KEY, name: 'J' + i, mode: 'auto' });
    more.push(await once(socket, 'joined'));
  }
  assert.ok(more.every((joined) => joined.code === ja.code));
  assert.equal(new Set([ja.slot, jb.slot, ...more.map((joined) => joined.slot)]).size, 12);
  const c = mk();
  c.emit('join', { key: KEY, name: 'Trop', mode: 'auto' });
  const jc = await once(c, 'joined');
  assert.notEqual(jc.code, ja.code);
  assert.equal(jc.slot, 0);
  const d = mk();
  d.emit('join', { key: KEY, name: 'Code', mode: 'code', code: ja.code });
  assert.match(await once(d, 'err'), /plein/);
  const f = mk();
  f.emit('join', { name: 'SansCode', mode: 'auto' });
  assert.match(await once(f, 'err'), /Code d’accès/);
});

test('code d’accès : 0000 autorise l’accès, un mauvais code est refusé', async (t) => {
  const runtime = await infectionReady;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/tycoon/access';
  t.after(() => {
    for (const room of rooms.values()) room.destroy();
    runtime.close(); io.close(); server.close();
  });
  const post = (body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const ok = await post({ code: '0000' });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).key, KEY);
  assert.equal((await post({ key: KEY })).status, 200);
  assert.equal((await post({ code: '1234' })).status, 403);
  assert.equal((await post({})).status, 403);
});

test('échange multijoueur : deux confirmations transfèrent uniquement les pets disponibles', async (t) => {
  const runtime = await infectionReady;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/tycoon';
  const sockets = [];
  t.after(() => {
    sockets.forEach((socket) => socket.close());
    for (const room of rooms.values()) room.destroy();
    runtime.close(); io.close(); server.close();
  });
  const mk = () => { const socket = connect(url, { transports: ['websocket'], forceNew: true }); sockets.push(socket); return socket; };
  const a = mk(), b = mk();
  a.emit('join', { key: KEY, name: 'Alice', mode: 'auto', plot: { st: [0], inv: [1, 3] } });
  const ja = await once(a, 'joined');
  b.emit('join', { key: KEY, name: 'Bob', mode: 'auto', plot: { inv: [0, 0, 0, 2] } });
  const jb = await once(b, 'joined');
  assert.equal(ja.code, jb.code);

  const incoming = once(b, 'tradeRequest');
  a.emit('tradeRequest', { target: b.id });
  const request = await incoming;
  assert.equal(request.from.name, 'Alice');
  const startedA = once(a, 'tradeStarted'), startedB = once(b, 'tradeStarted');
  b.emit('tradeRespond', { requestId: request.requestId, accept: true });
  const [tradeA, tradeB] = await Promise.all([startedA, startedB]);
  assert.equal(tradeA.tradeId, tradeB.tradeId);
  assert.equal(tradeA.partner.name, 'Bob');
  assert.equal(tradeB.partner.name, 'Alice');

  const offerUpdateA = once(a, 'tradeUpdated'), offerUpdateB = once(b, 'tradeUpdated');
  a.emit('tradeOffer', { tradeId: tradeA.tradeId, items: [{ id: 1, qty: 2 }] });
  const [offerA, offerB] = await Promise.all([offerUpdateA, offerUpdateB]);
  assert.deepEqual(offerA.mine, [{ id: 1, qty: 2 }]);
  assert.deepEqual(offerB.theirs, [{ id: 1, qty: 2 }]);

  const offerUpdateA2 = once(a, 'tradeUpdated'), offerUpdateB2 = once(b, 'tradeUpdated');
  b.emit('tradeOffer', { tradeId: tradeB.tradeId, items: [{ id: 3, qty: 1 }] });
  await Promise.all([offerUpdateA2, offerUpdateB2]);

  const doneA = once(a, 'tradeCompleted'), doneB = once(b, 'tradeCompleted');
  a.emit('tradeConfirm', { tradeId: tradeA.tradeId });
  b.emit('tradeConfirm', { tradeId: tradeB.tradeId });
  const [resultA, resultB] = await Promise.all([doneA, doneB]);
  assert.deepEqual(resultA.given, [{ id: 1, qty: 2 }]);
  assert.deepEqual(resultA.received, [{ id: 3, qty: 1 }]);
  assert.deepEqual(resultB.given, [{ id: 3, qty: 1 }]);
  assert.deepEqual(resultB.received, [{ id: 1, qty: 2 }]);
});

test('échange : le serveur refuse les offres sur des pets équipés ou non possédés', async (t) => {
  const runtime = await infectionReady;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/tycoon';
  const sockets = [];
  t.after(() => {
    sockets.forEach((socket) => socket.close());
    for (const room of rooms.values()) room.destroy();
    runtime.close(); io.close(); server.close();
  });
  const mk = () => { const socket = connect(url, { transports: ['websocket'], forceNew: true }); sockets.push(socket); return socket; };
  const a = mk(), b = mk(), outsider = mk();
  a.emit('join', { key: KEY, name: 'Alice', mode: 'auto', plot: { st: [0], inv: [1, 25] } });
  await once(a, 'joined');
  b.emit('join', { key: KEY, name: 'Bob', mode: 'auto', plot: { inv: [0, 1] } });
  await once(b, 'joined');
  outsider.emit('join', { key: KEY, name: 'Outside', mode: 'create', plot: { inv: [4] } });
  await once(outsider, 'joined');

  const outsideError = once(a, 'tradeError');
  a.emit('tradeRequest', { target: outsider.id });
  assert.match(await outsideError, /plus dans ton salon/);

  const incoming = once(b, 'tradeRequest');
  a.emit('tradeRequest', { target: b.id });
  const request = await incoming;
  const startedA = once(a, 'tradeStarted'), startedB = once(b, 'tradeStarted');
  b.emit('tradeRespond', { requestId: request.requestId, accept: true });
  const [tradeA, tradeB] = await Promise.all([startedA, startedB]);

  const equippedError = once(a, 'tradeError');
  a.emit('tradeOffer', { tradeId: tradeA.tradeId, items: [{ id: 0, qty: 1 }] });
  assert.match(await equippedError, /Offre invalide/);

  const missingError = once(a, 'tradeError');
  a.emit('tradeOffer', { tradeId: tradeA.tradeId, items: [{ id: 2, qty: 2 }] });
  assert.match(await missingError, /Offre invalide/);

  const tooManyError = once(a, 'tradeError');
  a.emit('tradeOffer', { tradeId: tradeA.tradeId, items: [{ id: 1, qty: 21 }] });
  assert.match(await tooManyError, /Offre invalide/);


  const cancelledA = once(a, 'tradeCancelled'), cancelledB = once(b, 'tradeCancelled');
  b.emit('tradeCancel', { tradeId: tradeB.tradeId });
  const [cancelA, cancelB] = await Promise.all([cancelledA, cancelledB]);
  assert.match(cancelA.message, /annulé/);
  assert.match(cancelB.message, /annulé/);
});


test('échange : un instantané client ne peut pas remplacer les pets verrouillés', async (t) => {
  const runtime = await infectionReady;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/tycoon';
  const sockets = [];
  t.after(() => {
    sockets.forEach((socket) => socket.close());
    for (const room of rooms.values()) room.destroy();
    runtime.close(); io.close(); server.close();
  });
  const mk = () => {
    const socket = connect(url, { transports: ['websocket'], forceNew: true });
    sockets.push(socket);
    return socket;
  };
  const a = mk(), b = mk();
  a.emit('join', { key: KEY, name: 'Alice', mode: 'auto', plot: { st: [0], inv: [1, 2] } });
  const ja = await once(a, 'joined');
  b.emit('join', { key: KEY, name: 'Bob', mode: 'auto', plot: { inv: [0, 0, 0, 1] } });
  const jb = await once(b, 'joined');
  assert.equal(ja.code, jb.code);

  const incoming = once(b, 'tradeRequest');
  a.emit('tradeRequest', { target: b.id });
  const request = await incoming;
  const startedA = once(a, 'tradeStarted'), startedB = once(b, 'tradeStarted');
  b.emit('tradeRespond', { requestId: request.requestId, accept: true });
  const [tradeA, tradeB] = await Promise.all([startedA, startedB]);

  const plotUpdate = once(b, 'pl');
  a.emit('plot', { name: 'Alice', plot: { st: [], inv: [0, 0, 999, 999] } });
  const publicPlot = await plotUpdate;
  assert.equal(publicPlot.plot.inv[1], 2);
  assert.equal(publicPlot.plot.st[0], 0);

  const updateA = once(a, 'tradeUpdated'), updateB = once(b, 'tradeUpdated');
  a.emit('tradeOffer', {
    tradeId: tradeA.tradeId,
    items: [{ id: 1, qty: 2 }],
    plot: { st: [], inv: [0, 0, 999, 999] },
  });
  const [offerA, offerB] = await Promise.all([updateA, updateB]);
  assert.deepEqual(offerA.mine, [{ id: 1, qty: 2 }]);
  assert.deepEqual(offerB.theirs, [{ id: 1, qty: 2 }]);
  assert.equal(tradeB.tradeId, tradeA.tradeId);
});
