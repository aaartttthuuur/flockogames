'use strict';

const crypto = require('node:crypto');

const SUITS = ['♣', '♦', '♥', '♠'];
const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const MAX_PLAYERS = 8;
const MIN_PLAYERS = 2;

function rankValue(rank) { return RANKS.indexOf(rank); }
function makeDeck() {
  const cards = SUITS.flatMap(suit => RANKS.map(rank => ({ suit, rank, id: suit + rank })));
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
    this.trick = null;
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
    this.players.forEach(p => p.hand.sort((a,b) => rankValue(a.rank)-rankValue(b.rank) || SUITS.indexOf(a.suit)-SUITS.indexOf(b.suit)));
    this.phase = 'playing';
    this.trick = null;
    this.passes = new Set();
    this.results = [];
    this.turn = this.players.findIndex(p => p.hand.some(c => c.rank === '3' && c.suit === '♣'));
    if (this.turn < 0) this.turn = 0;
    this.message = 'La partie commence. Le 3 de trèfle ouvre le jeu.';
    this.changed();
    return { ok:true };
  }
  isTurn(player) { return this.phase === 'playing' && this.players[this.turn] === player && !player.finished; }
  play(player, ids) {
    if (!this.isTurn(player)) return { ok:false, error:'Ce n’est pas ton tour.' };
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 4 || new Set(ids).size !== ids.length) return { ok:false, error:'Sélection de cartes invalide.' };
    const cards = ids.map(id => player.hand.find(c => c.id === id));
    if (cards.some(c => !c)) return { ok:false, error:'Une carte sélectionnée est introuvable.' };
    const combo = classify(cards);
    if (!combo) return { ok:false, error:'Joue une carte, une paire, un brelan ou un carré de même valeur.' };
    if (!this.trick && !this.results.length && this.players.every(p => p.hand.length === 13) && !cards.some(c => c.rank === '3' && c.suit === '♣')) return { ok:false, error:'Le premier pli doit contenir le 3 de trèfle.' };
    if (this.trick && (combo.count !== this.trick.count || combo.value <= this.trick.value)) return { ok:false, error:'Il faut jouer autant de cartes, avec une valeur supérieure.' };
    player.hand = player.hand.filter(c => !ids.includes(c.id));
    if (player.hand.length === 0) this.finishPlayer(player);
    this.trick = { count:combo.count, value:combo.value, rank:combo.rank, playerId:player.id, cards };
    this.passes.clear();
    this.message = player.name + ' joue ' + cards.length + ' carte(s).';
    this.advance();
    this.changed();
    return { ok:true };
  }
  pass(player) {
    if (!this.isTurn(player)) return { ok:false, error:'Ce n’est pas ton tour.' };
    if (!this.trick || this.trick.playerId === player.id) return { ok:false, error:'Tu dois jouer pour ouvrir un pli.' };
    this.passes.add(player.id);
    this.message = player.name + ' passe.';
    this.advance();
    this.changed();
    return { ok:true };
  }
  finishPlayer(player) {
    if (player.finished) return;
    player.finished = true;
    player.place = this.results.length;
    this.results.push({ id:player.id, name:player.name, place:player.place, role:roleFor(player.place, this.players.length) });
    this.message = player.name + ' termine ' + (player.place + 1) + 'e (' + roleFor(player.place) + ').';
    const remaining = this.players.filter(p => !p.finished);
    if (remaining.length === 1) this.finishPlayer(remaining[0]);
    if (this.results.length === this.players.length) {
      this.phase = 'finished';
      this.turn = -1;
      this.message = 'Manche terminée. ' + this.results[0].name + ' est Président !';
    }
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
    const leaderFinished = leader?.finished;
    const responders = leaderFinished ? active : active.filter(p => p.id !== this.trick?.playerId);
    if (this.trick && responders.length > 0 && responders.every(p => this.passes.has(p.id))) {
      this.trick = null;
      this.passes.clear();
      if (leaderFinished) {
        this.turn = this.players.indexOf(active[0]);
        this.message = active[0].name + ' récupère la main et peut relancer.';
      } else {
        this.turn = this.players.indexOf(leader);
        this.message = 'Pli remporté par ' + leader.name + '. À lui de relancer.';
      }
      return;
    }
    let next = this.turn;
    for (let i=0; i<this.players.length; i++) {
      next = (next + 1) % this.players.length;
      const p = this.players[next];
      if (!p.finished && !this.passes.has(p.id)) { this.turn = next; return; }
    }
    if (current && !current.finished) this.turn = this.players.indexOf(current);
  }
  nextRound(player) {
    if (player.id !== this.hostId) return { ok:false, error:'Seul l’hôte peut relancer.' };
    if (this.phase !== 'finished') return { ok:false, error:'La manche est encore en cours.' };
    this.phase = 'lobby';
    this.players.forEach(p => { p.hand=[]; p.finished=false; p.place=null; });
    this.trick = null; this.passes.clear(); this.results=[];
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
      this.trick=null; this.passes.clear(); this.message='Partie interrompue : pas assez de joueurs.';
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
      message:this.message, players:this.players.map(p => ({
        id:p.id,name:p.name,connected:p.connected,cardCount:p.hand.length,
        hand:p.id===viewerId ? p.hand : null,finished:p.finished,place:p.place,
        role:p.place===null ? null : roleFor(p.place, this.players.length)
      })),
      trick:this.trick ? { count:this.trick.count,rank:this.trick.rank,cards:this.trick.cards,playerId:this.trick.playerId,playerName:this.players.find(p=>p.id===this.trick.playerId)?.name } : null,
      passed:[...this.passes], results:this.results
    };
  }
  destroy() {}
}
module.exports = { PresidentRoom, MAX_PLAYERS, MIN_PLAYERS, classify, makeDeck };
