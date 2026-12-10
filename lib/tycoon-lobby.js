'use strict';

// Salons de Flocko Factory (espace Socket.IO « /tycoon ») : jusqu'à 12 joueurs par salon.
// Le serveur relaie les avatars et bases, conserve les inventaires de pets en session et valide les échanges entre joueurs.
const crypto = require('node:crypto');
const { KEY, safeEq } = require('./tycoon-access');

const MAX_PLAYERS = 12, MAX_ROOMS = 200, CODE_RE = /^[A-Z0-9]{4,6}$/;
const NS = 16, MAX_VARIANT = 35, MAX_STACK = 9999, MAX_OFFER_LINES = 8, MAX_OFFER_TOTAL = 20; // limite un échange à 8 espèces / 20 compagnons

const clean = (s) => String(s || '').normalize('NFKC').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 16);
const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const int = (v, lo, hi, d = 0) => Math.round(num(v, lo, hi, d));

/** Résumé de base d'un joueur : seulement des nombres bornés, jamais de texte libre (hors pseudo nettoyé à part). */
function cleanPlot(p = {}) {
  const st = Array.isArray(p.st) ? p.st : [];
  const inv = Array.isArray(p.inv) ? p.inv : [];
  return {
    st: Array.from({ length: NS }, (_, i) => int(st[i], -2, MAX_VARIANT, -2)),
    inv: Array.from({ length: MAX_VARIANT + 1 }, (_, i) => int(inv[i], 0, 9999, 0)),
    c: int(p.c, 0, 64, 0), e: Math.floor(num(p.e, 0, 1e18, 0)), r: int(p.r, 0, 1000, 0), pet: p.pet ? 1 : 0, k: int(p.k, 0, 5, 0),
  };
}

