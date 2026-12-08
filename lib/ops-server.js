'use strict';

// Salons Flocko Ops (Conquête) sur l'espace Socket.IO « /ops ». La Mêlée a son propre relais : lib/melee-relay.js.
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { OpsRoom } = require('./ops-room');

const TICK_MS = 50;
const HUD_EVERY = 10;        // résumé (scores, temps) deux fois par seconde
const EMPTY_MS = 60 * 1000;
const MAX_ROOMS = 100;
const CODE_RE = /^[A-Z0-9]{5}$/;

async function loadShared() {
  const dir = path.join(__dirname, '..', 'public', 'nouveau');
  const imp = (f) => import(pathToFileURL(path.join(dir, f)).href);
  const [rules, map, physics] = await Promise.all([imp('rules.js'), imp('map.js'), imp('physics.js')]);
  const deps = { rules };
  for (const mode of ['conquest']) {
    const m = map.buildMap(mode);
    deps[mode] = { rules, world: new physics.World(m.boxes), spawns: m.spawns, zones: map.ZONES };
  }
  return deps;
}

function attachOps(io) {
  const nsp = io.of('/ops');
  const rooms = new Map();
  const ready = loadShared();
  const normalize = async (mode, raw) => (await ready).rules.normalizeSettings(mode, raw);
  let tickNo = 0;

  const newCode = () => {
    for (let i = 0; i < 50; i++) {
      const c = crypto.randomBytes(4).toString('hex').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      if (c.length === 5 && !rooms.has(c)) return c;
    }
    return null;
  };

  async function createRoom(mode, isPublic, settings) {
    const deps = (await ready)[mode];
    if (!deps || rooms.size >= MAX_ROOMS) return null;
    const code = newCode();
    if (!code) return null;
    const room = new OpsRoom(code, mode, isPublic, {
      ...deps,
      send: (target, ev, data) => (target === '*' ? nsp.to('ops:' + code) : nsp.to(target)).emit(ev, data),
    }, settings);
    rooms.set(code, room);
    return room;
  }

  nsp.on('connection', (socket) => {
    let room = null;
    let stCount = 0, stWindow = Date.now();

    const enter = (r, payload) => {
      if (room) leave();
      const res = r.join(socket.id, payload && payload.name, { weapon: payload && payload.weapon });
      if (!res.ok) return socket.emit('opsError', res.error);
      room = r;
      socket.join('ops:' + r.code);
      socket.emit('welcome', res.welcome);
    };
    const leave = () => {
      if (!room) return;
      socket.leave('ops:' + room.code);
      room.leave(socket.id);
      room = null;
    };
    const guard = (fn) => async (payload) => {
      try { await fn(payload || {}); } catch (e) { console.error('ops:', e.message); }
    };

    // Les paramètres choisis au menu (durée, joueurs max) s'appliquent à la création ; la partie rapide ne rejoint qu'un salon identique.
    socket.on('quick', guard(async (p) => {
      const mode = 'conquest', settings = await normalize(mode, p.settings);
      let best = null;
      for (const r of rooms.values()) {
        if (r.mode === mode && r.isPublic && !r.full && r.duration === settings.duration && r.maxPlayers === settings.maxPlayers && (!best || r.size > best.size)) best = r;
      }
      if (!best) best = await createRoom(mode, true, settings);
      if (!best) return socket.emit('opsError', 'Trop de parties en cours, réessaie dans un instant.');
      enter(best, p);
    }));
    socket.on('create', guard(async (p) => {
      const r = await createRoom('conquest', false, await normalize('conquest', p.settings));
      if (!r) return socket.emit('opsError', 'Trop de parties en cours, réessaie dans un instant.');
      enter(r, p);
    }));
    socket.on('join', guard(async (p) => {
      const code = String(p.code || '').trim().toUpperCase();
      const r = CODE_RE.test(code) ? rooms.get(code) : null;
      if (!r) return socket.emit('opsError', 'Salon introuvable.');
      enter(r, p);
    }));
    socket.on('leave', guard(async () => leave()));
    socket.on('st', (st) => {
      const t = Date.now();
      if (t - stWindow > 1000) { stWindow = t; stCount = 0; }
      if (++stCount > 40 || !room) return;
      room.state(socket.id, st);
    });
    socket.on('fire', (d) => room && room.fire(socket.id, d));
    socket.on('restart', () => room && room.restart(socket.id));
    socket.on('fell', () => room && room.fell(socket.id));
    socket.on('loadout', (d) => room && d && room.setLoadout(socket.id, d.weapon));
    socket.on('disconnect', () => leave());
  });

  const timer = setInterval(() => {
    tickNo++;
    const t = Date.now();
    for (const [code, r] of rooms) {
      if (!r.size) {
        if (t - r.emptySince > EMPTY_MS) rooms.delete(code);
        continue;
      }
      r.tick(TICK_MS / 1000);
      // positions : 20 fois par seconde (une image serveur sur une)
      nsp.to('ops:' + code).volatile.emit('snap', r.snapshot());
      if (tickNo % HUD_EVERY === 0) nsp.to('ops:' + code).emit('hud', r.hud());
    }
  }, TICK_MS);
  timer.unref();

  return { nsp, rooms, ready, close: () => clearInterval(timer) };
}

module.exports = { attachOps };
