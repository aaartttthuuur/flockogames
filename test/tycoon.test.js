'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { server, io, rooms, infectionReady } = require('../server');

test('Toilettes Tycoon : pages, scripts et classement sont servis', async (t) => {
  const runtime = await infectionReady;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  t.after(() => {
    for (const room of rooms.values()) room.destroy();
    runtime.close();
    io.close();
    server.close();
  });

  const page = await fetch(`${url}/tycoon/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Toilettes Tycoon/);
  for (const f of ['main.js', 'data.js', 'chars.js', 'net.js', 'style.css', 'models/collage.jpg']) {
    assert.equal((await fetch(`${url}/tycoon/${f}`)).status, 200, f);
  }
  assert.equal((await fetch(`${url}/toilettes/models/perso.glb`)).status, 200);

  const board = await (await fetch(`${url}/api/tycoon/leaderboard`)).json();
  assert.ok(Array.isArray(board.list));

  const home = await (await fetch(`${url}/`)).text();
  assert.match(home, /href="\/tycoon\/"/);
});
