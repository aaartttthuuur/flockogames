'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { WebSocketServer } = require('ws');

async function attachInfection({ app, server }) {
  const root = path.join(__dirname, 'infection-runtime');
  const publicDir = path.join(root, 'public');
  const { Lobby } = await import('./infection-runtime/server/lobby.js');

  // Adaptation mobile et ressources du FPS uniquement.
  app.use('/infection', (req, res, next) => {
    let requestPath;
    try { requestPath = decodeURIComponent(req.path || '/'); } catch { return next(); }
    if (path.extname(requestPath) && path.extname(requestPath).toLowerCase() !== '.html') return next();
    let file = path.resolve(publicDir, '.' + requestPath);
    if (!file.startsWith(publicDir + path.sep) && file !== publicDir) return next();
    fs.stat(file, (statError, stat) => {
      if (statError) return next();
      if (stat.isDirectory()) file = path.join(file, 'index.html');
      if (path.extname(file).toLowerCase() !== '.html') return next();
      fs.readFile(file, 'utf8', (readError, html) => {
        if (readError) return next();
        const head = '<link rel="stylesheet" href="/mobile.css?v=1">';
        const pointerLock = '<script src="/mobile-pointerlock.js?v=1"></script>';
        const script = '<script src="/mobile-ux.js?v=1" defer></script>';
        const adsScript = '<script src="/ads.js?v=1" defer></script>';
        if (!html.includes('/mobile.css?v=1')) html = html.includes('</head>') ? html.replace('</head>', head + '</head>') : html;
        if (!html.includes('/mobile-pointerlock.js?v=1')) html = html.includes('</head>') ? html.replace('</head>', pointerLock + '</head>') : html + pointerLock;
        if (!html.includes('/mobile-ux.js?v=1')) html = html.includes('</body>') ? html.replace('</body>', script + '</body>') : html + script;
        if (!html.includes('/ads.js?v=1')) {
          const banner = requestPath === '/' || requestPath === '/index.html'
            ? '<aside class="flocko-ad-slot" data-flocko-banner="160x300" aria-label="Publicité"></aside>' : '';
          html = html.includes('</body>') ? html.replace('</body>', banner + adsScript + '</body>') : html + banner + adsScript;
        }
        res.set('Cache-Control', 'no-store, max-age=0');
        res.type('html').send(html);
      });
    });
  });

  const fresh = { etag: true, setHeaders: (res, f) => { if (/\.(html|js|css)$/.test(f)) res.setHeader('Cache-Control', 'no-cache'); } };
  app.use('/infection/shared', express.static(path.join(root, 'shared'), fresh));
  const appRoot = path.resolve(__dirname, '../..');
  app.use('/infection/vendor', express.static(path.join(appRoot, 'node_modules', 'three', 'build'), { maxAge: '1d', etag: true }));
  app.use('/infection/jsm', express.static(path.join(appRoot, 'node_modules', 'three', 'examples', 'jsm'), { maxAge: '1d', etag: true }));
  app.use('/infection', express.static(publicDir, { ...fresh, maxAge: '1h', fallthrough: true }));

  const lobby = new Lobby();
  const infectionWss = new WebSocketServer({ noServer: true, maxPayload: 48 * 1024 });
  infectionWss.on('connection', (ws) => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    lobby.connect(ws);
  });

  server.on('upgrade', (req, socket, head) => {
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { return; }
    if (pathname !== '/infection-ws' && pathname !== '/infection/ws') return;
    infectionWss.handleUpgrade(req, socket, head, (ws) => infectionWss.emit('connection', ws, req));
  });

  const heartbeat = setInterval(() => {
    for (const ws of infectionWss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      try { ws.ping(); } catch {}
    }
  }, 10_000);
  heartbeat.unref();

  return {
    lobby, infectionWss,
    close() {
      clearInterval(heartbeat);
      for (const ws of infectionWss.clients) ws.terminate();
      try { infectionWss.close(); } catch {}
    }
  };
}

module.exports = { attachInfection };
