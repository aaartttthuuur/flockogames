'use strict';

// FLOCKO BASTON — salons en ligne (WebSocket). Le serveur simule tout à 60 Hz et diffuse l'état à 30 Hz (binaire Int16).
// Un même navigateur peut amener plusieurs joueurs (clavier + manettes) : chaque joueur local est un « pid » distinct.
// Manches : le dernier debout gagne la manche ; le premier à N manches gagne la partie. Entre deux parties,
// tout le monde se défoule dans un salon d'attente où l'on réapparaît après une chute.

const crypto = require('node:crypto');
const { Sim, B, J } = require('./sim');
const { LEVELS, LOBBY_ID } = require('./levels');

const MAX_FIGHTERS = 10, MAX_LOCAL = 4, MAX_ROOMS = 40;
const COLORS = ['#ff5a5f', '#3b82f6', '#22c55e', '#facc15', '#a855f7', '#f97316', '#14b8a6', '#ec4899', '#f1f5f9', '#64748b', '#84cc16', '#0ea5e9'];
const HATS = ['aucun', 'casquette', 'bonnet', 'couronne', 'haut-de-forme', 'antenne', 'crete', 'oreilles'];
const BOT_NAMES = ['Bouboule', 'Gélatine', 'Patapouf', 'Moelleux', 'Flan', 'Guimauve', 'Pudding', 'Tofu', 'Mochi', 'Bibendum'];
const STATE = { lobby: 0, count: 1, fight: 2, round: 3, match: 4 };
const ROUND_TIME = 150;

const clean = (v, n = 16) => String(typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n).trim();
const now = () => performance.now() / 1000;

