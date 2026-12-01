'use strict';

const fs = require('node:fs');
const path = require('node:path');
const targetDir = path.resolve(process.argv[2] || '');
if (!fs.existsSync(path.join(targetDir, 'server', 'foot.js'))) {
  throw new Error('Runtime Infection absent pour les optimisations Flocko Foot.');
}

function patchRuntimeFile(relativePath, replacements, append = '') {
  const file = path.join(targetDir, relativePath);
  let source = fs.readFileSync(file, 'utf8');
  for (const [before, after] of replacements) {
    if (source.includes(after)) continue;
    if (!source.includes(before)) {
      throw new Error('Patch Flocko Foot impossible dans ' + relativePath + ' : motif introuvable.');
    }
    source = source.replace(before, after);
  }
  if (append && !source.includes(append.trim())) source = source.trimEnd() + '\n\n' + append.trim() + '\n';
  fs.writeFileSync(file, source);
}

const networkBadge = [
  "const hostName = location.hostname.toLowerCase();",
  "const isLanConnection = hostName === 'localhost' || hostName === '127.0.0.1' || hostName === '::1' || hostName.endsWith('.local') || /^10\\./.test(hostName) || /^192\\.168\\./.test(hostName) || /^172\\.(1[6-9]|2[0-9]|3[01])\\./.test(hostName);",
  'function updateNetBadge() {',
  "  const badge = $('netBadge'); if (!badge) return;",
  '  const connected = !!ws && ws.readyState === WebSocket.OPEN;',
  "  badge.dataset.mode = isLanConnection ? 'lan' : 'online';",
  "  badge.dataset.connected = connected ? 'yes' : 'no';",
  "  badge.textContent = !connected ? 'CONNEXION…' : (isLanConnection ? 'LAN' : 'ONLINE') + ' · ' + Math.round(rtt) + ' ms';",
  '}'
].join('\n');

const originalWsLine = 'let ws, myId = 0, room = null, game = null, stadiums = [], rtt = 0;';
patchRuntimeFile('public/foot/foot.js', [
  [originalWsLine, originalWsLine + '\n\n' + networkBadge],
  ["  ws.onopen = () => {\n    send({ t: 'name', name: $('name').value }); send({ t: 'list' });", "  ws.onopen = () => {\n    updateNetBadge();\n    send({ t: 'name', name: $('name').value }); send({ t: 'list' });"],
  ["  ws.onclose = () => { err('Connexion perdue. Reconnexion…', 2500); room = null; game = null; show(); setTimeout(connect, 2500); };", "  ws.onclose = () => { updateNetBadge(); err('Connexion perdue. Reconnexion…', 2500); room = null; game = null; show(); setTimeout(connect, 2500); };"],
  ["setInterval(() => send({ t: 'ping', c: performance.now() }), 2000);", "setInterval(() => send({ t: 'ping', c: performance.now() }), 1000);"],
  ["    case 'pong': rtt = performance.now() - m.c; break;", "    case 'pong': {\n      const sample = Math.max(0, performance.now() - m.c);\n      rtt = rtt ? rtt * 0.7 + sample * 0.3 : sample;\n      updateNetBadge();\n      break;\n    }"],
  ["$('copy').onclick = () => { const u = location.origin + '/infection/foot/?salon=' + room.code;", "$('copy').onclick = () => { const invite = new URL(location.href); invite.searchParams.set('salon', room.code); const u = invite.toString();"],
  ["else if (ctick % 6 === 0) send({ t: 'i', k, n: ctick });", "else if (ctick % 2 === 0) send({ t: 'i', k, n: ctick });"],
  ['show(); connect(); requestAnimationFrame(frame);', 'show(); connect(); updateNetBadge(); requestAnimationFrame(frame);']
]);

patchRuntimeFile('public/foot/index.html', [
  ['<canvas id="cv"></canvas>', '<canvas id="cv"></canvas>\n<div id="netBadge" class="net-badge" aria-live="polite">CONNEXION…</div>'],
  ['<b>🎯 Entraînement</b> : coups francs de loin avec ou sans mur (<b>M</b>) et gardien, penalties, corners — touches <b>F</b>, <b>P</b>, <b>C</b>, <b>L</b>, <b>R</b> pour recommencer, sur le stade de ton choix (même un fichier .hbs).</div>', '<b>🎯 Entraînement</b> : coups francs de loin avec ou sans mur (<b>M</b>) et gardien, penalties, corners — touches <b>F</b>, <b>P</b>, <b>C</b>, <b>L</b>, <b>R</b> pour recommencer, sur le stade de ton choix (même un fichier .hbs).<br><b>Hébergement local</b> : lance <code>host-flocko-foot.bat</code> sur ton PC et partage l’adresse LAN affichée aux joueurs du même réseau.</div>']
]);

patchRuntimeFile('public/foot/foot.css', [], [
  '/* RTT réellement mesuré ; l’étiquette LAN dépend de l’adresse utilisée par le navigateur. */',
  '.net-badge { position: fixed; top: 14px; right: 14px; z-index: 8; padding: 7px 10px; border: 1px solid #53656e; border-radius: 8px; background: rgba(15,20,23,.88); color: #dce5e9; font: 700 11px/1.2 ui-monospace, SFMono-Regular, Consolas, monospace; letter-spacing: .6px; font-variant-numeric: tabular-nums; }',
  '.net-badge[data-mode=lan][data-connected=yes] { border-color: #3b9e70; color: #9df0c2; }',
  '.net-badge[data-connected=no] { border-color: #a45a55; color: #ffaaa3; }',
  '@media (max-width: 600px) { .net-badge { top: 8px; right: 8px; font-size: 10px; } }'
].join('\n'));

patchRuntimeFile('server/foot.js', [
  ['while (this.acc >= TICK && this.game) { this.acc -= TICK; this.tick(); if (this.game && this.game.tick % 2 === 0) this.snapshot(); }', 'while (this.acc >= TICK && this.game) {\n      this.acc -= TICK; this.tick();\n      // 60 Hz en faible population et sur hôte LAN ; 30 Hz au-delà de 8 joueurs pour préserver le débit.\n      const snapshotEvery = process.env.FOOT_LOW_LATENCY === \'1\' ? 1 : (this.players.size > 8 ? 2 : 1);\n      if (this.game && this.game.tick % snapshotEvery === 0) this.snapshot();\n    }'],
  ['  connect(ws) {\n    // tests seulement : simule un réseau lointain', '  connect(ws) {\n    // TCP_NODELAY évite d\'attendre l\'agrégation des petits paquets de contrôle.\n    try { ws._socket?.setNoDelay(true); ws._socket?.setKeepAlive(true, 15000); } catch {}\n    // tests seulement : simule un réseau lointain']
]);

require('node:child_process').execFileSync(process.execPath, [path.join(__dirname, 'patch-foot-room-browser.cjs'), targetDir], { stdio: 'inherit' });

console.log('Flocko Foot : optimisations réseau et gestion des salons activées.');
