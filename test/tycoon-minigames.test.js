'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { Server } = require('socket.io');

// Accélère uniquement cette suite : en production les manches restent à 4 minutes.
process.env.FLOCKO_MINI_FIRST_DELAY_MS = '100';
process.env.FLOCKO_MINI_START_DELAY_MS = '100';
process.env.FLOCKO_MINI_DURATION_MS = '20000';
process.env.FLOCKO_MINI_MIN_WIN_MS = '100'; // keep integration tests fast; production default is 30 seconds
process.env.FLOCKO_MINI_INTERVAL_MS = '60000';

const { io: connectClient } = require('socket.io-client');
const { attachTycoon } = require('../lib/tycoon-lobby');
const { KEY } = require('../lib/tycoon-access');

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
function waitEvent(socket, event, timeoutMs = 9000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error('Timeout waiting for Socket.IO event: ' + event));
    }, timeoutMs);
    const handler = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, handler);
  });
}

test('two players join a room and only the first valid Sky Run finisher wins', async (t) => {
  const server = createServer();
  const io = new Server(server, { transports: ['websocket'] });
  const tycoon = attachTycoon(io);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const url = 'http://127.0.0.1:' + address.port + '/tycoon';

  const a = connectClient(url, { transports: ['websocket'], reconnection: false, timeout: 4000 });
  const b = connectClient(url, { transports: ['websocket'], reconnection: false, timeout: 4000 });
  t.after(async () => {
    a.disconnect(); b.disconnect();
    tycoon.close();
    await new Promise(resolve => io.close(resolve));
  });

  await Promise.all([waitEvent(a, 'connect'), waitEvent(b, 'connect')]);
  const joinedA = waitEvent(a, 'joined');
  a.emit('join', { key: KEY, mode: 'create', name: 'Premier', plot: {} });
  const roomA = await joinedA;

  const startedA = waitEvent(a, 'miniGameStarted');
  const startedB = waitEvent(b, 'miniGameStarted');
  const joinedB = waitEvent(b, 'joined');
  b.emit('join', { key: KEY, mode: 'code', code: roomA.code, name: 'Deuxieme', plot: {} });
  const roomB = await joinedB;
  assert.equal(roomB.code, roomA.code);

  const gameA = await startedA;
  const gameB = await startedB;
  assert.equal(gameA.id, gameB.id);
  assert.equal(gameA.mode, 'sky-run');

  const miniJoinedA = waitEvent(a, 'miniGameJoined');
  const miniJoinedB = waitEvent(b, 'miniGameJoined');
  a.emit('miniGameJoin', { id: gameA.id });
  b.emit('miniGameJoin', { id: gameA.id });
  await Promise.all([miniJoinedA, miniJoinedB]);

  await delay(Math.max(0, gameA.startsAt - Date.now() + 50));
  const winnerA = waitEvent(a, 'miniGameWinner');
  const winnerB = waitEvent(b, 'miniGameWinner');

  const platforms = [
    null,
    [-34, -10], [-27, -14], [-20, -10], [-13, -14], [-6, -10],
    [1, -14], [8, -10], [15, -14], [22, -10], [29, -14], [36, -10],
  ];
  for (let step = 1; step <= 11; step++) {
    const [x, z] = platforms[step];
    a.emit('pos', [x, z, 0, 1]);
    await delay(55);
    a.emit('miniGameAction', { id: gameA.id, kind: 'step', step });
    await delay(180);
  }

  const [prizeA, prizeB] = await Promise.all([winnerA, winnerB]);
  assert.equal(prizeA.playerId, roomA.id);
  assert.equal(prizeB.playerId, roomA.id);
  assert.equal(prizeA.rewardCash, 25000);
});
