'use strict';

// Salons de Toilettes Tycoon (espace Socket.IO « /tycoon ») : jusqu'à 12 joueurs par salon, chacun a sa base (emplacement 0 à 11)
// et voit les autres bouger. Chaque client gère sa propre économie ; le serveur ne fait que relayer positions, résumés de base et emotes.
const crypto = require('node:crypto');
const { KEY, safeEq } = require('./tycoon-access');

const MAX_PLAYERS = 12, MAX_ROOMS = 200, CODE_RE = /^[A-Z0-9]{4,6}$/;
const NS = 8, MAX_VARIANT = 31;                   // st : -2 = toilette verrouillée, -1 = vide, 0.. = variante de Flocko placée

const clean = (s) => String(s || '').normalize('NFKC').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 16);
const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const int = (v, lo, hi, d = 0) => Math.round(num(v, lo, hi, d));

/** Résumé de base d'un joueur : seulement des nombres bornés, jamais de texte libre (hors pseudo nettoyé à part). */
function cleanPlot(p = {}) {
  const st = Array.isArray(p.st) ? p.st : [];
  return {
    st: Array.from({ length: NS }, (_, i) => int(st[i], -2, MAX_VARIANT, -2)),
    c: int(p.c, 0, 64, 0), e: Math.floor(num(p.e, 0, 1e18, 0)), r: int(p.r, 0, 1000, 0), pet: p.pet ? 1 : 0, k: int(p.k, 0, 5, 0),
  };
}

function attachTycoon(io) {
  const nsp = io.of('/tycoon');
  const rooms = new Map();
  const newCode = () => { for (let i = 0; i < 60; i++) { const c = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 5); if (!rooms.has(c)) return c; } return null; };
  const freeSlot = (r) => { const used = new Set([...r.players.values()].map((p) => p.slot)); for (let i = 0; i < MAX_PLAYERS; i++) if (!used.has(i)) return i; return -1; };
  const pub = (p) => ({ id: p.id, name: p.name, slot: p.slot, plot: p.plot });

  nsp.on('connection', (s) => {
    let room = null, me = null, lastPos = 0, lastPlot = 0, lastEmote = 0, joinAt = 0;

    const leave = () => {
      if (!room) return;
      const r = room; room = null; s.leave(r.code); r.players.delete(s.id);
      nsp.to(r.code).emit('left', { id: s.id });
      if (!r.players.size) rooms.delete(r.code);
      me = null;
    };

    // mode : 'auto' (salon public avec de la place), 'create' (salon privé), 'code' (rejoindre un salon existant)
    s.on('join', (d = {}) => {
      const now = Date.now(); if (now - joinAt < 800) return; joinAt = now;
      if (typeof d.key !== 'string' || !safeEq(d.key, KEY)) return s.emit('err', 'Code d’accès requis pour jouer en ligne.');
      leave();
      const mode = d.mode === 'create' || d.mode === 'code' ? d.mode : 'auto';
      let r = null;
      if (mode === 'code') {
        const c = String(d.code || '').toUpperCase().trim();
        r = CODE_RE.test(c) ? rooms.get(c) : null;
        if (!r) return s.emit('err', 'Salon introuvable. Vérifie le code.');
        if (r.players.size >= MAX_PLAYERS) return s.emit('err', `Salon plein (${MAX_PLAYERS} joueurs).`);
      } else if (mode === 'auto') {
        for (const x of rooms.values()) if (x.pub && x.players.size < MAX_PLAYERS && (!r || x.players.size > r.players.size)) r = x;   // on remplit les salons déjà animés d'abord
      }
      if (!r) {
        if (rooms.size >= MAX_ROOMS) return s.emit('err', 'Trop de salons ouverts, réessaie plus tard.');
        const c = newCode(); if (!c) return s.emit('err', 'Impossible de créer le salon.');
        r = { code: c, pub: mode === 'auto', players: new Map() }; rooms.set(c, r);
      }
      const slot = freeSlot(r); if (slot < 0) return s.emit('err', `Salon plein (${MAX_PLAYERS} joueurs).`);
      me = { id: s.id, name: clean(d.name) || 'Joueur', slot, plot: cleanPlot(d.plot), x: 0, z: 0, h: 0, m: 0 };
      room = r; r.players.set(s.id, me); s.join(r.code);
      s.emit('joined', { id: s.id, slot, code: r.code, pub: r.pub, max: MAX_PLAYERS, players: [...r.players.values()].map(pub) });
      s.to(r.code).emit('pj', pub(me));
    });

    // position : volatile (on peut en perdre), ~12 fois par seconde
    s.on('pos', (d) => {
      if (!room || !me || !Array.isArray(d)) return;
      const now = Date.now(); if (now - lastPos < 40) return; lastPos = now;
      me.x = num(d[0], -400, 400); me.z = num(d[1], -400, 400); me.h = num(d[2], -10, 10); me.m = int(d[3], 0, 2);
      s.to(room.code).volatile.emit('p', [s.id, +me.x.toFixed(2), +me.z.toFixed(2), +me.h.toFixed(2), me.m]);
    });
    s.on('plot', (d = {}) => {
      if (!room || !me) return;
      const now = Date.now(); if (now - lastPlot < 600) return; lastPlot = now;
      me.plot = cleanPlot(d.plot); if (typeof d.name === 'string') me.name = clean(d.name) || me.name;
      s.to(room.code).emit('pl', pub(me));
    });
    s.on('emote', (e) => {
      if (!room || !me) return;
      const now = Date.now(); if (now - lastEmote < 900) return; lastEmote = now;
      s.to(room.code).emit('em', { id: s.id, e: int(e, 0, 7) });
    });
    s.on('leave', leave);
    s.on('disconnect', leave);
  });
  return { close() { rooms.clear(); }, rooms, MAX_PLAYERS };
}

module.exports = { attachTycoon, cleanPlot, MAX_PLAYERS };
