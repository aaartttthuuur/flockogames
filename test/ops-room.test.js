'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OpsRoom } = require('../lib/ops-room');

async function setup(mode) {
  const rules = await import('../public/nouveau/rules.js');
  const map = await import('../public/nouveau/map.js');
  const { World } = await import('../public/nouveau/physics.js');
  const m = map.buildMap(mode);
  let t = 1_000_000;
  const events = [];
  const room = new OpsRoom('ABCDE', mode, true, {
    rules, world: new World(m.boxes), spawns: m.spawns, zones: map.ZONES,
    now: () => t, rand: () => 0.5, send: (to, ev, data) => events.push({ to, ev, data }),
  });
  const clock = { advance(ms) { t += ms; }, get t() { return t; } };
  const ev = (name, to) => events.filter((e) => e.ev === name && (!to || e.to === to));
  return { room, rules, clock, events, ev };
}

const place = (room, sid, x, y, z) => room.state(sid, { x, y, z, yaw: 0, pitch: 0, f: 0 });

test('ops conquête : équipes équilibrées et apparition dans sa base', async () => {
  const { room } = await setup('conquest');
  const a = room.join('a', 'Ana').player, b = room.join('b', 'Ben').player, c = room.join('c', 'Cid').player;
  room.tick(0.05);
  assert.deepEqual([a.team, b.team, c.team], [0, 1, 0]);
  assert.ok(a.x < -40 && b.x > 40, 'chaque équipe apparaît de son côté');
});

test('ops conquête : un tir valide blesse, un tir à travers un mur est refusé', async () => {
  const { room, clock, ev } = await setup('conquest');
  room.join('a', 'Ana'); room.join('b', 'Ben'); room.tick(0.05);
  const B = room.players.get('b');
  // dégagé : sur la place, de part et d'autre de la fontaine (au-dessus du rebord)
  place(room, 'a', -9, 0, -1); place(room, 'b', -9, 0, -3);
  room.fire('a', { w: 'm4', o: [-9, 1.6, -1], d: [0, 0, -1], e: 2, hits: [{ id: B.id, part: 'body', p: [-9, 1.2, -2.7] }] });
  assert.equal(B.hp, 74);
  // mur : A dans la maison B1, B dans la rue en face, rayon à travers le mur sud de B1 (fenêtre fermée à cet endroit)
  clock.advance(1000);
  place(room, 'a', -50, 0, -35); place(room, 'b', -50, 0, -26);
  room.fire('a', { w: 'm4', o: [-50, 0.5, -35], d: [0, 0, 1], e: 9, hits: [{ id: B.id, part: 'body', p: [-50, 0.5, -26.3] }] });
  assert.equal(B.hp, 74, 'pas de dégâts à travers le mur');
  assert.equal(ev('hurt', 'b').length, 1);
});

test('ops conquête : cadence de tir limitée et tête plus forte', async () => {
  const { room, clock } = await setup('conquest');
  room.join('a', 'Ana'); room.join('b', 'Ben'); room.tick(0.05);
  const B = room.players.get('b');
  place(room, 'a', -9, 0, -1); place(room, 'b', -9, 0, -3);
  const shot = (part) => room.fire('a', { w: 'm4', o: [-9, 1.6, -1], d: [0, 0, -1], e: 2, hits: [{ id: B.id, part, p: [-9, part === 'head' ? 1.65 : 1.2, -2.7] }] });
  shot('head');
  assert.equal(B.hp, 100 - 47);
  shot('head');                // trop tôt : ignoré
  assert.equal(B.hp, 100 - 47);
  clock.advance(100);
  shot('head');
  assert.equal(B.hp, 100 - 94);
  clock.advance(100);
  shot('body');                // mort
  assert.equal(B.alive, false);
  assert.equal(room.players.get('a').kills, 1);
  assert.equal(room.teamScore[0], 4);
  clock.advance(4100);
  room.tick(0.05);
  assert.equal(B.alive, true);
  assert.equal(B.hp, 100);
});

test('ops conquête : la zone rapporte des points seulement sans adversaire dedans, puis se déplace', async () => {
  const { room, clock, ev } = await setup('conquest');
  room.join('a', 'Ana'); room.join('b', 'Ben'); room.tick(0.05);
  place(room, 'a', 1, 0, 4.5);
  place(room, 'b', 50, 0, 0);
  for (let i = 0; i < 25; i++) { clock.advance(100); room.tick(0.1); }
  assert.equal(room.teamScore[0], 2);
  place(room, 'b', -1, 0, -4.5);
  for (let i = 0; i < 20; i++) { clock.advance(100); room.tick(0.1); }
  assert.equal(room.teamScore[0], 2, 'zone disputée : pas de points');
  assert.equal(room.zoneState, 'contested');
  clock.advance(60_000); room.tick(0.1);
  assert.equal(ev('zone').length, 1);
  assert.notEqual(room.zi, 0);
});

test('ops conquête : victoire au score puis nouvelle partie', async () => {
  const { room, clock, ev } = await setup('conquest');
  room.join('a', 'Ana'); room.tick(0.05);
  room.teamScore[0] = 249;
  place(room, 'a', 0.5, 0, 4.5);
  for (let i = 0; i < 12; i++) { clock.advance(100); room.tick(0.1); }
  assert.equal(room.phase, 'ended');
  assert.equal(ev('end')[0].data.winner, 0);
  clock.advance(10_100); room.tick(0.05);
  assert.equal(room.phase, 'playing');
  assert.deepEqual(room.teamScore, [0, 0]);
});

test('ops baston : les coups étourdissent, finissent en KO, et l\'éjection rapporte 2', async () => {
  const { room, clock, ev } = await setup('brawl');
  room.join('a', 'Ana'); room.join('b', 'Ben'); room.tick(0.05);
  const A = room.players.get('a'), B = room.players.get('b');
  place(room, 'a', 0, 0, 6); place(room, 'b', 0, 0, 7.5);
  let hits = 0;
  while (!ev('knock', 'b').some((e) => e.data.ko) && hits < 10) {
    room.punch('a', { id: B.id }); hits++; clock.advance(500);
  }
  assert.ok(hits >= 3 && hits <= 6, `KO en ${hits} coups`);
  assert.equal(A.kos, 1);
  assert.equal(A.score, 1);
  const k = ev('knock', 'b')[0].data;
  assert.ok(k.v[2] > 0 && k.v[1] > 0, 'repoussé dans la direction du coup et soulevé');
  // il tombe de l'île juste après : éjection créditée
  room.fell('b');
  assert.equal(A.ejections, 1);
  assert.equal(A.score, 3);
  assert.equal(A.tier, 1, 'gants rares débloqués à 3');
  assert.equal(B.alive, false);
  // chute sans coup récent : personne n'est crédité
  clock.advance(3000); room.tick(0.05);
  clock.advance(9000);
  room.fell('b');
  assert.equal(A.score, 3);
});

test('ops baston : coup trop loin ou trop rapide refusé', async () => {
  const { room, clock, ev } = await setup('brawl');
  room.join('a', 'Ana'); room.join('b', 'Ben'); room.tick(0.05);
  const B = room.players.get('b');
  place(room, 'a', 0, 0, 6); place(room, 'b', 0, 0, 12);
  room.punch('a', { id: B.id });
  assert.equal(ev('knock').length, 0);
  place(room, 'b', 0, 0, 7);
  clock.advance(500);
  room.punch('a', { id: B.id });
  room.punch('a', { id: B.id });
  assert.equal(ev('knock').length, 1);
});
