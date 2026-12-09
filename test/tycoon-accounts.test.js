'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { createAccounts, cleanSave } = require('../lib/tycoon-accounts');

function fixtureSave() {
  return {
    v: 2, name: 'Testeur', cash: 400, runEarned: 200, lifetime: 1000, rebirths: 1,
    slots: 2, stations: [0, -1, -2, -2, -2, -2, -2, -2],
    inv: [1, ...Array(27).fill(0)], up: {}, register: 20,
    look: 0, stats: { produced: 4, pets: 2, opened: 3, golden: 1 },
    parkourWins: 2, parkourBestMs: 45678, parkourCheckpoint: 3, seasonPoints: 900,
  };
}

test('cleanSave bounds player values and keeps a coherent collection', () => {
  const clean = cleanSave({
    ...fixtureSave(),
    cash: 1e99,
    slots: 8,
    stations: [27, 27, 0, 0, 0, 0, 0, 0],
    inv: [1, ...Array(26).fill(0), 0],
    parkourCheckpoint: 99,
  });
  assert.equal(clean.cash, 1e18);
  assert.equal(clean.parkourCheckpoint, 11);
  assert.equal(clean.stations[0], -1);
  assert.equal(clean.stations[1], -1);
  assert.equal(clean.stations.length, 8);
  assert.equal(clean.inv.length, 28);
});

test('account, session and cloud save survive a service restart', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flocko-accounts-'));
  const file = path.join(dir, 'accounts.json');
  const start = async (service) => {
    const app = express();
    app.use('/account', service.createRouter(express));
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    return 'http://127.0.0.1:' + server.address().port;
  };

  let base = await start(createAccounts({ file }));
  const registered = await fetch(base + '/account/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'FlockoTest', password: 'motdepasse-solide' }),
  });
  assert.equal(registered.status, 201);
  const cookie = (registered.headers.get('set-cookie') || '').split(';')[0];
  assert.match(cookie, /^flocko_account=/);

  const saved = await fetch(base + '/account/save', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ save: fixtureSave() }),
  });
  assert.equal(saved.status, 200);

  base = await start(createAccounts({ file }));
  const me = await fetch(base + '/account/me', { headers: { cookie } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.username, 'FlockoTest');

  const loaded = await fetch(base + '/account/save', { headers: { cookie } });
  assert.equal(loaded.status, 200);
  const payload = await loaded.json();
  assert.equal(payload.save.cash, 400);
  assert.equal(payload.save.parkourWins, 2);
  assert.equal(payload.save.parkourBestMs, 45678);
});
