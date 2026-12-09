'use strict';

// Salons de Flocko Packs : déplacement, bases et échanges sécurisés entre joueurs.
const crypto = require('node:crypto');
const { KEY, safeEq } = require('./tycoon-access');

const MAX_PLAYERS = 12, MAX_ROOMS = 200, CODE_RE = /^[A-Z0-9]{4,6}$/;
const NS = 8, MAX_VARIANT = 31, MAX_STACK = 9999, MAX_OFFER_LINES = 8, MAX_OFFER_TOTAL = 20;
const clean = (s) => String(s || '').normalize('NFKC').replace(/[\u0000-\u001f<>&"'\`\\\\]/g, '').trim().slice(0, 16);
const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const int = (v, lo, hi, d = 0) => Math.round(num(v, lo, hi, d));

/** Résumé public borné. L'inventaire est un instantané client : les échanges sont cohérents
 * entre joueurs connectés, mais une économie réellement anti-triche nécessite des comptes
 * et un inventaire persistant côté serveur (le jeu actuel sauvegarde localement). */
function cleanPlot(p = {}) {
  const st = Array.isArray(p.st) ? p.st : [];
  const inv = Array.isArray(p.inv) ? p.inv : [];
  return {
    st: Array.from({ length: NS }, (_, i) => int(st[i], -2, MAX_VARIANT, -2)),
    inv: Array.from({ length: MAX_VARIANT + 1 }, (_, i) => int(inv[i], 0, MAX_STACK, 0)),
    c: int(p.c, 0, 64, 0), e: Math.floor(num(p.e, 0, 1e18, 0)),
    r: int(p.r, 0, 1000, 0), pet: p.pet ? 1 : 0, k: int(p.k, 0, 5, 0),
  };
}

function attachTycoon(io) {
  const nsp = io.of('/tycoon');
  const rooms = new Map(), tradeRequests = new Map(), trades = new Map(), tradeByPlayer = new Map();
  const newCode = () => { for (let i = 0; i < 60; i++) { const c = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 5); if (!rooms.has(c)) return c; } return null; };
  const freeSlot = (r) => { const used = new Set([...r.players.values()].map((p) => p.slot)); for (let i = 0; i < MAX_PLAYERS; i++) if (!used.has(i)) return i; return -1; };
  const pub = (p) => ({ id: p.id, name: p.name, slot: p.slot, plot: p.plot });
  const send = (id, event, payload) => nsp.sockets.get(id)?.emit(event, payload);

  function cancelRequest(req, reason = 'La demande d’échange a expiré.') {
    if (!req || !tradeRequests.has(req.id)) return;
    clearTimeout(req.timer); tradeRequests.delete(req.id);
    send(req.from, 'tradeRequestEnded', { requestId: req.id, reason });
    send(req.to, 'tradeRequestEnded', { requestId: req.id, reason });
  }
  function cancelRequestsFor(playerId, reason) {
    for (const req of [...tradeRequests.values()]) if (req.from === playerId || req.to === playerId) cancelRequest(req, reason);
  }
  function releaseTrade(trade) {
    clearTimeout(trade.timer); trades.delete(trade.id);
    tradeByPlayer.delete(trade.a); tradeByPlayer.delete(trade.b);
  }
  function cancelTrade(trade, reason) {
    if (!trade || !trades.has(trade.id)) return;
    releaseTrade(trade);
    send(trade.a, 'tradeEnded', { tradeId: trade.id, reason });
    send(trade.b, 'tradeEnded', { tradeId: trade.id, reason });
  }
  function cancelTradeFor(playerId, reason) {
    const id = tradeByPlayer.get(playerId);
    if (id) cancelTrade(trades.get(id), reason);
  }
  function stateFor(trade) {
    const a = trade.room.players.get(trade.a), b = trade.room.players.get(trade.b);
    return {
      tradeId: trade.id,
      players: [{ id: trade.a, name: a?.name || 'Joueur' }, { id: trade.b, name: b?.name || 'Joueur' }],
      offers: { [trade.a]: trade.offers[trade.a], [trade.b]: trade.offers[trade.b] },
      ready: { [trade.a]: trade.ready[trade.a], [trade.b]: trade.ready[trade.b] },
      expiresAt: trade.expiresAt,
    };
  }
  function broadcastTrade(trade) {
    const state = stateFor(trade);
    send(trade.a, 'tradeState', state); send(trade.b, 'tradeState', state);
  }
  function cleanOffer(items, inventory) {
    if (!Array.isArray(items) || items.length > MAX_OFFER_LINES) return null;
    const seen = new Set(); let total = 0;
    const result = [];
    for (const entry of items) {
      if (!entry || !Number.isInteger(entry.v) || entry.v < 0 || entry.v > MAX_VARIANT ||
          !Number.isInteger(entry.q) || entry.q < 1 || entry.q > MAX_STACK || seen.has(entry.v)) return null;
      seen.add(entry.v); total += entry.q;
      if (total > MAX_OFFER_TOTAL || entry.q > (inventory[entry.v] || 0)) return null;
      result.push({ v: entry.v, q: entry.q });
    }
    return result;
  }
  function completeTrade(trade) {
    const a = trade.room.players.get(trade.a), b = trade.room.players.get(trade.b);
    if (!a || !b || !trade.offers[trade.a] || !trade.offers[trade.b]) {
      cancelTrade(trade, 'Un joueur a quitté le salon.'); return;
    }
    const ai = a.plot.inv.slice(), bi = b.plot.inv.slice();
    const ao = trade.offers[trade.a], bo = trade.offers[trade.b];
    for (const item of ao) if (ai[item.v] < item.q) { cancelTrade(trade, 'Inventaire modifié : échange annulé.'); return; }
    for (const item of bo) if (bi[item.v] < item.q) { cancelTrade(trade, 'Inventaire modifié : échange annulé.'); return; }
    const nextA = ai.slice(), nextB = bi.slice();
    for (const item of ao) { nextA[item.v] -= item.q; nextB[item.v] += item.q; }
    for (const item of bo) { nextB[item.v] -= item.q; nextA[item.v] += item.q; }
    if (nextA.some((n) => n > MAX_STACK) || nextB.some((n) => n > MAX_STACK)) {
      cancelTrade(trade, 'Un inventaire serait plein : échange annulé.'); return;
    }
    a.plot.inv = nextA; b.plot.inv = nextB;
    a.plot.c = nextA.filter((n) => n > 0).length; b.plot.c = nextB.filter((n) => n > 0).length;
    releaseTrade(trade);
    send(a.id, 'tradeCompleted', { tradeId: trade.id, inv: nextA, otherName: b.name });
    send(b.id, 'tradeCompleted', { tradeId: trade.id, inv: nextB, otherName: a.name });
    nsp.to(trade.room.code).emit('pl', pub(a)); nsp.to(trade.room.code).emit('pl', pub(b));
  }

  nsp.on('connection', (s) => {
    let room = null, me = null, lastPos = 0, lastPlot = 0, lastEmote = 0, joinAt = 0, lastTradeRequest = 0, lastTradeOffer = 0;

    const leave = () => {
      if (!room) return;
      cancelTradeFor(s.id, 'Échange annulé : un joueur a quitté le salon.');
      cancelRequestsFor(s.id, 'Demande annulée : un joueur a quitté le salon.');
      const r = room; room = null; s.leave(r.code); r.players.delete(s.id);
      nsp.to(r.code).emit('left', { id: s.id });
      if (!r.players.size) rooms.delete(r.code);
      me = null;
    };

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
        for (const x of rooms.values()) if (x.pub && x.players.size < MAX_PLAYERS && (!r || x.players.size > r.players.size)) r = x;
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

    s.on('pos', (d) => {
      if (!room || !me || !Array.isArray(d)) return;
      const now = Date.now(); if (now - lastPos < 40) return; lastPos = now;
      me.x = num(d[0], -400, 400); me.z = num(d[1], -400, 400); me.h = num(d[2], -10, 10); me.m = int(d[3], 0, 2);
      s.to(room.code).volatile.emit('p', [s.id, +me.x.toFixed(2), +me.z.toFixed(2), +me.h.toFixed(2), me.m]);
    });
    s.on('plot', (d = {}) => {
      if (!room || !me) return;
      const now = Date.now(); if (now - lastPlot < 600) return; lastPlot = now;
      const next = cleanPlot(d.plot);
      // Pendant un échange, l'inventaire est verrouillé côté serveur.
      if (tradeByPlayer.has(s.id)) next.inv = me.plot.inv.slice();
      me.plot = next; if (typeof d.name === 'string') me.name = clean(d.name) || me.name;
      s.to(room.code).emit('pl', pub(me));
    });
    s.on('emote', (e) => {
      if (!room || !me) return;
      const now = Date.now(); if (now - lastEmote < 900) return; lastEmote = now;
      s.to(room.code).emit('em', { id: s.id, e: int(e, 0, 7) });
    });

    // Demande d'échange : uniquement entre joueurs du même salon.
    s.on('tradeRequest', (targetId) => {
      if (!room || !me || typeof targetId !== 'string' || targetId === s.id) return;
      const now = Date.now(); if (now - lastTradeRequest < 2500) return s.emit('tradeError', 'Attends un instant avant une autre demande.');
      lastTradeRequest = now;
      const target = room.players.get(targetId);
      if (!target || !nsp.sockets.get(targetId)) return s.emit('tradeError', 'Ce joueur n’est plus dans le salon.');
      if (tradeByPlayer.has(s.id) || tradeByPlayer.has(targetId)) return s.emit('tradeError', 'Un des joueurs est déjà en échange.');
      if ([...tradeRequests.values()].some((q) => q.from === s.id && q.to === targetId)) return s.emit('tradeError', 'Demande déjà envoyée.');
      const id = crypto.randomBytes(9).toString('hex');
      const req = { id, from: s.id, to: targetId, room, expiresAt: now + 25000, timer: null };
      req.timer = setTimeout(() => cancelRequest(req), 25000); req.timer.unref?.();
      tradeRequests.set(id, req);
      s.emit('tradeRequestSent', { requestId: id, targetName: target.name });
      send(targetId, 'tradeIncoming', { requestId: id, fromId: s.id, fromName: me.name, expiresAt: req.expiresAt });
    });

    s.on('tradeRespond', (payload = {}) => {
      const req = tradeRequests.get(payload.requestId);
      if (!req || req.to !== s.id || req.room !== room || Date.now() > req.expiresAt) {
        if (req) cancelRequest(req);
        return s.emit('tradeError', 'Cette demande n’est plus disponible.');
      }
      cancelRequest(req, payload.accept ? 'Demande acceptée.' : 'Demande refusée.');
      if (!payload.accept) { send(req.from, 'tradeDeclined', { targetName: me?.name || 'Joueur' }); return; }
      const other = room?.players.get(req.from);
      if (!other || !me || tradeByPlayer.has(s.id) || tradeByPlayer.has(req.from)) return s.emit('tradeError', 'Impossible de démarrer cet échange.');
      const id = crypto.randomBytes(10).toString('hex'), expiresAt = Date.now() + 120000;
      const trade = { id, room, a: req.from, b: s.id, offers: { [req.from]: [], [s.id]: [] }, ready: { [req.from]: false, [s.id]: false }, expiresAt, timer: null };
      trade.timer = setTimeout(() => cancelTrade(trade, 'Échange expiré.'), 120000); trade.timer.unref?.();
      trades.set(id, trade); tradeByPlayer.set(req.from, id); tradeByPlayer.set(s.id, id);
      broadcastTrade(trade);
      send(req.from, 'tradeStarted', { tradeId: id, otherId: s.id, otherName: me.name });
      send(s.id, 'tradeStarted', { tradeId: id, otherId: req.from, otherName: other.name });
    });

    s.on('tradeOffer', (payload = {}) => {
      const trade = trades.get(payload.tradeId);
      if (!trade || (trade.a !== s.id && trade.b !== s.id) || trade.room !== room) return s.emit('tradeError', 'Échange introuvable.');
      const now = Date.now(); if (now - lastTradeOffer < 180) return;
      lastTradeOffer = now;
      if (trade.ready[s.id]) return s.emit('tradeError', 'Déverrouille ton offre avant de la modifier.');
      const offer = cleanOffer(payload.items, me.plot.inv);
      if (!offer) return s.emit('tradeError', 'Offre invalide ou quantité non possédée.');
      trade.offers[s.id] = offer;
      trade.ready[trade.a] = false; trade.ready[trade.b] = false;
      broadcastTrade(trade);
    });

    s.on('tradeReady', (payload = {}) => {
      const trade = trades.get(payload.tradeId);
      if (!trade || (trade.a !== s.id && trade.b !== s.id) || trade.room !== room) return s.emit('tradeError', 'Échange introuvable.');
      if (payload.ready !== false && payload.ready !== true) return;
      if (payload.ready) {
        if (!trade.offers[trade.a] || !trade.offers[trade.b]) return s.emit('tradeError', 'Les deux offres ne sont pas prêtes.');
        if (!trade.offers[trade.a].length && !trade.offers[trade.b].length) return s.emit('tradeError', 'Ajoute au moins un Flocko à l’échange.');
      }
      trade.ready[s.id] = payload.ready;
      broadcastTrade(trade);
      if (trade.ready[trade.a] && trade.ready[trade.b]) completeTrade(trade);
    });

    s.on('tradeCancel', (payload = {}) => {
      const trade = trades.get(payload.tradeId);
      if (trade && (trade.a === s.id || trade.b === s.id)) cancelTrade(trade, 'Échange annulé.');
    });

    s.on('leave', leave);
    s.on('disconnect', leave);
  });
  return { close() { for (const trade of [...trades.values()]) cancelTrade(trade, 'Serveur fermé.'); for (const req of [...tradeRequests.values()]) cancelRequest(req, 'Serveur fermé.'); rooms.clear(); }, rooms, MAX_PLAYERS, trades, tradeRequests };
}

module.exports = { attachTycoon, cleanPlot, MAX_PLAYERS, MAX_VARIANT };
