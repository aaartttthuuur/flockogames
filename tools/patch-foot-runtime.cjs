'use strict';
const fs = require('node:fs');
const path = require('node:path');
const targetDir = path.resolve(process.argv[2] || '');
if (!fs.existsSync(path.join(targetDir, 'server', 'lobby.js'))) {
  throw new Error('Runtime Infection absent.');
}
// L'ancien Foot 2D (FlockoBall) a été remplacé par Ragdoll Foot (server/ragfoot.js, public/foot/rf.js) :
// ses correctifs ne s'appliquent que si une ancienne archive contient encore public/foot/foot.js.
const legacyFoot = fs.existsSync(path.join(targetDir, 'public', 'foot', 'foot.js'));
function patchRuntimeFile(relativePath, replacements, append = '') {
  const file = path.join(targetDir, relativePath);
  let source = fs.readFileSync(file, 'utf8');
  for (const [before, after] of replacements) {
    if (source.includes(after)) continue;
    if (!source.includes(before)) throw new Error('Patch Flocko Foot impossible dans ' + relativePath + ' : motif introuvable.');
    source = source.replace(before, after);
  }
  if (append && !source.includes(append.trim())) source = source.trimEnd() + '\n\n' + append.trim() + '\n';
  fs.writeFileSync(file, source);
}
if (legacyFoot) {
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
require('node:child_process').execFileSync(process.execPath, [path.join(__dirname, 'patch-foot-theme.cjs'), targetDir], { stdio: 'inherit' });
console.log('Flocko Foot : optimisations réseau et gestion des salons activées.');
}

