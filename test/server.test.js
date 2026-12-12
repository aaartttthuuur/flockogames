'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { io: connect } = require('socket.io-client');
const { server, io, rooms, infectionReady } = require('../server');

const once = (socket, event) => new Promise((resolve) => socket.once(event, resolve));
const waitFor = (socket, pred, ms = 3000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    const onState = (s) => {
      if (pred(s)) {
        clearTimeout(timer);
        socket.off('state', onState);
        resolve(s);
      }
    };
    socket.on('state', onState);
  });

test('parcours complet à deux joueurs via Socket.IO', async (t) => {
  const runtime = await infectionReady;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const a = connect(url, { transports: ['websocket'] });
  const b = connect(url, { transports: ['websocket'] });
  t.after(() => {
    a.close();
    b.close();
    for (const room of rooms.values()) room.destroy();
    runtime.close();
    io.close();
  });
  await Promise.all([once(a, 'connect'), once(b, 'connect')]);

  // santé HTTP + en-têtes de sécurité
  const health = await fetch(`${url}/health`);
  assert.equal((await health.json()).ok, true);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(health.headers.get('content-security-policy').includes("default-src 'self'"));

  a.emit('create', { name: '<b>Ana</b>' });
  const joinedA = await once(a, 'joined');
  assert.match(joinedA.code, /^[A-F0-9]{6}$/);

  b.emit('join', { name: 'Ben', code: joinedA.code.toLowerCase() });
  const joinedB = await once(b, 'joined');
  assert.notEqual(joinedB.id, joinedA.id);

  // un code invalide est refusé
  const c = connect(url, { transports: ['websocket'] });
  await once(c, 'connect');
  c.emit('join', { name: 'X', code: 'ZZZZZZ' });
  assert.equal(await once(c, 'errorMsg'), 'Salon introuvable.');
  c.close();

  // seul l'hôte peut démarrer
  b.emit('start');
  assert.equal(await once(b, 'errorMsg'), 'Seul l’hôte peut lancer la manche.');

  const playing = waitFor(a, (s) => s.phase === 'playing' || s.phase === 'finished');
  a.emit('start');
  const s = await playing;
  const names = s.players.map((p) => p.name);
  assert.ok(!names.join('').includes('<'), 'le pseudo est nettoyé');
  if (s.phase === 'playing') assert.equal(s.dealer[1], null);

  // chacun reste quand c'est son tour
  const finished = waitFor(a, (st) => st.phase === 'finished');
  const play = (socket, id) =>
    socket.on('state', (st) => {
      if (st.turn === id) socket.emit('stand');
    });
  play(a, joinedA.id);
  play(b, joinedB.id);
  if (s.turn === joinedA.id) a.emit('stand');
  if (s.turn === joinedB.id) b.emit('stand');
  const end = s.phase === 'finished' ? s : await finished;
  assert.ok(end.dealer.every((card) => card && card.r));
  assert.ok(end.players.every((p) => p.result));

  // reprise de session avec le jeton
  a.close();
  const a2 = connect(url, { transports: ['websocket'] });
  t.after(() => a2.close());
  await once(a2, 'connect');
  a2.emit('resume', { code: joinedA.code, token: joinedA.token });
  const back = await once(a2, 'joined');
  assert.equal(back.id, joinedA.id);
});
