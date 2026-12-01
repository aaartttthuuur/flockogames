'use strict';

const path = require('node:path');
const express = require('express');
const { WebSocketServer } = require('ws');

async function attachInfection({ app, server }) {
  const root = path.join(__dirname, 'infection-runtime');
  const publicDir = path.join(root, 'public');

  const [{ Lobby }, { FootHub }] = await Promise.all([
    import('./infection-runtime/server/lobby.js'),
    import('./infection-runtime/server/foot.js')
  ]);

  // Toutes les ressources du FPS sont isolées sous /infection/.
  app.use('/infection/shared', express.static(path.join(root, 'shared'), { maxAge: '1h', etag: true }));
  const appRoot = path.resolve(__dirname, '../..');
  app.use('/infection/vendor', express.static(path.join(appRoot, 'node_modules', 'three', 'build'), { maxAge: '1d', etag: true }));
  app.use('/infection/jsm', express.static(path.join(appRoot, 'node_modules', 'three', 'examples', 'jsm'), { maxAge: '1d', etag: true }));
  app.use('/infection', express.static(publicDir, { maxAge: '1h', etag: true, fallthrough: true }));

  const lobby = new Lobby();
  const foot = new FootHub();
  const infectionWss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });
  const footWss = new WebSocketServer({ noServer: true, maxPayload: 700 * 1024 });

  infectionWss.on('connection', (ws) => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    lobby.connect(ws);
  });
  footWss.on('connection', (ws) => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    try { ws._socket?.setNoDelay(true); ws._socket?.setKeepAlive(true, 15000); } catch {}
    ws.on('error', () => {});
    foot.connect(ws);
  });

  server.on('upgrade', (req, socket, head) => {
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; }
    catch { return; }
    const target = (pathname === '/infection-ws' || pathname === '/infection/ws') ? infectionWss
      : (pathname === '/infection-foot-ws' || pathname === '/infection/foot-ws') ? footWss : null;
    // Les autres upgrades (notamment Socket.IO pour FlockoJack) restent aux autres listeners.
    if (!target) return;
    target.handleUpgrade(req, socket, head, (ws) => target.emit('connection', ws, req));
  });

  const heartbeat = setInterval(() => {
    for (const ws of [...infectionWss.clients, ...footWss.clients]) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      try { ws.ping(); } catch {}
    }
  }, 10_000);
  heartbeat.unref();

  return {
    lobby,
    foot,
    infectionWss,
    footWss,
    close() {
      clearInterval(heartbeat);
      for (const wss of [infectionWss, footWss]) {
        for (const ws of wss.clients) ws.terminate();
        try { wss.close(); } catch {}
      }
    }
  };
}

module.exports = { attachInfection };
