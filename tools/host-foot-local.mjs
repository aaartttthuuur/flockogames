'use strict';

import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { RagHub } from '../public/ragdoll-flocko-runtime/server/ragfoot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNTIME = path.join(ROOT, 'public', 'ragdoll-flocko-runtime');
const PORT = Number(process.env.PORT) || 3000;

// Le processus hôte force les snapshots à 60 Hz.
process.env.FOOT_LOW_LATENCY = '1';

const app = express();
const server = http.createServer(app);
app.disable('x-powered-by');
app.get('/', (_req, res) => res.redirect(302, '/ragdoll-flocko/'));
app.get('/infection', (_req, res) => res.redirect(301, '/infection/'));
app.get('/health', (_req, res) => res.json({ ok: true, mode: 'local-foot-host' }));
app.use('/ragdoll-flocko/shared', express.static(path.join(RUNTIME, 'shared'), { maxAge: '1h', etag: true }));
app.use('/ragdoll-flocko/vendor', express.static(path.join(ROOT, 'node_modules', 'three', 'build'), { maxAge: '1d', etag: true }));
app.use('/ragdoll-flocko/jsm', express.static(path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm'), { maxAge: '1d', etag: true }));
app.use('/ragdoll-flocko', express.static(path.join(RUNTIME, 'public'), { maxAge: '1h', etag: true }));
app.use(express.static(path.join(ROOT, 'public'), { maxAge: '1h', etag: true }));
app.use((_req, res) => res.status(404).type('text').send('Introuvable'));

const foot = new RagHub();
const wss = new WebSocketServer({ noServer: true, maxPayload: 700 * 1024, perMessageDeflate: false });
wss.on('connection', (ws) => {
  ws.localAlive = true;
  ws.on('pong', () => { ws.localAlive = true; });
  try { ws._socket?.setNoDelay(true); ws._socket?.setKeepAlive(true, 15000); } catch {}
  ws.on('error', () => {});
  foot.connect(ws);
});

server.on('upgrade', (req, socket, head) => {
  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; }
  catch { socket.destroy(); return; }
  if (pathname !== '/ragdoll-flocko-ws') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.readyState !== 1) continue;
    if (ws.localAlive === false) { ws.terminate(); continue; }
    ws.localAlive = false;
    try { ws.ping(); } catch { ws.terminate(); }
  }
}, 10000);
heartbeat.unref();

function stop() {
  clearInterval(heartbeat);
  for (const ws of wss.clients) ws.terminate();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

server.listen(PORT, '0.0.0.0', () => {
  const urls = new Set();
  for (const interfaces of Object.values(os.networkInterfaces())) {
    for (const info of interfaces || []) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.add('http://' + info.address + ':' + PORT + '/ragdoll-flocko/');
      }
    }
  }
  process.stdout.write('\nRAGDOLL FLOCKO — HÉBERGEMENT LOCAL\n');
  process.stdout.write('Snapshots serveur : 60 Hz · TCP_NODELAY activé\n');
  process.stdout.write('Ouvre localhost sur ce PC ; partage une adresse LAN aux autres joueurs :\n');
  for (const url of urls) process.stdout.write('  ' + url + '\n');
  process.stdout.write('\nLes autres joueurs doivent être sur le même réseau Wi-Fi/Ethernet.\n');
  process.stdout.write('Garde cette fenêtre ouverte pendant la partie. Ctrl+C pour arrêter.\n\n');
});
