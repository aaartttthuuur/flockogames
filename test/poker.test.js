'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const poker = require('../lib/poker');
const { PokerRoom } = require('../lib/poker-room');

const c = (r,s='♠') => ({r,s});

test('bestHand classe les quintes flush royales au-dessus des carrés', () => {
  const royal = [c('A','♠'),c('K','♠'),c('Q','♠'),c('J','♠'),c('10','♠'),c('2','♦'),c('3','♣')];
  const quads = [c('9','♠'),c('9','♥'),c('9','♦'),c('9','♣'),c('A','♣'),c('K','♦'),c('2','♠')];
  assert.equal(poker.bestHand(royal)[0], 8);
  assert.equal(poker.compareRank(poker.bestHand(royal),poker.bestHand(quads)) > 0,true);
});

test('bestHand détecte la quinte wheel A-2-3-4-5', () => {
  const wheel = [c('A','♠'),c('2','♥'),c('3','♦'),c('4','♣'),c('5','♠'),c('K','♦'),c('Q','♣')];
  assert.deepEqual(poker.bestHand(wheel),[4,5]);
});

test('bestHand compare les full houses par brelan puis paire', () => {
  const fullA = [c('A','♠'),c('A','♥'),c('A','♦'),c('K','♠'),c('K','♥'),c('2','♦'),c('3','♣')];
  const fullK = [c('K','♠'),c('K','♥'),c('K','♦'),c('A','♣'),c('A','♥'),c('2','♦'),c('3','♣')];
  assert.ok(poker.compareRank(poker.bestHand(fullA),poker.bestHand(fullK)) > 0);
});

function makeRoom() {
  const cards = [
    c('A','♠'), c('K','♠'), // Ana
    c('Q','♥'), c('J','♥'), // Ben
    c('2','♣'), c('3','♣'), c('4','♣'), // burn + flop
    c('5','♦'), // burn/turn
    c('6','♦'), // burn/river
    c('7','♦'), c('8','♦'), c('9','♦')
  ];
  const room = new PokerRoom('POK123',{newDeck:()=>cards.slice().reverse(),turnMs:60_000,graceMs:60_000});
  const a = room.addPlayer('Ana','socket-a').player;
  const b = room.addPlayer('Ben','socket-b').player;
  return {room,a,b};
}

test('la table distribue les blindes et masque les cartes privées des adversaires', () => {
  const {room,a,b}=makeRoom();
  assert.equal(room.start(a).ok,true);
  assert.equal(room.stage,'preflop');
  assert.equal(room.pot,30);
  assert.equal(room.currentBet,20);
  assert.equal(room.players[room.turn],a);
  const aState=room.publicState(a.id);
  const bState=room.publicState(b.id);
  assert.equal(aState.players.find(p=>p.id===a.id).holeCards.length,2);
  assert.equal(aState.players.find(p=>p.id===b.id).holeCards,null);
  assert.equal(bState.players.find(p=>p.id===b.id).holeCards.length,2);
  assert.equal(bState.players.find(p=>p.id===a.id).holeCards,null);
  room.destroy();
});

test('check/call préflop puis check du big blind distribuent le flop', () => {
  const {room,a,b}=makeRoom();
  room.start(a);
  assert.equal(room.act(a,'checkcall').ok,true);
  assert.equal(room.players[room.turn],b);
  assert.equal(room.act(b,'checkcall').ok,true);
  assert.equal(room.stage,'flop');
  assert.equal(room.board.length,3);
  assert.equal(room.pot,40);
  room.destroy();
});

test('se coucher attribue le pot à l’unique joueur restant', () => {
  const {room,a,b}=makeRoom();
  room.start(a);
  assert.equal(room.act(a,'fold').ok,true);
  assert.equal(room.phase,'finished');
  assert.equal(room.pot,0);
  assert.equal(a.chips,990);
  assert.equal(b.chips,1010);
  assert.equal(b.lastResult,'win');
  assert.equal(room.nextRound(a).ok,true);
  assert.equal(room.phase,'lobby');
  room.destroy();
});

test('une relance inférieure au minimum est refusée sauf tapis', () => {
  const {room,a}=makeRoom();
  room.start(a);
  assert.equal(room.act(a,'raise',30).ok,false);
  assert.equal(room.act(a,'raise',1000).ok,true);
  room.destroy();
});


test('les quatre tours de mise mènent à un abattage et distribuent le pot', () => {
  const {room,a,b}=makeRoom();
  room.start(a);
  let guard=0;
  while (room.phase === 'playing' && guard++ < 20) {
    const current=room.players[room.turn];
    assert.ok(current);
    assert.equal(room.act(current,'checkcall').ok,true);
  }
  assert.equal(room.phase,'finished');
  assert.equal(room.stage,'showdown');
  assert.equal(room.board.length,5);
  assert.equal(room.pot,0);
  assert.equal(a.chips + b.chips,2000);
  const aState=room.publicState(a.id);
  assert.ok(aState.players.find(p=>p.id===b.id).holeCards);
  room.destroy();
});
