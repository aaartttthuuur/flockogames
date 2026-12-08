'use strict';
// Règles du Président : échange des cartes, Trou du cul qui commence, « ou rien », révolution, fin interdite sur la carte forte.
const test = require('node:test');
const assert = require('node:assert');
const { PresidentRoom } = require('../lib/president-room');

function setup(n) {
  const room = new PresidentRoom('TEST');
  const ps = []; for (let i = 0; i < n; i++) { const r = room.addPlayer('J' + i, 's' + i); ps.push(r.player || room.players[i]); }
  return { room, ps: room.players };
}
// joue une partie entière avec un coup légal au hasard (ou passe)
function autoplay(room) {
  for (let guard = 0; guard < 5000 && room.phase === 'playing'; guard++) {
    const p = room.players[room.turn];
    const groups = new Map(); for (const c of p.hand) { if (!groups.has(c.rank)) groups.set(c.rank, []); groups.get(c.rank).push(c); }
    const tries = [];
    for (const [, cs] of groups) for (let k = 1; k <= cs.length; k++) tries.push(cs.slice(0, k).map(c => c.id));
    tries.sort(() => Math.random() - 0.5);
    let done = false;
    for (const ids of tries) { if (room.play(p, ids).ok) { done = true; break; } }
    if (!done) { const r = room.pass(p); if (r && r.ok === false) throw new Error('blocage : ' + p.name + ' — ' + r.error + ' | main ' + p.hand.map(c => c.rank).join(',') + ' | pli ' + JSON.stringify(room.trick && { c: room.trick.count, r: room.trick.rank, by: room.trick.playerId === p.id }) + ' | ouRien ' + room.orNothing + ' | révo ' + room.revolution + ' | firstRound ' + room.firstRound + ' played ' + room.played); }
  }
  assert.strictEqual(room.phase, 'finished', 'la manche se termine');
}

test('partie complète à 4, échange des cartes et Trou du cul qui commence', () => {
  const { room } = setup(4); const host = room.players[0];
  assert.ok(room.start(host).ok); assert.ok(room.firstRound);
  autoplay(room);
  const order = room.lastOrder.map(id => room.players.find(p => p.id === id));
  assert.ok(room.nextRound(host).ok); assert.ok(room.start(host).ok);
  assert.ok(!room.firstRound, '2e manche : plus la première');
  assert.strictEqual(room.players[room.turn], order[3], 'le Trou du cul commence');
  assert.match(room.message, /échange des cartes/);
  // le Président a reçu les 2 meilleures cartes du Trou du cul : il a 15 cartes avant de rendre, puis 13 — vérifions le total
  assert.strictEqual(room.players.reduce((n, p) => n + p.hand.length, 0), 52);
  autoplay(room);
});

test('« ou rien » et révolution', () => {
  const { room } = setup(2); const [a, b] = room.players;
  room.start(a);
  // main truquée : a a deux 7 et un carré de 9, b a un 7 et un 8
  const C = (r, s) => ({ rank: r, suit: s, id: r + s });
  a.hand = [C('7', '♠'), C('7', '♣'), C('9', '♠'), C('9', '♣'), C('9', '♥'), C('9', '♦'), C('4', '♠')]; b.hand = [C('7', '♥'), C('8', '♠'), C('K', '♠'), C('3', '♠')];
  room.turn = 0; room.played = true; room.trick = null;
  assert.ok(room.play(a, ['7♠']).ok);
  assert.ok(room.play(b, ['7♥']).ok, 'valeur égale autorisée');
  assert.strictEqual(room.orNothing, '7');
  assert.ok(!room.play(a, ['9♠']).ok, '7 ou rien : un 9 est refusé');
  assert.ok(room.play(a, ['7♣']).ok, 'un 7 est accepté');
  // carré -> révolution
  room.trick = null; room.orNothing = null; room.turn = 0;
  assert.ok(room.play(a, ['9♠', '9♣', '9♥', '9♦']).ok);
  assert.ok(room.revolution, 'un carré déclenche la révolution');
  room.turn = 1; room.trick = null;
  assert.ok(room.play(b, ['K♠']).ok);
  room.turn = 0; assert.ok(room.play(a, ['4♠']).ok, 'en révolution, le 4 bat le roi');
});
