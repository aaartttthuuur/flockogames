'use strict';

// Salons du mode Mêlée de Flocko Ops (espace Socket.IO « /melee »). La simulation physique tourne chez l'hôte (le premier
// joueur du salon) : le serveur relaie seulement les commandes des invités vers l'hôte et l'état de la partie vers les invités.
// Les paramètres de partie (durée, joueurs max, bots) sont validés avec les mêmes règles que Conquête (public/nouveau/rules.js) :
// bots désactivés par défaut, jamais ajoutés sans que l'hôte les ait demandés.
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const MAX_ROOMS = 100, CODE_RE = /^[A-Z0-9]{5}$/;
const rulesReady = import(pathToFileURL(path.join(__dirname, '..', 'public', 'nouveau', 'rules.js')).href);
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
    s.on('mcreate', async (d = {}) => {
      const R = await rulesReady; if (room) leave();
      if (rooms.size >= MAX_ROOMS) return s.emit('merr', 'Trop de parties en cours, réessaie plus tard.');
      const c = code(); if (!c) return s.emit('merr', 'Impossible de créer le salon.');
      const settings = R.normalizeSettings('melee', d.settings);
      room = { code: c, host: s.id, players: new Map(), settings, max: settings.maxPlayers, bots: settings.bots }; rooms.set(c, room);
      room.players.set(s.id, { id: s.id, name: clean(d.name) }); s.join(c);
      s.emit('mroom', { code: c, id: s.id, host: true, bots: room.bots, settings, players: list(room) });
    });
    s.on('mjoin', (d = {}) => {
      const c = String(d.code || '').toUpperCase().trim(), r = rooms.get(c);
      if (!CODE_RE.test(c) || !r) return s.emit('merr', 'Salon introuvable.');
      if (r.players.size >= r.max) return s.emit('merr', `Salon plein (${r.max} joueurs).`);
      leave(); room = r; r.players.set(s.id, { id: s.id, name: clean(d.name) }); s.join(c);
      s.emit('mroom', { code: c, id: s.id, host: false, bots: r.bots, settings: r.settings, players: list(r) });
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
