'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const { createBoard, createRouter, cleanName } = require('../lib/tycoon-board');

const tok = (c) => c.repeat(32);

test('pseudo : nettoyage et limites', () => {
  assert.equal(cleanName('  <b>Ana</b>  '), 'bAna/b');
  assert.equal(cleanName('x'), '');
  assert.equal(cleanName('A'.repeat(40)).length, 16);
  assert.equal(cleanName(null), '');
});

test('classement : tri, meilleur score conservé, anti-spam', () => {
  let t = 1000;
  const b = createBoard({ now: () => t });
  assert.equal(b.submit({ token: tok('a'), name: 'Ana', earned: 500, rebirths: 0, units: 3 }, 'ip1').status, 200);
  t += 5000;
  assert.equal(b.submit({ token: tok('b'), name: 'Bob', earned: 900, rebirths: 1, units: 8 }, 'ip2').status, 200);
  t += 100;
  assert.equal(b.submit({ token: tok('b'), name: 'Bob', earned: 950, rebirths: 1, units: 8 }, 'ip2').status, 429);
  t += 5000;
  // un score plus bas ne remplace pas le meilleur
  b.submit({ token: tok('b'), name: 'Bobby', earned: 10, rebirths: 0, units: 0 }, 'ip2');
  const top = b.top(10, tok('a'));
  assert.deepEqual(top.list.map((p) => [p.rank, p.name, p.earned]), [[1, 'Bobby', 900], [2, 'Ana', 500]]);
  assert.equal(top.me.rank, 2);
  assert.equal(top.list[0].me, false);
  assert.equal(b.submit({ token: 'nope', name: 'Zed', earned: 1, rebirths: 0, units: 0 }, 'ip3').status, 400);
  assert.equal(b.submit({ token: tok('c'), name: 'Zed', earned: -5, rebirths: 0, units: 0 }, 'ip3').status, 400);
  assert.equal(b.submit({ token: tok('c'), name: 'Zed', earned: 'x', rebirths: 0, units: 0 }, 'ip3').status, 400);
});

test('API HTTP : envoi, lecture, suppression admin', async (t) => {
  const board = createBoard();
  const app = express();
  app.use('/api/tycoon', createRouter(express, board, { adminKey: 'secret' }));
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/api/tycoon`;
  const post = (body) => fetch(`${url}/score`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const r = await post({ token: tok('d'), name: 'Dina', earned: 1234, rebirths: 2, units: 5 });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.me.rank, 1);
  const lb = await (await fetch(`${url}/leaderboard`)).json();
  assert.equal(lb.list[0].name, 'Dina');
  assert.equal(lb.list[0].me, false);
  assert.equal((await post('pas du json')).status, 400);
  assert.equal((await fetch(`${url}/player/${lb.list[0].id}`, { method: 'DELETE' })).status, 403);
  const del = await fetch(`${url}/player/${lb.list[0].id}`, { method: 'DELETE', headers: { 'x-admin-key': 'secret' } });
  assert.equal((await del.json()).removed, true);
  assert.equal((await (await fetch(`${url}/leaderboard`)).json()).total, 0);
});
