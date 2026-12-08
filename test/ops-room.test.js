'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OpsRoom } = require('../lib/ops-room');

async function setup(mode = 'conquest', settings) {
  const rules = await import('../public/nouveau/rules.js');
  const map = await import('../public/nouveau/map.js');
  const { World } = await import('../public/nouveau/physics.js');
  const m = map.buildMap(mode);
  let t = 1_000_000;
  const events = [];
  const room = new OpsRoom('ABCDE', mode, true, {
    rules, world: new World(m.boxes), spawns: m.spawns, zones: map.ZONES,
    now: () => t, rand: () => 0.5, send: (to, ev, data) => events.push({ to, ev, data }),
  }, settings);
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
  room.teamScore[0] = room.scoreToWin - 1;
  place(room, 'a', 0.5, 0, 4.5);
  for (let i = 0; i < 12; i++) { clock.advance(100); room.tick(0.1); }
  assert.equal(room.phase, 'ended');
  assert.equal(ev('end')[0].data.winner, 0);
  clock.advance(15_100); room.tick(0.05);
  assert.equal(room.phase, 'playing');
  assert.deepEqual(room.teamScore, [0, 0]);
});

// ---------- Paramètres de partie : durée, joueurs max, score, classement, remise à zéro, relance ----------
for (const [minutes, objective] of [[3, 95], [5, 155], [10, 310], [15, 470]]) {
  test(`ops conquête : manche de ${minutes} minutes (chrono, fin à l'heure, objectif ${objective})`, async () => {
    const { room, clock, ev } = await setup('conquest', { duration: minutes * 60 });
    room.join('a', 'Ana'); room.tick(0.05);
    assert.equal(room.hud().left, minutes * 60, 'le chronomètre part de la durée choisie');
    assert.equal(room.scoreToWin, objective);
    place(room, 'a', 50, 0, 0);
    clock.advance((minutes * 60 - 10) * 1000); room.tick(0.05);
    assert.equal(room.phase, 'playing');
    assert.equal(room.hud().left, 10);
    clock.advance(10_100); room.tick(0.05);
    assert.equal(room.phase, 'ended', 'la manche se termine exactement à la durée choisie');
    assert.equal(ev('end').length, 1);
  });
}

test('ops conquête : durée et joueurs max invalides remplacés par des valeurs sûres', async () => {
  const { room } = await setup('conquest', { duration: 7, maxPlayers: 500, bots: true });
  assert.equal(room.duration, 300);
  assert.equal(room.maxPlayers, 12);
  assert.equal(room.settings.bots, false, 'pas de bots en Conquête');
});

test('ops conquête : nombre de joueurs max respecté', async () => {
  const { room } = await setup('conquest', { maxPlayers: 3 });
  for (const n of ['a', 'b', 'c']) assert.ok(room.join(n, n).ok);
  const r = room.join('d', 'D');
  assert.equal(r.ok, false);
  assert.equal(room.full, true);
  room.leave('c');
  assert.ok(room.join('d', 'D').ok, 'une place libérée peut être reprise');
});

test('ops conquête : score, éliminations, classement final trié', async () => {
  const { room, clock, ev } = await setup('conquest');
  room.join('a', 'Ana'); room.join('b', 'Ben'); room.join('c', 'Cid'); room.tick(0.05);
  const A = room.players.get('a'), B = room.players.get('b'), C = room.players.get('c');
  place(room, 'a', -9, 0, -1); place(room, 'b', -9, 0, -3); place(room, 'c', 40, 0, 40);
  const kill = (shooter, target) => { for (let i = 0; i < 6 && target.alive; i++) { clock.advance(200); room.fire(shooter.sid, { w: 'm4', o: [shooter.x, 1.6, shooter.z], d: [0, 0, -1], e: 2, hits: [{ id: target.id, part: 'head', p: [target.x, 1.65, target.z + 0.3] }] }); } };
  kill(A, B);
  assert.equal(A.kills, 1); assert.equal(A.score, 4); assert.equal(B.deaths, 1);
  const hud = room.hud();
  assert.deepEqual(hud.board.find((b) => b[0] === A.id), [A.id, 4, 1, 0], 'le tableau envoyé aux clients porte points, éliminations et morts');
  clock.advance(1000 * 400); room.tick(0.05);
  assert.equal(room.phase, 'ended');
  const res = ev('end')[0].data;
  assert.equal(res.players[0].name, 'Ana', 'le meilleur score est premier');
  assert.deepEqual(res.players.map((p) => p.score), [...res.players.map((p) => p.score)].sort((x, y) => y - x));
  assert.equal(res.players.length, 3);
  assert.equal(res.next, 15);
  assert.ok(C);
});

test('ops conquête : remise à zéro automatique entre les manches (scores, éliminations, chrono, vie)', async () => {
  const { room, clock, ev } = await setup('conquest', { duration: 180 });
  room.join('a', 'Ana'); room.join('b', 'Ben'); room.tick(0.05);
  const A = room.players.get('a'), B = room.players.get('b');
  place(room, 'a', -9, 0, -1); place(room, 'b', -9, 0, -3);
  for (let i = 0; i < 5 && B.alive; i++) { clock.advance(200); room.fire('a', { w: 'm4', o: [-9, 1.6, -1], d: [0, 0, -1], e: 2, hits: [{ id: B.id, part: 'head', p: [-9, 1.65, -2.7] }] }); }
  assert.ok(A.kills === 1 && room.teamScore[0] === 4);
  clock.advance(181_000); room.tick(0.05);
  assert.equal(room.phase, 'ended');
  clock.advance(15_100); room.tick(0.05);
  assert.equal(room.phase, 'playing');
  assert.equal(room.round, 2);
  assert.deepEqual(room.teamScore, [0, 0]);
  assert.deepEqual([A.score, A.kills, A.deaths, B.score, B.kills, B.deaths], [0, 0, 0, 0, 0, 0]);
  assert.ok(A.alive && B.alive && B.hp === 100);
  assert.equal(room.hud().left, 180, 'le chronomètre repart de la durée choisie');
  assert.equal(ev('start').length, 1);
});

test('ops conquête : seul l\'hôte relance la partie, en cours de manche comme à l\'écran de fin', async () => {
  const { room, clock, ev } = await setup('conquest');
  room.join('a', 'Ana'); room.join('b', 'Ben'); room.tick(0.05);
  room.teamScore[0] = 12; room.players.get('a').score = 12;
  assert.equal(room.hud().host, room.players.get('a').id, 'le créateur est l\'hôte');
  assert.equal(room.restart('b'), false, 'un autre joueur ne peut pas relancer');
  assert.equal(room.teamScore[0], 12);
  clock.advance(60_000);
  assert.equal(room.restart('a'), true);
  assert.deepEqual(room.teamScore, [0, 0]);
  assert.equal(room.players.get('a').score, 0);
  assert.equal(room.hud().left, 300, 'chrono remis à la durée complète');
  assert.equal(ev('start').length, 1);
  clock.advance(301_000); room.tick(0.05);
  assert.equal(room.phase, 'ended');
  assert.equal(room.restart('a'), true, 'relance depuis l\'écran de fin sans attendre le décompte');
  assert.equal(room.phase, 'playing');
  room.leave('a');
  assert.equal(room.hud().host, room.players.get('b').id, 'l\'hôte part : le joueur suivant devient hôte');
});
