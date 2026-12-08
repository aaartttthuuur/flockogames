'use strict';

const crypto = require('node:crypto');

const SUITS = ['♣', '♦', '♥', '♠'];
const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const MAX_PLAYERS = 8;
const MIN_PLAYERS = 2;

function rankValue(rank) { return RANKS.indexOf(rank); }
function makeDeck() {
  const roundKey = crypto.randomBytes(6).toString('hex');
  const cards = SUITS.flatMap(suit => RANKS.map(rank => ({ suit, rank, id: roundKey + ':' + suit + rank })));
  for (let i = cards.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}
function classify(cards) {
  if (!Array.isArray(cards) || ![1, 2, 3, 4].includes(cards.length)) return null;
  if (!cards.every(c => c && RANKS.includes(c.rank))) return null;
  const rank = cards[0].rank;
  if (!cards.every(c => c.rank === rank)) return null;
  return { count: cards.length, value: rankValue(rank), rank };
}
function roleFor(place, total = 5) {
  if (place === 0) return 'Président';
  if (place === total - 1) return 'Trou du cul';
  if (total >= 4 && place === 1) return 'Vice-président';
  if (total >= 4 && place === total - 2) return 'Vice-trou du cul';
  return 'Neutre';
}

class PresidentRoom {
  constructor(code, onChange = () => {}) {
    this.code = code;
    this.onChange = onChange;
    this.players = [];
    this.hostId = null;
    this.phase = 'lobby';
    this.round = 0;
    this.deck = [];
    this.turn = 0;
    this.trick = null; this.orNothing = null;
    this.passes = new Set();
    this.message = 'En attente des joueurs.';
    this.results = [];
    this.lastActivity = Date.now();
  }
  touch() { this.lastActivity = Date.now(); }
  changed() { this.touch(); this.onChange(this); }
  findBySocket(id) { return this.players.find(p => p.socketId === id) || null; }
  addPlayer(name, socketId) {
    if (this.phase !== 'lobby') return { ok:false, error:'La partie a déjà commencé.' };
    if (this.players.length >= MAX_PLAYERS) return { ok:false, error:'Salon complet (8 joueurs maximum).' };
    if (this.players.some(p => p.name.toLowerCase() === name.toLowerCase())) return { ok:false, error:'Ce pseudo est déjà pris.' };
    const player = { id:crypto.randomBytes(5).toString('hex'), name, socketId, hand:[], connected:true, place:null, finished:false };
    this.players.push(player);
    if (!this.hostId) this.hostId = player.id;
    this.message = name + ' a rejoint la table.';
    this.changed();
    return { ok:true, player };
  }
  start(player) {
    if (player.id !== this.hostId) return { ok:false, error:'Seul l’hôte peut lancer la partie.' };
    if (this.phase !== 'lobby') return { ok:false, error:'La partie est déjà lancée.' };
    if (this.players.length < MIN_PLAYERS) return { ok:false, error:'Il faut au moins 2 joueurs.' };
    this.round++;
    this.deck = makeDeck();
    this.players.forEach(p => { p.hand = []; p.place = null; p.finished = false; });
    this.deck.forEach((card, i) => this.players[i % this.players.length].hand.push(card));
    const sortHand = (p) => p.hand.sort((a,b) => rankValue(a.rank)-rankValue(b.rank) || SUITS.indexOf(a.suit)-SUITS.indexOf(b.suit));
    this.players.forEach(sortHand);
    this.phase = 'playing'; this.played = false;
    this.trick = null; this.orNothing = null; this.revolution = false;
    this.passes = new Set();
    this.results = []; this.losers = [];
    // ÉCHANGE DES CARTES (à partir de la 2e manche, mêmes joueurs) : le Trou du cul donne ses 2 meilleures cartes au
    // Président, qui lui rend ses 2 plus faibles ; à 4 joueurs ou plus, le Vice-trou donne 1 carte au Vice-président.
    const prev = (this.lastOrder || []).map(id => this.players.find(p => p.id === id));
    this.firstRound = !(prev.length === this.players.length && prev.every(Boolean) && prev.length >= 2);
    if (!this.firstRound) {
      const n = prev.length, swaps = [], give = (from, to, k, best) => {
        const cards = best ? from.hand.slice(-k) : from.hand.slice(0, k);
        from.hand = from.hand.filter(c => !cards.includes(c)); to.hand.push(...cards); return cards.map(c => c.rank + c.suit).join(' ');
      };
      const pairs = [[prev[n - 1], prev[0], 2]]; if (n >= 4) pairs.push([prev[n - 2], prev[1], 1]);
      for (const [low, high, k] of pairs) { const g1 = give(low, high, k, true), g2 = give(high, low, k, false); swaps.push(low.name + ' donne ' + g1 + ' à ' + high.name + ', qui rend ' + g2); }
      this.players.forEach(sortHand);
      this.turn = this.players.indexOf(prev[n - 1]);
      this.message = 'Manche ' + this.round + ' — échange des cartes : ' + swaps.join(' · ') + '. ' + prev[n - 1].name + ' (Trou du cul) commence.';
    } else {
      this.turn = this.players.findIndex(p => p.hand.some(c => c.rank === 'Q' && c.suit === '♥'));
      if (this.turn < 0) this.turn = 0;
      this.message = 'La partie commence. La dame de cœur ouvre le jeu.';
    }
    this.changed();
    return { ok:true };
  }
  // RÉVOLUTION : après un carré, l'ordre des cartes s'inverse (le 3 devient la plus forte) jusqu'au prochain carré
  val(rank) { return this.revolution ? RANKS.length - 1 - rankValue(rank) : rankValue(rank); }
  topRank() { return this.revolution ? '3' : '2'; }
  // Un joueur qui doit ouvrir un pli alors qu'il n'a plus que la carte la plus forte (2, ou 3 en révolution) ne peut pas
  // finir dessus : il est éliminé et classé dernier.
  checkStuck() {
    for (let guard = 0; guard < this.players.length && this.phase === 'playing'; guard++) {
      const p = this.players[this.turn];
      if (!p || p.finished || !p.hand.length || !p.hand.every(c => c.rank === this.topRank()) || (this.trick && this.trick.playerId !== p.id)) return;
      p.finished = true; (this.losers ||= []).push(p);
      this.message = p.name + ' n’a plus que des ' + this.topRank() + ' et ne peut pas finir dessus : il termine dernier.';
      this.trick = null; this.orNothing = null; this.passes.clear();
      const active = this.players.filter(q => !q.finished);
      if (active.length <= 1) { if (active[0]) this.finishPlayer(active[0]); else this.finishPlayer(p); return; }
      let i = this.turn; do { i = (i + 1) % this.players.length; } while (this.players[i].finished); this.turn = i;
    }
  }
  isTurn(player) {
 return this.phase === 'playing' && this.players[this.turn] === player && !player.finished; }
  play(player, ids) {
    if (!this.isTurn(player)) return { ok:false, error:'Ce n’est pas ton tour.' };
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 4 || new Set(ids).size !== ids.length) return { ok:false, error:'Sélection de cartes invalide.' };
    const cards = ids.map(id => player.hand.find(c => c.id === id));
    if (cards.some(c => !c)) return { ok:false, error:'Une carte sélectionnée est introuvable.' };
    const combo = classify(cards);
    if (!combo) return { ok:false, error:'Joue une carte, une paire, un brelan ou un carré de même valeur.' };
    if (this.firstRound && !this.played && !cards.some(c => c.rank === 'Q' && c.suit === '♥')) return { ok:false, error:'Le premier pli doit contenir la dame de cœur.' };
    const v = this.val(combo.rank);
    if (this.trick) {
      if (combo.count !== this.trick.count) return { ok:false, error:'Il faut jouer autant de cartes que le pli (' + this.trick.count + ').' };
      if (this.orNothing && combo.rank !== this.orNothing) return { ok:false, error:this.orNothing + ' ou rien : joue un ' + this.orNothing + ' ou passe.' };
      if (v < this.trick.value) return { ok:false, error:'Il faut une valeur égale ou supérieure' + (this.revolution ? ' (révolution : ordre inversé, le 3 est la plus forte)' : '') + '.' };
    }
    if (combo.rank === this.topRank() && player.hand.length === ids.length) return { ok:false, error:'Tu ne peux pas terminer la manche avec un ' + this.topRank() + ' (la carte la plus forte).' };
    const equal = !!(this.trick && v === this.trick.value);
    this.played = true;
    player.hand = player.hand.filter(c => !ids.includes(c.id));
    if (player.hand.length === 0) this.finishPlayer(player);
    this.trick = { count:combo.count, value:v, rank:combo.rank, playerId:player.id, cards };
    this.passes.clear();
    this.orNothing = equal ? combo.rank : null;
    let extra = equal ? ' — ' + combo.rank + ' ou rien !' : '';
    if (combo.count === 4) { this.revolution = !this.revolution; extra = this.revolution ? ' — RÉVOLUTION ! L’ordre des cartes s’inverse.' : ' — CONTRE-RÉVOLUTION ! Retour à l’ordre normal.'; }
    if (combo.rank === this.topRank() || combo.count === 4) {
      this.trick = null; this.orNothing = null;
      this.passes.clear();
      this.turn = this.players.indexOf(player);
      this.message = player.name + (combo.count === 4 ? ' pose un carré de ' + combo.rank : ' pose un ' + combo.rank) + ' : il remporte le pli et rejoue.' + extra;
    } else {
      this.message = player.name + ' joue ' + cards.length + ' carte(s).' + extra;
      this.advance();
    }
    this.checkStuck();
    this.changed();
    return { ok:true };
  }
  canCutSquare(player) {
    if (!this.trick || this.trick.playerId === player.id || player.finished) return false;
    const needed = 4 - this.trick.cards.length;
    if (needed < 1 || needed > 3) return false;
    return player.hand.filter(c => c.rank === this.trick.rank).length >= needed;
  }
  cutSquare(player, ids) {
    if (this.phase !== 'playing' || !this.trick || player.finished || this.trick.playerId === player.id) return { ok:false, error:'Aucun carré ne peut être coupé maintenant.' };
    if (!Array.isArray(ids) || ids.length !== 4 - this.trick.cards.length || new Set(ids).size !== ids.length) return { ok:false, error:'Sélectionne exactement les cartes nécessaires pour compléter le carré.' };
    const cards = ids.map(id => player.hand.find(c => c.id === id));
    if (cards.some(c => !c || c.rank !== this.trick.rank)) return { ok:false, error:'Il faut compléter le carré avec la même valeur.' };
    player.hand = player.hand.filter(c => !ids.includes(c.id));
    const rank = this.trick.rank;
    this.trick = null; this.orNothing = null;
    this.passes.clear();
    if (player.hand.length === 0) this.finishPlayer(player);
    if (this.phase === 'playing') this.turn = this.players.indexOf(player);
    this.revolution = !this.revolution;
    this.message = player.name + ' coupe le tour et complète le carré de ' + rank + ' ! Il remporte le pli.' + (this.revolution ? ' RÉVOLUTION : l’ordre des cartes s’inverse.' : ' CONTRE-RÉVOLUTION : retour à l’ordre normal.');
    if (this.phase === 'playing') this.advanceAfterCut = true;
    this.checkStuck();
    this.changed();
    return { ok:true };
  }
  pass(player) {
    if (!this.isTurn(player)) return { ok:false, error:'Ce n’est pas ton tour.' };
    if (!this.trick || this.trick.playerId === player.id) return { ok:false, error:'Tu dois jouer pour ouvrir un pli.' };
    this.passes.add(player.id);
    this.message = player.name + ' passe.';
    this.advance();
    this.checkStuck();
    this.changed();
    return { ok:true };
  }
  finishPlayer(player) {
    if (player.finished) return;
    player.finished = true;
    player.place = this.results.length;
    this.results.push({ id:player.id, name:player.name, place:player.place, role:roleFor(player.place, this.players.length) });
    this.message = player.name + ' termine ' + (player.place + 1) + 'e (' + roleFor(player.place, this.players.length) + ').';
    const remaining = this.players.filter(p => !p.finished);
    if (remaining.length === 1) this.finishPlayer(remaining[0]);
    if (this.results.length + (this.losers || []).length === this.players.length && this.phase !== 'finished') {
      // ceux qui étaient bloqués avec uniquement la carte la plus forte finissent derniers (le premier bloqué est le Trou du cul)
      for (const l of (this.losers || []).slice().reverse()) { l.place = this.results.length; this.results.push({ id:l.id, name:l.name, place:l.place, role:roleFor(l.place, this.players.length) }); }
      this.phase = 'finished';
      this.turn = -1;
      this.lastOrder = this.results.map(r => r.id);
      this.message = 'Manche terminée. ' + this.results[0].name + ' est Président ! Échange des cartes à la prochaine manche.';
    }
  }
  hasHigherCombo(player) {
    if (!this.trick || player.finished || player.id === this.trick.playerId) return false;
    const needed = this.trick.count;
    const counts = new Map();
    for (const card of player.hand) counts.set(card.rank, (counts.get(card.rank) || 0) + 1);
    return [...counts].some(([rank,count]) => count >= needed && (this.orNothing ? rank === this.orNothing : this.val(rank) >= this.trick.value));
  }
  advance() {
    if (this.phase !== 'playing') return;
    const active = this.players.filter(p => !p.finished);
    if (active.length <= 1) {
      if (active[0]) this.finishPlayer(active[0]);
      this.phase = 'finished';
      this.turn = -1;
      return;
    }
    const leader = this.players.find(p => p.id === this.trick?.playerId);
    if (this.trick) {
      const responders = active.filter(p => p.id !== this.trick.playerId);
      if (responders.length && responders.every(p => this.passes.has(p.id))) {
        this.trick = null; this.orNothing = null;
        this.passes.clear();
        const nextLeader = leader && !leader.finished ? leader : active[0];
        this.turn = this.players.indexOf(nextLeader);
        this.message = 'Pli remporté par ' + nextLeader.name + '. Il relance.';
        return;
      }
    }
    let next = this.turn;
    for (let i=0; i<this.players.length; i++) {
      next = (next + 1) % this.players.length;
      const p = this.players[next];
      if (!p || p.finished || this.passes.has(p.id)) continue;
      // retour à celui qui a posé le pli et tous les autres ont passé (même automatiquement) : il remporte le pli et relance
      if (this.trick && p.id === this.trick.playerId && active.filter(q => q.id !== p.id).every(q => this.passes.has(q.id))) {
        this.trick = null; this.orNothing = null; this.passes.clear(); this.turn = next;
        this.message = 'Pli remporté par ' + p.name + '. Il relance.';
        return;
      }
      if (this.trick && p.id !== this.trick.playerId && !this.hasHigherCombo(p) && !this.canCutSquare(p)) {
        this.passes.add(p.id);
        this.message = p.name + ' n’a aucun coup possible : passe automatiquement.';
        continue;
      }
      this.turn = next;
      return;
    }
    if (this.trick) {
      this.trick = null; this.orNothing = null;
      this.passes.clear();
      const nextLeader = leader && !leader.finished ? leader : active[0];
      this.turn = this.players.indexOf(nextLeader);
      this.message = 'Tous les joueurs passent. ' + nextLeader.name + ' remporte le pli.';
    } else {
      this.turn = this.players.indexOf(active[0]);
    }
  }
  nextRound(player) {
    if (player.id !== this.hostId) return { ok:false, error:'Seul l’hôte peut relancer.' };
    if (this.phase !== 'finished') return { ok:false, error:'La manche est encore en cours.' };
    this.phase = 'lobby';
    this.players.forEach(p => { p.hand=[]; p.finished=false; p.place=null; });
    this.trick = null; this.orNothing = null; this.passes.clear(); this.results=[];
    this.message = 'Nouvelle manche prête.';
    this.changed();
    return { ok:true };
  }
  removePlayer(player) {
    const index = this.players.indexOf(player);
    if (index < 0) return;
    this.players.splice(index,1);
    if (this.hostId === player.id) this.hostId = this.players[0]?.id || null;
    if (this.phase === 'playing' && this.players.length < 2) {
      this.phase = 'lobby'; this.players.forEach(p => { p.hand=[]; p.finished=false; });
      this.trick=null; this.orNothing=null; this.passes.clear(); this.message='Partie interrompue : pas assez de joueurs.';
    } else if (this.phase === 'playing' && !player.finished) {
      this.finishPlayer(player);
      this.turn = this.players.length ? Math.max(0, Math.min(this.turn, this.players.length-1)) : -1;
    }
    this.changed();
  }
  publicState(viewerId) {
    return {
      code:this.code, phase:this.phase, round:this.round, hostId:this.hostId,
      turn:this.phase==='playing' ? this.players[this.turn]?.id || null : null,
      revolution:!!this.revolution, orNothing:this.orNothing || null, firstRound:!!this.firstRound,
      message:this.message, players:
this.players.map(p => ({
        id:p.id,name:p.name,connected:p.connected,cardCount:p.hand.length,
        hand:p.id===viewerId ? p.hand : null,finished:p.finished,place:p.place,
        role:p.place===null ? null : roleFor(p.place, this.players.length)
      })),
      trick:this.trick ? { count:this.trick.count,rank:this.trick.rank,cards:this.trick.cards,playerId:this.trick.playerId,playerName:this.players.find(p=>p.id===this.trick.playerId)?.name } : null,
      passed:[...this.passes], canCutSquare:this.players.filter(p => this.canCutSquare(p)).map(p => p.id), results:this.results
    };
  }
  destroy() {}
}
module.exports = { PresidentRoom, MAX_PLAYERS, MIN_PLAYERS, classify, makeDeck };
