'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Sim, B, J } = require('../lib/brawl/sim');
const { LEVELS } = require('../lib/brawl/levels');

const run = (s, n) => { for (let i = 0; i < n; i++) s.step(); };

test('baston : un combattant tient debout sur chaque arène', () => {
  for (const l of LEVELS) {
    const s = new Sim(l.id); const f = s.add(1, 0); run(s, 180);
    const pe = f.get(J.PE), head = f.get(J.HEAD);
    assert.ok(f.alive, l.id);
    assert.ok(head[1] > pe[1] + 0.5, l.id + ' debout');
  }
});

test('baston : les coups assomment, on peut agripper, soulever et jeter', () => {
  const s = new Sim('ring'); const a = s.add(1, 0), b = s.add(2, 1); run(s, 30);
  s.hit(b, J.HEAD, 0, 0, 0, 80, a); assert.ok(b.ko > 0);
  // place les deux au centre du ring, la victime juste devant
  const move = (f, x, z) => { const p = f.get(J.PE); for (let i = 0; i < 45; i += 3) { f.P[i] += x - p[0]; f.P[i + 2] += z - p[2]; } f.O.set(f.P); };
  a.yaw = 0; move(a, 0, -0.5); move(b, 0, 0.35); run(s, 20);
  a.inp = { mx: 0, mz: 0.01, b: B.armL | B.armR };
  for (let i = 0; i < 120 && !(a.grips[0] && a.grips[1]); i++) s.step();
  assert.ok(a.grips[0] || a.grips[1], 'agrippé');
  a.inp = { mx: 0, mz: 0.01, b: B.armL | B.armR | B.jump }; run(s, 60); assert.ok(a.lift);
  const before = b.get(J.PE);
  a.inp = { mx: 0, mz: 0.01, b: B.armL | B.armR | B.jump | B.punch }; s.step(); a.inp = { mx: 0, mz: 0, b: 0 };
  assert.ok(s.events.some(e => e.e === 'throw' && e.id === 1));
  assert.ok(!a.grips[0] && !a.grips[1]);
  run(s, 30);
  const after = b.get(J.PE);
  assert.ok(Math.hypot(after[0] - before[0], after[2] - before[2]) > 1.5, 'projeté');
});

test('baston : salon en ligne, bots et manche complète', async () => {
  const { Hub } = require('../lib/brawl/hub');
  const hub = new Hub();
  const msgs = []; let bin = 0;
  const ws = { readyState: 1, bufferedAmount: 0, handlers: {}, on(e, f) { this.handlers[e] = f; }, send(d) { if (typeof d === 'string') msgs.push(JSON.parse(d)); else bin++; } };
  hub.connect(ws);
  const say = (m) => ws.handlers.message(Buffer.from(JSON.stringify(m)), false);
  say({ t: 'create', cfg: { pub: true, bots: 3 }, players: [{ name: 'Moi', color: '#ff5a5f' }] });
  const room = [...hub.rooms.values()][0];
  assert.equal(room.players.size, 4);
  say({ t: 'start' });
  assert.equal(room.state, 'count');
  await new Promise(r => setTimeout(r, 300));
  assert.ok(bin > 0, 'instantanés binaires envoyés');
  assert.ok(msgs.some(m => m.t === 'level') && msgs.some(m => m.t === 'room'));
  // fin de manche forcée : tous sauf un tombent
  room.state = 'fight';
  for (const f of room.sim.fighters.slice(1)) for (let i = 1; i < 45; i += 3) f.P[i] -= 30;
  for (let i = 0; i < 5; i++) room.tick();
  assert.equal(room.state, 'round');
  assert.equal([...room.players.values()].reduce((s, p) => s + p.wins, 0), 1);
  ws.handlers.close(); hub.close();
  assert.equal(room.players.size, 0);
});
