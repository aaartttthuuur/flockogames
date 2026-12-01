'use strict';

const fs = require('node:fs');
const path = require('node:path');
const targetDir = path.resolve(process.argv[2] || '');
const root = (rel) => path.join(targetDir, rel);

function patchFile(relativePath, replacements) {
  const file = root(relativePath);
  let source = fs.readFileSync(file, 'utf8');
  for (const [before, after] of replacements) {
    if (source.includes(after)) continue;
    if (!source.includes(before)) {
      throw new Error('Haxball room patch: motif introuvable dans ' + relativePath + ': ' + before.slice(0, 100));
    }
    source = source.replace(before, after);
  }
  fs.writeFileSync(file, source);
}

function replaceBetween(relativePath, startMarker, endMarker, replacement) {
  const file = root(relativePath);
  let source = fs.readFileSync(file, 'utf8');
  if (source.includes(replacement)) return;
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end < 0) throw new Error('Haxball room patch: zone introuvable dans ' + relativePath);
  source = source.slice(0, start) + replacement + '\n' + source.slice(end);
  fs.writeFileSync(file, source);
}

const roomSettingsCase = [
  "      case 'roomSettings': {",
  "        if (!host || this.game) break;",
  "        if (typeof m.title === 'string') this.title = clean(m.title, 32) || 'Salon de ' + p.name;",
  "        if (Number.isFinite(m.maxPlayers)) this.maxPlayers = Math.max(this.players.size, Math.min(MAXP, Math.max(2, Math.round(m.maxPlayers))));",
  "        if (typeof m.password === 'string') this.password = clean(m.password, 24);",
  "        if (m.clearPassword === true) this.password = '';",
  "        this.sync(); break;",
  "      }",
  "      case 'chat': { const t = clean(m.m, 140);"
].join('\n');

const roomListCase = "case 'list': return send({ t: 'rooms', rooms: [...this.rooms.values()].filter(r => r.cfg.pub).map(r => ({ code: r.code, title: r.title || 'Salon de football', n: r.players.size, max: r.maxPlayers || MAXP, host: (r.players.get(r.host) || {}).name || '', playing: !!r.game, locked: !!r.password, stadium: r.cfg.stadium })) });";

const createCase = [
  "      case 'create': {",
  "        if (p.room) p.room.leave(p);",
  "        let code; do { code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join(''); } while (this.rooms.has(code));",
  "        const r = new Room(this, code, p);",
  "        r.title = clean(m.title, 32) || 'Salon de ' + p.name;",
  "        r.maxPlayers = Math.max(2, Math.min(MAXP, Math.round(Number(m.maxPlayers) || 12)));",
  "        r.password = clean(m.password, 24);",
  "        r.cfg.pub = m.pub !== false;",
  "        this.rooms.set(code, r);",
  "        if (m.training) { r.cfg.training = true; r.cfg.pub = false; r.cfg.fouls = false; }",
  "        r.join(p); if (m.training) r.on(p, { t: 'team', team: 1 }); return;",
  "      }"
].join('\n');

const joinCase = [
  "      case 'join': {",
  "        const r = this.rooms.get(clean(m.code, 4).toUpperCase());",
  "        if (!r) return send({ t: 'err', m: 'Salon introuvable' });",
  "        if (r.password && clean(m.password, 24) !== r.password) return send({ t: 'err', m: 'Mot de passe incorrect' });",
  "        if (r.players.size >= (r.maxPlayers || MAXP)) return send({ t: 'err', m: 'Salon complet' });",
  "        if (p.room) p.room.leave(p);",
  "        r.join(p); return;",
  "      }"
].join('\n');

patchFile('server/foot.js', [
  [
    "return { t: 'room', code: this.code, host: this.host, playing: !!this.game,",
    "return { t: 'room', code: this.code, title: this.title || 'Salon de football', maxPlayers: this.maxPlayers || MAXP, locked: !!this.password, host: this.host, playing: !!this.game,"
  ],
  [
    "      case 'chat': { const t = clean(m.m, 140);",
    roomSettingsCase
  ],
  [
    "case 'list': return send({ t: 'rooms', rooms: [...this.rooms.values()].filter(r => r.cfg.pub).map(r => ({ code: r.code, n: r.players.size, host: (r.players.get(r.host) || {}).name || '', playing: !!r.game })) });",
    roomListCase
  ],
  [
    [
      "      case 'create': {",
      "        if (p.room) p.room.leave(p);",
      "        let code; do { code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join(''); } while (this.rooms.has(code));",
      "        const r = new Room(this, code, p); this.rooms.set(code, r);",
      "        if (m.training) { r.cfg.training = true; r.cfg.pub = false; r.cfg.fouls = false; }",
      "        r.join(p); if (m.training) r.on(p, { t: 'team', team: 1 }); return;",
      "      }"
    ].join('\n'),
    createCase
  ],
  [
    [
      "      case 'join': {",
      "        const r = this.rooms.get(clean(m.code, 4).toUpperCase());",
      "        if (!r) return send({ t: 'err', m: 'Salon introuvable' });",
      "        if (r.players.size >= MAXP) return send({ t: 'err', m: 'Salon complet' });",
      "        if (p.room) p.room.leave(p);",
      "        r.join(p); return;",
      "      }"
    ].join('\n'),
    joinCase
  ]
]);