// ---------- Flocko Infection / Spike UX controls ----------
const infectionUxScript = "(() => {\n  'use strict';\n  const $ = (id) => document.getElementById(id);\n  const number = (v, fallback) => Number.isFinite(Number(v)) ? Number(v) : fallback;\n\n  function enhance(select, mode) {\n    if (!select || !select.options?.length) return;\n    const options = [...select.options];\n    const signature = options.map(o => o.value + ':' + o.textContent).join('|') + ':' + mode;\n    if (select.dataset.uxSignature === signature) { select._uxSync?.(); return; }\n    const sibling = select.nextElementSibling;\n    if (sibling?.classList.contains('ux-control')) sibling.remove();\n    select.dataset.uxSignature = signature;\n    const currentIndex = Math.max(0, options.findIndex(o => o.value === select.value));\n    const host = document.createElement('div');\n    host.className = 'ux-control ' + (mode === 'segments' ? 'ux-segments' : 'ux-slider');\n    if (mode === 'segments') {\n      host.setAttribute('role', 'group');\n      host.setAttribute('aria-label', select.labels?.[0]?.textContent?.trim() || 'Choix');\n      for (const option of options) {\n        const button = document.createElement('button');\n        button.type = 'button'; button.className = 'ux-choice'; button.textContent = option.textContent.trim();\n        button.addEventListener('click', () => {\n          select.value = option.value;\n          select.dispatchEvent(new Event('input', { bubbles: true }));\n          select.dispatchEvent(new Event('change', { bubbles: true }));\n          select._uxSync?.();\n        });\n        host.append(button);\n      }\n    } else {\n      const header = document.createElement('div');\n      header.className = 'ux-slider-head';\n      const label = document.createElement('span');\n      label.textContent = 'Faire glisser pour choisir';\n      const output = document.createElement('output');\n      output.className = 'ux-slider-value';\n      header.append(label, output);\n      const range = document.createElement('input');\n      range.type = 'range'; range.className = 'ux-range';\n      range.min = '0'; range.max = String(options.length - 1); range.step = '1';\n      range.value = String(currentIndex);\n      range.setAttribute('aria-label', select.labels?.[0]?.textContent?.trim() || label.textContent);\n      const ticks = document.createElement('div');\n      ticks.className = 'ux-slider-ticks';\n      const tickPositions = [...new Set([0, Math.floor((options.length - 1) / 2), options.length - 1])];\n      tickPositions.forEach((index) => {\n        const tick = document.createElement('span');\n        tick.textContent = options[index].textContent.trim();\n        ticks.append(tick);\n      });\n      range.addEventListener('input', () => {\n        const option = options[number(range.value, 0)];\n        if (!option) return;\n        select.value = option.value;\n        output.textContent = option.textContent.trim();\n        const p = options.length > 1 ? number(range.value, 0) / (options.length - 1) * 100 : 0;\n        range.style.setProperty('--range-progress', p + '%');\n      });\n      range.addEventListener('change', () => {\n        select.dispatchEvent(new Event('input', { bubbles: true }));\n        select.dispatchEvent(new Event('change', { bubbles: true }));\n      });\n      host.append(header, range, ticks);\n    }\n    function sync() {\n      const index = Math.max(0, options.findIndex(o => o.value === select.value));\n      const disabled = select.disabled;\n      host.querySelectorAll('button').forEach((button, i) => {\n        const active = options[i]?.value === select.value;\n        button.disabled = disabled;\n        button.classList.toggle('is-active', active);\n        button.setAttribute('aria-pressed', String(active));\n      });\n      const range = host.querySelector('input[type=\"range\"]');\n      if (range) {\n        range.value = String(index);\n        range.disabled = disabled;\n        const p = options.length > 1 ? index / (options.length - 1) * 100 : 0;\n        range.style.setProperty('--range-progress', p + '%');\n        const output = host.querySelector('output');\n        if (output) output.textContent = options[index]?.textContent.trim() || '';\n      }\n    }\n    if (!select._uxListener) {\n      select.addEventListener('change', () => select._uxSync?.());\n      select._uxListener = true;\n    }\n    select._uxSync = sync;\n    select.setAttribute('aria-hidden', 'true');\n      select.tabIndex = -1;\n      select.classList.add('ux-native-control');\n    select.insertAdjacentElement('afterend', host);\n    sync();\n  }\n\n  function sync() {\n    enhance($('create-dur'), 'range');\n    enhance($('lobby-dur'), 'range');\n    enhance(document.querySelector('select[data-set=\"quality\"]'), 'segments');\n    enhance(document.querySelector('select[data-set=\"fpsLimit\"]'), 'range');\n  }\n\n  sync();\n  let queued = false;\n  const observer = new MutationObserver(() => {\n    if (queued) return;\n    queued = true;\n    requestAnimationFrame(() => { queued = false; sync(); });\n  });\n  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });\n  window.FlockoInfectionUX = { sync };\n})();";
fs.writeFileSync(path.join(targetDir, 'public/js/flocko-ux.js'), infectionUxScript);
patchRuntimeFile('public/index.html', [[
  '<script type="module" src="./js/main.js"></script>',
  '<script type="module" src="./js/main.js"></script>\n<script type="module" src="./js/flocko-ux.js"></script>'
]]);
patchRuntimeFile('public/js/ui.js', [[
  "$('lobby-dur').value = String(room.duration); $('lobby-dur').disabled = !this.isHost;",
  "$('lobby-dur').value = String(room.duration); $('lobby-dur').disabled = !this.isHost; window.FlockoInfectionUX?.sync();"
]]);
patchRuntimeFile('public/css/style.css', [], "/* FLOCKO INFECTION UX — RANGE & SEGMENTED SETTINGS */\n.ux-native-control{position:absolute!important;width:1px!important;height:1px!important;opacity:0!important;overflow:hidden!important;clip-path:inset(50%)!important;pointer-events:none!important}\n.ux-control{margin:2px 0 6px}\n.ux-slider{display:grid;gap:8px;padding:12px 14px;border:1px solid var(--fg-line-2,rgba(255,255,255,.13));border-radius:12px;background:var(--fg-bg-2,#0f0f14)}\n.ux-slider-head{display:flex;justify-content:space-between;align-items:center;gap:12px;color:var(--fg-text-3,#6e6e7a);font-size:11px;font-weight:500;letter-spacing:0;text-transform:none}\n.ux-slider-value{color:var(--fg-text,#f4f4f6);font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}\n.ux-range{width:100%;height:6px;margin:6px 0;border-radius:99px;appearance:none;-webkit-appearance:none;background:linear-gradient(90deg,var(--fg-accent,#8b7cff) var(--range-progress,0%),rgba(255,255,255,.1) var(--range-progress,0%));cursor:pointer;touch-action:pan-y}\n.ux-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:18px;height:18px;border:0;border-radius:50%;background:#fff;box-shadow:0 0 0 4px rgba(139,124,255,.28),0 2px 6px rgba(0,0,0,.5)}\n.ux-range::-moz-range-thumb{width:18px;height:18px;border:0;border-radius:50%;background:#fff;box-shadow:0 0 0 4px rgba(139,124,255,.28)}\n.ux-range:focus-visible{outline:2px solid var(--fg-accent,#8b7cff);outline-offset:5px}\n.ux-range:disabled{opacity:.5;cursor:not-allowed}\n.ux-slider-ticks{display:flex;justify-content:space-between;gap:8px;color:var(--fg-text-3,#6e6e7a);font-size:11px}\n.ux-segments{display:flex;flex-wrap:wrap;gap:4px;margin:2px 0 6px;padding:4px;border:1px solid var(--fg-line-2,rgba(255,255,255,.13));border-radius:12px;background:var(--fg-bg-2,#0f0f14)}\n.ux-choice{flex:1;min-width:80px;min-height:36px;padding:6px 10px;border:0;border-radius:8px;background:transparent;color:var(--fg-text-2,#a5a5b0);font:550 12.5px/1.2 var(--fg-font,inherit);cursor:pointer;transition:background .15s,color .15s}\n.ux-choice:hover{color:var(--fg-text,#f4f4f6);background:rgba(255,255,255,.05)}\n.ux-choice.is-active{background:var(--fg-surface-3,#23232c);color:var(--fg-text,#f4f4f6);box-shadow:inset 0 0 0 1px var(--fg-line-2,rgba(255,255,255,.13))}\n#screen-settings .cols .field:has(.ux-control){display:block}\n#screen-settings .cols .field:has(.ux-control) > .ux-control{margin-top:8px}\n#screen-create .row:has(.ux-slider),#screen-lobby .row:has(.ux-slider){align-items:stretch}\n#screen-create .row .field:has(.ux-slider),#screen-lobby .row .field:has(.ux-slider){min-width:min(320px,100%)}\n#screen-settings input[data-set]:focus-visible{outline-offset:4px}\n@media(max-width:700px){\n .ux-range{height:8px}\n .ux-range::-webkit-slider-thumb{width:22px;height:22px}\n .ux-segments{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}\n .ux-choice{min-width:0;padding:8px 6px}\n}");
console.log('Flocko Infection / Spike : curseurs de durée, qualité et FPS activés.');
