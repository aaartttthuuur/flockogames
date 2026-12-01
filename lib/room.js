'use strict';

const crypto = require('node:crypto');
const game = require('./game');

const MAX_PLAYERS = 6;
const START_CHIPS = 1000;
const MIN_BET = 1;
const MAX_BET = 500;
const DEFAULT_BET = 50;
const TURN_MS = 30_000;
const GRACE_MS = 30_000;

const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

class Room {
  /**
   * @param {string} code
   * @param {object} [opts]
   * @param {(room: Room) => void} [opts.onChange] appelé après chaque changement d'état
   * @param {() => object[]} [opts.newDeck] fabrique un sabot (injectable pour les tests)
   * @param {number} [opts.turnMs] durée d'un tour
   * @param {number} [opts.graceMs] délai avant d'exclure un joueur déconnecté
   */
  constructor(code, opts = {}) {
    this.code = code;
    this.onChange = opts.onChange || (() => {});
    this.newDeck = opts.newDeck || (() => game.shuffle(game.makeDeck()));
    this.turnMs = opts.turnMs ?? TURN_MS;
    this.graceMs = opts.graceMs ?? GRACE_MS;

    this.players = [];
    this.hostId = null;
    this.dealer = [];
    this.deck = [];
    this.phase = 'lobby'; // lobby | playing | finished
    this.turn = -1;
    this.round = 0;
    this.message = 'En attente des joueurs.';
    this.turnDeadline = null;
    this.turnTimer = null;
    this.lastActivity = Date.now();
  }

  // ---------- utilitaires ----------

  touch() {
    this.lastActivity = Date.now();
  }

  changed() {
    this.touch();
    this.onChange(this);
  }

  draw() {
    if (this.deck.length === 0) this.deck = this.newDeck();
    return this.deck.pop();
  }

  findById(id) {
    return this.players.find((p) => p.id === id) || null;
  }

  findByToken(token) {
    if (typeof token !== 'string' || token.length < 8) return null;
    return this.players.find((p) => p.token === token) || null;
  }

  findBySocket(socketId) {
    return this.players.find((p) => p.socketId === socketId) || null;
  }

  connectedCount() {
    return this.players.filter((p) => p.connected).length;
  }

