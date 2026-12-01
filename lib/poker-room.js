'use strict';

const crypto = require('node:crypto');
const game = require('./game');
const evaluator = require('./poker');

const MAX_PLAYERS = 6;
const START_CHIPS = 1000;
const SMALL_BLIND = 10;
const BIG_BLIND = 20;
const TURN_MS = 30_000;
const GRACE_MS = 30_000;

class PokerRoom {
  constructor(code, opts = {}) {
    this.code = code;
    this.gameType = 'poker';
    this.onChange = opts.onChange || (() => {});
    this.newDeck = opts.newDeck || (() => game.shuffle(game.makeDeck(1)));
    this.turnMs = opts.turnMs ?? TURN_MS;
    this.graceMs = opts.graceMs ?? GRACE_MS;
    this.players = [];
    this.hostId = null;
    this.phase = 'lobby';
    this.stage = 'waiting';
    this.round = 0;
    this.deck = [];
    this.board = [];
    this.pot = 0;
    this.currentBet = 0;
    this.minRaise = BIG_BLIND;
    this.turn = -1;
    this.button = -1;
    this.smallBlind = SMALL_BLIND;
    this.bigBlind = BIG_BLIND;
    this.acted = new Set();
    this.turnDeadline = null;
    this.turnTimer = null;
    this.revealAll = false;
    this.message = 'En attente des joueurs.';
    this.lastActivity = Date.now();
  }

