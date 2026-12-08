'use strict';

const express = require('express');
const http = require('node:http');
const crypto = require('node:crypto');
const path = require('node:path');
const https = require('node:https');
const { Server } = require('socket.io');
const { Room } = require('./lib/room');
require('./lib/room-extension');
const { PokerRoom } = require('./lib/poker-room');
const { PresidentRoom } = require('./lib/president-room');
const { attachInfection } = require('./public/infection/infection-integration');

const MAX_ROOMS = 200;
const ROOM_IDLE_MS = 30 * 60 * 1000;
const ROOM_EMPTY_MS = 2 * 60 * 1000;
const RATE_MAX = 40;
const RATE_WINDOW_MS = 10_000;
const CODE_RE = /^[A-Z0-9]{6}$/;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 10_000, serveClient: true });
const rooms = new Map();
const presidentRooms = new Map();

// ---------- Sécurité et HTTP ----------
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://unpkg.com",   // WebAssembly : décompression des modèles 3D (meshopt)
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https: ws: wss: blob: data:",   // blob: : textures des modèles 3D
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ].join('; '),
  });
  next();
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, game: 'FlockoGames', uptime: Math.round(process.uptime()), rooms: rooms.size });
});

// API Flocko Bourse : même origine publique, API et PostgreSQL existants conservés.
const bourseApiTarget = new URL(process.env.BOURSE_API_URL || 'https://flocko-bourse-api.onrender.com');
app.use('/bourse-api', (req, res) => {
  const requestPath = '/api' + (req.url || '/');
  const upstream = https.request({
    hostname: bourseApiTarget.hostname,
    port: bourseApiTarget.port || 443,
    method: req.method,
    path: requestPath,
    headers: { ...req.headers, host: bourseApiTarget.host },
    timeout: 90000
  }, (upstreamRes) => {
    const headers = { ...upstreamRes.headers };
    delete headers.connection;
    delete headers['transfer-encoding'];
    res.writeHead(upstreamRes.statusCode || 502, headers);
    upstreamRes.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Flocko Bourse API timeout')));
  upstream.on('error', (err) => {
    console.error('Flocko Bourse API proxy error:', err.message);
    if (!res.headersSent) res.status(502).json({ error: 'API Flocko Bourse temporairement indisponible.' });
    else res.destroy(err);
  });
  req.pipe(upstream);
});

// ---------- Flocko Chase : classement (top 15, gardé en mémoire et dans un fichier) ----------
const CHASE_FILE = path.join(__dirname, '.chase-scores.json');
let chaseTop = [];
try { chaseTop = JSON.parse(require('fs').readFileSync(CHASE_FILE, 'utf8')).slice(0, 15); } catch { chaseTop = []; }
const chaseHits = new Map();
app.get('/chase-api/top', (_req, res) => res.json(chaseTop.map(({ id, name, score, time, stars }) => ({ id, name, score, time, stars }))));
app.post('/chase-api/score', express.json({ limit: '2kb' }), (req, res) => {
  const ip = req.ip || 'x', t = Date.now(), last = chaseHits.get(ip) || 0;
  if (t - last < 4000) return res.status(429).json({ error: 'Trop rapide' });
  chaseHits.set(ip, t); if (chaseHits.size > 5000) chaseHits.clear();
  const b = req.body || {}, time = Math.floor(Number(b.time)), score = Math.floor(Number(b.score)), stars = Math.floor(Number(b.stars));
  // garde-fous : score plausible pour la durée annoncée
  if (!Number.isFinite(time) || !Number.isFinite(score) || time < 1 || time > 7200 || score < 0 || score > time * 400 + 20000 || !(stars >= 1 && stars <= 5)) return res.status(400).json({ error: 'Score invalide' });
  const name = String(b.name || 'Anonyme').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16) || 'Anonyme';
  const id = crypto.randomBytes(6).toString('hex');
  chaseTop.push({ id, name, score, time, stars, at: t }); chaseTop.sort((a, b2) => b2.score - a.score); chaseTop = chaseTop.slice(0, 15);
  require('fs').writeFile(CHASE_FILE, JSON.stringify(chaseTop), () => {});
  res.json({ id, rank: chaseTop.findIndex(e => e.id === id) + 1 });
});

// Les routes Infection doivent être enregistrées avant le serveur statique global :
// /infection/ doit passer par l'injection du HUD couteau.
const infectionReady = attachInfection({ app, server }).then((runtime) => {
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', etag: true }));
  app.use((_req, res) => res.status(404).type('text').send('Introuvable'));
  return runtime;
});

// ---------- Helpers ----------
function cleanName(value) {
  const name = String(typeof value === 'string' ? value : '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16)
    .trim();
  return name || 'Joueur';
}
function cleanCode(value) {
  const code = String(typeof value === 'string' ? value : '').trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
}
function newCode() {
  for (let i = 0; i < 20; i++) {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    if (!rooms.has(code) && !presidentRooms.has(code)) return code;
  }
  return null;
}
function publicRoomList() {
  return [...rooms.values()]
    .filter(room => room.isPublic)
    .map(room => ({
      code: room.code,
      gameType: room.gameType || 'blackjack',
      title: room.gameType === 'poker' ? 'Texas Hold’em' : 'Blackjack',
      players: room.players.length,
      maxPlayers: 6,
      phase: room.phase,
      stage: room.gameType === 'poker' ? room.stage : null,
      host: room.players.find(p => p.id === room.hostId)?.name || 'Hôte',
    }))
    .sort((a,b) => a.gameType.localeCompare(b.gameType) || a.code.localeCompare(b.code));
}
function publishPublicRooms() { io.emit('publicRooms', publicRoomList()); }
function presidentPublicRoomList() {
  return [...presidentRooms.values()]
    .filter(room => room.isPublic && room.phase === 'lobby' && room.players.length < 8)
    .map(room => ({
      code: room.code,
      title: 'Flocko Président',
      players: room.players.length,
      maxPlayers: 8,
      phase: room.phase,
      host: room.players.find(p => p.id === room.hostId)?.name || 'Hôte'
    }))
    .sort((a,b) => a.code.localeCompare(b.code));
}
function publishPresidentPublicRooms() { io.emit('presidentPublicRooms', presidentPublicRoomList()); }
function broadcast(room) {
  for (const player of room.players) {
    if (player.connected && player.socketId) io.to(player.socketId).emit('state', room.publicState(player.id));
  }
  publishPublicRooms();
}

// ---------- Socket.IO : Blackjack et Texas Hold'em ----------
io.on('connection', (socket) => {
  socket.use((_packet, next) => {
    const now = Date.now();
    const hits = (socket.data.hits || []).filter((t) => now - t < RATE_WINDOW_MS);
    if (hits.length >= RATE_MAX) {
      socket.emit('errorMsg', 'Trop de requêtes, ralentis un peu.');
      return;
    }
    hits.push(now);
    socket.data.hits = hits;
    next();
  });
  const current = () => {
    const room = rooms.get(socket.data.room);
    const player = room ? room.findBySocket(socket.id) : null;
    return { room, player };
  };
  const attach = (room, player) => {
    socket.data.room = room.code;
    socket.join(room.code);
    socket.emit('joined', { code: room.code, id: player.id, token: player.token });
    broadcast(room);
  };
  const detach = () => {
    if (socket.data.room) socket.leave(socket.data.room);
    socket.data.room = null;
  };
  const currentPresident = () => {
    const room = presidentRooms.get(socket.data.presidentRoom);
    const player = room ? room.findBySocket(socket.id) : null;
    return { room, player };
  };
  const broadcastPresident = (room) => {
    for (const player of room.players) {
      if (player.connected && player.socketId) io.to(player.socketId).emit('presidentState', room.publicState(player.id));
    }
    publishPresidentPublicRooms();
  };
  const attachPresident = (room, player) => {
    socket.data.presidentRoom = room.code;
    socket.join('president:' + room.code);
    socket.emit('presidentJoined', { code:room.code, id:player.id });
    broadcastPresident(room);
  };
  const leavePresident = (notify = true) => {
    const { room, player } = currentPresident();
    if (!room || !player) return;
    socket.leave('president:' + room.code);
    socket.data.presidentRoom = null;
    room.removePlayer(player);
    if (!room.players.length) presidentRooms.delete(room.code);
    publishPresidentPublicRooms();
    if (notify) socket.emit('presidentLeft');
  };
  const runPresident = (fn) => (payload) => {
    const { room, player } = currentPresident();
    if (!room || !player) return;
    const result = fn(room, player, payload);
    if (result && !result.ok) socket.emit('presidentError', result.error);
  };
  socket.on('presidentCreate', (payload) => {
    if (socket.data.room || socket.data.presidentRoom) return socket.emit('presidentError', 'Quitte ton salon actuel avant d’en créer un autre.');
    if (rooms.size + presidentRooms.size >= MAX_ROOMS) return socket.emit('presidentError', 'Le club est complet, réessaie plus tard.');
    const code = newCode();
    if (!code) return socket.emit('presidentError', 'Impossible de créer le salon.');
    const room = new PresidentRoom(code, broadcastPresident);
    room.isPublic = payload?.isPublic !== false;
    const result = room.addPlayer(cleanName(payload?.name), socket.id);
    if (!result.ok) return socket.emit('presidentError', result.error);
    presidentRooms.set(code, room);
    attachPresident(room, result.player);
    publishPresidentPublicRooms();
  });
  socket.on('presidentListRooms', () => socket.emit('presidentPublicRooms', presidentPublicRoomList()));
  socket.on('presidentJoin', (payload) => {
    if (socket.data.room || socket.data.presidentRoom) return socket.emit('presidentError', 'Quitte ton salon actuel avant de rejoindre celui-ci.');
    const code = cleanCode(payload?.code);
    const room = code ? presidentRooms.get(code) : null;
    if (!room) return socket.emit('presidentError', 'Salon introuvable.');
    const result = room.addPlayer(cleanName(payload?.name), socket.id);
    if (!result.ok) return socket.emit('presidentError', result.error);
    attachPresident(room, result.player);
  });
  socket.on('presidentStart', runPresident((room, player) => room.start(player)));
  socket.on('presidentPlay', runPresident((room, player, ids) => room.play(player, ids)));
  socket.on('presidentCutSquare', runPresident((room, player, ids) => room.cutSquare(player, ids)));
  socket.on('presidentPass', runPresident((room, player) => room.pass(player)));
  socket.on('presidentNext', runPresident((room, player) => room.nextRound(player)));
  socket.on('presidentLeave', () => leavePresident());
  const run = (fn) => (payload) => {
    const { room, player } = current();
    if (!room || !player) return;
    const result = fn(room, player, payload);
    if (result && !result.ok) socket.emit('errorMsg', result.error);
  };
  socket.on('create', (payload) => {
    if (socket.data.room) return socket.emit('errorMsg', 'Tu es déjà dans un salon.');
    if (rooms.size >= MAX_ROOMS) return socket.emit('errorMsg', 'Le club est complet, réessaie plus tard.');
    const code = newCode();
    if (!code) return socket.emit('errorMsg', 'Impossible de créer le salon.');
    const gameType = payload?.gameType === 'poker' ? 'poker' : 'blackjack';
    const room = gameType === 'poker'
      ? new PokerRoom(code, { onChange: broadcast })
      : new Room(code, { onChange: broadcast });
    room.gameType = gameType;
    room.isPublic = payload?.isPublic !== false;
    const result = room.addPlayer(cleanName(payload?.name), socket.id);
    if (!result.ok) return socket.emit('errorMsg', result.error);
    rooms.set(code, room);
    return attach(room, result.player);
  });
  socket.on('listRooms', () => socket.emit('publicRooms', publicRoomList()));
  socket.on('join', (payload) => {
    if (socket.data.room) return socket.emit('errorMsg', 'Tu es déjà dans un salon.');
    const code = cleanCode(payload?.code);
    const room = code ? rooms.get(code) : null;
    if (!room) return socket.emit('errorMsg', 'Salon introuvable.');
    const result = room.addPlayer(cleanName(payload?.name), socket.id);
    if (!result.ok) return socket.emit('errorMsg', result.error);
    return attach(room, result.player);
  });
  socket.on('resume', (payload) => {
    const code = cleanCode(payload?.code);
    const room = code ? rooms.get(code) : null;
    const player = room ? room.findByToken(payload?.token) : null;
    if (!room || !player) return socket.emit('resumeFailed');
    if (player.socketId && player.socketId !== socket.id) {
      const old = io.sockets.sockets.get(player.socketId);
      if (old) {
        old.data.room = null;
        old.leave(room.code);
        old.emit('resumeFailed');
      }
    }
    room.reconnect(player, socket.id);
    return attach(room, player);
  });
  socket.on('bet', run((room, player, amount) => room.setBet(player, amount)));
  socket.on('start', run((room, player) => room.start(player)));
  socket.on('hit', run((room, player) => room.hit(player)));
  socket.on('stand', run((room, player) => room.stand(player)));
  socket.on('double', run((room, player) => room.double(player)));
  socket.on('split', run((room, player) => room.split(player)));
  socket.on('pokerAction', run((room, player, payload) => {
    if (room.gameType !== 'poker') return { ok:false, error:'Cette action est réservée au poker.' };
    return room.act(player, payload?.action, payload?.amount);
  }));
  socket.on('restart', run((room, player) => room.nextRound(player)));
  socket.on('leave', () => {
    const { room, player } = current();
    if (!room || !player) return;
    detach();
    room.removePlayer(player);
    socket.emit('left');
  });
  socket.on('disconnect', () => {
    const { room, player } = current();
    if (room && player) room.disconnect(player);
    leavePresident(false);
  });
});

// ---------- Nettoyage ----------
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of presidentRooms) {
    const idle = now - room.lastActivity;
    if (!room.players.length || idle > ROOM_IDLE_MS) {
      io.to('president:' + code).emit('presidentError', 'Salon fermé pour inactivité.');
      room.destroy();
      presidentRooms.delete(code);
      publishPresidentPublicRooms();
    }
  }
  for (const [code, room] of rooms) {
    const idle = now - room.lastActivity;
    const empty = room.players.length === 0 || room.connectedCount() === 0;
    if ((empty && idle > ROOM_EMPTY_MS) || idle > ROOM_IDLE_MS) {
      io.to(code).emit('errorMsg', 'Salon fermé pour inactivité.');
      room.destroy();
      rooms.delete(code);
      publishPublicRooms();
    }
  }
}, 60_000);
sweeper.unref();

async function shutdown() {
  io.emit('errorMsg', 'Le serveur redémarre, reconnexion automatique…');
  clearInterval(sweeper);
  for (const room of rooms.values()) room.destroy();
  for (const room of presidentRooms.values()) room.destroy();
  try { const runtime = await infectionReady; runtime.close(); }
  catch (error) { console.error('Infection shutdown:', error.message); }
  io.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  infectionReady
    .then(() => server.listen(port, '0.0.0.0', () => console.log(`FlockoGames on ${port}`)))
    .catch((error) => { console.error('FlockoGames startup failed:', error); process.exit(1); });
}

module.exports = { app, server, io, rooms, presidentRooms, infectionReady };
