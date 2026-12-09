'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { server, io, rooms, infectionReady } = require('../server');

test('Toilettes Flocko : page, jeu et modèle 3D sont servis', async (t) => {
  const runtime = await infectionReady;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  t.after(() => {
    for (const room of rooms.values()) room.destroy();
    runtime.close();
    io.close();
    server.close();
  });

  const page = await fetch(`${url}/toilettes/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Toilettes Flocko/);

  const game = await fetch(`${url}/toilettes/game.js`);
  assert.equal(game.status, 200);

  const glb = await fetch(`${url}/toilettes/models/perso.glb`);
  assert.equal(glb.status, 200);
  const head = Buffer.from(await glb.arrayBuffer()).subarray(0, 4).toString('ascii');
  assert.equal(head, 'glTF');

  // les dépendances three.js utilisées par le jeu restent exposées
  assert.equal((await fetch(`${url}/infection/vendor/three.module.js`)).status, 200);
  assert.equal((await fetch(`${url}/infection/jsm/loaders/GLTFLoader.js`)).status, 200);

  const home = await (await fetch(`${url}/`)).text();
  assert.match(home, /href="\/toilettes\/"/);
});