  touch() { this.lastActivity = Date.now(); }
  changed() { this.touch(); this.onChange(this); }
  draw() {
    if (!this.deck.length) this.deck = this.newDeck();
    return this.deck.pop();
  }
  findById(id) { return this.players.find(p => p.id === id) || null; }
  findByToken(token) {
    return typeof token === 'string' && token.length >= 8
      ? this.players.find(p => p.token === token) || null : null;
  }
  findBySocket(socketId) { return this.players.find(p => p.socketId === socketId) || null; }
  connectedCount() { return this.players.filter(p => p.connected).length; }
  uniqueName(name) {
    const taken = new Set(this.players.map(p => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i=2;i<=MAX_PLAYERS+1;i++) {
      const suffix = ' ' + i;
      const candidate = name.slice(0,16-suffix.length) + suffix;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return name;
  }
  reassignHost() {
    const next = this.players.find(p => p.connected) || this.players[0] || null;
    this.hostId = next ? next.id : null;
  }

  addPlayer(name, socketId) {
    if (this.players.length >= MAX_PLAYERS) return { ok:false, error:'Salon complet (6 joueurs maximum).' };
    const player = {
      id:crypto.randomBytes(4).toString('hex'),
      token:crypto.randomBytes(16).toString('hex'),
      socketId, name:this.uniqueName(name), chips:START_CHIPS, hand:[],
      streetBet:0, contribution:0, status:this.phase === 'lobby' ? 'ready' : 'waiting',
      connected:true, folded:false, graceTimer:null, lastResult:null, lastWin:0
    };
    this.players.push(player);
    if (!this.hostId) this.hostId = player.id;
    this.message = this.phase === 'lobby'
      ? player.name + ' a rejoint la table.'
      : player.name + ' jouera à la prochaine main.';
    this.changed();
    return { ok:true, player };
  }

  reconnect(player, socketId) {
    clearTimeout(player.graceTimer);
    player.graceTimer = null;
    player.socketId = socketId;
    player.connected = true;
    this.changed();
  }

  disconnect(player) {
    player.connected = false;
    player.socketId = null;
    clearTimeout(player.graceTimer);
    player.graceTimer = setTimeout(() => this.removePlayer(player), this.graceMs);
    player.graceTimer.unref?.();
    if (this.hostId === player.id) this.reassignHost();
    if (this.phase === 'playing' && this.players[this.turn] === player && player.status === 'active') {
      this.fold(player, false);
    }
    this.changed();
  }

  removePlayer(player) {
    const idx = this.players.indexOf(player);
    if (idx === -1) return;
    clearTimeout(player.graceTimer);
    if (this.phase === 'playing' && player.hand.length === 2) {
      player.pendingRemoval = true;
      player.connected = false;
      player.socketId = null;
      if (this.hostId === player.id) this.reassignHost();
      if (player.status === 'active') {
        player.folded = true;
        player.status = 'folded';
        this.acted.add(player.id);
      }
      if (this.players[this.turn] === player) this.advanceAfterAction();
      this.changed();
      return;
    }
    this.players.splice(idx, 1);
    if (idx < this.turn) this.turn--;
    if (idx < this.button) this.button--;
    if (this.hostId === player.id) this.reassignHost();
    this.changed();
  }

  clearTimer() {
    clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = null;
  }

  armTimer(player) {
    this.clearTimer();
    this.turnDeadline = Date.now() + this.turnMs;
    this.turnTimer = setTimeout(() => this.onTurnTimeout(player), this.turnMs);
    this.turnTimer.unref?.();
  }

  onTurnTimeout(player) {
    if (this.phase !== 'playing' || this.players[this.turn] !== player || player.status !== 'active') return;
    const owing = this.currentBet - player.streetBet;
    if (owing <= 0) this.checkCall(player, false);
    else this.fold(player, false);
    this.message = player.name + (owing <= 0 ? ' check automatiquement.' : ' est couché après expiration du temps.');
    this.changed();
  }

  isCurrent(player) {
    return this.phase === 'playing' && this.players[this.turn] === player && player.status === 'active';
  }

  postBlind(player, amount) {
    const paid = Math.min(amount, player.chips);
    player.chips -= paid;
    player.streetBet += paid;
    player.contribution += paid;
    this.pot += paid;
    if (player.chips === 0) player.status = 'allin';
  }

  start(by) {
    if (by.id !== this.hostId) return { ok:false, error:'Seul l’hôte peut lancer la partie.' };
    if (this.phase !== 'lobby') return { ok:false, error:'La partie est déjà en cours.' };
    const seated = this.players.filter(p => p.connected && p.chips > 0);
    if (seated.length < 2) return { ok:false, error:'Il faut au moins deux joueurs avec des jetons pour lancer le poker.' };

    this.round = (this.round || 0) + 1;
    this.phase = 'playing';
    this.stage = 'preflop';
    this.deck = this.newDeck();
    this.board = [];
    this.pot = 0;
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.acted.clear();
    this.revealAll = false;
    for (const p of this.players) {
      p.hand = [];
      p.streetBet = 0;
      p.contribution = 0;
      p.folded = false;
      p.lastResult = null;
      p.lastWin = 0;
      p.status = seated.includes(p) ? 'active' : (p.chips <= 0 ? 'out' : 'waiting');
    }

    const activeIndexes = this.players.map((p,i) => p.status === 'active' ? i : -1).filter(i => i >= 0);
    const nextActive = (after) => {
      for (let step=1;step<=this.players.length;step++) {
        const i = (after + step + this.players.length) % this.players.length;
        if (this.players[i].status === 'active') return i;
      }
      return -1;
    };
    this.button = activeIndexes.includes(this.button) ? nextActive(this.button) : activeIndexes[0];
    const sbIndex = this.button;
    const bbIndex = nextActive(sbIndex);
    for (const p of seated) p.hand = [this.draw(), this.draw()];
    this.postBlind(this.players[sbIndex], this.smallBlind);
    this.postBlind(this.players[bbIndex], this.bigBlind);
    this.currentBet = Math.max(this.players[sbIndex].streetBet, this.players[bbIndex].streetBet);
    this.minRaise = this.bigBlind;
    this.turn = bbIndex;
    this.message = 'Préflop — blindes ' + this.smallBlind + '/' + this.bigBlind + '.';
    this.advanceTurn();
    this.changed();
    return { ok:true };
  }

  toCall(player) { return Math.max(0, this.currentBet - player.streetBet); }

  act(player, action, amount) {
    if (!this.isCurrent(player)) return { ok:false, error:'Ce n’est pas ton tour.' };
    if (action === 'fold') return this.fold(player);
    if (action === 'checkcall' || action === 'call' || action === 'check') return this.checkCall(player);
    if (action === 'raise') return this.raise(player, amount);
    return { ok:false, error:'Action de poker inconnue.' };
  }

  fold(player, notify = true) {
    if (!this.isCurrent(player)) return { ok:false, error:'Ce n’est pas ton tour.' };
    player.folded = true;
    player.status = 'folded';
    this.acted.add(player.id);
    this.message = player.name + ' se couche.';
    this.advanceAfterAction();
    if (notify) this.changed();
    return { ok:true };
  }

  checkCall(player, notify = true) {
    if (!this.isCurrent(player)) return { ok:false, error:'Ce n’est pas ton tour.' };
    const owing = this.toCall(player);
    const paid = Math.min(owing, player.chips);
    player.chips -= paid;
    player.streetBet += paid;
    player.contribution += paid;
    this.pot += paid;
    if (player.chips === 0) player.status = 'allin';
    this.acted.add(player.id);
    this.message = owing > 0 ? player.name + ' suit ' + paid + '.' : player.name + ' check.';
    this.advanceAfterAction();
    if (notify) this.changed();
    return { ok:true };
  }

  raise(player, amount, notify = true) {
    if (!this.isCurrent(player)) return { ok:false, error:'Ce n’est pas ton tour.' };
    const target = Math.floor(Number(amount));
    if (!Number.isFinite(target)) return { ok:false, error:'Montant invalide.' };
    const maxTarget = player.streetBet + player.chips;
    if (target <= this.currentBet || target > maxTarget) {
      return { ok:false, error:'Le montant doit dépasser la mise actuelle sans dépasser ton tapis.' };
    }
    const raiseBy = target - this.currentBet;
    const allIn = target === maxTarget;
    if (raiseBy < this.minRaise && !allIn) {
      return { ok:false, error:'Relance minimale : ' + (this.currentBet + this.minRaise) + '.' };
    }
    const paid = target - player.streetBet;
    player.chips -= paid;
    player.streetBet += paid;
    player.contribution += paid;
    this.pot += paid;
    if (raiseBy >= this.minRaise) this.minRaise = raiseBy;
    if (player.chips === 0) player.status = 'allin';
    this.currentBet = Math.max(this.currentBet, player.streetBet);
    this.acted.clear();
    this.acted.add(player.id);
    this.message = player.name + ' relance à ' + this.currentBet + '.';
    this.advanceAfterAction();
    if (notify) this.changed();
    return { ok:true };
  }

  advanceAfterAction() {
    const alive = this.players.filter(p => !p.folded && p.hand.length === 2 && p.status !== 'out' && p.status !== 'waiting');
    if (alive.length <= 1) {
      this.finishHand(false);
      return;
    }
    const pending = this.players.filter(p =>
      p.status === 'active' && (!this.acted.has(p.id) || p.streetBet < this.currentBet)
    );
    if (!pending.length) {
      this.endStreet();
      return;
    }
    this.advanceTurn();
  }

  advanceTurn() {
    this.clearTimer();
    for (const p of this.players) {
      if (!p.connected && p.status === 'active') {
        p.folded = true;
        p.status = 'folded';
        this.acted.add(p.id);
      }
    }
    const pending = p => p && p.connected && p.status === 'active' && (!this.acted.has(p.id) || p.streetBet < this.currentBet);
    const n = this.players.length;
    for (let step=1;step<=n;step++) {
      const i = (this.turn + step + n) % n;
      if (pending(this.players[i])) {
        this.turn = i;
        this.armTimer(this.players[i]);
        this.message = this.stage.toUpperCase() + ' — au tour de ' + this.players[i].name + '.';
        return;
      }
    }
    this.endStreet();
  }

  burn() { if (this.deck.length) this.deck.pop(); }

  dealNextStreet() {
    if (this.stage === 'preflop') {
      this.burn();
      this.board.push(this.draw(), this.draw(), this.draw());
      this.stage = 'flop';
    } else if (this.stage === 'flop') {
      this.burn(); this.board.push(this.draw()); this.stage = 'turn';
    } else if (this.stage === 'turn') {
      this.burn(); this.board.push(this.draw()); this.stage = 'river';
    }
  }

  endStreet() {
    const alive = this.players.filter(p => !p.folded && p.hand.length === 2 && p.status !== 'out' && p.status !== 'waiting');
    if (alive.length <= 1) { this.finishHand(false); return; }
    if (this.stage === 'river') { this.finishHand(true); return; }
    this.dealNextStreet();
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.acted.clear();
    for (const p of this.players) p.streetBet = 0;
    const canBet = this.players.filter(p => p.connected && p.status === 'active' && !p.folded);
    if (canBet.length <= 1) {
      while (this.stage !== 'river') this.dealNextStreet();
      this.finishHand(true);
      return;
    }
    this.turn = this.button;
    this.advanceTurn();
  }

  awardPotByFold(winner) {
    let award = this.pot;
    const allContrib = this.players.map(p => p.contribution).filter(n => n > 0);
    const sorted = [...allContrib].sort((a,b)=>b-a);
    if (sorted.length > 1 && sorted[0] > sorted[1]) {
      const refund = sorted[0] - sorted[1];
      const top = this.players.find(p => p.contribution === sorted[0]);
      if (top) { top.chips += refund; top.contribution -= refund; this.pot -= refund; award -= refund; }
    }
    winner.chips += award;
    winner.lastWin = award;
    winner.lastResult = 'win';
    this.pot = 0;
  }

  settleShowdown() {
    const contributions = this.players.map(p => p.contribution);
    const levels = [...new Set(contributions.filter(n=>n>0))].sort((a,b)=>a-b);
    let previous = 0;
    for (const level of levels) {
      const contributors = this.players.filter(p => p.contribution >= level);
      const amount = (level - previous) * contributors.length;
      const eligible = contributors.filter(p => !p.folded && p.hand.length === 2);
      if (!eligible.length) {
        const refundTarget = contributors.sort((a,b)=>b.contribution-a.contribution)[0];
        if (refundTarget) refundTarget.chips += amount;
        previous = level;
        continue;
      }
      let winners = [eligible[0]], best = evaluator.bestHand([...eligible[0].hand, ...this.board]);
      for (const p of eligible.slice(1)) {
        const rank = evaluator.bestHand([...p.hand, ...this.board]);
        const cmp = evaluator.compareRank(rank, best);
        if (cmp > 0) { winners = [p]; best = rank; }
        else if (cmp === 0) winners.push(p);
      }
      const share = Math.floor(amount / winners.length);
      let remainder = amount % winners.length;
      for (const w of winners) {
        const won = share + (remainder-- > 0 ? 1 : 0);
        w.chips += won;
        w.lastWin += won;
        w.lastResult = winners.length > 1 ? 'split-pot' : 'win';
      }
      previous = level;
    }
    this.pot = 0;
  }

  finishHand(showdown) {
    this.clearTimer();
    this.turn = -1;
    this.revealAll = !!showdown;
    if (showdown) this.settleShowdown();
    else {
      const winner = this.players.find(p => !p.folded && p.hand.length === 2 && p.status !== 'out' && p.status !== 'waiting');
      if (winner) this.awardPotByFold(winner);
    }
    this.phase = 'finished';
    this.stage = 'showdown';
    for (const p of this.players) {
      if (p.status !== 'folded' && p.hand.length === 2) p.status = p.chips <= 0 ? 'out' : 'ready';
      else if (p.chips <= 0) p.status = 'out';
      if (p.lastResult == null && p.hand.length === 2) p.lastResult = p.folded ? 'folded' : 'lost';
    }
    this.message = showdown ? 'Abattage — la main gagnante remporte le pot.' : 'Tout le monde se couche : le pot est attribué.';
  }

  nextRound(by) {
    if (by.id !== this.hostId) return { ok:false, error:'Seul l’hôte peut lancer la main suivante.' };
    if (this.phase !== 'finished') return { ok:false, error:'La main est encore en cours.' };
    const buttonId = this.players[this.button]?.id;
    const departing = this.players.filter(p => p.pendingRemoval);
    this.players = this.players.filter(p => !p.pendingRemoval);
    if (departing.some(p => p.id === this.hostId)) this.reassignHost();
    this.button = buttonId ? this.players.findIndex(p => p.id === buttonId) : -1;
    this.phase = 'lobby';
    this.stage = 'waiting';
    this.board = [];
    this.pot = 0;
    this.currentBet = 0;
    this.turn = -1;
    this.acted.clear();
    this.revealAll = false;
    for (const p of this.players) {
      p.hand = []; p.streetBet = 0; p.contribution = 0; p.folded = false;
      p.lastResult = null; p.lastWin = 0;
      p.status = p.chips > 0 ? 'ready' : 'out';
    }
    this.message = 'Table prête pour la main suivante.';
    this.changed();
    return { ok:true };
  }

  publicSummary() {
    return {
      code:this.code, gameType:'poker', players:this.players.length, maxPlayers:MAX_PLAYERS,
      phase:this.phase, stage:this.stage, title:'Texas Hold’em', public:!!this.isPublic
    };
  }

  publicState(viewerId) {
    const viewer = this.findById(viewerId);
    const viewerIsTurn = !!viewer && this.players[this.turn] === viewer;
    const toCall = viewerIsTurn ? this.toCall(viewer) : 0;
    return {
      code:this.code, gameType:'poker', hostId:this.hostId, phase:this.phase, stage:this.stage,
      round:this.round, message:this.message, turn:viewerIsTurn ? viewer.id : (this.players[this.turn]?.id || null),
      turnLeftMs:this.turnDeadline ? Math.max(0,this.turnDeadline-Date.now()) : null,
      turnMs:this.turnMs, board:this.board, pot:this.pot, currentBet:this.currentBet,
      minRaise:this.minRaise, bigBlind:this.bigBlind, toCall,
      minRaiseTo:viewerIsTurn ? this.currentBet + this.minRaise : null,
      maxRaiseTo:viewerIsTurn ? viewer.streetBet + viewer.chips : null,
      dealer:null, dealerTotal:null,
      limits:{min:1,max:START_CHIPS,maxPlayers:MAX_PLAYERS},
      players:this.players.map(p => ({
        id:p.id, name:p.name, chips:p.chips, connected:p.connected, status:p.status,
        streetBet:p.streetBet, contribution:p.contribution, lastResult:p.lastResult, lastWin:p.lastWin,
        folded:p.folded, isDealer:p.id === this.players[this.button]?.id,
        holeCards:(p.id === viewerId || (this.revealAll && !p.folded)) ? p.hand : null,
        cardCount:p.hand.length,
        canAct:viewerIsTurn && p.id === viewerId && p.status === 'active'
      }))
    };
  }

  destroy() {
    this.clearTimer();
    for (const p of this.players) clearTimeout(p.graceTimer);
  }
}

module.exports = { PokerRoom, MAX_PLAYERS, START_CHIPS, SMALL_BLIND, BIG_BLIND, TURN_MS, GRACE_MS };