  uniqueName(name) {
    const taken = new Set(this.players.map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; i <= MAX_PLAYERS + 1; i++) {
      const suffix = ` ${i}`;
      const candidate = name.slice(0, 16 - suffix.length) + suffix;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return name;
  }

  reassignHost() {
    const next = this.players.find((p) => p.connected) || this.players[0] || null;
    this.hostId = next ? next.id : null;
  }

  // ---------- joueurs ----------

  addPlayer(name, socketId) {
    if (this.players.length >= MAX_PLAYERS) return fail('Salon complet (6 joueurs maximum).');
    const player = {
      id: crypto.randomBytes(4).toString('hex'),
      token: crypto.randomBytes(16).toString('hex'),
      socketId,
      name: this.uniqueName(name),
      chips: START_CHIPS,
      bet: DEFAULT_BET,
      hand: [],
      // 'ready' en salle d'attente, 'waiting' si on arrive en cours de manche
      status: this.phase === 'lobby' ? 'ready' : 'waiting',
      result: null,
      delta: 0,
      rebought: false,
      connected: true,
      graceTimer: null,
    };
    this.players.push(player);
    if (!this.hostId) this.hostId = player.id;
    this.message =
      this.phase === 'lobby'
        ? `${player.name} a rejoint la table.`
        : `${player.name} jouera à la prochaine manche.`;
    this.changed();
    return { ok: true, player };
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
    this.changed();
  }

  removePlayer(player) {
    const idx = this.players.indexOf(player);
    if (idx === -1) return;
    clearTimeout(player.graceTimer);

    const wasCurrent = this.phase === 'playing' && idx === this.turn;
    this.players.splice(idx, 1);
    if (this.phase === 'playing') {
      if (idx < this.turn) this.turn--;
      else if (wasCurrent) {
        this.turn = idx - 1;
        this.nextTurn();
      }
    }
    if (this.hostId === player.id) this.reassignHost();
    this.changed();
  }

  // ---------- manche ----------

  setBet(player, amount) {
    if (this.phase !== 'lobby') return fail('Les mises sont fermées.');
    const n = Math.floor(Number(amount));
    if (!Number.isFinite(n)) return fail('Mise invalide.');
    player.bet = clamp(n, MIN_BET, Math.max(MIN_BET, Math.min(MAX_BET, player.chips)));
    this.changed();
    return ok();
  }

  start(by) {
    if (by.id !== this.hostId) return fail("Seul l'hôte peut lancer la manche.");
    if (this.phase !== 'lobby') return fail('Une manche est déjà en cours.');
    const seated = this.players.filter((p) => p.connected && p.chips >= MIN_BET);
    if (seated.length === 0) return fail('Aucun joueur prêt.');

    this.round++;
    this.phase = 'playing';
    this.deck = this.newDeck();
    this.dealer = [this.draw(), this.draw()];
    this.turn = -1;

    for (const p of this.players) {
      p.result = null;
      p.delta = 0;
      p.rebought = false;
      if (seated.includes(p)) {
        p.bet = clamp(p.bet, MIN_BET, Math.min(MAX_BET, p.chips));
        p.hand = [this.draw(), this.draw()];
        p.status = game.isBlackjack(p.hand) ? 'blackjack' : 'active';
      } else {
        p.hand = [];
        p.status = 'waiting';
      }
    }

    if (game.isBlackjack(this.dealer)) {
      this.finishRound('Le croupier a un blackjack.');
    } else {
      this.nextTurn();
    }
    this.changed();
    return ok();
  }

  isCurrent(player) {
    return (
      this.phase === 'playing' && this.players[this.turn] === player && player.status === 'active'
    );
  }

  hit(player) {
    if (!this.isCurrent(player)) return fail("Ce n'est pas votre tour.");
    player.hand.push(this.draw());
    const { total } = game.handValue(player.hand);
    if (total > 21) {
      player.status = 'busted';
      this.nextTurn();
    } else if (total === 21) {
      player.status = 'stood';
      this.nextTurn();
    } else {
      this.message = `${player.name} pioche.`;
      this.armTimer(player);
    }
    this.changed();
    return ok();
  }

  stand(player) {
    if (!this.isCurrent(player)) return fail("Ce n'est pas votre tour.");
    player.status = 'stood';
    this.nextTurn();
    this.changed();
    return ok();
  }

  canDouble(player) {
    return player.hand.length === 2 && player.chips >= player.bet * 2;
  }

  double(player) {
    if (!this.isCurrent(player)) return fail("Ce n'est pas votre tour.");
    if (!this.canDouble(player)) return fail('Doublement impossible.');
    player.bet *= 2;
    player.hand.push(this.draw());
    player.status = game.handValue(player.hand).total > 21 ? 'busted' : 'stood';
    this.nextTurn();
    this.changed();
    return ok();
  }

  nextRound(by) {
    if (by.id !== this.hostId) return fail("Seul l'hôte peut relancer une manche.");
    if (this.phase !== 'finished') return fail('La manche est encore en cours.');
    this.phase = 'lobby';
    this.dealer = [];
    this.turn = -1;
    let rebuys = 0;
    for (const p of this.players) {
      p.hand = [];
      p.result = null;
      p.delta = 0;
      p.status = 'ready';
      if (p.chips < MIN_BET) {
        p.chips = START_CHIPS;
        p.rebought = true;
        rebuys++;
      }
      p.bet = clamp(p.bet, MIN_BET, Math.min(MAX_BET, p.chips));
    }
    this.message = rebuys
      ? `Nouvelle manche prête. ${rebuys} joueur(s) ont recavé ${START_CHIPS} jetons.`
      : 'Nouvelle manche prête.';
    this.changed();
    return ok();
  }

  // ---------- tours et timers ----------

  clearTimer() {
    clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = null;
  }

  armTimer(player) {
    clearTimeout(this.turnTimer);
    this.turnDeadline = Date.now() + this.turnMs;
    this.turnTimer = setTimeout(() => this.onTurnTimeout(player), this.turnMs);
    this.turnTimer.unref?.();
  }

  onTurnTimeout(player) {
    if (!this.isCurrent(player)) return;
    player.status = 'stood';
    this.nextTurn();
    this.message = `${player.name} a pris trop de temps. ${this.message}`;
    this.changed();
  }

  nextTurn() {
    this.clearTimer();
    let i = this.turn + 1;
    for (;;) {
      while (i < this.players.length && this.players[i].status !== 'active') i++;
      if (i >= this.players.length) return this.finishRound();
      const p = this.players[i];
      if (!p.connected) {
        // un joueur déconnecté reste automatiquement
        p.status = 'stood';
        i++;
        continue;
      }
      this.turn = i;
      this.message = `Au tour de ${p.name}.`;
      this.armTimer(p);
      return undefined;
    }
  }

  finishRound(note) {
    this.clearTimer();
    this.turn = -1;

    const needsDealer =
      !game.isBlackjack(this.dealer) && this.players.some((p) => p.status === 'stood');
    if (needsDealer) {
      while (game.dealerMustDraw(this.dealer)) this.dealer.push(this.draw());
    }

    for (const p of this.players) {
      if (p.hand.length === 0) continue;
      const { result, delta } = game.settle(p, this.dealer);
      p.result = result;
      p.delta = delta;
      p.chips += delta;
    }
    this.phase = 'finished';
    this.message = note || 'Manche terminée.';
  }

  // ---------- état public ----------

  publicState() {
    const turnPlayer = this.players[this.turn];
    const hideHole = this.phase === 'playing';
    const dealer = hideHole ? [this.dealer[0], null] : this.dealer;
    return {
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      round: this.round,
      message: this.message,
      turn: this.phase === 'playing' && turnPlayer ? turnPlayer.id : null,
      turnLeftMs: this.turnDeadline ? Math.max(0, this.turnDeadline - Date.now()) : null,
      turnMs: this.turnMs,
      dealer,
      dealerTotal: this.phase === 'finished' ? game.handValue(this.dealer).total : null,
      limits: { min: MIN_BET, max: MAX_BET, maxPlayers: MAX_PLAYERS },
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        chips: p.chips,
        bet: p.bet,
        hand: p.hand,
        total: p.hand.length ? game.handValue(p.hand).total : null,
        status: p.status,
        result: p.result,
        delta: p.delta,
        rebought: p.rebought,
        connected: p.connected,
        canDouble: this.isCurrent(p) && this.canDouble(p),
      })),
    };
  }

  destroy() {
    this.clearTimer();
    for (const p of this.players) clearTimeout(p.graceTimer);
  }
}

module.exports = { Room, MAX_PLAYERS, START_CHIPS, MIN_BET, MAX_BET, DEFAULT_BET, TURN_MS, GRACE_MS };
