'use strict';

const path = require('node:path');
const express = require('express');
const { WebSocketServer } = require('ws');

async function attachRagdollFlocko({ app, server }) {
  const root = path.join(__dirname, 'public', 'ragdoll-flocko-runtime');
  const publicDir = path.join(root, 'public');
  const fresh = { etag: true, setHeaders: (res, file) => { if (/\.(html|js|css)$/.test(file)) res.setHeader('Cache-Control', 'no-cache'); } };

  app.use('/ragdoll-flocko/shared', express.static(path.join(root, 'shared'), fresh));
  app.use('/ragdoll-flocko/vendor', express.static(path.join(__dirname, 'node_modules', 'three', 'build'), { maxAge: '1d', etag: true }));
  app.use('/ragdoll-flocko/jsm', express.static(path.join(__dirname, 'node_modules', 'three', 'examples', 'jsm'), { maxAge: '1d', etag: true }));
  app.use('/ragdoll-flocko', express.static(publicDir, { ...fresh, maxAge: '1h', fallthrough: true }));

  const { RagHub } = await import('./public/ragdoll-flocko-runtime/server/ragfoot.js');
  const hub = new RagHub();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  wss.on('connection', (ws) => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    try { ws._socket?.setNoDelay(true); ws._socket?.setKeepAlive(true, 15000); } catch {}
    ws.on('error', () => {});
    hub.connect(ws);
  });

  server.on('upgrade', (req, socket, head) => {
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { return; }
    if (pathname !== '/ragdoll-flocko-ws') return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      try { ws.ping(); } catch {}
    }
  }, 10_000);
  heartbeat.unref();

  return {
    hub, wss,
    close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      try { wss.close(); } catch {}
    }
  };
}

module.exports = { attachRagdollFlocko };