function attachTycoon(io) {
  const nsp = io.of('/tycoon');
  const rooms = new Map();
  const pendingTrades = new Map();
  const activeTrades = new Map();
  const tradeByPlayer = new Map();

  function normalizeOffer(player, rawItems) {
    if (!Array.isArray(rawItems) || rawItems.length > MAX_OFFER_LINES) return null;
    const counts = new Map();
    let total = 0;
    for (const item of rawItems) {
      const id = Number(item?.id), qty = Number(item?.qty);
      if (!Number.isInteger(id) || id < 0 || id > MAX_VARIANT || !Number.isInteger(qty) || qty < 1 || qty > MAX_STACK) return null;
      total += qty;
      if (total > MAX_OFFER_TOTAL) return null;
      counts.set(id, (counts.get(id) || 0) + qty);
    }
    if (counts.size > MAX_OFFER_LINES) return null;
    const offered = [];
    for (const [id, qty] of counts) {
      const equipped = player.plot.st.filter((v) => v === id).length;
      const available = Math.max(0, (player.plot.inv[id] || 0) - equipped);
      if (qty > available) return null;
      offered.push({ id, qty });
    }
    return offered;
  }

  function sendTradeState(trade) {
    for (const playerId of [trade.a, trade.b]) {
      const otherId = playerId === trade.a ? trade.b : trade.a;
      nsp.to(playerId).emit('tradeUpdated', {
        tradeId: trade.id,
        mine: trade.offers[playerId],
        theirs: trade.offers[otherId],
        mineConfirmed: trade.confirmed[playerId],
        theirsConfirmed: trade.confirmed[otherId],
      });
    }
  }

  function closeTrade(tradeId, message) {
    const trade = activeTrades.get(tradeId);
    if (!trade) return;
    clearTimeout(trade.timer);
    activeTrades.delete(tradeId);
    tradeByPlayer.delete(trade.a); tradeByPlayer.delete(trade.b);
    nsp.to(trade.a).emit('tradeCancelled', { tradeId, message });
    nsp.to(trade.b).emit('tradeCancelled', { tradeId, message });
  }
  const newCode = () => { for (let i = 0; i < 60; i++) { const c = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 5); if (!rooms.has(c)) return c; } return null; };
  const freeSlot = (r) => { const used = new Set([...r.players.values()].map((p) => p.slot)); for (let i = 0; i < MAX_PLAYERS; i++) if (!used.has(i)) return i; return -1; };
  const pub = (p) => ({ id: p.id, name: p.name, slot: p.slot, plot: p.plot });

  const envMs = (name, fallback, min = 1000) => {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value >= min ? Math.min(value, 24 * 60 * 60 * 1000) : fallback;
  };
  const MINI_INTERVAL_MS = envMs('FLOCKO_MINI_INTERVAL_MS', 105 * 1000);
  const MINI_DURATION_MS = envMs('FLOCKO_MINI_DURATION_MS', 75 * 1000);
  const MINI_MIN_WIN_MS = envMs('FLOCKO_MINI_MIN_WIN_MS', 15 * 1000, 100);
  const MINI_FIRST_DELAY_MS = envMs('FLOCKO_MINI_FIRST_DELAY_MS', 20 * 1000, 100);
  const MINI_START_DELAY_MS = envMs('FLOCKO_MINI_START_DELAY_MS', 6 * 1000, 50);
  const MINI_REWARD_CASH = 25000;
  const arenaZ = (z) => 66 + 0.56 * z;
  const LAVA_STRIPS = Array.from({ length: 7 }, (_, i) => ({ x: ((i % 2) ? 1 : -1) * (3 + i * 1.4), z: arenaZ(35), angle: (i % 2 ? 0.12 : -0.12) }));
  const inLava = (x, z) => LAVA_STRIPS.some(({ x: cx, z: cz, angle }) => {
    const dx = x - cx, dz = (z - cz) / 0.56, c = Math.cos(angle), s = Math.sin(angle);
    return Math.abs(dx * c - dz * s) < 1.25 && Math.abs(dx * s + dz * c) < 13;
  });
  const COIN_POS = [[-12,22],[-5,27],[3,31],[12,37],[-10,42],[1,46],[13,47],[-1,38]];
  const TREASURE_POS = [[-11,25],[10,25],[-10,37],[10,44],[0,48],[-2,31]];
  const RING_POS = [[-13,22],[-8,28],[-3,34],[3,40],[9,46],[14,50]];
  const CRUSHER_LANES = [24, 32, 40, 48];
  const crusherX = (i, time, startsAt = 0) => {
    const elapsed = Math.max(0, time - startsAt / 1000);
    const speed = 1.35 + Math.min(0.55, elapsed / 75 * 0.55);
    return Math.sin(time * speed + i * 1.7) * 10.5;
  };
  const inCrusher = (x, z, time, startsAt = 0) => CRUSHER_LANES.some((lane, i) => Math.abs(x - crusherX(i, time, startsAt)) < 2.35 && Math.abs(z - arenaZ(lane)) < 2.55);
  const bombFuseMs = (round) => Math.max(6500, 12000 - Math.max(0,round) * 850);
  const hillPosition = (time) => ({ x: Math.sin(time * 0.42) * 7, z: arenaZ(35 + Math.cos(time * 0.36) * 4) });
  const MINI_GAMES = [
    { id: 'sky-run', title: 'Sky Run', description: 'Parcours vertical : saute de plateforme en plateforme jusqu’au trophée.', total: 11 },
    { id: 'crystal-rush', title: 'Crystal Rush', description: 'Récupère 5 cristaux lumineux avant les autres.', total: 5 },
    { id: 'checkpoint-race', title: 'Checkpoint Race', description: 'Traverse les 5 arches dans le bon ordre.', total: 5 },
    { id: 'red-light', title: 'Feu rouge / feu vert', description: 'Cours au vert. À rouge, immobilise-toi ou tu es éliminé.', total: 1 },
    { id: 'delivery-dash', title: 'Livraison Express', description: 'Ramasse des colis et rapporte-les au dépôt vert. Trois livraisons pour gagner.', total: 3 },
    { id: 'coin-rush', title: 'Coin Rush', description: 'Ramasse 6 pièces dorées disséminées dans l’arène.', total: 6 },
    { id: 'treasure-hunt', title: 'Treasure Hunt', description: 'Trouve et ouvre 5 coffres avant les autres joueurs.', total: 5 },
    { id: 'ring-sprint', title: 'Ring Sprint', description: 'Traverse les 6 anneaux dans le bon ordre.', total: 6 },
    { id: 'lava-escape', title: 'Lava Escape', description: 'Saute au-dessus des bandes de lave et atteins le bunker vert.', total: 1 },
    { id: 'meteor-dodge', title: 'Meteor Dodge', description: 'Évite les impacts rouges et rejoins la zone sûre.', total: 1 },
    { id: 'bomb-tag', title: 'Patate chaude', description: 'Passe la bombe à un autre joueur avant son explosion.', total: 1 },
    { id: 'factory-survival', title: 'Factory Survival', description: 'Évite les presses mécaniques et survis jusqu’au gong.', total: 75 },
    { id: 'king-of-hill', title: 'King of the Hill', description: 'Reste dans la zone mobile pour marquer un point chaque seconde.', total: 75 },
  ];
  const publicMini = (game) => game ? ({
    id: game.id, mode: game.mode, title: game.title, description: game.description,
    startsAt: game.startsAt, endsAt: game.endsAt, rewardCash: MINI_REWARD_CASH,
    chest: true, phase: game.phase, players: game.participants.size, total: game.total,
    bombCarrierId: game.bombCarrierId || null, bombEndsAt: game.bombEndsAt || 0, minEndAt: game.minEndAt,
  }) : null;

  function broadcastMini(room) {
    if (!room?.miniGame) return;
    nsp.to(room.code).emit('miniGameUpdate', {
      id: room.miniGame.id,
      players: room.miniGame.participants.size,
      progress: [...room.miniGame.participants.entries()].map(([playerId, p]) => ({
        playerId, name: room.players.get(playerId)?.name || 'Joueur',
        value: room.miniGame.mode === 'king-of-hill' ? p.score : ['bomb-tag','factory-survival'].includes(room.miniGame.mode) ? (p.disqualified ? 0 : 1) : room.miniGame.mode === 'delivery-dash' ? p.delivered : ['checkpoint-race','ring-sprint'].includes(room.miniGame.mode) ? p.progress + 1 : ['crystal-rush','coin-rush','treasure-hunt'].includes(room.miniGame.mode) ? p.items.size : p.progress,
        total: room.miniGame.total, disqualified: p.disqualified, bombCarrier: playerId === room.miniGame.bombCarrierId,
        items: [...p.items], carrying: !!p.carrying,
      })),
    });
  }

  function endMiniGame(room, winnerId = null, reason = 'time') {
    const game = room?.miniGame;
    if (!game) return;
    if (winnerId && Date.now() < game.minEndAt) {
      if (!game.pendingWinnerId) { game.pendingWinnerId = winnerId; game.pendingReason = reason; broadcastMini(room); }
      return;
    }
    const winner = winnerId ? room.players.get(winnerId) : null;
    if (winner) nsp.to(room.code).emit('miniGameWinner', {
      id: game.id, mode: game.mode, playerId: winnerId, name: winner.name,
      rewardCash: MINI_REWARD_CASH, chest: true,
    });
    nsp.to(room.code).emit('miniGameEnded', {
      id: game.id, mode: game.mode, winnerId: winnerId || null,
      winnerName: winner?.name || null, reason,
      nextAt: room.nextMiniGameAt || Date.now() + MINI_INTERVAL_MS,
    });
    room.miniGame = null;
  }

  function startMiniGame(room) {
    let spec = MINI_GAMES[room.miniRound % MINI_GAMES.length];
    room.miniRound++;
    if (spec.id === 'bomb-tag' && room.players.size < 2) spec = MINI_GAMES.find((item) => item.id === 'factory-survival');
    const now = Date.now();
    const game = {
      id: crypto.randomBytes(9).toString('hex'), mode: spec.id,
      title: spec.title, description: spec.description, total: spec.total,
      startsAt: now + MINI_START_DELAY_MS, endsAt: now + MINI_START_DELAY_MS + MINI_DURATION_MS,
      minEndAt: Math.min(now + MINI_START_DELAY_MS + MINI_MIN_WIN_MS, now + MINI_START_DELAY_MS + MINI_DURATION_MS),
      phase: 'green', nextPhaseAt: now + MINI_START_DELAY_MS + 4200,
      nextScoreAt: now + MINI_START_DELAY_MS + 1000, participants: new Map(),
      bombCarrierId: null, bombEndsAt: 0, bombRounds: 0, bombTransferAt: now + MINI_START_DELAY_MS + 1200, lastBombCarrierId: null, bombNoReturnUntil: 0,
    };
    room.miniGame = game;
    if (game.mode === 'bomb-tag') {
      const ids = [...room.players.keys()];
      game.bombCarrierId = ids[Math.floor(Math.random() * ids.length)];
      game.bombEndsAt = game.startsAt + bombFuseMs(0);
    }
    // Tous les joueurs déjà présents sont inscrits automatiquement à la manche.
    for (const [playerId, player] of room.players) {
      const p = { joinedAt: now, progress: game.mode === 'sky-run' ? 0 : -1, items: new Set(), delivered: 0, carrying: false, disqualified: false, score: 0, lastActionAt: 0, lastX: player.x, lastZ: player.z };
      game.participants.set(playerId, p);
    }
    room.nextMiniGameAt = now + MINI_INTERVAL_MS;
    nsp.to(room.code).emit('miniGameStarted', publicMini(game));
    for (const playerId of game.participants.keys()) nsp.to(playerId).emit('miniGameJoined', { id: game.id, mode: game.mode, progress: game.participants.get(playerId).progress });
    if (game.mode === 'bomb-tag') nsp.to(room.code).emit('miniGameBomb', { id: game.id, carrierId: game.bombCarrierId, endsAt: game.bombEndsAt });
  }

  function miniAction(room, socket, me, action = {}) {
    action = action && typeof action === 'object' ? action : {};
    const requestedId = String(action.id || '');
    const kind = String(action.kind || '');
    const game = room?.miniGame;
    const indexOrNull = (value) => value === undefined || value === null || !Number.isInteger(Number(value)) ? null : Number(value);
    const reply = (accepted) => socket.emit('miniGameActionResult', {
      id: game?.id || requestedId, kind, accepted,
      item: indexOrNull(action.item), step: indexOrNull(action.step), parcel: indexOrNull(action.parcel),
    });
    if (!game || requestedId !== game.id || game.pendingWinnerId) { reply(false); return; }
    const player = game.participants.get(socket.id);
    if (!player || player.disqualified) { reply(false); return; }
    const now = Date.now();
    if (now < game.startsAt || now > game.endsAt || !me) { reply(false); return; }
    const near = (x, z, radius) => Math.hypot(me.x - x, me.z - z) <= radius;
    const allowedGap = game.mode === 'delivery-dash' ? 220 : 65;
    if (now - player.lastActionAt < allowedGap) { reply(false); return; }

    if (game.mode === 'sky-run' && kind === 'step') {
      const step = int(action.step, 1, 11, -1);
      const platforms = [
        null,
        [-34,-10,4.3,4.3],[-27,-14,4.3,4.3],[-20,-10,4.3,4.3],
        [-13,-14,4.3,4.3],[-6,-10,5.1,4.5],[1,-14,4.3,4.3],
        [8,-10,5.8,5.8],[15,-14,4.3,4.3],[22,-10,4.3,4.3],
        [29,-14,4.3,4.3],[36,-10,6,6],
      ];
      const p = platforms[step];
      if (!p || Math.abs(me.x-p[0]) > p[2]/2 + 0.45 || Math.abs(me.z-p[1]) > p[3]/2 + 0.45 || step <= player.progress) {
        reply(false); return;
      }
      player.progress = step;
      player.lastActionAt = now;
      broadcastMini(room); reply(true);
      if (step >= 11) endMiniGame(room, socket.id, 'finished');
      return;
    }
    if (game.mode === 'crystal-rush' && kind === 'crystal') {
      const item = int(action.item, 0, 7, -1);
      const positions = [[-14,22],[-7,28],[0,34],[7,40],[14,46],[14,28],[-14,40],[0,46]];
      const pos = positions[item];
      if (!pos || !near(pos[0],arenaZ(pos[1]),3.4) || player.items.has(item)) { reply(false); return; }
      player.items.add(item); player.lastActionAt = now;
      broadcastMini(room); reply(true);
      if (player.items.size >= 5) endMiniGame(room, socket.id, 'finished');
      return;
    }
    if (game.mode === 'checkpoint-race' && kind === 'checkpoint') {
      const step = int(action.step, 0, 4, -1);
      const positions = [[-14,22],[-7,28],[0,34],[7,40],[14,46]];
      const pos = positions[step];
      if (!pos || !near(pos[0],arenaZ(pos[1]),3.7) || step !== player.progress + 1) { reply(false); return; }
      player.progress = step; player.lastActionAt = now;
      broadcastMini(room); reply(true);
      if (step >= 4) endMiniGame(room, socket.id, 'finished');
      return;
    }
    if (game.mode === 'delivery-dash') {
      if (kind === 'pickup' && !player.carrying) {
        const parcel = int(action.parcel, 0, 3, -1);
        const positions = [[-12,23],[12,23],[-12,42],[12,42]];
        const pos = positions[parcel];
        if (!pos || !near(pos[0],arenaZ(pos[1]),3.5)) { reply(false); return; }
        player.carryingParcel = parcel;
        player.carrying = true; player.lastActionAt = now;
        socket.emit('miniGameCargo', { id: game.id, carrying: true });
        reply(true); broadcastMini(room);
        return;
      }
      if (kind === 'deliver' && player.carrying && near(0,arenaZ(48),4.4)) {
        player.carrying = false; player.carryingParcel = -1; player.delivered++; player.lastActionAt = now;
        broadcastMini(room);
        socket.emit('miniGameCargo', { id: game.id, carrying: false });
        reply(true);
        if (player.delivered >= 3) endMiniGame(room, socket.id, 'finished');
        return;
      }
      reply(false); return;
    }
    if (game.mode === 'red-light' && kind === 'finish') {
      if (player.disqualified || now - game.startsAt < 10000 || !near(0,arenaZ(49),3.7)) { reply(false); return; }
      player.lastActionAt = now; reply(true);
      endMiniGame(room, socket.id, 'finished');
      return;
    }
    if (game.mode === 'coin-rush' && kind === 'coin') {
      const item = int(action.item, 0, COIN_POS.length - 1, -1), pos = COIN_POS[item];
      if (!pos || !near(pos[0],arenaZ(pos[1]),3.4) || player.items.has(item)) { reply(false); return; }
      player.items.add(item); player.lastActionAt=now; broadcastMini(room); reply(true);
      if(player.items.size>=6)endMiniGame(room,socket.id,'finished');
      return;
    }
    if (game.mode === 'treasure-hunt' && kind === 'treasure') {
      const item = int(action.item, 0, TREASURE_POS.length - 1, -1), pos = TREASURE_POS[item];
      if (!pos || !near(pos[0],arenaZ(pos[1]),3.6) || player.items.has(item)) { reply(false); return; }
      player.items.add(item); player.lastActionAt=now; broadcastMini(room); reply(true);
      if(player.items.size>=5)endMiniGame(room,socket.id,'finished');
      return;
    }
    if (game.mode === 'ring-sprint' && kind === 'ring') {
      const step = int(action.step,0,RING_POS.length-1,-1), pos=RING_POS[step];
      if(!pos||step!==player.progress+1||!near(pos[0],arenaZ(pos[1]),3.7)) { reply(false); return; }
      player.progress=step;player.lastActionAt=now;broadcastMini(room);reply(true);
      if(step===RING_POS.length-1)endMiniGame(room,socket.id,'finished');
      return;
    }
    if (game.mode === 'factory-survival' && kind === 'hit') {
      if (![0, 0.12, 0.24, 0.36].some((lag) => inCrusher(me.x, me.z, now / 1000 - lag, game.startsAt))) { reply(false); return; }
      player.disqualified = true; player.lastActionAt = now;
      socket.emit('miniGameDisqualified', { id: game.id, message: '🏭 Une presse t’a écrasé ! Tu es éliminé de la manche.' });
      broadcastMini(room); reply(true); return;
    }
    if (game.mode === 'lava-escape' && kind === 'hit') {
      if (!inLava(me.x, me.z) || me.y > 0.85) { reply(false); return; }
      player.disqualified = true; player.lastActionAt = now;
      socket.emit('miniGameDisqualified', { id: game.id, message: '🌋 Tu as touché la lave ! Manche terminée pour toi.' });
      broadcastMini(room); reply(true); return;
    }
    if (game.mode === 'lava-escape' && kind === 'finish') {
      if(now-game.startsAt<15000||!near(0,arenaZ(50),4.5)) { reply(false); return; }
      player.lastActionAt=now; reply(true); endMiniGame(room,socket.id,'finished'); return;
    }
    if (game.mode === 'meteor-dodge') {
      if (kind === 'hit') {
        const meteors = [[-10,25],[-3,29],[8,30],[12,38],[2,43],[-9,42]];
        const elapsed=Math.max(0,(now-game.startsAt)/1000);
        const period=Math.max(4.8,7.5-elapsed/75*2.7);
        const actualHit = meteors.some(([x,z],i) => {
          const cycle = (elapsed + i * 1.18) % period;
          return cycle > period-0.72 && cycle < period-0.12 && near(x,arenaZ(z),3.0);
        });
        if (!actualHit) { reply(false); return; }
        player.disqualified = true; player.lastActionAt = now;
        socket.emit('miniGameDisqualified', { id: game.id, message: 'Tu as été touché par un météore. Tu peux regarder la fin du round.' });
        broadcastMini(room); reply(true);
        return;
      }
      if (kind === 'finish' && !player.disqualified && now - game.startsAt >= 20000 && near(0,arenaZ(47),3.5)) {
        player.lastActionAt = now; reply(true);
        endMiniGame(room, socket.id, 'finished');
        return;
      }
      reply(false); return;
    }
    reply(false);
  }

  const miniTimer = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (!room.players.size) continue;
      if (!room.miniGame) {
        if (now >= (room.nextMiniGameAt || now + 1000)) startMiniGame(room);
        continue;
      }
      const game = room.miniGame;
      if (game.pendingWinnerId && now >= game.minEndAt) { endMiniGame(room, game.pendingWinnerId, game.pendingReason || 'finished'); continue; }
      if (game.mode === 'king-of-hill' && now >= game.startsAt && now >= game.nextScoreAt) {
        const zone = hillPosition(now / 1000);
        for (const [playerId, participant] of game.participants) {
          const player = room.players.get(playerId);
          if (!participant.disqualified && player && Math.hypot(player.x - zone.x, player.z - zone.z) <= 5.4) participant.score++;
        }
        game.nextScoreAt = now + 1000; broadcastMini(room);
      }
      if (game.mode === 'bomb-tag' && game.bombCarrierId && now >= game.bombEndsAt) {
        const carrierId = game.bombCarrierId, carrier = game.participants.get(carrierId);
        if (carrier && !carrier.disqualified) {
          carrier.disqualified = true;
          nsp.to(carrierId).emit('miniGameDisqualified', { id: game.id, message: '💥 La bombe a explosé sur toi ! Tu es éliminé.' });
        }
        const alive = [...game.participants.entries()].filter(([, p]) => !p.disqualified);
        if (alive.length > 1) {
          game.bombRounds = (game.bombRounds || 0) + 1;
          game.bombCarrierId = alive[Math.floor(Math.random() * alive.length)][0];
          game.bombEndsAt = now + bombFuseMs(game.bombRounds); game.bombTransferAt = now + 1300;
        } else { game.bombCarrierId = null; game.bombEndsAt = 0; }
        nsp.to(room.code).emit('miniGameBomb', { id: game.id, carrierId: game.bombCarrierId, endsAt: game.bombEndsAt });
        broadcastMini(room);
      }
      const alive = [...game.participants.entries()].filter(([, p]) => !p.disqualified);
      if (now >= game.minEndAt && ['bomb-tag','factory-survival'].includes(game.mode) && alive.length === 1) { endMiniGame(room, alive[0][0], 'survivor'); continue; }
      if (now >= game.endsAt) {
        let winnerId = null, reason = 'time';
        if (game.mode === 'king-of-hill') {
          const ranking = [...game.participants.entries()].filter(([, p]) => !p.disqualified).sort((a,b) => b[1].score - a[1].score);
          if (ranking.length && (!ranking[1] || ranking[0][1].score > ranking[1][1].score)) { winnerId = ranking[0][0]; reason = 'score'; }
        } else if (['bomb-tag','factory-survival'].includes(game.mode) && alive.length === 1) { winnerId = alive[0][0]; reason = 'survivor'; }
        endMiniGame(room, winnerId, reason); continue;
      }
      if (game.mode === 'red-light' && now >= game.nextPhaseAt) {
        game.phase = game.phase === 'green' ? 'red' : 'green';
        game.phaseChangedAt = now;
        const ramp=Math.min(1,Math.max(0,(now-game.startsAt)/60000));
        game.nextPhaseAt = now + (game.phase === 'red' ? 2200-600*ramp : 4200-1300*ramp);
        nsp.to(room.code).emit('miniGamePhase', { id: game.id, phase: game.phase });
      }
    }
  }, 1000);
  miniTimer.unref?.();

  nsp.on('connection', (s) => {
    let room = null, me = null, lastPos = 0, lastPlot = 0, lastEmote = 0, joinAt = 0, lastTradeAt = 0;

    const leave = () => {
      for (const [requestId, request] of pendingTrades) {
        if (request.from === s.id || request.to === s.id) {
          pendingTrades.delete(requestId);
          if (request.timer) clearTimeout(request.timer);
          if (request.from !== s.id) nsp.to(request.from).emit('tradeRequestEnded', { requestId, message: 'Le joueur a quitté le salon.' });
          if (request.to !== s.id) nsp.to(request.to).emit('tradeRequestEnded', { requestId, message: 'Le joueur a quitté le salon.' });
        }
      }
      const tradeId = tradeByPlayer.get(s.id);
      if (tradeId) closeTrade(tradeId, 'Un joueur a quitté le salon. Échange annulé.');
      if (!room) return;
      const r = room; room = null; s.leave(r.code); r.players.delete(s.id);
      if (r.miniGame) { r.miniGame.participants.delete(s.id); broadcastMini(r); }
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
        r = { code: c, pub: mode === 'auto', players: new Map(), miniGame: null, miniRound: 0, nextMiniGameAt: Date.now() + MINI_FIRST_DELAY_MS }; rooms.set(c, r);
      }
      const slot = freeSlot(r); if (slot < 0) return s.emit('err', `Salon plein (${MAX_PLAYERS} joueurs).`);
      me = { id: s.id, name: clean(d.name) || 'Joueur', slot, plot: cleanPlot(d.plot), x: 0, z: 0, h: 0, m: 0, y: 0, vy: 0 };
      room = r; r.players.set(s.id, me); s.join(r.code);
      s.emit('joined', { id: s.id, slot, code: r.code, pub: r.pub, max: MAX_PLAYERS, players: [...r.players.values()].map(pub) });
      s.to(r.code).emit('pj', pub(me));
      s.emit('miniGameSchedule', { nextAt: r.nextMiniGameAt });
      if (r.miniGame) {
        s.emit('miniGameStarted', publicMini(r.miniGame));
        const p = { joinedAt: Date.now(), progress: r.miniGame.mode === 'sky-run' ? 0 : -1, items: new Set(), delivered: 0, carrying: false, disqualified: false, score: 0, lastActionAt: 0, lastX: me.x, lastZ: me.z };
        r.miniGame.participants.set(s.id,p);
        if (r.miniGame.mode === 'bomb-tag' && !r.miniGame.bombCarrierId) { r.miniGame.bombCarrierId = s.id; r.miniGame.bombEndsAt = r.miniGame.startsAt + 13000; }
        if (r.miniGame.mode === 'bomb-tag') s.emit('miniGameBomb', { id: r.miniGame.id, carrierId: r.miniGame.bombCarrierId, endsAt: r.miniGame.bombEndsAt });
        s.emit('miniGameJoined',{id:r.miniGame.id,mode:r.miniGame.mode,progress:p.progress});
        broadcastMini(r);
      }
    });

    // position : volatile (on peut en perdre), ~12 fois par seconde
    s.on('pos', (d) => {
      if (!room || !me || !Array.isArray(d)) return;
      const now = Date.now(), actionSync = d[6] === true; if (!actionSync && now - lastPos < 40) return; lastPos = now;
      const previousX = me.x, previousZ = me.z;
      me.x = num(d[0], -400, 400); me.z = num(d[1], -400, 400); me.h = num(d[2], -10, 10); me.m = int(d[3], 0, 2); me.y = num(d[4], -5, 80); me.vy = num(d[5], -30, 30);
      const activeGame = room.miniGame, participant = activeGame?.participants.get(s.id);
      if (activeGame?.mode === 'bomb-tag' && participant && !participant.disqualified && activeGame.bombCarrierId === s.id && now >= activeGame.startsAt && now >= activeGame.bombTransferAt) {
        for (const [targetId, targetState] of activeGame.participants) {
          const target = room.players.get(targetId);
          if (targetId === s.id || !target || targetState.disqualified) continue;
          if (targetId === activeGame.lastBombCarrierId && now < activeGame.bombNoReturnUntil) continue;
          if (Math.hypot(me.x - target.x, me.z - target.z) <= 2.65) {
            activeGame.lastBombCarrierId = s.id; activeGame.bombNoReturnUntil = now + 4500;
            activeGame.bombCarrierId = targetId; activeGame.bombEndsAt = now + bombFuseMs(activeGame.bombRounds || 0); activeGame.bombTransferAt = now + 1300;
            nsp.to(room.code).emit('miniGameBomb', { id: activeGame.id, carrierId: targetId, endsAt: activeGame.bombEndsAt });
            broadcastMini(room); break;
          }
        }
      }
      if (activeGame?.mode === 'red-light' && participant && now >= activeGame.startsAt && activeGame.phase === 'red' &&
          now - (activeGame.phaseChangedAt || activeGame.startsAt) > 250 &&
          Math.hypot(me.x - previousX, me.z - previousZ) > 0.3 && !participant.disqualified) {
        participant.disqualified = true;
        s.emit('miniGameDisqualified', { id: activeGame.id, message: 'FEU ROUGE ! Tu as bougé : tu es éliminé de cette manche.' });
        broadcastMini(room);
      }
      if (participant) { participant.lastX = me.x; participant.lastZ = me.z; }
      s.to(room.code).volatile.emit('p', [s.id, +me.x.toFixed(2), +me.z.toFixed(2), +me.h.toFixed(2), me.m, +me.y.toFixed(2), +me.vy.toFixed(2)]);
    });
    s.on('plot', (d = {}) => {
      if (!room || !me) return;
      const now = Date.now();
      const next = cleanPlot(d.plot);
      if (tradeByPlayer.has(s.id)) {
        next.inv = me.plot.inv.slice();
        next.st = me.plot.st.slice();
      }
      me.plot = next;
      if (typeof d.name === 'string') me.name = clean(d.name) || me.name;
      if (now - lastPlot < 250) return;
      lastPlot = now;
      s.to(room.code).emit('pl', pub(me));
    });
    s.on('emote', (e) => {
      if (!room || !me) return;
      const now = Date.now(); if (now - lastEmote < 900) return; lastEmote = now;
      s.to(room.code).emit('em', { id: s.id, e: int(e, 0, 7) });
    });
    // Demande d'échange : uniquement entre joueurs du même salon.
    s.on('miniGameJoin', (d = {}) => {
      const game = room?.miniGame;
      if (!game || String(d.id || '') !== game.id || Date.now() > game.endsAt) return s.emit('miniGameError', 'Ce mini-jeu est terminé.');
      if (!game.participants.has(s.id)) game.participants.set(s.id, {
        joinedAt: Date.now(), progress: game.mode === 'sky-run' ? 0 : -1,
        items: new Set(), delivered: 0, carrying: false, disqualified: false,
        lastActionAt: 0, lastX: me.x, lastZ: me.z,
      });
      s.emit('miniGameJoined', { id: game.id, mode: game.mode, progress: game.participants.get(s.id).progress });
      broadcastMini(room);
    });
    s.on('miniGameLeave', (d = {}) => {
      const game = room?.miniGame;
      if (!game || String(d.id || '') !== game.id) return;
      game.participants.delete(s.id);
      s.emit('miniGameLeft', { id: game.id });
      broadcastMini(room);
    });
    s.on('miniGameAction', (d = {}) => miniAction(room, s, me, d));

    s.on('tradeRequest', (d = {}) => {
      if (!room || !me) return s.emit('tradeError', 'Rejoins un salon pour échanger.');
      const now = Date.now();
      if (now - lastTradeAt < 1200) return s.emit('tradeError', 'Attends un instant avant une autre demande.');
      lastTradeAt = now;
      const targetId = String(d.target || '');
      const target = room.players.get(targetId);
      if (!target || targetId === s.id) return s.emit('tradeError', 'Joueur introuvable dans ce salon.');
      if (tradeByPlayer.has(s.id) || tradeByPlayer.has(targetId)) return s.emit('tradeError', 'Un des joueurs est déjà en échange.');
      if ([...pendingTrades.values()].some((p) => p.from === s.id || p.to === s.id || p.from === targetId || p.to === targetId)) return s.emit('tradeError', 'Un des joueurs a déjà une demande en attente.');
      for (const [oldId, old] of pendingTrades) {
        if (now - old.createdAt > 30000) {
          pendingTrades.delete(oldId);
          if (old.timer) clearTimeout(old.timer);
          nsp.to(old.from).emit('tradeRequestEnded', { requestId: oldId, message:'La demande d’échange a expiré.' });
          nsp.to(old.to).emit('tradeRequestEnded', { requestId: oldId, message:'La demande d’échange a expiré.' });
        }
      }
      const requestId = crypto.randomBytes(8).toString('hex');
      const request = { from:s.id, to:targetId, room:room.code, createdAt:now, timer:null };
      request.timer = setTimeout(() => {
        if (!pendingTrades.delete(requestId)) return;
        nsp.to(request.from).emit('tradeRequestEnded', { requestId, message:'La demande d’échange a expiré.' });
        nsp.to(request.to).emit('tradeRequestEnded', { requestId, message:'La demande d’échange a expiré.' });
      }, 30000);
      request.timer.unref?.();
      pendingTrades.set(requestId, request);
      nsp.to(targetId).emit('tradeRequest', { requestId, from:{ id:s.id, name:me.name } });
      s.emit('tradeRequestSent', { to:target.name });
    });

    s.on('tradeRespond', (d = {}) => {
      const requestId = String(d.requestId || '');
      const request = pendingTrades.get(requestId);
      if (!request || request.to !== s.id) return s.emit('tradeError', 'Cette demande n’est plus disponible.');
      clearTimeout(request.timer);
      pendingTrades.delete(requestId);
      const sourceRoom = rooms.get(request.room);
      const from = sourceRoom?.players.get(request.from);
      if (!sourceRoom || sourceRoom !== room || !from || !me || Date.now() - request.createdAt > 30000) {
        nsp.to(request.from).emit('tradeRequestEnded', { requestId, message:'La demande d’échange a expiré.' });
        s.emit('tradeRequestEnded', { requestId, message:'La demande d’échange a expiré.' });
        return s.emit('tradeError', 'La demande a expiré.');
      }
      if (!d.accept) {
        nsp.to(request.from).emit('tradeDeclined', { name:me.name });
        return;
      }
      if (tradeByPlayer.has(s.id) || tradeByPlayer.has(request.from)) return s.emit('tradeError', 'Un des joueurs est déjà en échange.');
      const tradeId = crypto.randomBytes(10).toString('hex');
      const trade = {
        id:tradeId, room:room.code, a:request.from, b:s.id,
        offers:{ [request.from]:[], [s.id]:[] },
        confirmed:{ [request.from]:false, [s.id]:false },
        timer:null,
      };
      trade.timer = setTimeout(() => closeTrade(tradeId, 'Échange expiré.'), 120000);
      trade.timer.unref?.();
      activeTrades.set(tradeId,trade); tradeByPlayer.set(request.from,tradeId); tradeByPlayer.set(s.id,tradeId);
      nsp.to(request.from).emit('tradeStarted',{tradeId,partner:{id:s.id,name:me.name}});
      s.emit('tradeStarted',{tradeId,partner:{id:request.from,name:from.name}});
      sendTradeState(trade);
    });

    s.on('tradeOffer', (d = {}) => {
      const trade = activeTrades.get(String(d.tradeId || ''));
      if (!trade || (trade.a !== s.id && trade.b !== s.id) || !room || trade.room !== room.code) return s.emit('tradeError','Échange introuvable.');
      if (trade.confirmed[s.id]) return s.emit('tradeError','Tu as déjà confirmé ton offre.');
      const offer = normalizeOffer(me,d.items);
      if (!offer) return s.emit('tradeError','Offre invalide : seuls les pets disponibles peuvent être échangés.');
      trade.offers[s.id] = offer;
      trade.confirmed[trade.a] = false; trade.confirmed[trade.b] = false;
      sendTradeState(trade);
    });

    s.on('tradeConfirm', (d = {}) => {
      const trade = activeTrades.get(String(d.tradeId || ''));
      if (!trade || (trade.a !== s.id && trade.b !== s.id) || !room || trade.room !== room.code) return s.emit('tradeError','Échange introuvable.');
      if (trade.confirmed[s.id]) return;
      trade.confirmed[s.id] = true;
      if (!trade.confirmed[trade.a] || !trade.confirmed[trade.b]) { sendTradeState(trade); return; }
      const a = rooms.get(trade.room)?.players.get(trade.a), b = rooms.get(trade.room)?.players.get(trade.b);
      if (!a || !b) return closeTrade(trade.id,'Un joueur a quitté le salon.');
      const giveA = normalizeOffer(a,trade.offers[trade.a]), giveB = normalizeOffer(b,trade.offers[trade.b]);
      if (!giveA || !giveB || (!giveA.length && !giveB.length)) return closeTrade(trade.id,'Inventaire modifié ou offre invalide. Échange annulé.');
      for (const item of giveA) if ((b.plot.inv[item.id] || 0) + item.qty > 9999) return closeTrade(trade.id,'La collection du destinataire est pleine.');
      for (const item of giveB) if ((a.plot.inv[item.id] || 0) + item.qty > 9999) return closeTrade(trade.id,'La collection du destinataire est pleine.');
      for (const item of giveA) { a.plot.inv[item.id] -= item.qty; b.plot.inv[item.id] += item.qty; }
      for (const item of giveB) { b.plot.inv[item.id] -= item.qty; a.plot.inv[item.id] += item.qty; }
      nsp.to(trade.room).emit('pl',pub(a)); nsp.to(trade.room).emit('pl',pub(b));
      nsp.to(trade.a).emit('tradeCompleted',{tradeId:trade.id,given:giveA,received:giveB});
      nsp.to(trade.b).emit('tradeCompleted',{tradeId:trade.id,given:giveB,received:giveA});
      clearTimeout(trade.timer);
      activeTrades.delete(trade.id); tradeByPlayer.delete(trade.a); tradeByPlayer.delete(trade.b);
    });

    s.on('tradeCancel', (d = {}) => {
      const tradeId = String(d.tradeId || '');
      const trade = activeTrades.get(tradeId);
      if (trade && (trade.a === s.id || trade.b === s.id)) closeTrade(tradeId,'Un joueur a annulé l’échange.');
    });

    s.on('leave', leave);
    s.on('disconnect', leave);
  });
  return { close() {
    clearInterval(miniTimer);
    for (const [requestId, request] of pendingTrades) {
      clearTimeout(request.timer);
      nsp.to(request.from).emit('tradeRequestEnded', { requestId, message:'Serveur fermé.' });
      nsp.to(request.to).emit('tradeRequestEnded', { requestId, message:'Serveur fermé.' });
    }
    pendingTrades.clear();
    for (const tradeId of [...activeTrades.keys()]) closeTrade(tradeId, 'Serveur fermé.');
    rooms.clear();
  }, rooms, MAX_PLAYERS };
}

module.exports = { attachTycoon, cleanPlot, MAX_PLAYERS };