class Room {
  constructor(hub, code, cfg) {
    this.hub = hub; this.code = code;
    this.cfg = { pub: cfg.pub !== false, wins: Math.max(1, Math.min(9, +cfg.wins || 3)), level: LEVELS.some(l => l.id === cfg.level) ? cfg.level : 'random', bots: 0 };
    this.players = new Map();   // pid -> joueur
    this.clients = new Set();
    this.seq = 0; this.host = null; this.state = 'lobby'; this.until = 0; this.round = 0; this.lastWinner = null; this.chat = [];
    this.newSim(LOBBY_ID, true);
    this.emptySince = now();
  }
  newSim(levelId, lobby) {
    this.sim = new Sim(levelId); this.sim.respawn = lobby;
    let slot = 0;
    for (const p of this.players.values()) {
      p.fighter = null;
      if (lobby || !p.spect) { p.fighter = this.sim.add(p.id, slot++); p.fighter.pid = p.id; }
    }
    this.levelMsg();
  }
  levelMsg(to) {
    const L = this.sim.level;
    const m = { t: 'level', id: L.id, name: L.name, sky: L.sky, cam: L.cam, boxes: L.boxes, lobby: this.sim.respawn };
    if (to) this.hub.send(to, m); else this.all(m);
  }
  all(m) { const s = typeof m === 'string' ? m : JSON.stringify(m); for (const ws of this.clients) if (ws.readyState === 1) ws.send(s); }
  info() { return { code: this.code, n: this.players.size, max: MAX_FIGHTERS, state: this.state, host: this.players.get(this.host)?.name || '', wins: this.cfg.wins }; }
  roster() {
    this.all({
      t: 'room', code: this.code, host: this.host, state: this.state, cfg: this.cfg, round: this.round,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, hat: p.hat, wins: p.wins, bot: p.bot ? 1 : 0, spect: p.spect ? 1 : 0, ko: p.kos, out: p.outs })),
    });
    this.hub.pushList();
  }
  say(from, txt) { const m = { t: 'chat', from: from ? from.name : null, color: from ? from.color : null, txt }; this.chat.push(m); if (this.chat.length > 30) this.chat.shift(); this.all(m); }
  freeColor(want) {
    const used = new Set([...this.players.values()].map(p => p.color));
    if (COLORS.includes(want) && !used.has(want)) return want;
    return COLORS.find(c => !used.has(c)) || COLORS[this.seq % COLORS.length];
  }
  addPlayer(ws, o, bot) {
    if (this.players.size >= MAX_FIGHTERS) return null;
    const id = ++this.seq;
    const p = { id, ws, bot: !!bot, name: clean(o.name) || (bot ? 'Bot' : 'Joueur'), color: this.freeColor(o.color), hat: HATS.includes(o.hat) ? o.hat : HATS[id % HATS.length], wins: 0, kos: 0, outs: 0, spect: false, fighter: null, ai: bot ? { t: 0, target: null, mx: 0, mz: 0, b: 0, next: 0 } : null };
    // pseudo unique dans le salon
    const names = new Set([...this.players.values()].map(q => q.name));
    if (names.has(p.name)) { let i = 2; while (names.has(p.name + ' ' + i)) i++; p.name = (p.name + ' ' + i).slice(0, 18); }
    this.players.set(id, p);
    if (this.state === 'lobby' || this.state === 'match') { p.fighter = this.sim.add(id, this.players.size - 1); p.fighter.pid = id; }
    else p.spect = true;   // arrive en cours de manche : regarde jusqu'à la suivante
    if (!bot && !this.host) this.host = id;
    this.emptySince = 0;
    this.say(null, p.name + (bot ? ' (bot) entre dans l’arène' : ' rejoint la bagarre'));
    this.roster();
    return p;
  }
  removePlayer(p) {
    this.players.delete(p.id); if (p.fighter) this.sim.remove(p.id);
    if (this.host === p.id) { const h = [...this.players.values()].find(q => !q.bot); this.host = h ? h.id : null; }
    this.say(null, p.name + ' est parti');
    if (![...this.players.values()].some(q => !q.bot)) { for (const q of [...this.players.values()]) { this.players.delete(q.id); } this.emptySince = now(); }
    this.checkEnd();
    this.roster();
  }
  setBots(n) {
    n = Math.max(0, Math.min(MAX_FIGHTERS - 1, n | 0));
    const bots = [...this.players.values()].filter(p => p.bot);
    while (bots.length > n) { const b = bots.pop(); this.removePlayer(b); }
    let i = bots.length;
    while (i < n && this.players.size < MAX_FIGHTERS) {
      const used = new Set([...this.players.values()].map(p => p.name));
      const name = BOT_NAMES.find(x => !used.has(x)) || 'Bot';
      this.addPlayer(null, { name }, true); i++;
    }
    this.cfg.bots = [...this.players.values()].filter(p => p.bot).length;
    this.roster();
  }
  start() {
    if (this.state !== 'lobby') return;
    if (this.players.size < 2) return 'Il faut au moins 2 combattants (ajoute des bots si besoin).';
    for (const p of this.players.values()) { p.wins = 0; p.kos = 0; p.outs = 0; }
    this.round = 0; this.nextRound();
  }
  nextRound() {
    this.round++;
    for (const p of this.players.values()) p.spect = false;
    const pick = this.cfg.level === 'random' ? LEVELS[Math.floor(Math.random() * LEVELS.length)].id : this.cfg.level;
    this.newSim(pick, false);
    this.state = 'count'; this.until = now() + 3.2;
    this.roster();
  }
  checkEnd() {
    if (this.state !== 'fight') return;
    const alive = this.sim.alive();
    if (alive.length > 1) return;
    const w = alive[0] ? this.players.get(alive[0].pid) : null;
    if (w) w.wins++;
    this.lastWinner = w ? w.id : null;
    const champ = w && w.wins >= this.cfg.wins;
    this.state = champ ? 'match' : 'round'; this.until = now() + (champ ? 7 : 4);
    this.all({ t: 'ev', list: [{ e: champ ? 'champion' : 'winner', id: w ? w.id : 0 }] });
    this.roster();
  }
  input(ws, d) {
    if (!Array.isArray(d)) return;
    for (const row of d.slice(0, MAX_LOCAL)) {
      if (!Array.isArray(row)) continue;
      const [pid, mx, mz, b] = row.map(Number);
      const p = this.players.get(pid); if (!p || p.ws !== ws || !p.fighter) continue;
      if (![mx, mz].every(Number.isFinite)) continue;
      const L = Math.hypot(mx, mz), k = L > 1 ? 1 / L : 1;
      p.fighter.inp = { mx: mx * k, mz: mz * k, b: (b | 0) & 127 };
    }
  }
  tick() {
    const t = now();
    if (this.state === 'count' && t >= this.until) { this.state = 'fight'; this.until = t + ROUND_TIME; this.all({ t: 'ev', list: [{ e: 'go' }] }); this.roster(); }
    else if (this.state === 'fight' && t >= this.until) {
      // temps écoulé : manche nulle
      this.state = 'round'; this.until = t + 3; this.lastWinner = null; this.all({ t: 'ev', list: [{ e: 'winner', id: 0, draw: 1 }] }); this.roster();
    } else if (this.state === 'round' && t >= this.until) this.nextRound();
    else if (this.state === 'match' && t >= this.until) { this.state = 'lobby'; this.newSim(LOBBY_ID, true); this.roster(); }

    const frozen = this.state === 'count';
    for (const p of this.players.values()) {
      if (!p.fighter) continue;
      if (p.bot) this.think(p);
      if (frozen) p.fighter.inp = { mx: 0, mz: 0, b: 0 };
    }
    this.sim.step(); this.frame = (this.frame || 0) + 1;   // compteur continu : ne repart pas à 0 à chaque manche
    const evs = this.sim.events; this.sim.events = [];
    for (const e of evs) {
      if (e.e === 'ko') { const by = this.players.get(this.sim.fighters.find(f => f.id === e.by)?.pid); if (by) by.kos++; }
      if (e.e === 'out' && !e.re) { const by = this.sim.fighters.find(f => f.id === e.by); const pb = by && this.players.get(by.pid); if (pb) pb.outs++; this.checkEnd(); }
    }
    if (evs.length) this.all({ t: 'ev', list: evs });
    if (this.frame % 2 === 0) {
      const left = this.state === 'fight' || this.state === 'count' ? Math.max(0, Math.ceil(this.until - t)) : 0;
      const snap = this.sim.snapshot([1, this.frame & 0x7fff, STATE[this.state], left]);
      const buf = Buffer.from(snap.buffer, snap.byteOffset, snap.byteLength);
      for (const ws of this.clients) if (ws.readyState === 1 && ws.bufferedAmount < 256 * 1024) ws.send(buf);
    }
  }

  // ---------- bots ----------
  think(p) {
    const f = p.fighter, ai = p.ai, sim = this.sim, t = sim.t;
    if (!f.alive) return;
    if (t < ai.next) { f.inp = { mx: ai.mx, mz: ai.mz, b: ai.b }; return; }
    if (this.state === 'fight' && this.until - performance.now() / 1000 > ROUND_TIME - 1.2) { f.inp = { mx: 0, mz: 0, b: 0 }; return; }   // temps de réaction au coup d'envoi
    ai.next = t + 0.1 + Math.random() * 0.08;
    const me = f.get(J.PE);
    const others = sim.fighters.filter(o => o !== f && o.alive);
    if (!ai.target || !ai.target.alive || Math.random() < 0.02) {
      ai.target = others.sort((a, b) => dist(a.get(J.PE), me) - dist(b.get(J.PE), me))[0] || null;
    }
    let mx = 0, mz = 0, b = 0;
    const g = sim.world;
    const T = ai.target;
    const holding = f.holding();
    if (holding) {
      // porte sa victime vers le bord le plus proche et la jette
      const edge = nearestEdge(g, me);
      mx = edge[0] - me[0]; mz = edge[2] - me[2];
      b = B.armL | B.armR | B.jump;
      if (Math.hypot(mx, mz) < 1.6 || Math.random() < 0.01) b |= B.punch;
    } else if (T) {
      const tp = T.get(J.PE), dx = tp[0] - me[0], dz = tp[2] - me[2], d = Math.hypot(dx, dz);
      mx = dx; mz = dz;
      if (d > 3) b |= B.run;
      if (d < 1.5) {
        if (T.ko > 0 || (Math.random() < 0.15)) b |= B.armL | B.armR;
        else if (Math.random() < 0.55) b |= B.punch;
        else if (Math.random() < 0.15) b |= B.kick;
        if (d < 0.7) { mx *= 0.2; mz *= 0.2; }
      }
    } else {
      mx = Math.sin(t * 0.3 + f.id); mz = Math.cos(t * 0.3 + f.id);
    }
    // ne pas marcher dans le vide (sauf en portant quelqu'un près du bord)
    const L = Math.hypot(mx, mz) || 1;
    const ahead = g.groundAt(me[0] + mx / L * 1.0, me[2] + mz / L * 1.0, me[1] + 0.3, -0.1);
    // une corde ou un muret fin n'est pas un sol : on ne marche pas par-dessus
    const solid = ahead && ahead.box.h[0] > 0.3 && ahead.box.h[2] > 0.3 && (!f.grounded || ahead.y > f.grounded.y - 0.6);
    if (!solid && !holding) { const c = centerOf(g); mx = c[0] - me[0]; mz = c[2] - me[2]; b &= ~B.run; }
    // pendu : grimper
    if (!f.grounded && f.grips.some(q => q && q.kind === 'w')) { b = B.armL | B.armR | B.jump; }
    else if (!f.grounded && f.airT > 0.25 && !holding) b |= B.armL | B.armR;   // en chute : tente de s'agripper
    const n = Math.hypot(mx, mz) || 1;
    ai.mx = mx / n; ai.mz = mz / n; ai.b = b;
    if (f.ko > 0) ai.b = Math.random() < 0.3 ? B.punch : 0;
    f.inp = { mx: ai.mx, mz: ai.mz, b: ai.b };
  }
}

