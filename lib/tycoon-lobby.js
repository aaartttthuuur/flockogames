'use strict';

// Salons multijoueurs Flocko Factory et échanges de compagnons.
// Les inventaires de ce jeu sont actuellement sauvegardés dans le navigateur : le serveur
// vérifie et verrouille les instantanés reçus pendant chaque échange, mais une protection
// anti-triche durable nécessitera des comptes et une sauvegarde d'inventaire côté serveur.
const crypto = require('node:crypto');
const { KEY, safeEq } = require('./tycoon-access');

const MAX_PLAYERS = 12, MAX_ROOMS = 200, CODE_RE = /^[A-Z0-9]{4,6}$/;
const NS = 8, MAX_VARIANT = 27, MAX_STACK = 9999, MAX_OFFER_LINES = 8, MAX_OFFER_TOTAL = 20;
const clean = (s) => String(s || '').normalize('NFKC').replace(/[\u0000-\u001f<>&"'\x60\\]/g, '').trim().slice(0, 16);
const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const int = (v, lo, hi, d = 0) => Math.round(num(v, lo, hi, d));

function cleanPlot(p = {}) {
  const st = Array.isArray(p.st) ? p.st : [];
  const inv = Array.isArray(p.inv) ? p.inv : [];
  return {
    st: Array.from({ length: NS }, (_, i) => int(st[i], -2, MAX_VARIANT, -2)),
    inv: Array.from({ length: MAX_VARIANT + 1 }, (_, i) => int(inv[i], 0, MAX_STACK, 0)),
    c: int(p.c, 0, 64, 0),
    e: Math.floor(num(p.e, 0, 1e18, 0)),
    r: int(p.r, 0, 1000, 0),
    pet: p.pet ? 1 : 0,
    k: int(p.k, 0, 5, 0),
  };
}
const placedCount = (plot, variant) => plot.st.reduce((n, v) => n + (v === variant ? 1 : 0), 0);
function cleanOffer(items, plot) {
  if (!Array.isArray(items) || items.length > MAX_OFFER_LINES) return null;
  const seen = new Set();
  let total = 0;
  const result = [];
  for (const item of items) {
    if (!item || !Number.isInteger(item.id) || item.id < 0 || item.id > MAX_VARIANT ||
        !Number.isInteger(item.qty) || item.qty < 1 || item.qty > MAX_STACK || seen.has(item.id)) return null;
    seen.add(item.id);
    total += item.qty;
    const available = Math.max(0, plot.inv[item.id] - placedCount(plot, item.id));
    if (total > MAX_OFFER_TOTAL || item.qty > available) return null;
    result.push({ id: item.id, qty: item.qty });
  }
  return result;
}

function attachTycoon(io) {
  const nsp = io.of('/tycoon');
  const rooms = new Map();
  const tradeRequests = new Map();
  const trades = new Map();
  const tradeByPlayer = new Map();

  const newCode = () => {
    for (let i = 0; i < 60; i++) {
      const code = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 5);
      if (!rooms.has(code)) return code;
    }
    return null;
  };
  const freeSlot = (room) => {
    const used = new Set([...room.players.values()].map((p) => p.slot));
    for (let i = 0; i < MAX_PLAYERS; i++) if (!used.has(i)) return i;
    return -1;
  };
  const pub = (p) => ({ id: p.id, name: p.name, slot: p.slot, plot: p.plot });
  const send = (id, event, payload) => nsp.sockets.get(id)?.emit(event, payload);

  function cancelRequest(request, message = 'Demande d’échange annulée.') {
    if (!request || !tradeRequests.has(request.id)) return;
    clearTimeout(request.timer);
    tradeRequests.delete(request.id);
    send(request.from, 'tradeCancelled', { message });
    send(request.to, 'tradeCancelled', { message });
  }
  function cancelRequestsFor(playerId, message) {
    for (const request of [...tradeRequests.values()]) {
      if (request.from === playerId || request.to === playerId) cancelRequest(request, message);
    }
  }
  function releaseTrade(trade) {
    clearTimeout(trade.timer);
    trades.delete(trade.id);
    tradeByPlayer.delete(trade.a);
    tradeByPlayer.delete(trade.b);
  }
  function cancelTrade(trade, message) {
    if (!trade || !trades.has(trade.id)) return;
    releaseTrade(trade);
    send(trade.a, 'tradeCancelled', { message });
    send(trade.b, 'tradeCancelled', { message });
  }
  function cancelTradeFor(playerId, message) {
    const id = tradeByPlayer.get(playerId);
    if (id) cancelTrade(trades.get(id), message);
  }
  function sendTradeUpdate(trade) {
    const offerA = trade.offers[trade.a];
    const offerB = trade.offers[trade.b];
    send(trade.a, 'tradeUpdated', {
      tradeId: trade.id,
      mine: offerA,
      theirs: offerB,
      mineConfirmed: trade.confirmed[trade.a],
      theirsConfirmed: trade.confirmed[trade.b],
    });
    send(trade.b, 'tradeUpdated', {
      tradeId: trade.id,
      mine: offerB,
      theirs: offerA,
      mineConfirmed: trade.confirmed[trade.b],
      theirsConfirmed: trade.confirmed[trade.a],
    });
  }
  function finishTrade(trade) {
    const a = trade.room.players.get(trade.a);
    const b = trade.room.players.get(trade.b);
    if (!a || !b) return cancelTrade(trade, 'Échange annulé : un joueur a quitté le salon.');

    const offerA = trade.offers[trade.a];
    const offerB = trade.offers[trade.b];
    for (const item of offerA) {
      if (item.qty > Math.max(0, a.plot.inv[item.id] - placedCount(a.plot, item.id))) {
        return cancelTrade(trade, 'Inventaire modifié : échange annulé.');
      }
    }
    for (const item of offerB) {
      if (item.qty > Math.max(0, b.plot.inv[item.id] - placedCount(b.plot, item.id))) {
        return cancelTrade(trade, 'Inventaire modifié : échange annulé.');
      }
    }

    const nextA = a.plot.inv.slice();
    const nextB = b.plot.inv.slice();
    for (const item of offerA) { nextA[item.id] -= item.qty; nextB[item.id] += item.qty; }
    for (const item of offerB) { nextB[item.id] -= item.qty; nextA[item.id] += item.qty; }
    if (nextA.some((n) => n < 0 || n > MAX_STACK) || nextB.some((n) => n < 0 || n > MAX_STACK)) {
      return cancelTrade(trade, 'Un inventaire serait plein : échange annulé.');
    }

    a.plot.inv = nextA;
    b.plot.inv = nextB;
    a.plot.c = nextA.filter((n) => n > 0).length;
    b.plot.c = nextB.filter((n) => n > 0).length;
    releaseTrade(trade);
    send(a.id, 'tradeCompleted', { tradeId: trade.id, given: offerA, received: offerB });
    send(b.id, 'tradeCompleted', { tradeId: trade.id, given: offerB, received: offerA });
    nsp.to(trade.room.code).emit('pl', pub(a));
    nsp.to(trade.room.code).emit('pl', pub(b));
  }

  nsp.on('connection', (s) => {
    let room = null, me = null;
    let lastPos = 0, lastPlot = 0, lastEmote = 0, joinAt = 0, lastTradeRequest = 0, lastTradeOffer = 0;

    const leave = () => {
      if (!room) return;
      cancelTradeFor(s.id, 'Échange annulé : un joueur a quitté le salon.');
      cancelRequestsFor(s.id, 'Demande d’échange annulée : un joueur a quitté le salon.');
      const currentRoom = room;
      room = null;
      s.leave(currentRoom.code);
      currentRoom.players.delete(s.id);
      nsp.to(currentRoom.code).emit('left', { id: s.id });
      if (!currentRoom.players.size) rooms.delete(currentRoom.code);
      me = null;
    };

    s.on('join', (d = {}) => {
      const now = Date.now();
      if (now - joinAt < 800) return;
      joinAt = now;
      if (typeof d.key !== 'string' || !safeEq(d.key, KEY)) return s.emit('err', 'Code d’accès requis pour jouer en ligne.');
      leave();
      const mode = d.mode === 'create' || d.mode === 'code' ? d.mode : 'auto';
      let selectedRoom = null;
      if (mode === 'code') {
        const code = String(d.code || '').toUpperCase().trim();
        selectedRoom = CODE_RE.test(code) ? rooms.get(code) : null;
        if (!selectedRoom) return s.emit('err', 'Salon introuvable. Vérifie le code.');
        if (selectedRoom.players.size >= MAX_PLAYERS) return s.emit('err', 'Salon plein (' + MAX_PLAYERS + ' joueurs).');
      } else if (mode === 'auto') {
        for (const candidate of rooms.values()) {
          if (candidate.pub && candidate.players.size < MAX_PLAYERS &&
              (!selectedRoom || candidate.players.size > selectedRoom.players.size)) selectedRoom = candidate;
        }
      }
      if (!selectedRoom) {
        if (rooms.size >= MAX_ROOMS) return s.emit('err', 'Trop de salons ouverts, réessaie plus tard.');
        const code = newCode();
        if (!code) return s.emit('err', 'Impossible de créer le salon.');
        selectedRoom = { code, pub: mode === 'auto', players: new Map() };
        rooms.set(code, selectedRoom);
      }
      const slot = freeSlot(selectedRoom);
      if (slot < 0) return s.emit('err', 'Salon plein (' + MAX_PLAYERS + ' joueurs).');
      me = { id: s.id, name: clean(d.name) || 'Joueur', slot, plot: cleanPlot(d.plot), x: 0, z: 0, h: 0, m: 0 };
      room = selectedRoom;
      selectedRoom.players.set(s.id, me);
      s.join(selectedRoom.code);
      s.emit('joined', { id: s.id, slot, code: selectedRoom.code, pub: selectedRoom.pub, max: MAX_PLAYERS, players: [...selectedRoom.players.values()].map(pub) });
      s.to(selectedRoom.code).emit('pj', pub(me));
    });

    s.on('pos', (d) => {
      if (!room || !me || !Array.isArray(d)) return;
      const now = Date.now();
      if (now - lastPos < 40) return;
      lastPos = now;
      me.x = num(d[0], -400, 400);
      me.z = num(d[1], -400, 400);
      me.h = num(d[2], -10, 10);
      me.m = int(d[3], 0, 2);
      s.to(room.code).volatile.emit('p', [s.id, +me.x.toFixed(2), +me.z.toFixed(2), +me.h.toFixed(2), me.m]);
    });

    s.on('plot', (d = {}) => {
      if (!room || !me) return;
      const now = Date.now();
      if (now - lastPlot < 600) return;
      lastPlot = now;
      const next = cleanPlot(d.plot);
      if (tradeByPlayer.has(s.id)) {
        next.inv = me.plot.inv.slice();
        next.st = me.plot.st.slice();
      }
      me.plot = next;
      if (typeof d.name === 'string') me.name = clean(d.name) || me.name;
      s.to(room.code).emit('pl', pub(me));
    });

    s.on('emote', (e) => {
      if (!room || !me) return;
      const now = Date.now();
      if (now - lastEmote < 900) return;
      lastEmote = now;
      s.to(room.code).emit('em', { id: s.id, e: int(e, 0, 7) });
    });

    s.on('tradeRequest', (payload = {}) => {
      if (!room || !me) return;
      const targetId = typeof payload.target === 'string' ? payload.target : '';
      if (!targetId || targetId === s.id) return;
      const now = Date.now();
      if (now - lastTradeRequest < 2500) return s.emit('tradeError', 'Attends un instant avant une autre demande.');
      lastTradeRequest = now;
      const target = room.players.get(targetId);
      if (!target || !nsp.sockets.get(targetId)) return s.emit('tradeError', 'Ce joueur n’est plus dans ton salon.');
      if (tradeByPlayer.has(s.id) || tradeByPlayer.has(targetId)) return s.emit('tradeError', 'Un des joueurs est déjà en échange.');
      if ([...tradeRequests.values()].some((r) => r.from === s.id && r.to === targetId)) return s.emit('tradeError', 'Demande déjà envoyée.');
      const id = crypto.randomBytes(9).toString('hex');
      const request = { id, from: s.id, to: targetId, room, expiresAt: now + 25000, timer: null };
      request.timer = setTimeout(() => cancelRequest(request), 25000);
      request.timer.unref?.();
      tradeRequests.set(id, request);
      s.emit('tradeRequestSent', { to: target.name });
      send(targetId, 'tradeRequest', { requestId: id, from: { id: s.id, name: me.name }, expiresAt: request.expiresAt });
    });

    s.on('tradeRespond', (payload = {}) => {
      const request = tradeRequests.get(payload.requestId);
      if (!request || request.to !== s.id || request.room !== room || Date.now() > request.expiresAt) {
        if (request) cancelRequest(request);
        return s.emit('tradeError', 'Cette demande n’est plus disponible.');
      }
      clearTimeout(request.timer);
      tradeRequests.delete(request.id);
      if (!payload.accept) {
        send(request.from, 'tradeDeclined', { name: me?.name || 'Le joueur' });
        return;
      }
      const other = room?.players.get(request.from);
      if (!other || !me || !nsp.sockets.get(request.from) ||
          tradeByPlayer.has(s.id) || tradeByPlayer.has(request.from)) {
        return s.emit('tradeError', 'Impossible de démarrer cet échange.');
      }
      cancelRequestsFor(s.id, 'Demande annulée : un échange a commencé.');
      cancelRequestsFor(request.from, 'Demande annulée : un échange a commencé.');
      const id = crypto.randomBytes(10).toString('hex');
      const trade = {
        id, room, a: request.from, b: s.id,
        offers: { [request.from]: [], [s.id]: [] },
        confirmed: { [request.from]: false, [s.id]: false },
        timer: null,
      };
      trade.timer = setTimeout(() => cancelTrade(trade, 'Échange expiré.'), 120000);
      trade.timer.unref?.();
      trades.set(id, trade);
      tradeByPlayer.set(request.from, id);
      tradeByPlayer.set(s.id, id);
      send(trade.a, 'tradeStarted', { tradeId: id, partner: { id: s.id, name: me.name } });
      send(trade.b, 'tradeStarted', { tradeId: id, partner: { id: request.from, name: other.name } });
    });

    s.on('tradeOffer', (payload = {}) => {
      const trade = trades.get(payload.tradeId);
      if (!trade || (trade.a !== s.id && trade.b !== s.id) || trade.room !== room || !me) return s.emit('tradeError', 'Échange introuvable.');
      const now = Date.now();
      if (now - lastTradeOffer < 180) return;
      lastTradeOffer = now;
      if (trade.confirmed[s.id]) return s.emit('tradeError', 'Tu as déjà confirmé ton offre.');
      const offer = cleanOffer(payload.items, me.plot);
      if (!offer) return s.emit('tradeError', 'Offre invalide ou quantité non possédée.');
      trade.offers[s.id] = offer;
      trade.confirmed[trade.a] = false;
      trade.confirmed[trade.b] = false;
      sendTradeUpdate(trade);
    });

    s.on('tradeConfirm', (payload = {}) => {
      const trade = trades.get(payload.tradeId);
      if (!trade || (trade.a !== s.id && trade.b !== s.id) || trade.room !== room || !me) return s.emit('tradeError', 'Échange introuvable.');
      if (!trade.offers[trade.a].length && !trade.offers[trade.b].length) return s.emit('tradeError', 'Ajoute au moins un pet à l’échange.');
      trade.confirmed[s.id] = true;
      sendTradeUpdate(trade);
      if (trade.confirmed[trade.a] && trade.confirmed[trade.b]) finishTrade(trade);
    });

    s.on('tradeCancel', (payload = {}) => {
      const trade = trades.get(payload.tradeId);
      if (trade && (trade.a === s.id || trade.b === s.id)) cancelTrade(trade, 'Échange annulé.');
    });

    s.on('leave', leave);
    s.on('disconnect', leave);
  });

  return {
    close() {
      for (const trade of [...trades.values()]) cancelTrade(trade, 'Serveur fermé.');
      for (const request of [...tradeRequests.values()]) cancelRequest(request, 'Serveur fermé.');
      rooms.clear();
    },
    rooms, trades, tradeRequests, MAX_PLAYERS,
  };
}

module.exports = { attachTycoon, cleanPlot, MAX_PLAYERS, MAX_VARIANT, cleanOffer };