const menuMarkup = [
  '  <label>Ton pseudo <input id="name" maxlength="16" placeholder="Joueur"></label>',
  '  <div class="host-panel">',
  '    <div class="host-panel-title"><b>HÉBERGER UN SALON</b><span>Crée ton espace de jeu</span></div>',
  '    <div class="host-fields">',
  '      <label>Nom du salon <input id="serverName" maxlength="32" placeholder="Ex. Les amis du dimanche"></label>',
  '      <label>Joueurs maximum <select id="serverSlots"><option value="2">2 joueurs</option><option value="4">4 joueurs</option><option value="6">6 joueurs</option><option value="8">8 joueurs</option><option value="10">10 joueurs</option><option value="12" selected>12 joueurs</option><option value="14">14 joueurs</option><option value="16">16 joueurs</option></select></label>',
  '      <label>Visibilité <select id="serverVisibility"><option value="public" selected>Public — liste des salons</option><option value="private">Privé — code uniquement</option></select></label>',
  '      <label>Mot de passe <input id="serverPassword" type="password" maxlength="24" placeholder="Facultatif"></label>',
  '    </div>',
  '    <div class="row"><button id="create" class="btn primary">Créer le salon</button><button id="train" class="btn">🎯 Entraînement</button></div>',
  '  </div>',
  '  <div class="join-panel">',
  '    <b>REJOINDRE UN SALON</b>',
  '    <div class="row"><input id="code" maxlength="4" placeholder="CODE"><input id="joinPassword" type="password" maxlength="24" placeholder="Mot de passe (si nécessaire)"><button id="join" class="btn">Rejoindre</button></div>',
  '  </div>',
  '  <div class="directory-head">',
  '    <div class="lbl">Liste des salons publics <button id="refresh" class="link">Actualiser</button></div>',
  '    <div class="directory-filters"><input id="roomSearch" maxlength="40" placeholder="Rechercher un salon ou un hôte…"><select id="roomFilter"><option value="all">Tous les salons</option><option value="waiting">En attente</option><option value="playing">Matchs en cours</option></select></div>',
  '  </div>',
  '  <div id="rooms" class="list"></div>'
].join('\n');

const roomAdminMarkup = [
  '  <div id="server-admin" class="server-admin">',
  '    <div class="server-admin-head"><b>GESTION DU SALON</b><span id="serverOwner"></span></div>',
  '    <div class="server-admin-grid">',
  '      <label>Nom du salon <input id="roomTitle" maxlength="32" placeholder="Mon salon"></label>',
  '      <label>Joueurs maximum <select id="roomSlots"><option>2</option><option>4</option><option>6</option><option>8</option><option>10</option><option>12</option><option>14</option><option>16</option></select></label>',
  '      <label>Changer le mot de passe <input id="roomPassword" type="password" maxlength="24" placeholder="Vide = inchangé"></label>',
  '      <label class="ck"><input id="clearRoomPassword" type="checkbox"> Retirer le mot de passe</label>',
  '    </div>',
  '    <div class="server-admin-actions"><small>Seul l’hôte peut modifier les paramètres. Le mot de passe n’est jamais affiché aux autres joueurs.</small><button id="saveRoomSettings" class="btn">Enregistrer</button></div>',
  '  </div>',
  '  <div id="cfg">'
].join('\n');

patchFile('public/foot/index.html', [
  [
    [
      '  <label>Ton pseudo <input id="name" maxlength="16" placeholder="Joueur"></label>',
      '  <div class="row"><button id="create" class="btn primary">Créer un salon</button><button id="train" class="btn">🎯 Entraînement</button>',
      '    <input id="code" maxlength="4" placeholder="CODE"><button id="join" class="btn">Rejoindre</button></div>',
      '  <div class="lbl">Salons ouverts <button id="refresh" class="link">Actualiser</button></div>',
      '  <div id="rooms" class="list"></div>'
    ].join('\n'),
    menuMarkup
  ],
  [
    '  <div id="cfg">',
    roomAdminMarkup
  ]
]);

