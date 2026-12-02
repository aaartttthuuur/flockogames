'use strict';

const fs = require('node:fs');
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

  // Couteau HUD : injection dans la page FPS, sans modifier l'archive source.
  app.get(['/infection/', '/infection/index.html'], (req, res, next) => {
    fs.readFile(path.join(publicDir, 'index.html'), 'utf8', (error, html) => {
      if (error) return next(error);
      const script = '<script src="/infection/knife.js?v=2" defer></script>';
      const output = html.includes('</body>') ? html.replace('</body>', script + '</body>') : html + script;
      res.set('Cache-Control', 'no-store, max-age=0');
      res.type('html').send(output);
    });
  });
  app.get('/infection/knife.js', (req, res) => {
    res.set('Cache-Control', 'no-store, max-age=0');
    res.type('application/javascript').sendFile(path.join(__dirname, 'knife.js'));
  });

  app.use('/infection/shared', express.static(path.join(root, 'shared'), { maxAge: '1h', etag: true }));
  const appRoot = path.resolve(__dirname, '../..');
  app.use('/infection/vendor', express.static(path.join(appRoot, 'node_modules', 'three', 'build'), { maxAge: '1d', etag: true }));
  app.use('/infection/jsm', express.static(path.join(appRoot, 'node_modules', 'three', 'examples', 'jsm'), { maxAge: '1d', etag: true }));
  app.use('/infection', express.static(publicDir, { maxAge: '1h', etag: true, fallthrough: true }));

  const lobby = new Lobby();
  const foot = new FootHub();
  const infectionWss = new WebSocketServer({ noServer: true, maxPayload: 48 * 1024 });   // skins importés (images ≤ 42 Ko)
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
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { return; }
    const target = (pathname === '/infection-ws' || pathname === '/infection/ws') ? infectionWss
      : (pathname === '/infection-foot-ws' || pathname === '/infection/foot-ws') ? footWss : null;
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
    lobby, foot, infectionWss, footWss,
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
