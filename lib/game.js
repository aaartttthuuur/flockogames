'use strict';

const { randomInt } = require('node:crypto');

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const FACE_RANKS = new Set(['J', 'Q', 'K']);
const DECKS = 2;

function makeDeck(decks = DECKS) {
  const cards = [];
  for (let d = 0; d < decks; d++) {
    for (const s of SUITS) for (const r of RANKS) cards.push({ r, s });
  }
  return cards;
}

// Fisher-Yates avec un générateur cryptographique (le tri aléatoire
// `sort(() => Math.random() - .5)` est biaisé).
function shuffle(cards, rand = randomInt) {
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function cardValue(card) {
  if (card.r === 'A') return 11;
  if (FACE_RANKS.has(card.r)) return 10;
  return Number(card.r);
}

function handValue(cards) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardValue(c);
    if (c.r === 'A') aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

function isBlackjack(cards) {
  return cards.length === 2 && handValue(cards).total === 21;
}

// Le croupier tire jusqu'à 17 et reste sur tous les 17.
function dealerMustDraw(cards) {
  return handValue(cards).total < 17;
}

/**
 * Résultat d'une main contre le croupier.
 * @param {{bet:number, hand:object[], status:string}} player
 * @param {object[]} dealer
 * @returns {{result:'blackjack'|'win'|'push'|'lose'|'bust', delta:number}}
 */
function settle(player, dealer) {
  const { bet, hand, status } = player;
  if (status === 'busted') return { result: 'bust', delta: -bet };

  const playerBJ = player.blackjackEligible !== false && isBlackjack(hand);
  const dealerBJ = isBlackjack(dealer);
  if (playerBJ && dealerBJ) return { result: 'push', delta: 0 };
  if (playerBJ) return { result: 'blackjack', delta: Math.floor(bet * 1.5) };
  if (dealerBJ) return { result: 'lose', delta: -bet };

  const p = handValue(hand).total;
  const d = handValue(dealer).total;
  if (d > 21 || p > d) return { result: 'win', delta: bet };
  if (p === d) return { result: 'push', delta: 0 };
  return { result: 'lose', delta: -bet };
}

module.exports = {
  SUITS,
  RANKS,
  DECKS,
  makeDeck,
  shuffle,
  cardValue,
  handValue,
  isBlackjack,
  dealerMustDraw,
  settle,
};
