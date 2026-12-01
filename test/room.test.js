'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Room } = require('../lib/room');

const c = (r, s = '♠') => ({ r, s });

// Sabot rigide : `draw()` fait pop(), donc on liste les cartes à l'envers.
// Ordre de distribution : croupier x2, puis chaque joueur x2, puis les tirages.
function rig(...cardsInDrawOrder) {
  return () => cardsInDrawOrder.slice().reverse().map((r) => c(r));
}

function makeRoom(deck, opts = {}) {
  const room = new Room('ABC123', { newDeck: rig(...deck), turnMs: 60_000, graceMs: 60_000, ...opts });
  return room;
}

function seat(room, name) {
  const res = room.addPlayer(name, 'sock-' + name);
  assert.ok(res.ok);
  return res.player;
}

test('seul l\'hôte lance la manche, le premier joueur est hôte', () => {
  const room = makeRoom(['10', '7', '10', '8', '9', '9']);
  const a = seat(room, 'Ana');
  const b = seat(room, 'Ben');
  assert.equal(room.hostId, a.id);
  assert.equal(room.start(b).ok, false);
  assert.equal(room.start(a).ok, true);
  room.destroy();
});

test('la carte cachée du croupier n\'est jamais envoyée pendant la manche', () => {
  const room = makeRoom(['10', '7', '10', '8', '9', '9']);
  const a = seat(room, 'Ana');
  room.start(a);
  const state = room.publicState();
  assert.equal(state.phase, 'playing');
  assert.equal(state.dealer[1], null);
  assert.equal(state.dealerTotal, null);
  assert.ok(!JSON.stringify(state).includes('"r":"7"'));
  room.destroy();
});

test('un joueur gagne contre le croupier et récupère sa mise', () => {
  // croupier 10+7=17 ; Ana 10+9=19
  const room = makeRoom(['10', '7', '10', '9']);
  const a = seat(room, 'Ana');
  room.setBet(a, 100);
  room.start(a);
  assert.equal(room.stand(a).ok, true);
  assert.equal(room.phase, 'finished');
  assert.equal(a.result, 'win');
  assert.equal(a.chips, 1100);
  room.destroy();
});

test('blackjack naturel payé 3:2', () => {
  const room = makeRoom(['10', '7', 'A', 'K']);
  const a = seat(room, 'Ana');
  room.setBet(a, 100);
  room.start(a);
  assert.equal(room.phase, 'finished');
  assert.equal(a.result, 'blackjack');
  assert.equal(a.chips, 1150);
  room.destroy();
});

test('blackjack du croupier : manche terminée immédiatement', () => {
  const room = makeRoom(['A', 'K', '10', '9']);
  const a = seat(room, 'Ana');
  room.setBet(a, 100);
  room.start(a);
  assert.equal(room.phase, 'finished');
  assert.equal(a.result, 'lose');
  assert.equal(a.chips, 900);
  assert.equal(room.publicState().dealer[1].r, 'K');
  room.destroy();
});

test('le tour passe de joueur en joueur et on ne joue pas hors tour', () => {
  // croupier 10+6 ; Ana 5+6 ; Ben 10+8 ; tirages : Ana 10 (=21), croupier tire 5 (=21)
  const room = makeRoom(['10', '6', '5', '6', '10', '8', '10', '5']);
  const a = seat(room, 'Ana');
  const b = seat(room, 'Ben');
  room.start(a);
  assert.equal(room.hit(b).ok, false);
  assert.equal(room.hit(a).ok, true); // 21 -> passe automatiquement la main
  assert.equal(room.players[room.turn], b);
  assert.equal(room.stand(b).ok, true);
  assert.equal(room.phase, 'finished');
  assert.equal(room.dealer.length, 3);
  room.destroy();
});

test('dépasser 21 : le joueur est brûlé et perd sa mise', () => {
  // croupier 10+7 ; Ana 10+6 puis tire 10 -> 26
  const room = makeRoom(['10', '7', '10', '6', '10']);
  const a = seat(room, 'Ana');
  room.setBet(a, 200);
  room.start(a);
  room.hit(a);
  assert.equal(a.status, 'busted');
  assert.equal(a.result, 'bust');
  assert.equal(a.chips, 800);
  assert.equal(room.dealer.length, 2); // le croupier ne tire pas si tout le monde est brûlé
  room.destroy();
});

