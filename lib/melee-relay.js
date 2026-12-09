'use strict';

// Salons du mode Mêlée de Flocko Ops (espace Socket.IO « /melee »). La simulation physique tourne chez l'hôte (le premier
// joueur du salon) : le serveur relaie seulement les commandes des invités vers l'hôte et l'état de la partie vers les invités.
const crypto = require('node:crypto');
const MAX_ROOMS = 100, MAX_PLAYERS = 8, CODE_RE = /^[A-Z0-9]{5}$/;
const DURS = [180, 300, 600, 900];
// réglages choisis par l'hôte avant la partie : durée de manche, joueurs max, nombre de bots (0 = aucun, par défaut)
const cfgOf = (c = {}) => ({ dur: DURS.includes(+c.dur) ? +c.dur : 300, max: Math.max(2, Math.min(MAX_PLAYERS, Math.round(+c.max) || MAX_PLAYERS)), bots: Math.max(0, Math.min(8, Math.round(+c.bots) || 0)) });
const clean = (s) => String(s || '').replace(/[<>&"]/g, '').trim().slice(0, 16) || 'Joueur';

function attachMelee(io) {
  const nsp = io.of('/melee');
  const rooms = new Map();
  const code = () => { for (let i = 0; i < 50; i++) { const c = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 5); if (!rooms.has(c)) return c; } return null; };
  const list = (r) => [...r.players.values()].map((p) => ({ id: p.id, name: p.name, host: p.id === r.host }));

  nsp.on('connection', (s) => {
    let room = null;
    const leave = () => {
      if (!room) return; const r = room; room = null; s.leave(r.code); r.players.delete(s.id);
      if (r.host === s.id) { s.to(r.code).emit('mclosed', 'L\'hôte a quitté la partie'); for (const id of r.players.keys()) nsp.sockets.get(id)?.leave(r.code); rooms.delete(r.code); return; }
      nsp.to(r.host).emit('mleft', { id: s.id }); nsp.to(r.code).emit('mlist', list(r));
    };
    s.on('mcreate', (d = {}) => {
      leave(); if (rooms.size >= MAX_ROOMS) return s.emit('merr', 'Trop de parties en cours, réessaie plus tard.');
      const c = code(); if (!c) return s.emit('merr', 'Impossible de créer le salon.');
      room = { code: c, host: s.id, players: new Map(), cfg: cfgOf(d.cfg) }; rooms.set(c, room);
      room.players.set(s.id, { id: s.id, name: clean(d.name) }); s.join(c);
      s.emit('mroom', { code: c, id: s.id, host: true, cfg: room.cfg, players: list(room) });
    });
    s.on('mjoin', (d = {}) => {
      const c = String(d.code || '').toUpperCase().trim(), r = rooms.get(c);
      if (!CODE_RE.test(c) || !r) return s.emit('merr', 'Salon introuvable.');
      if (r.players.size >= r.cfg.max) return s.emit('merr', `Salon plein (${r.cfg.max} joueurs).`);
      leave(); room = r; r.players.set(s.id, { id: s.id, name: clean(d.name) }); s.join(c);
      s.emit('mroom', { code: c, id: s.id, host: false, cfg: r.cfg, players: list(r) });
      nsp.to(r.host).emit('mjoined', { id: s.id, name: clean(d.name) }); nsp.to(c).emit('mlist', list(r));
    });
    // invité → hôte (commandes) ; hôte → invités (état, événements) ou à un seul invité
    s.on('min', (d) => { if (room && room.host !== s.id) nsp.to(room.host).emit('min', { id: s.id, d }); });
    s.on('mout', (d, to) => { if (!room || room.host !== s.id) return; if (to) { if (room.players.has(to)) nsp.to(to).emit('mout', d); } else s.to(room.code).volatile.emit('mout', d); });
    s.on('mev', (d) => { if (room && room.host === s.id) s.to(room.code).emit('mev', d); });
    s.on('mleave', leave);
    s.on('disconnect', leave);
  });
  return { close() { rooms.clear(); } };
}
module.exports = { attachMelee };
