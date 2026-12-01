'use strict';
const { Room, MIN_BET, MAX_BET, MAX_PLAYERS } = require('./room');
const game = require('./game');
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

Room.prototype.currentHand = function (p) {
  if (this.phase !== 'playing' || this.players[this.turn] !== p) return null;
  return p.hands && p.hands[this.activeHandIndex] || null;
};
Room.prototype.isCurrent = function (p) {
  const h = this.currentHand(p);
  return !!h && h.status === 'active';
};
Room.prototype.refreshPlayerStatus = function (p) {
  const a = p.hands || [];
  if (a.some(h => h.status === 'active')) p.status = 'active';
  else if (a.some(h => h.status === 'stood')) p.status = 'stood';
  else if (a.some(h => h.status === 'blackjack')) p.status = 'blackjack';
  else if (a.some(h => h.status === 'busted')) p.status = 'busted';
  else p.status = p.chips < MIN_BET ? 'out' : 'ready';
};
Room.prototype.setBet = function (p, amount) {
  if (this.phase !== 'lobby') return { ok:false, error:'Les mises sont fermées.' };
  if (p.chips < MIN_BET) return { ok:false, error:'Tu es éliminé : tu n’as plus de jetons.' };
  const n = Math.floor(Number(amount));
  if (!Number.isFinite(n)) return { ok:false, error:'Mise invalide.' };
  p.bet = clamp(n, MIN_BET, Math.min(MAX_BET, p.chips));
  this.changed();
  return { ok:true };
};
Room.prototype.start = function (by) {
  if (by.id !== this.hostId) return { ok:false, error:'Seul l’hôte peut lancer la manche.' };
  if (this.phase !== 'lobby') return { ok:false, error:'Une manche est déjà en cours.' };
  const seated = this.players.filter(p => p.connected && p.chips >= MIN_BET);
  if (!seated.length) return { ok:false, error:'Aucun joueur avec des jetons ne peut jouer.' };
  this.round++;
  this.phase = 'playing';
  this.deck = this.newDeck();
  this.dealer = [this.draw(), this.draw()];
  this.turn = -1;
  this.activeHandIndex = -1;
  for (const p of this.players) {
    p.result = null; p.delta = 0; p.hands = [];
    if (seated.includes(p)) {
      p.bet = clamp(p.bet, MIN_BET, Math.min(MAX_BET, p.chips));
      p.chips -= p.bet;
      const cards = [this.draw(), this.draw()];
      const natural = game.isBlackjack(cards);
      p.hands.push({ cards, bet:p.bet, status:natural?'blackjack':'active', result:null, delta:0, fromSplit:false });
      p.status = natural ? 'blackjack' : 'active';
    } else p.status = p.chips < MIN_BET ? 'out' : 'waiting';
  }
  if (game.isBlackjack(this.dealer)) this.finishRound('Le croupier a un blackjack.');
  else this.nextTurn();
  this.changed();
  return { ok:true };
};
Room.prototype.hit = function (p) {
  if (!this.isCurrent(p)) return { ok:false, error:'Ce n’est pas ton tour.' };
  const h = this.currentHand(p);
  h.cards.push(this.draw());
  const total = game.handValue(h.cards).total;
  if (total > 21) { h.status = 'busted'; this.refreshPlayerStatus(p); this.nextTurn(); }
  else if (total === 21) { h.status = 'stood'; this.refreshPlayerStatus(p); this.nextTurn(); }
  else { this.message = p.name + ' pioche.'; this.armTimer(p); }
  this.changed();
  return { ok:true };
};
Room.prototype.stand = function (p) {
  if (!this.isCurrent(p)) return { ok:false, error:'Ce n’est pas ton tour.' };
  this.currentHand(p).status = 'stood';
  this.refreshPlayerStatus(p);
  this.nextTurn();
  this.changed();
  return { ok:true };
};
Room.prototype.canDouble = function (p) {
  const h = this.currentHand(p);
  return !!h && h.cards.length === 2 && p.chips >= h.bet;
};
Room.prototype.double = function (p) {
  if (!this.isCurrent(p)) return { ok:false, error:'Ce n’est pas ton tour.' };
  if (!this.canDouble(p)) return { ok:false, error:'Doublement impossible : solde insuffisant ou main déjà jouée.' };
  const h = this.currentHand(p);
  p.chips -= h.bet; h.bet *= 2; h.doubled = true;
  h.cards.push(this.draw());
  h.status = game.handValue(h.cards).total > 21 ? 'busted' : 'stood';
  this.refreshPlayerStatus(p); this.nextTurn(); this.changed();
  return { ok:true };
};
Room.prototype.canSplit = function (p) {
  const h = this.currentHand(p);
  return !!h && p.hands.length === 1 && h.cards.length === 2 &&
    game.cardValue(h.cards[0]) === game.cardValue(h.cards[1]) && p.chips >= h.bet;
};
Room.prototype.split = function (p) {
  if (!this.isCurrent(p)) return { ok:false, error:'Ce n’est pas ton tour.' };
  if (!this.canSplit(p)) return { ok:false, error:'Split impossible : il faut une paire et assez de jetons.' };
  const old = this.currentHand(p), a = old.cards[0], b = old.cards[1];
  const aces = a.r === 'A' && b.r === 'A';
  p.chips -= old.bet;
  const makeHand = card => ({ cards:[card, this.draw()], bet:old.bet, status:'active', result:null, delta:0, fromSplit:true });
  const first = makeHand(a), second = makeHand(b);
  for (const h of [first, second]) {
    if (aces || game.handValue(h.cards).total >= 21) h.status = 'stood';
  }
  p.hands = [first, second]; p.status = 'active';
  this.turn = this.players.indexOf(p); this.activeHandIndex = 0;
  if (first.status === 'active') {
    this.message = p.name + ' joue sa première main après un split.';
    this.armTimer(p);
  } else this.nextTurn();
  this.changed();
  return { ok:true };
};
Room.prototype.nextRound = function (by) {
  if (by.id !== this.hostId) return { ok:false, error:'Seul l’hôte peut relancer une manche.' };
  if (this.phase !== 'finished') return { ok:false, error:'La manche est encore en cours.' };
  this.phase = 'lobby'; this.dealer = []; this.turn = -1; this.activeHandIndex = -1;
  const eliminated = this.players.filter(p => p.chips < MIN_BET).length;
  for (const p of this.players) {
    p.hands = []; p.hand = []; p.result = null; p.delta = 0;
    p.status = p.chips < MIN_BET ? 'out' : 'ready';
    if (p.chips >= MIN_BET) p.bet = clamp(p.bet, MIN_BET, Math.min(MAX_BET, p.chips));
  }
  this.message = eliminated ? 'Nouvelle manche prête. ' + eliminated + ' joueur(s) éliminé(s) restent spectateurs.' : 'Nouvelle manche prête.';
  this.changed();
  return { ok:true };
};
Room.prototype.onTurnTimeout = function (p) {
  if (!this.isCurrent(p)) return;
  this.currentHand(p).status = 'stood'; this.refreshPlayerStatus(p); this.nextTurn();
  this.message = p.name + ' a pris trop de temps. ' + this.message;
  this.changed();
};
Room.prototype.nextTurn = function () {
  this.clearTimer();
  let i = this.turn < 0 ? 0 : this.turn;
  let j = this.turn < 0 ? 0 : (this.activeHandIndex ?? -1) + 1;
  while (i < this.players.length) {
    const p = this.players[i], hands = p.hands || [];
    if (!p.connected) {
      for (const h of hands) if (h.status === 'active') h.status = 'stood';
      this.refreshPlayerStatus(p); i++; j = 0; continue;
    }
    let next = -1;
    for (let k = j; k < hands.length; k++) if (hands[k].status === 'active') { next = k; break; }
    if (next !== -1) {
      this.turn = i; this.activeHandIndex = next; p.status = 'active';
      p.hand = hands[next].cards; p.bet = hands[next].bet;
      this.message = 'Au tour de ' + p.name + ' — main ' + (next + 1) + '.';
      this.armTimer(p); return;
    }
    i++; j = 0;
  }
  this.finishRound();
};
Room.prototype.finishRound = function (note) {
  this.clearTimer(); this.turn = -1; this.activeHandIndex = -1;
  const needsDealer = !game.isBlackjack(this.dealer) && this.players.some(p =>
    (p.hands || []).some(h => h.status === 'stood' || h.status === 'blackjack'));
  if (needsDealer) while (game.dealerMustDraw(this.dealer)) this.dealer.push(this.draw());
  for (const p of this.players) {
    let delta = 0;
    for (const h of (p.hands || [])) {
      const r = game.settle({ bet:h.bet, hand:h.cards, status:h.status, blackjackEligible:!h.fromSplit }, this.dealer);
      h.result = r.result; h.delta = r.delta; delta += r.delta;
      p.chips += h.bet + r.delta;
    }
    p.delta = delta;
    const results = (p.hands || []).map(h => h.result);
    p.result = results.length && results.every(r => r === results[0]) ? results[0] : (results.length ? 'mixed' : null);
    p.status = p.chips < MIN_BET ? 'out' : 'ready';
    p.hand = p.hands && p.hands[0] ? p.hands[0].cards : [];
  }
  this.phase = 'finished';
  const eliminated = this.players.filter(p => p.chips < MIN_BET).length;
  this.message = note || (eliminated ? 'Manche terminée. ' + eliminated + ' joueur(s) sont éliminé(s).' : 'Manche terminée.');
};
Room.prototype.removePlayer = function (p) {
  const idx = this.players.indexOf(p);
  if (idx === -1) return;
  clearTimeout(p.graceTimer);
  const wasCurrent = this.phase === 'playing' && idx === this.turn;
  this.players.splice(idx, 1);
  if (this.phase === 'playing') {
    if (idx < this.turn) this.turn--;
    else if (wasCurrent) { this.turn = idx - 1; this.activeHandIndex = -1; this.nextTurn(); }
  }
  if (this.hostId === p.id) this.reassignHost();
  this.changed();
};
Room.prototype.publicState = function () {
  const current = this.players[this.turn], hide = this.phase === 'playing';
  return {
    code:this.code, gameType:'blackjack', hostId:this.hostId, phase:this.phase, round:this.round, message:this.message,
    turn:hide && current ? current.id : null, activeHandIndex:this.activeHandIndex ?? -1,
    turnLeftMs:this.turnDeadline ? Math.max(0, this.turnDeadline - Date.now()) : null,
    turnMs:this.turnMs, dealer:hide ? [this.dealer[0], null] : this.dealer,
    dealerTotal:this.phase === 'finished' ? game.handValue(this.dealer).total : null,
    limits:{ min:MIN_BET, max:MAX_BET, maxPlayers:MAX_PLAYERS },
    players:this.players.map(p => ({
      id:p.id, name:p.name, chips:p.chips, bet:p.bet,
      hand:p.hands && p.hands[0] ? p.hands[0].cards : (p.hand || []),
      hands:(p.hands || []).map(h => ({
        cards:h.cards, bet:h.bet, status:h.status, result:h.result, delta:h.delta,
        doubled:!!h.doubled, total:game.handValue(h.cards).total
      })),
      total:p.hands && p.hands[0] ? game.handValue(p.hands[0].cards).total : null,
      status:p.status, result:p.result, delta:p.delta, rebought:false, connected:p.connected,
      canDouble:this.isCurrent(p) && this.canDouble(p),
      canSplit:this.isCurrent(p) && this.canSplit(p)
    }))
  };
};
module.exports = Room;