test('doubler : mise x2, une seule carte, puis fin de tour', () => {
  // croupier 10+7 ; Ana 5+6=11, double et tire 10 -> 21
  const room = makeRoom(['10', '7', '5', '6', '10']);
  const a = seat(room, 'Ana');
  room.setBet(a, 100);
  room.start(a);
  assert.equal(room.double(a).ok, true);
  assert.equal(a.bet, 200);
  assert.equal(a.hand.length, 3);
  assert.equal(a.result, 'win');
  assert.equal(a.chips, 1200);
  room.destroy();
});

test('doubler impossible sans assez de jetons', () => {
  const room = makeRoom(['10', '7', '5', '6']);
  const a = seat(room, 'Ana');
  a.chips = 150;
  room.setBet(a, 100);
  room.start(a);
  assert.equal(room.double(a).ok, false);
  room.destroy();
});

test('mise bornée par les jetons et par la mise max', () => {
  const room = makeRoom(['10', '7', '5', '6']);
  const a = seat(room, 'Ana');
  room.setBet(a, 99999);
  assert.equal(a.bet, 500);
  room.setBet(a, -5);
  assert.equal(a.bet, 1);
  assert.equal(room.setBet(a, 'abc').ok, false);
  a.chips = 30;
  room.setBet(a, 400);
  assert.equal(a.bet, 30);
  room.destroy();
});

test('déconnexion du joueur courant : le tour ne se bloque pas', () => {
  const room = makeRoom(['10', '7', '5', '6', '10', '8']);
  const a = seat(room, 'Ana');
  const b = seat(room, 'Ben');
  room.start(a);
  assert.equal(room.players[room.turn], a);
  room.removePlayer(a); // l'ancien code laissait la partie bloquée
  assert.equal(room.players.length, 1);
  assert.equal(room.players[room.turn], b);
  assert.equal(room.hostId, b.id);
  room.destroy();
});

test('un joueur déconnecté est passé automatiquement', () => {
  const room = makeRoom(['10', '7', '5', '6', '10', '8']);
  const a = seat(room, 'Ana');
  const b = seat(room, 'Ben');
  room.start(a);
  room.disconnect(b);
  room.stand(a);
  assert.equal(room.phase, 'finished');
  assert.equal(b.status, 'stood');
  room.destroy();
});

test('reconnexion avec le jeton : on retrouve sa place', () => {
  const room = makeRoom(['10', '7', '5', '6']);
  const a = seat(room, 'Ana');
  room.disconnect(a);
  assert.equal(room.findByToken(a.token), a);
  room.reconnect(a, 'new-socket');
  assert.equal(a.connected, true);
  assert.equal(room.findBySocket('new-socket'), a);
  assert.equal(room.findByToken('faux'), null);
  room.destroy();
});

test('arrivée en cours de manche : spectateur jusqu\'à la suivante', () => {
  const room = makeRoom(['10', '7', '10', '9']);
  const a = seat(room, 'Ana');
  room.start(a);
  const late = seat(room, 'Luc');
  assert.equal(late.status, 'waiting');
  room.stand(a);
  room.nextRound(a);
  assert.equal(late.status, 'ready');
  room.destroy();
});

test('salon plein à 6 joueurs, pseudos dédoublonnés', () => {
  const room = makeRoom(['10', '7']);
  for (let i = 0; i < 6; i++) assert.ok(room.addPlayer('Ana', 's' + i).ok);
  assert.equal(room.addPlayer('Ana', 'x').ok, false);
  const names = room.players.map((p) => p.name);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 6);
  room.destroy();
});

test('un joueur ruiné recave à la manche suivante', () => {
  // croupier 10+9 ; Ana 10+7 reste et perd tout
  const room = makeRoom(['10', '9', '10', '7']);
  const a = seat(room, 'Ana');
  a.chips = 50;
  room.setBet(a, 50);
  room.start(a);
  room.stand(a);
  assert.equal(a.chips, 0);
  room.nextRound(a);
  assert.equal(a.chips, 1000);
  assert.equal(a.rebought, true);
  room.destroy();
});

test('délai dépassé : le joueur reste automatiquement', async () => {
  const room = makeRoom(['10', '7', '5', '6'], { turnMs: 30 });
  const a = seat(room, 'Ana');
  room.start(a);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(room.phase, 'finished');
  assert.equal(a.status, 'stood');
  room.destroy();
});