const clientDirectory = [
  'function renderRooms(list) {',
  "  const term = ($('roomSearch').value || '').trim().toLocaleLowerCase('fr');",
  "  const mode = $('roomFilter').value || 'all';",
  '  const visible = (list || []).filter(r => {',
  "    const matchesText = !term || [r.title, r.host, r.code].some(v => String(v || '').toLocaleLowerCase('fr').includes(term));",
  "    const matchesMode = mode === 'all' || (mode === 'playing' ? r.playing : !r.playing);",
  '    return matchesText && matchesMode;',
  "  }).sort((a,b) => Number(a.playing) - Number(b.playing) || (b.n / Math.max(1,b.max)) - (a.n / Math.max(1,a.max)));",
  "  $('rooms').innerHTML = visible.length ? '' : '<div class=\"it\"><span style=\"color:#7f919b\">Aucun salon ne correspond à ta recherche.</span></div>';",
  '  for (const r of visible) {',
  "    const d = document.createElement('div'); d.className = 'it server-room';",
  "    const info = document.createElement('div'); info.className = 'server-room-info';",
  "    const title = document.createElement('b'); title.textContent = (r.locked ? '🔒 ' : '') + (r.title || 'Salon de ' + r.host);",
  "    const meta = document.createElement('small'); meta.textContent = r.code + ' · hôte : ' + r.host + ' · ' + r.n + '/' + (r.max || 16) + ' joueurs · ' + (r.playing ? 'Match en cours' : 'En attente') + (r.stadium ? ' · stade ' + r.stadium : '');",
  '    info.append(title, meta);',
  "    const b = document.createElement('button'); b.className = 'btn'; b.textContent = r.n >= (r.max || 16) ? 'Complet' : 'Rejoindre'; b.disabled = r.n >= (r.max || 16);",
  '    b.onclick = () => {',
  "      let password = '';",
  "      if (r.locked) { const answer = prompt('Mot de passe du salon « ' + (r.title || r.code) + ' » :'); if (answer === null || !answer) return; password = answer; }",
  "      $('name').onchange(); send({ t: 'join', code: r.code, password });",
  '    };',
  "    d.append(info, b); $('rooms').append(d);",
  '  }',
  '}'
].join('\n');

const clientRoomAdmin = [
  "  $('rcode').textContent = room.code;",
  "  const admin = $('server-admin'), adminEnabled = host && !room.playing;",
  "  admin.classList.toggle('locked', !adminEnabled);",
  "  $('serverOwner').textContent = host ? 'Tu es l’hôte' : 'Géré par ' + (room.players.find(q => q.id === room.host)?.name || 'l’hôte');",
  "  if (document.activeElement !== $('roomTitle')) $('roomTitle').value = room.title || '';",
  "  if (document.activeElement !== $('roomSlots')) $('roomSlots').value = room.maxPlayers || 12;",
  "  $('roomTitle').disabled = $('roomSlots').disabled = $('roomPassword').disabled = $('clearRoomPassword').disabled = !adminEnabled;",
  "  $('saveRoomSettings').disabled = !adminEnabled;",
  "  $('roomPassword').placeholder = room.locked ? 'Mot de passe défini — vide = inchangé' : 'Aucun mot de passe';"
].join('\n');

const clientSettingsSave = [
  "$('saveRoomSettings').onclick = () => {",
  "  const payload = { t: 'roomSettings', title: $('roomTitle').value, maxPlayers: +$('roomSlots').value, clearPassword: $('clearRoomPassword').checked };",
  "  const password = $('roomPassword').value;",
  "  if (password) payload.password = password;",
  "  send(payload); $('roomPassword').value = ''; $('clearRoomPassword').checked = false;",
  "  err('Paramètres du salon enregistrés.');",
  "};",
  "$('roomSearch').oninput = () => renderRooms(roomsCache);",
  "$('roomFilter').onchange = () => renderRooms(roomsCache);"
].join('\n');

