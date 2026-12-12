'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { server, io, rooms, infectionReady } = require('../server');

test('Flocko Factory : pages, scripts, usine et classement sont servis', async (t) => {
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
  assert.match(await page.text(), /Flocko Factory/);
  for (const f of ['main.js', 'data.js', 'chars.js', 'net.js', 'kit.js', 'plot.js', 'hub.js', 'arcade.js', 'arcade-ui.js', 'style.css', 'models/collage.jpg']) {
    assert.equal((await fetch(`${url}/tycoon/${f}`)).status, 200, f);
  }
  assert.equal((await fetch(`${url}/tycoon/models/perso.glb`)).status, 200);
  assert.equal((await fetch(`${url}/infection/models/soldier.glb`)).status, 200);

  // l'ancien jeu solo est fusionné : /toilettes/ redirige vers le tycoon
  const old = await fetch(`${url}/toilettes/`, { redirect: 'manual' });
  assert.equal(old.status, 301);
  assert.equal(old.headers.get('location'), '/tycoon/');

  const board = await (await fetch(`${url}/api/tycoon/leaderboard`)).json();
  assert.ok(Array.isArray(board.list));

  const home = await (await fetch(`${url}/`)).text();
  assert.match(home, /href="\/tycoon\/"/);
});
