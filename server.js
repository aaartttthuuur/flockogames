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

const MAX_ROOMS = 200;
const ROOM_IDLE_MS = 30 * 60 * 1000; // salon inactif
const ROOM_EMPTY_MS = 2 * 60 * 1000; // salon sans joueur connecté
const RATE_MAX = 40; // événements max par fenêtre et par socket
const RATE_WINDOW_MS = 10_000;
const CODE_RE = /^[A-Z0-9]{6}$/;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render est derrière un proxy

const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 10_000, // les messages du jeu sont minuscules
  serveClient: true,
});

const rooms = new Map();

// ---------- HTTP ----------

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://unpkg.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https: ws: wss:",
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


// Flocko Bourse API proxy: preserve one public origin while reusing its Postgres-backed API.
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

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', etag: true }));

app.use((_req, res) => res.status(404).type('text').send('Introuvable'));

// ---------- helpers ----------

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
  const code = String(typeof value === 'string' ? value : '')
    .trim()
    .toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

function newCode() {
  for (let i = 0; i < 20; i++) {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    if (!rooms.has(code)) return code;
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

function publishPublicRooms() {
  io.emit('publicRooms', publicRoomList());
}

function broadcast(room) {
  for (const player of room.players) {
    if (player.connected && player.socketId) {
      io.to(player.socketId).emit('state', room.publicState(player.id));
    }
  }
  publishPublicRooms();
}

// ---------- sockets ----------

io.on('connection', (socket) => {
  // anti-spam simple : fenêtre glissante par socket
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

  const run = (fn) => (payload) => {
    const { room, player } = current();
    if (!room || !player) return;
    const res = fn(room, player, payload);
    if (res && !res.ok) socket.emit('errorMsg', res.error);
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
    const res = room.addPlayer(cleanName(payload?.name), socket.id);
    if (!res.ok) return socket.emit('errorMsg', res.error);
    rooms.set(code, room);
    return attach(room, res.player);
  });

  socket.on('listRooms', () => socket.emit('publicRooms', publicRoomList()));

  socket.on('join', (payload) => {
    if (socket.data.room) return socket.emit('errorMsg', 'Tu es déjà dans un salon.');
    const code = cleanCode(payload?.code);
    const room = code ? rooms.get(code) : null;
    if (!room) return socket.emit('errorMsg', 'Salon introuvable.');
    const res = room.addPlayer(cleanName(payload?.name), socket.id);
    if (!res.ok) return socket.emit('errorMsg', res.error);
    return attach(room, res.player);
  });

  // Reprise de session après un rechargement ou une coupure réseau
  socket.on('resume', (payload) => {
    const code = cleanCode(payload?.code);
    const room = code ? rooms.get(code) : null;
    const player = room ? room.findByToken(payload?.token) : null;
    if (!room || !player) return socket.emit('resumeFailed');
    // l'ancien socket (onglet fantôme) est détaché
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
  });
});

// ---------- ménage ----------

const sweeper = setInterval(() => {
  const now = Date.now();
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

function shutdown() {
  io.emit('errorMsg', 'Le serveur redémarre, reconnexion automatique…');
  clearInterval(sweeper);
  for (const room of rooms.values()) room.destroy();
  io.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => console.log(`FlockoJack on ${port}`));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = { app, server, io, rooms };