patchFile('public/foot/foot.js', [
  [
    'let ws, myId = 0, room = null, game = null, stadiums = [], rtt = 0;',
    "let ws, myId = 0, room = null, game = null, stadiums = [], rtt = 0;\nlet roomsCache = [];\nlet pendingPasswordCode = '';\nlet passwordRetryUsed = false;"
  ],
  [
    "    case 'rooms': renderRooms(m.rooms); break;",
    "    case 'rooms': { roomsCache = m.rooms || []; renderRooms(roomsCache); break; }"
  ],
  [
    "    case 'room': { const first = !room;",
    "    case 'room': { pendingPasswordCode = ''; passwordRetryUsed = false; const first = !room;"
  ],
  [
    "    case 'err': err(m.m); break;",
    "    case 'err': { if (m.m === 'Mot de passe incorrect' && pendingPasswordCode && !passwordRetryUsed) { passwordRetryUsed = true; const code = pendingPasswordCode; const password = prompt('Ce salon est protégé. Saisis son mot de passe :'); if (password !== null) send({ t: 'join', code, password }); else pendingPasswordCode = ''; break; } pendingPasswordCode = ''; err(m.m); break; }"
  ],
  [
    "setInterval(() => { if (!room) send({ t: 'list' }); }, 4000);",
    "setInterval(() => { if (!room) send({ t: 'list' }); }, 2500);"
  ],
  [
    "const code = new URLSearchParams(location.search).get('salon'); if (code) send({ t: 'join', code });",
    "const code = new URLSearchParams(location.search).get('salon'); if (code) { pendingPasswordCode = code; passwordRetryUsed = false; send({ t: 'join', code }); }"
  ],
  [
    "$('create').onclick = () => { $('name').onchange(); send({ t: 'create' }); };",
    "$('create').onclick = () => { $('name').onchange(); send({ t: 'create', title: $('serverName').value, maxPlayers: +$('serverSlots').value, pub: $('serverVisibility').value === 'public', password: $('serverPassword').value }); $('serverPassword').value = ''; };"
  ],
  [
    "$('join').onclick = () => { $('name').onchange(); send({ t: 'join', code: $('code').value }); };",
    "$('join').onclick = () => { $('name').onchange(); const code = $('code').value.trim().toUpperCase(); pendingPasswordCode = code; passwordRetryUsed = false; send({ t: 'join', code, password: $('joinPassword').value }); $('joinPassword').value = ''; };"
  ],
  [
    "$('refresh').onclick = () => send({ t: 'list' });",
    "$('refresh').onclick = () => send({ t: 'list' });\n" + clientSettingsSave
  ],
  [
    "  $('rcode').textContent = room.code;",
    clientRoomAdmin
  ],
  [
    "$('rtitle').textContent = c.training ? 'ENTRAÎNEMENT' : 'SALON';",
    "$('rtitle').textContent = c.training ? 'ENTRAÎNEMENT' : (room.title || 'SALON');"
  ]
]);
replaceBetween('public/foot/foot.js', 'function renderRooms(list) {', '\nfunction show() {', clientDirectory);

const styles = [
  '.host-panel, .join-panel { margin: 12px 0; padding: 13px 15px; border: 1px solid #344650; border-radius: 11px; background: #172126; }',
  '.host-panel-title, .directory-head, .server-admin-head { display:flex; align-items:center; justify-content:space-between; gap:12px; }',
  '.host-panel-title b, .join-panel > b, .server-admin-head b { color:#bcd3de; font-size:12px; letter-spacing:1.2px; }',
  '.host-panel-title span, .server-admin-head span { color:#84a0ad; font-size:12px; }',
  '.host-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:9px 14px; margin-top:10px; }',
  '.host-fields label, .server-admin-grid label { display:flex; flex-direction:column; align-items:stretch; gap:5px; font-size:12px; }',
  '.host-fields input, .host-fields select, .server-admin input, .server-admin select { width:100%; min-width:0; }',
  '.host-panel .row { margin-bottom:0; } .join-panel .row { margin:8px 0 0; }',
  '#code { width:84px; flex:0 0 84px; } #joinPassword { width:170px; flex:1; }',
  '.directory-head { align-items:end; flex-wrap:wrap; margin-top:14px; } .directory-filters { display:flex; gap:7px; flex-wrap:wrap; }',
  '.directory-filters input { width:min(250px,52vw); } .directory-filters select { max-width:160px; }',
  '#rooms .server-room { gap:12px; padding:9px 11px; } .server-room-info { display:flex; min-width:0; flex-direction:column; gap:2px; }',
  '.server-room-info b { font-size:14px; color:#edf3f6; } .server-room-info small { font-size:11.5px; color:#8fa3ad; }',
  '.server-admin { margin-top:12px; padding:12px; border:1px solid #344650; border-radius:10px; background:#141e23; }',
  '.server-admin-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:9px 14px; margin:9px 0; }',
  '.server-admin-grid .ck { flex-direction:row; align-items:center; } .server-admin-actions { display:flex; justify-content:space-between; align-items:center; gap:12px; }',
  '.server-admin-actions small { max-width:70%; } .server-admin.locked { opacity:.62; }',
  '#server-admin input:disabled, #server-admin select:disabled { opacity:.65; }',
  '@media(max-width:600px){ .host-fields,.server-admin-grid{grid-template-columns:1fr;} .server-admin-actions{align-items:flex-start;flex-direction:column;} .server-admin-actions small{max-width:none;} .directory-filters{width:100%;} .directory-filters input{flex:1;width:auto;} #rooms .server-room{align-items:flex-start;} }'
].join('\n');
patchFile('public/foot/foot.css', [
  [
    '/* RTT réellement mesuré ; l’étiquette LAN dépend de l’adresse utilisée par le navigateur. */',
    '/* RTT réellement mesuré ; l’étiquette LAN dépend de l’adresse utilisée par le navigateur. */\n' + styles
  ]
]);

console.log('Flocko Foot : gestion de salons façon Haxball activée.');
