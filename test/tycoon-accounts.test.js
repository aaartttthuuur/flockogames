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
  assert.equal(clean.stations.length, 16);
  assert.equal(clean.inv.length, 36);
});

test('legacy mini-game tax data is not reinterpreted as factory profit tax', () => {
  const legacy = cleanSave({ ...fixtureSave(), taxRate: 28, taxGames: 2, taxPaid: 900 });
  assert.equal(legacy.taxRate, 0);
  assert.equal(legacy.taxGames, 0);
  assert.equal(legacy.taxPaid, 0);
  const current = cleanSave({ ...fixtureSave(), taxSystemVersion: 1, taxRate: 18, taxGames: 3, taxPaid: 1250, taxCarry: 0.75,
    sideQuest: { id: 'm1', npcId: 'courier', npcName: 'Milo', title: 'Cadence', description: 'Fabrique des colis', type: 'produce', target: 30, p: 12, reward: 18000 } });
  assert.equal(current.taxRate, 18);
  assert.equal(current.taxGames, 0);
  assert.equal(current.taxPaid, 1250);
  assert.equal(current.taxCarry, 0.75);
  assert.equal(current.sideQuest.p, 12);
});

test('season reset clears every cloud progression once but preserves accounts and sessions', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flocko-reset-'));
  const file = path.join(dir, 'accounts.json');
  const sessionKey = 'a'.repeat(64);
  fs.writeFileSync(file, JSON.stringify({
    progressionResetVersion: 'factory-season-2026-12-09',
    users: { user1: { id: 'user1', username: 'FlockoTest', passwordHash: 'KEEP_HASH', save: fixtureSave(), updatedAt: 123 } },
    sessions: { [sessionKey]: { userId: 'user1', expiresAt: Date.now() + 60000 } },
  }));
  createAccounts({ file });
  const reset = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(reset.users.user1.save, null);
  assert.equal(reset.users.user1.username, 'FlockoTest');
  assert.equal(reset.users.user1.passwordHash, 'KEEP_HASH');
  assert.equal(reset.sessions[sessionKey].userId, 'user1');
  assert.equal(reset.progressionResetVersion, 'factory-world-reset-2026-12-09-urssaf');
  reset.users.user1.save = fixtureSave();
  fs.writeFileSync(file, JSON.stringify(reset));
  createAccounts({ file });
  const stable = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(stable.users.user1.save.cash, 400);
  fs.rmSync(dir, { recursive: true, force: true });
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
