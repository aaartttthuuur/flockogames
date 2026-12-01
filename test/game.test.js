'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('../lib/game');

const hand = (...ranks) => ranks.map((r) => ({ r, s: '♠' }));

test('makeDeck : 2 sabots de 52 cartes', () => {
  assert.equal(game.makeDeck().length, 104);
});

test('shuffle : permutation sans perte ni doublon', () => {
  const deck = game.makeDeck();
  const shuffled = game.shuffle(deck);
  const key = (c) => c.r + c.s;
  assert.equal(shuffled.length, deck.length);
  assert.deepEqual(shuffled.map(key).sort(), deck.map(key).sort());
  assert.notDeepEqual(shuffled, deck);
});

test('shuffle : ne modifie pas le tableau d\'origine', () => {
  const deck = game.makeDeck();
  const copy = deck.slice();
  game.shuffle(deck);
  assert.deepEqual(deck, copy);
});

test('handValue : figures, as souple et as dur', () => {
  assert.deepEqual(game.handValue(hand('K', 'Q')), { total: 20, soft: false });
  assert.deepEqual(game.handValue(hand('A', '6')), { total: 17, soft: true });
  assert.deepEqual(game.handValue(hand('A', '6', '10')), { total: 17, soft: false });
  assert.equal(game.handValue(hand('A', 'A', '9')).total, 21);
  assert.equal(game.handValue(hand('A', 'A', 'A', 'A')).total, 14);
  assert.equal(game.handValue(hand('10', '9', '5')).total, 24);
});

test('isBlackjack : seulement 21 en deux cartes', () => {
  assert.equal(game.isBlackjack(hand('A', 'K')), true);
  assert.equal(game.isBlackjack(hand('7', '7', '7')), false);
});

test('dealerMustDraw : tire sous 17, reste sur 17 (même souple)', () => {
  assert.equal(game.dealerMustDraw(hand('10', '6')), true);
  assert.equal(game.dealerMustDraw(hand('10', '7')), false);
  assert.equal(game.dealerMustDraw(hand('A', '6')), false);
});

test('settle : tous les cas', () => {
  const p = (cards, status = 'stood', bet = 100) => ({ bet, hand: hand(...cards), status });
  assert.deepEqual(game.settle(p(['10', '5', '9'], 'busted'), hand('10', '7')), { result: 'bust', delta: -100 });
  assert.deepEqual(game.settle(p(['A', 'K'], 'blackjack'), hand('10', '7')), { result: 'blackjack', delta: 150 });
  assert.deepEqual(game.settle(p(['A', 'K'], 'blackjack', 25), hand('10', '7')), { result: 'blackjack', delta: 37 });
  assert.deepEqual(game.settle(p(['A', 'K'], 'blackjack'), hand('A', 'Q')), { result: 'push', delta: 0 });
  assert.deepEqual(game.settle(p(['10', '10']), hand('A', 'K')), { result: 'lose', delta: -100 });
  assert.deepEqual(game.settle(p(['10', '9']), hand('10', '8')), { result: 'win', delta: 100 });
  assert.deepEqual(game.settle(p(['10', '9']), hand('10', '9')), { result: 'push', delta: 0 });
  assert.deepEqual(game.settle(p(['10', '8']), hand('10', '9')), { result: 'lose', delta: -100 });
  assert.deepEqual(game.settle(p(['10', '2']), hand('10', '6', '9')), { result: 'win', delta: 100 });
  // 21 en trois cartes n'est pas un blackjack
  assert.deepEqual(game.settle(p(['7', '7', '7']), hand('10', '9')), { result: 'win', delta: 100 });
});
