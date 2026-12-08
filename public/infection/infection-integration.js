'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { WebSocketServer } = require('ws');

async function attachInfection({ app, server }) {
  const root = path.join(__dirname, 'infection-runtime');
  const publicDir = path.join(root, 'public');

  const [{ Lobby }, { RagHub }] = await Promise.all([
    import('./infection-runtime/server/lobby.js'),
    import('./infection-runtime/server/ragfoot.js')
  ]);

  // (l'ancien couteau 2D injecté par-dessus le jeu a été retiré : le jeu a son propre couteau 3D)

  // Adaptation mobile commune aux pages Infection Survival et Ragdoll Foot.
  // Les pages HTML sont servies après injection, sans modifier l'archive runtime.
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
        // Ce script classique doit être chargé dans le head, avant les modules du moteur :
        // il adapte l'écran initial qui attend normalement Pointer Lock (souris).
        const pointerLock = '<script src="/mobile-pointerlock.js?v=1"></script>';
        const script = '<script src="/mobile-ux.js?v=1" defer></script>';
        const adsScript = '<script src="/ads.js?v=1" defer></script>';
        if (!html.includes('/mobile.css?v=1')) {
          html = html.includes('</head>') ? html.replace('</head>', head + '</head>') : html;
        }
        if (!html.includes('/mobile-pointerlock.js?v=1')) {
          html = html.includes('</head>') ? html.replace('</head>', pointerLock + '</head>') : pointerLock + html;
        }
        if (!html.includes('/mobile-ux.js?v=1')) {
          html = html.includes('</body>') ? html.replace('</body>', script + '</body>') : html + script;
        }
        if (!html.includes('/ads.js?v=1')) {
          const banner = requestPath === '/' || requestPath === '/index.html'
            ? '<aside class="flocko-ad-slot" data-flocko-banner="160x300" aria-label="Publicité"></aside>'
            : '';
          html = html.includes('</body>')
            ? html.replace('</body>', banner + adsScript + '</body>')
            : html + banner + adsScript;
        }
        res.set('Cache-Control', 'no-store, max-age=0');
        res.type('html').send(html);
      });
    });
  });
  // pages et scripts du jeu : toujours revalidés (ETag), pour que tout le monde ait la même version (sinon les amis jouent avec un vieux fichier en cache et ne se voient pas)
  const fresh = { etag: true, setHeaders: (res, f) => { if (/\.(html|js|css)$/.test(f)) res.setHeader('Cache-Control', 'no-cache'); } };
  app.use('/infection/shared', express.static(path.join(root, 'shared'), fresh));
  const appRoot = path.resolve(__dirname, '../..');
  app.use('/infection/vendor', express.static(path.join(appRoot, 'node_modules', 'three', 'build'), { maxAge: '1d', etag: true }));
  app.use('/infection/jsm', express.static(path.join(appRoot, 'node_modules', 'three', 'examples', 'jsm'), { maxAge: '1d', etag: true }));
  app.use('/infection', express.static(publicDir, { ...fresh, maxAge: '1h', fallthrough: true }));

  const lobby = new Lobby();
  const foot = new RagHub();   // Ragdoll Foot (foot 3D)
  const infectionWss = new WebSocketServer({ noServer: true, maxPayload: 48 * 1024 });   // skins importés (images ≤ 42 Ko)
  const footWss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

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