function dist(a, b) { return Math.hypot(a[0] - b[0], a[2] - b[2]); }
function centerOf(w) {
  const big = w.boxes.reduce((a, b) => (b.h[0] * b.h[2] > a.h[0] * a.h[2] ? b : a));
  return big.c;
}
function nearestEdge(w, p) {
  const g = w.groundAt(p[0], p[2], p[1] + 0.3);
  if (!g) return p;
  const b = g.box, c = b.c, h = b.h;
  const cands = [[c[0] - h[0], p[1], p[2]], [c[0] + h[0], p[1], p[2]], [p[0], p[1], c[2] - h[2]], [p[0], p[1], c[2] + h[2]]];
  return cands.sort((a, q) => dist(a, p) - dist(q, p))[0];
}

class Hub {
  constructor() {
    this.rooms = new Map();
    this.last = now(); this.acc = 0;
    this.timer = setInterval(() => this.loop(), 1000 / 120);
    this.timer.unref?.();
  }
  send(ws, m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
  list() { return [...this.rooms.values()].filter(r => r.cfg.pub && r.players.size).map(r => r.info()); }
  pushList() {
    if (this._listT) return;
    this._listT = setTimeout(() => {
      this._listT = null; const m = JSON.stringify({ t: 'rooms', list: this.list() });
      for (const ws of this.idle || []) if (ws.readyState === 1) ws.send(m);
    }, 300);
  }
  loop() {
    const t = now(); this.acc += Math.min(0.25, t - this.last); this.last = t;
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60;
      for (const [code, r] of this.rooms) {
        if (!r.players.size) { if (t - r.emptySince > 90) this.rooms.delete(code); continue; }
        try { r.tick(); } catch (e) { console.error('Baston tick:', e); }
      }
    }
  }
  connect(ws) {
    ws.local = new Set(); ws.room = null; ws.hits = [];
    (this.idle ||= new Set()).add(ws);
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const t = now(); ws.hits = ws.hits.filter(x => t - x < 1); if (ws.hits.length > 90) return; ws.hits.push(t);
      let m; try { m = JSON.parse(data.toString()); } catch { return; }
      if (!m || typeof m !== 'object') return;
      try { this.on(ws, m); } catch (e) { console.error('Baston msg:', e); }
    });
    ws.on('close', () => { this.idle.delete(ws); this.leave(ws); });
    this.send(ws, { t: 'hello', levels: LEVELS.map(l => ({ id: l.id, name: l.name })), colors: COLORS, hats: HATS, max: MAX_FIGHTERS });
    this.send(ws, { t: 'rooms', list: this.list() });
  }
  leave(ws) {
    const r = ws.room; if (!r) return;
    for (const pid of ws.local) { const p = r.players.get(pid); if (p) r.removePlayer(p); }
    ws.local.clear(); r.clients.delete(ws); ws.room = null; this.idle.add(ws);
  }
  newCode() { for (let i = 0; i < 50; i++) { const c = crypto.randomBytes(3).toString('hex').toUpperCase(); if (!this.rooms.has(c)) return c; } return null; }
  enter(ws, r, players) {
    this.leave(ws);
    ws.room = r; r.clients.add(ws); this.idle.delete(ws);
    this.send(ws, { t: 'joined', code: r.code });
    r.levelMsg(ws);
    for (const c of r.chat.slice(-10)) this.send(ws, c);
    for (const o of (Array.isArray(players) ? players : []).slice(0, MAX_LOCAL)) this.addLocal(ws, o);
    r.roster();
  }
  addLocal(ws, o) {
    const r = ws.room; if (!r || ws.local.size >= MAX_LOCAL) return;
    const p = r.addPlayer(ws, o || {}, false);
    if (!p) return this.send(ws, { t: 'err', msg: 'Salon complet (' + MAX_FIGHTERS + ' combattants max).' });
    ws.local.add(p.id);
    this.send(ws, { t: 'added', pid: p.id, slot: Number(o?.slot) || 0 });
  }
  on(ws, m) {
    const r = ws.room;
    switch (m.t) {
      case 'list': return this.send(ws, { t: 'rooms', list: this.list() });
      case 'ping': return this.send(ws, { t: 'pong', c: m.c });
      case 'create': {
        if (this.rooms.size >= MAX_ROOMS) return this.send(ws, { t: 'err', msg: 'Trop de salons ouverts, réessaie plus tard.' });
        const code = this.newCode(); if (!code) return;
        const room = new Room(this, code, m.cfg || {});
        this.rooms.set(code, room);
        this.enter(ws, room, m.players);
        if (+m.cfg?.bots > 0) room.setBots(+m.cfg.bots);
        return;
      }
      case 'join': {
        const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        const room = this.rooms.get(code);
        if (!room) return this.send(ws, { t: 'err', msg: 'Salon introuvable.' });
        return this.enter(ws, room, m.players);
      }
      case 'quick': {
        const room = [...this.rooms.values()].filter(x => x.cfg.pub && x.players.size && x.players.size < MAX_FIGHTERS).sort((a, b) => b.players.size - a.players.size)[0];
        if (room) return this.enter(ws, room, m.players);
        return this.on(ws, { t: 'create', cfg: { pub: true, bots: 3 }, players: m.players });
      }
      case 'leave': return this.leave(ws);
    }
    if (!r) return;
    switch (m.t) {
      case 'in': return r.input(ws, m.d);
      case 'add': return this.addLocal(ws, m);
      case 'drop': { const pid = +m.pid; if (!ws.local.has(pid)) return; const p = r.players.get(pid); ws.local.delete(pid); if (p) r.removePlayer(p); return; }
      case 'look': {   // couleur / chapeau
        const p = r.players.get(+m.pid); if (!p || p.ws !== ws) return;
        if (typeof m.color === 'string') { p.color = '#000'; p.color = r.freeColor(m.color); }
        if (HATS.includes(m.hat)) p.hat = m.hat;
        if (typeof m.name === 'string' && clean(m.name)) p.name = clean(m.name);
        return r.roster();
      }
      case 'chat': {
        const p = r.players.get([...ws.local][0]); const txt = clean(m.txt, 120);
        if (!txt || now() - (ws.lastChat || 0) < 0.7) return; ws.lastChat = now();
        return r.say(p || { name: 'Spectateur', color: '#999' }, txt);
      }
    }
    // réservé à l'hôte
    if (!ws.local.has(r.host)) return;
    switch (m.t) {
      case 'start': { const e = r.start(); if (e) this.send(ws, { t: 'err', msg: e }); return; }
      case 'bots': return r.setBots(+m.n);
      case 'cfg': {
        if (LEVELS.some(l => l.id === m.level) || m.level === 'random') r.cfg.level = m.level;
        if (+m.wins >= 1 && +m.wins <= 9) r.cfg.wins = +m.wins;
        if (typeof m.pub === 'boolean') r.cfg.pub = m.pub;
        return r.roster();
      }
      case 'stop': { if (r.state !== 'lobby') { r.state = 'lobby'; r.newSim(LOBBY_ID, true); r.roster(); } return; }
    }
  }
  close() { clearInterval(this.timer); }
}

module.exports = { Hub, Room, COLORS, HATS, MAX_FIGHTERS };
