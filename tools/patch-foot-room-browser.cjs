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
// ---------- Flocko visual refresh : Infection / Spike + Foot ----------
function appendCss(relativePath, marker, css) {
  const file = root(relativePath);
  let current = fs.readFileSync(file, 'utf8');
  if (current.includes(marker)) return;
  fs.writeFileSync(file, current.trimEnd() + '\n\n' + marker + '\n' + css.trim() + '\n');
}
const fpsUi = "\n:root{--bg:#0e1315;--panel:#151d20;--line:#2a373b;--txt:#e8efec;--muted:#91a09c;--red:#b97870;--red2:#d78c81;--green:#8ebca0;--amber:#a9c5b5}\nhtml,body{background:var(--bg);color:var(--txt);font-family:Inter,\"Segoe UI\",system-ui,sans-serif}\n#menus .screen{padding:18px;background:rgba(8,13,14,.86)}\nbody.backdrop #menus .screen:not(.dim){background:rgba(8,13,14,.82)}\nbody.backdrop .panel{background:#151d20}\n#menus .screen.dim{background:rgba(5,9,10,.72);backdrop-filter:blur(2px)}\n.panel{width:min(520px,100%);gap:10px;padding:18px;background:#151d20;border:1px solid #2a373b;border-radius:11px;box-shadow:none}\n.panel.wide{width:min(960px,100%)}.panel.lobby{width:min(1040px,100%)}\nh1{font-size:30px;line-height:1.04;letter-spacing:-.7px;color:#c5d5cc;text-shadow:none}\nh1 span{font-size:20px;letter-spacing:5px;color:#e8efec}\nh2{font-size:19px;letter-spacing:-.3px;font-weight:650}\n.tag,.hint,.muted,.lbl2{color:#91a09c}.hint{font-size:11px;line-height:1.5}\n.btn{padding:10px 13px;border:1px solid #344247;border-radius:7px;background:#202a2d;color:#e2ebe6;font-size:12px;letter-spacing:.35px;font-weight:650;box-shadow:none}\n.btn:hover{background:#283538;border-color:#53675d}\n.btn.primary{background:#a9c5b5;border-color:#a9c5b5;color:#14201b;box-shadow:none}\n.btn.primary:hover{background:#bed3c7}.btn.big{padding:12px 15px;font-size:14px;letter-spacing:.5px}\n.btn.spike{background:#1e3034;border-color:#3e6268;color:#c7dddf;box-shadow:none}\n.btn.spike:hover{background:#253a3e}.btn.ghost{color:#aab8b1;background:transparent}\n.field{font-size:10px;letter-spacing:.7px;color:#91a09c}\ninput[type=text],input:not([type]),select{background:#101719;border:1px solid #344146;color:#e8efec;padding:10px 11px;border-radius:6px;font-size:13px}\ninput:focus,select:focus{border-color:#819f8e;outline:none}\ninput[type=range],.check input{accent-color:#a9c5b5}\n.actions{margin-top:5px;gap:8px}.lbl2{font-size:10px;letter-spacing:1px}\n.maps{gap:7px}.map{border:1px solid #344146;border-radius:7px;background:#1a2528!important;box-shadow:none;min-height:78px}\n.map.sel,.map.leading,.map.myvote{border-color:#9bb6a5;box-shadow:inset 0 0 0 1px #9bb6a544}\n.map canvas{background:#121a1c}\n.item{background:transparent;border:0;border-bottom:1px solid #2a373b;border-radius:0;padding:8px 3px}\n.item .btn{padding:7px 10px}.badge{background:#273234;color:#aab8b1;border-radius:5px}\n.badge.host{background:#27352e;color:#b8d2c2}.badge.off,.badge.z{background:#332523;color:#d4a19a}.badge.s{background:#22352c;color:#b5d3c0}\n.empty{border:1px dashed #344146;border-radius:6px}\n.lobby-head{padding-bottom:10px;border-bottom:1px solid #2a373b}\n.codebox b{font-size:30px;letter-spacing:4px;color:#c3d6c9}\n.lobby-grid{grid-template-columns:1.3fr .9fr;gap:16px}\n.lobby-maps-col,.lobby-side{gap:8px}.lobby-side{padding-left:14px;border-left:1px solid #2a373b}\n.chat{height:120px;background:#101719;border:1px solid #2a373b;border-radius:6px}.chat b{color:#bdd3c5}\n#chat-in{width:100%;margin-top:6px}.players .ready{color:#a9c5b5}.players .wait{color:#899792}\n#btn-ready.on{background:#2b4938;border-color:#54745e;box-shadow:none}\n#countdown{background:rgba(8,12,13,.82)}#countdown b{color:#d5dfd9;text-shadow:none}\n#hud-top{top:12px;gap:6px}.pill{min-width:94px;padding:6px 11px;border:1px solid #ffffff20;border-radius:6px;background:rgba(13,19,20,.78);backdrop-filter:blur(6px)}\n.pill b{font-size:21px}.pill .lbl{font-size:9px;letter-spacing:1px}\n#feed{top:12px;right:12px;gap:3px}#feed div{background:rgba(13,19,20,.78);border-left-width:2px;border-radius:4px;padding:5px 8px;font-size:11px}\n#hud-state,#hud-weapon{padding:8px 10px;border-radius:6px;background:rgba(13,19,20,.4)}\n#scoreboard{background:rgba(13,19,20,.94);border:1px solid #35443f;border-radius:9px;box-shadow:none}\n#game-chat-log div{background:rgba(13,19,20,.72);border-radius:4px}\n#net-overlay{background:rgba(8,12,13,.9)}.spinner{border-color:#344146;border-top-color:#a9c5b5}\n#toasts div{background:#1a2426;border:1px solid #53675c;border-radius:6px;box-shadow:none}\n#sp-top{top:12px}.sp-team{background:rgba(13,19,20,.8);padding:0 12px}\n.sp-team.me{border-left-width:2px}.sp-team.them{border-right-width:2px}\n#sp-mid{background:rgba(13,19,20,.86);min-width:112px;padding:4px 12px}#sp-mid b{font-size:22px}\n#sp-map,#sp-kills div{background:rgba(13,19,20,.76);border:1px solid #ffffff18;border-radius:5px}\n#sp-vitals{background:rgba(13,19,20,.55);border-radius:6px}\n@media(max-width:860px){.lobby-grid{grid-template-columns:1fr}.lobby-side{padding:12px 0 0;border-left:0;border-top:1px solid #2a373b}.panel{padding:14px}}\n@media(max-width:600px){\n #menus .screen{padding:8px}.panel,.panel.wide,.panel.lobby{width:100%;max-height:96vh;padding:13px;border-radius:8px}\n .maps.vote{grid-template-columns:repeat(2,minmax(0,1fr))}.pill{min-width:0;padding:5px 8px}\n .pill b{font-size:17px}.lobby-head{gap:8px}.codebox b{font-size:24px}\n}";
const footUi = "\nhtml,body{background:#101719;color:#e7eeea;font-family:Inter,\"Segoe UI\",system-ui,sans-serif}\n.panel{width:min(960px,94vw);max-height:90vh;overflow:auto;padding:18px 20px;background:rgba(20,29,31,.96);border:1px solid #2d3b3e;border-radius:10px;box-shadow:none}\n#menu{width:min(960px,94vw);padding:18px 20px}\n#menu h1{font-size:25px;line-height:1.15;letter-spacing:.3px;font-weight:700;color:#dce7e1}\n#menu .sub{max-width:680px;margin:3px 0 8px;color:#91a09c;font-size:12px}\n#menu label{font-size:11px;color:#aab8b1}\n#menu #name{min-width:180px;max-width:360px;background:#111a1c;border-color:#334246}\n#menu .host-panel,#menu .join-panel{margin:8px 0;padding:0;border:0;border-radius:0;background:transparent}\n#menu .host-panel-title{justify-content:flex-start;gap:12px}\n#menu .host-panel-title b,#menu .join-panel>b{font-size:10px;letter-spacing:1px;color:#c3d1ca}\n#menu .host-panel-title span{font-size:11px;color:#84938d}\n#menu .host-fields{grid-template-columns:1.4fr .8fr 1fr 1fr;gap:8px;margin:8px 0}\n#menu .host-fields label{font-size:10px;letter-spacing:.35px}\n#menu .host-fields input,#menu .host-fields select{padding:8px 9px;font-size:12px}\n#menu .row{gap:7px;margin:8px 0}\n#menu .btn{padding:8px 11px;font-size:11px;letter-spacing:.2px}\n#menu .btn.primary{background:#a9c5b5;border-color:#a9c5b5;color:#14201b}\n#menu .btn.primary:hover{background:#bfd4c8}\n#menu input,#menu select{background:#111a1c;border-color:#334246;color:#e7eeea;border-radius:6px}\n#menu .join-panel .row{max-width:560px}\n#menu #code{width:80px;min-width:80px}\n#menu #joinPassword{width:auto;min-width:120px}\n#menu .directory-head{margin-top:10px;align-items:center}\n#menu .directory-head .lbl{margin:0;color:#aebbb4;font-size:10px;letter-spacing:1px}\n#menu .directory-filters input,#menu .directory-filters select{padding:7px 9px;font-size:11px}\n#menu #rooms{max-height:160px;overflow:auto;margin:6px 0}\n#rooms .server-room{padding:7px 8px;border-bottom:1px solid #2b393b;border-radius:0;background:transparent}\n#rooms .server-room:hover{background:#1a2527}\n.server-room-info b{font-size:12px;color:#e8efec}.server-room-info small{font-size:10px;color:#879792}\n#menu .help{margin:9px 0 0;padding:0;border:0;background:transparent;color:#899792;font-size:11px}\n#menu .help summary{padding:7px 0;border-top:1px solid #2a373b;color:#aab8b1;cursor:pointer;font-size:11px}\n#menu .help-body{max-height:150px;overflow:auto;padding:7px 0;color:#879792;font-size:11px;line-height:1.55}\n#menu > .link{margin-top:8px;font-size:11px}\n#room{width:min(920px,94vw);padding:17px 19px}\n#room .top{padding-bottom:10px;margin-bottom:12px;border-bottom:1px solid #2a373b}\n#rtitle{font-size:10px;letter-spacing:1px;color:#91a09c}\n#rcode{font-size:19px;letter-spacing:3px;color:#c3d6c9}\n.teams{gap:8px}.col{min-height:120px;padding:9px;background:transparent;border:1px solid #2a373b;border-radius:7px}\n.col h3{font-size:10px;letter-spacing:1px}.col.red{border-top:2px solid #b97870}.col.blue{border-top:2px solid #829fba}\n.col .list{min-height:70px}.pl{padding:4px 2px;font-size:12px}\n#cfg{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 12px;margin-top:12px;padding:12px 0;border-top:1px solid #2a373b;border-bottom:1px solid #2a373b;background:transparent;border-radius:0}\n#cfg label{font-size:10px;color:#aebbb4}#cfg select{padding:8px 9px;font-size:12px;background:#111a1c;border-color:#334246}\n#cfg .ck{font-size:11px}#cfg .ck input{accent-color:#a9c5b5}\n#room .row.end{gap:7px;margin-top:12px}#room .btn{padding:8px 11px;font-size:11px;letter-spacing:.2px}\n#room .btn.primary{background:#a9c5b5;border-color:#a9c5b5;color:#14201b}\n#hud{top:10px;left:50%;right:auto;transform:translateX(-50%);gap:8px;padding:6px 12px;border:1px solid #ffffff20;border-radius:7px;background:rgba(13,19,20,.78);font-size:20px;backdrop-filter:blur(6px)}\n#hud .sq{width:9px;height:9px;border-radius:2px}#hud em{font-size:12px;margin-left:4px;color:#b9c6c0}\n#banner{font-size:34px;letter-spacing:1px;text-shadow:0 2px 6px #000b}#banner small{font-size:14px}\n#trbar{top:auto;bottom:12px;max-width:94vw;flex-wrap:wrap;justify-content:center;gap:5px;padding:6px 8px;border:1px solid #ffffff20;border-radius:7px;background:rgba(13,19,20,.8);backdrop-filter:blur(6px)}\n#trbar .btn{padding:6px 8px;font-size:11px}#trscore{font-size:11px}\n#sobar{top:62px;padding:6px 10px;border:1px solid #ffffff20;border-radius:6px;background:rgba(13,19,20,.82);font-size:16px}#sobar i{font-size:9px}\n#chat{left:10px;bottom:10px;width:min(320px,60vw)}\n#log div{background:rgba(13,19,20,.68);border-radius:4px;font-size:11px}\n#say{padding:7px 9px;border:1px solid #ffffff20;border-radius:6px;background:rgba(13,19,20,.72);font-size:12px}\n#hint{right:12px;bottom:12px;color:#b3c0ba;font-size:10px}\n#abil{right:10px;bottom:40px;gap:5px;font-size:11px}#abil b,#abil i{padding:4px 7px;border:1px solid #ffffff20;border-radius:5px;background:rgba(13,19,20,.78)}\n#err{top:10px;padding:7px 12px;border-radius:6px;background:#573b36;font-size:12px}\n@media(max-width:820px){#menu .host-fields{grid-template-columns:repeat(2,minmax(0,1fr))}#cfg{grid-template-columns:repeat(2,minmax(0,1fr))}}\n@media(max-width:600px){\n .panel,#menu,#room{width:96vw;max-height:94vh;padding:12px}#menu h1{font-size:21px}\n #menu .host-fields{grid-template-columns:1fr 1fr}#menu .directory-filters{width:100%}\n #menu .directory-filters input{flex:1;min-width:0}\n #room .teams{grid-template-columns:1fr 1fr}#room .col:nth-child(2){grid-column:1/-1;grid-row:2}\n #cfg{grid-template-columns:1fr 1fr;gap:7px}#hud{gap:5px;padding:5px 8px;font-size:17px;top:7px}\n #hud em{font-size:10px}#trbar{width:96vw}#chat{width:min(240px,50vw)}\n}";

// Replier les longues consignes dans le menu Foot pour garder la liste des salons visible.
{
  const file = root('public/foot/index.html');
  let html = fs.readFileSync(file, 'utf8');
  const start = html.indexOf('<div class="help">');
  const end = html.indexOf('</div>', start);
  if (start >= 0 && end > start && !html.includes('<details class="help">')) {
    const inner = html.slice(start + '<div class="help">'.length, end).trim();
    html = html.slice(0, start) + '<details class="help"><summary>Commandes et règles</summary><div class="help-body">' + inner + '</div></details>' + html.slice(end + '</div>'.length);
    fs.writeFileSync(file, html);
  }
}
appendCss('public/css/style.css', '/* FLOCKO UI CLEAN REFRESH */', fpsUi);
appendCss('public/foot/foot.css', '/* FLOCKO UI CLEAN REFRESH */', footUi);
// ---------- Flocko visual redesign v2 : layout sans conteneurs ----------
const fpsUltra = "\n#menus .screen{padding:clamp(18px,4vw,56px);background:rgba(7,11,13,.94)!important}\n#menus .panel,#menus .panel.wide,#menus .panel.lobby{width:min(1120px,94vw);max-height:92vh;overflow:auto;padding:0!important;margin:0;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important}\n#screen-menu .panel.hero{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(270px,.72fr);column-gap:clamp(28px,6vw,92px);row-gap:12px;align-items:center}\n#screen-menu .panel.hero>h1{grid-column:1;grid-row:1;margin:0;font-size:clamp(38px,6vw,72px);line-height:.95;letter-spacing:-2px;color:#e8efec}\n#screen-menu .panel.hero>.tag{grid-column:1;grid-row:2;margin:0;font-size:14px;letter-spacing:0;text-transform:none;color:#91a09c}\n#screen-menu .panel.hero>.field{grid-column:1;grid-row:3;max-width:440px;margin-top:18px}\n#screen-menu .panel.hero>#btn-play{grid-column:2;grid-row:1}\n#screen-menu .panel.hero>#btn-play-spike{grid-column:2;grid-row:2}\n#screen-menu .panel.hero>#btn-create{grid-column:2;grid-row:3}\n#screen-menu .panel.hero>#btn-join{grid-column:2;grid-row:4}\n#screen-menu .panel.hero>#btn-settings{grid-column:2;grid-row:5}\n#screen-menu .panel.hero>a{grid-column:2;grid-row:6}\n#screen-menu .panel.hero>details{grid-column:1/-1;margin:12px 0 0;padding:10px 0;border-top:1px solid #293633;border-radius:0;background:transparent}\n#screen-menu .panel.hero>details summary{color:#91a09c;font-size:11px;cursor:pointer}\n#screen-menu .panel.hero>details[open]{color:#aebbb4}\n#screen-create .panel.wide,#screen-join .panel.wide,#screen-settings .panel.wide,#end .panel.wide{width:min(1120px,94vw)}\n#screen-create .panel.wide>h2,#screen-join .panel.wide>h2,#screen-settings .panel.wide>h2{font-size:clamp(28px,4vw,44px);color:#e8efec;margin:0 0 24px}\n.mode-card{background:transparent!important;border:0!important;border-bottom:1px solid #293633!important;border-radius:0!important;box-shadow:none!important;padding:14px 0!important}\n.mode-card.sel,.mode-card[data-mode=\"spike\"].sel{border-color:transparent!important;border-bottom:2px solid #a9c5b5!important;box-shadow:none!important;color:#e8efec}\n.map{border:0!important;border-bottom:1px solid #293633!important;border-radius:0!important;background:transparent!important;box-shadow:none!important}\n.map.sel,.map.leading,.map.myvote{border-color:transparent!important;border-bottom:2px solid #a9c5b5!important;box-shadow:none!important}\n#screen-lobby .panel.lobby{width:min(1220px,95vw)}\n.lobby-head{padding:0 0 18px;border-bottom:1px solid #293633}\n.lobby-head h2{font-size:clamp(26px,3vw,40px);color:#e8efec}\n.codebox{background:transparent!important;border:0!important;border-radius:0!important;padding:0!important}\n.codebox b{font-size:clamp(26px,4vw,42px);letter-spacing:5px;color:#c5d8cc}\n.lobby-grid{grid-template-columns:minmax(0,1.35fr) minmax(280px,.8fr);gap:clamp(24px,4vw,58px)}\n.lobby-side{padding-left:clamp(20px,3vw,40px);border-left:1px solid #293633}\n.lobby-maps-col,.lobby-side{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important}\n.lobby-side .chat{background:transparent!important;border:0!important;border-bottom:1px solid #293633!important;border-radius:0!important}\n.item,.players .item{border:0!important;border-bottom:1px solid #293633!important;border-radius:0!important;background:transparent!important;padding:10px 0}\n.badge,.codebox,.count{border-radius:0!important;box-shadow:none!important}\n.badge{background:transparent!important;color:#a9c5b5!important;border:1px solid #34463d}\n.actions{padding-top:12px;border-top:1px solid #293633}\n.btn,button{border-radius:3px!important;box-shadow:none!important}\n.btn{background:transparent;border:1px solid #405249;color:#dce7e1}\n.btn:hover{background:#19221e}\n.btn.primary{background:#a9c5b5;border-color:#a9c5b5;color:#14201b}\n.btn.big{min-height:44px}\ninput,select{border:0!important;border-bottom:1px solid #405249!important;border-radius:0!important;background:#101817!important;box-shadow:none!important}\ninput:focus,select:focus{border-bottom-color:#a9c5b5!important;outline:0!important}\n#hud-top .pill,.pill{min-width:0;padding:4px 8px;border:0!important;border-radius:0!important;border-bottom:1px solid #ffffff45!important;background:rgba(8,12,13,.3)!important;box-shadow:none!important;backdrop-filter:none!important}\n#hud-state,#hud-weapon{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important}\n#scoreboard,#sp-board{background:rgba(8,12,13,.94)!important;border:0!important;border-radius:0!important;box-shadow:none!important}\n#feed div,#sp-kills div{background:rgba(8,12,13,.45)!important;border-radius:0!important;box-shadow:none!important}\n.sp-team,#sp-mid{background:rgba(8,12,13,.32)!important;border-radius:0!important;box-shadow:none!important}\n#sp-top{gap:10px}\n#sp-left,#sp-vitals{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding-left:0}\n#sp-shop{background:rgba(7,11,13,.94)!important;backdrop-filter:none!important}\n.shop-item,.shop-team div{background:transparent!important;border:0!important;border-bottom:1px solid #293633!important;border-radius:0!important;box-shadow:none!important}\n#game-chat-log div{background:rgba(7,11,13,.35)!important;border-radius:0!important}\n@media(max-width:760px){\n #screen-menu .panel.hero{grid-template-columns:1fr;row-gap:10px}\n #screen-menu .panel.hero>*{grid-column:1!important;grid-row:auto!important}\n #screen-menu .panel.hero>h1{font-size:42px}\n #screen-menu .panel.hero>details{grid-column:1!important}\n .lobby-grid{grid-template-columns:1fr}\n .lobby-side{padding:18px 0 0;border-left:0;border-top:1px solid #293633}\n #menus .screen{padding:12px}\n #menus .panel,#menus .panel.wide,#menus .panel.lobby{width:96vw;max-height:94vh}\n .maps.vote{grid-template-columns:repeat(2,minmax(0,1fr))}\n}\n";
const footUltra = "\nhtml,body{background:#101615!important;color:#e7eeea}\n.panel,#menu.panel,#room.panel,#pick.panel{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important}\n#menu.panel{width:min(1160px,96vw);max-height:94vh;overflow:auto;padding:0!important;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(320px,.95fr);column-gap:clamp(28px,5vw,76px);row-gap:7px;align-content:center}\n#menu>h1,#menu>.sub{grid-column:1/-1}\n#menu>h1{font-size:clamp(36px,5vw,62px)!important;letter-spacing:-2px!important;color:#e7eeea!important;font-weight:750!important}\n#menu>.sub{font-size:13px!important;color:#91a09c!important;margin:0 0 16px!important}\n#menu>label{grid-column:1;grid-row:3;display:flex;flex-direction:column;align-items:flex-start;gap:6px;color:#91a09c;font-size:10px;letter-spacing:.8px}\n#menu>label input{width:100%;max-width:420px}\n#menu>.host-panel{grid-column:1;grid-row:4;background:transparent!important;border:0!important;margin:8px 0!important}\n#menu>.join-panel{grid-column:1;grid-row:5;background:transparent!important;border:0!important;margin:8px 0!important}\n#menu>.directory-head{grid-column:2;grid-row:3;align-self:end;margin:0 0 8px!important;display:flex;flex-direction:column;align-items:stretch;gap:8px}\n#menu>#rooms{grid-column:2;grid-row:4 / span 2;max-height:310px;overflow:auto;padding:0;margin:0}\n#menu>.help{grid-column:1/-1;margin:22px 0 0!important;padding:12px 0!important;border-top:1px solid #2a3934!important;background:transparent!important;border-radius:0!important;color:#91a09c!important}\n#menu>.help summary{padding:4px 0;color:#a9c5b5}\n#menu> a.link{grid-column:1/-1;justify-self:start;margin-top:4px}\n#menu .host-panel-title{justify-content:flex-start;gap:12px;border-bottom:1px solid #2a3934;padding-bottom:8px}\n#menu .host-panel-title b,#menu .join-panel>b{font-size:10px;letter-spacing:1px;color:#c5d4cb}\n#menu .host-panel-title span{color:#82918b;font-size:11px}\n#menu .host-fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 18px;margin:12px 0}\n#menu .host-fields label{display:flex;flex-direction:column;align-items:stretch;gap:5px;font-size:10px;color:#91a09c}\n#menu .host-fields input,#menu .host-fields select{width:100%;min-width:0}\n#menu .row{margin:8px 0;gap:8px}\n#menu .directory-head .lbl{margin:0;color:#c5d4cb;font-size:11px}\n#menu .directory-filters{display:flex;gap:8px}\n#menu .directory-filters input{flex:1;min-width:0}\n#rooms .server-room{display:flex;gap:12px;align-items:center;padding:11px 0!important;border:0!important;border-bottom:1px solid #2a3934!important;border-radius:0!important;background:transparent!important}\n#rooms .server-room:hover{background:transparent!important}\n.server-room-info b{font-size:13px;color:#e7eeea}\n.server-room-info small{font-size:10px;color:#879790}\n#menu .help-body{max-height:130px;overflow:auto;padding-top:8px;font-size:11px;line-height:1.55}\n#menu input,#menu select,#room input,#room select{background:transparent!important;border:0!important;border-bottom:1px solid #42544b!important;border-radius:0!important;box-shadow:none!important;color:#e7eeea!important;padding:9px 2px}\n#menu input:focus,#menu select:focus,#room input:focus,#room select:focus{border-bottom-color:#a9c5b5!important;outline:0!important}\n#menu .btn,#room .btn,.btn{border-radius:3px!important;box-shadow:none!important;background:transparent;border:1px solid #405249;color:#dce7e1}\n#menu .btn.primary,#room .btn.primary,.btn.primary{background:#a9c5b5!important;border-color:#a9c5b5!important;color:#14201b!important}\n#menu .btn:hover,#room .btn:hover{background:#1b2621}\n#room.panel{width:min(1080px,96vw);max-height:94vh;overflow:auto;padding:0!important}\n#room .top{padding:0 0 14px;margin:0 0 18px;border-bottom:1px solid #2a3934}\n#rtitle{font-size:10px;letter-spacing:1px;color:#91a09c}\n#rcode{font-size:26px;letter-spacing:4px;color:#c5d8cc}\n#room .teams{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px}\n#room .col{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding:0!important;min-height:120px}\n#room .col.red{border-top:0!important;border-left:2px solid #b97870!important;padding-left:12px!important}\n#room .col.blue{border-top:0!important;border-left:2px solid #829fba!important;padding-left:12px!important}\n#room .col h3{margin:0 0 12px;text-align:left;font-size:10px;letter-spacing:1.5px}\n#room .pl{border-radius:0!important;padding:7px 0!important;border-bottom:1px solid #25332e}\n#room .pl.me{background:transparent!important;color:#c5d8cc}\n#cfg{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 18px;padding:18px 0!important;margin:18px 0 0!important;border-top:1px solid #2a3934!important;border-bottom:1px solid #2a3934!important;background:transparent!important;border-radius:0!important}\n#cfg label{display:flex;flex-direction:column;align-items:flex-start;gap:6px;font-size:10px;color:#91a09c}\n#cfg label.ck{flex-direction:row;align-items:center}\n#cfg select{width:100%}\n#cfg .ck input{accent-color:#a9c5b5}\n#room .row.end{margin-top:16px;gap:8px}\n#rmsg{margin-right:auto;color:#91a09c}\n#hud,#sobar{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important}\n#hud{top:12px;gap:10px;padding:5px 10px!important;font-size:23px;text-shadow:0 2px 6px #000b}\n#hud .sq{width:9px;height:9px;border-radius:1px}\n#hud em{font-size:12px;margin-left:4px;color:#e7eeea}\n#hud u{font-size:9px;color:#a9c5b5}\n#sobar{top:58px;background:rgba(9,14,12,.28)!important;padding:4px 8px!important}\n#trbar{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important;padding:4px 0!important}\n#trbar .btn{border-color:transparent!important;background:rgba(9,14,12,.28)!important}\n#trbar .btn.on{color:#a9c5b5!important;background:transparent!important;border-bottom:1px solid #a9c5b5!important}\n#chat,#log div,#say{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important}\n#log div{padding:1px 0!important;text-shadow:0 1px 3px #000}\n#say{border-bottom:1px solid #dce7e155!important}\n#abil b,#abil i{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding:3px 4px!important;text-shadow:0 1px 3px #000}\n#pick.panel{width:min(460px,90vw);padding:24px!important}\n#banner{text-shadow:0 3px 12px #000}\n@media(max-width:820px){\n #menu.panel{grid-template-columns:1fr;align-content:start;row-gap:8px;max-height:92vh}\n #menu>h1,#menu>.sub,#menu>label,#menu>.host-panel,#menu>.join-panel,#menu>.directory-head,#menu>#rooms,#menu>.help,#menu>a.link{grid-column:1;grid-row:auto}\n #menu>#rooms{max-height:180px}\n #menu>.help{margin-top:8px!important}\n #cfg{grid-template-columns:repeat(2,minmax(0,1fr))}\n}\n@media(max-width:600px){\n #menu.panel,#room.panel{width:95vw;max-height:93vh}\n #menu>h1{font-size:34px!important}\n #menu .host-fields{grid-template-columns:1fr 1fr}\n #room .teams{grid-template-columns:1fr 1fr;gap:14px}\n #room .col:nth-child(2){grid-column:1/-1;grid-row:2}\n #hud{top:8px;gap:5px;font-size:18px}\n #trbar{width:96vw;max-width:96vw;flex-wrap:wrap}\n}\n";
appendCss('public/css/style.css', '/* FLOCKO UI FLAT REDESIGN V2 */', fpsUltra);
appendCss('public/foot/foot.css', '/* FLOCKO UI FLAT REDESIGN V2 */', footUltra);
console.log('Flocko UI v2 : panneaux supprimés, interfaces réorganisées.');
// ---------- Flocko colour direction v3 ----------
const fpsColor = "\n/* FLOCKO INFECTION / SPIKE — NEON TACTICAL COLOUR */\n:root{--bg:#090d1a;--panel:transparent;--line:#35405e;--txt:#f2f4ff;--muted:#a0a9ca;--green:#73f5b5;--red:#ff667d;--amber:#ffc66d;--violet:#a88bff}\nhtml,body{background:#080d18;color:#f2f4ff}\n#menus .screen{background:radial-gradient(ellipse at 15% 15%,#3451a344,transparent 42%),radial-gradient(ellipse at 90% 85%,#a12c6030,transparent 40%),rgba(7,11,23,.94)!important}\n#menus .panel,#menus .panel.wide,#menus .panel.lobby{color:#f2f4ff}\n#screen-menu .panel.hero>h1{background:linear-gradient(100deg,#fff,#a9b5ff 48%,#ff88ac);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:0 12px 40px #707dff22}\n#screen-menu .panel.hero>.tag{color:#a5b3d8}\n.tag,.hint,.muted,.lbl2{color:#98a9cf}\n.btn,button{background:linear-gradient(145deg,#1a2340,#111a31);border:1px solid #45547b;color:#e8edff;box-shadow:0 5px 18px #0004}\n.btn:hover{background:linear-gradient(145deg,#26365b,#172644);border-color:#7c8df5;box-shadow:0 0 0 2px #8b9cff1c,0 8px 24px #0005}\n.btn.primary{background:linear-gradient(110deg,#83f4c2,#62dbe8)!important;border-color:#83f4c2!important;color:#071b21!important;box-shadow:0 5px 22px #59efc52e!important}\n.btn.primary:hover{filter:brightness(1.12)}\n.btn.spike{background:linear-gradient(110deg,#4a347e,#7b3b76)!important;border-color:#b08cff!important;color:#fff!important;box-shadow:0 0 20px #a77cff22}\n.btn.spike:hover{background:linear-gradient(110deg,#65459c,#9a4e91)!important}\ninput[type=text],input:not([type]),select{background:#101a31;border-color:#3a4b70;color:#f3f5ff}\ninput:focus,select:focus{border-color:#7debd4;box-shadow:0 0 0 3px #7debd41c}\n.mode-card{color:#aab5d3;border-bottom-color:#344365!important;transition:color .18s,background .18s}\n.mode-card:hover{color:#fff;background:linear-gradient(90deg,#4b62a82a,transparent)!important}\n.mode-card.sel{color:#9df4d4!important;border-bottom-color:#73f5b5!important;background:linear-gradient(90deg,#47dfa922,transparent)!important}\n.mode-card[data-mode=\"spike\"].sel{color:#d4b8ff!important;border-bottom-color:#b08cff!important;background:linear-gradient(90deg,#a77cff24,transparent)!important}\n.map{background:linear-gradient(145deg,#182645,#111b33)!important;border-bottom-color:#41577b!important;color:#dce7ff}\n.map:hover{background:linear-gradient(145deg,#22375f,#182644)!important}\n.map.sel,.map.leading,.map.myvote{border-bottom-color:#7cf2c8!important;box-shadow:0 8px 24px #4fe0b51a!important}\n.lobby-head{border-color:#39496f}\n.lobby-head h2{color:#f1f3ff}\n.codebox b{background:linear-gradient(90deg,#80edff,#9d9cff);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:0 0 22px #70dcff33}\n.lobby-side{border-color:#354767}\n.lobby-side .chat{background:#101a2d!important;border-color:#3c5077!important}\n.item,.players .item{border-color:#334466!important;color:#e5eaff}\n.item:hover{background:#1b2b4a!important}\n.badge{background:#1e3150!important;border-color:#4b6c99!important;color:#9be9ff!important}\n.badge.host{background:#153b39!important;border-color:#3d9d83!important;color:#91f0ca!important}\n.badge.off,.badge.z{background:#492638!important;border-color:#974a65!important;color:#ff9daf!important}\n.actions{border-color:#344767}\n#hud-top .pill,.pill{background:linear-gradient(145deg,#15213bd9,#0d172bd9)!important;border:1px solid #6277a155!important;border-radius:8px!important;box-shadow:0 6px 20px #0005!important;backdrop-filter:blur(8px)!important}\n.pill b{color:#f5f7ff;text-shadow:0 0 16px #91a6ff55}\n#hud-state,#hud-weapon{color:#c6d6f5;text-shadow:0 2px 6px #000}\n#scoreboard,#sp-board{background:linear-gradient(145deg,#121d36f2,#0b1428f2)!important;border:1px solid #647ca766!important;border-radius:12px!important;box-shadow:0 20px 55px #0008!important}\n#scoreboard h2,#sp-board h2{color:#d7e5ff}\n#feed div{background:#151f39e8!important;border-left-color:#6ceac5!important;color:#eaf1ff;box-shadow:0 4px 16px #0004}\n#sp-top{gap:12px}\n.sp-team{background:linear-gradient(145deg,#102f35e8,#112431e8)!important;border:1px solid #51d9c355!important;border-radius:8px!important;box-shadow:0 6px 20px #0005!important}\n.sp-team.me{border-color:#5ce7c4!important;color:#a6f9db}\n.sp-team.them{background:linear-gradient(145deg,#3b1b31e8,#28182de8)!important;border-color:#f36c9a55!important}\n.sp-team.them{color:#ff9cba}\n#sp-mid{background:linear-gradient(145deg,#172748,#111b35)!important;border:1px solid #7e94ff66!important;border-radius:9px!important;box-shadow:0 0 25px #788aff22!important}\n#sp-mid b{color:#fff}\n#sp-map,#sp-kills div{background:#101a30!important;border:1px solid #40567c!important;border-radius:7px!important}\n#sp-vitals{background:linear-gradient(90deg,#112f2b,#162b38)!important;border:1px solid #53d6b055!important;border-radius:8px!important}\n#sp-shop{background:linear-gradient(145deg,#111b35f7,#0a142af7)!important;border:1px solid #536a9b!important;border-radius:13px!important;box-shadow:0 24px 70px #0009!important}\n.shop-item,.shop-team div{background:#172440!important;border:1px solid #3c537e!important;border-radius:8px!important;color:#eaf0ff}\n.shop-item:hover{border-color:#78e8d1!important;background:#1a3b45!important}\n#game-chat-log div{background:#0d1830cc!important;border-radius:5px!important;color:#dce8ff}\n#toasts div{background:linear-gradient(110deg,#163d3b,#192c45)!important;border:1px solid #65d8bb!important;color:#eafff8;box-shadow:0 8px 24px #0006!important}\n#countdown{background:radial-gradient(circle,#172c45dd,#080d19dd)!important}\n#countdown b{color:#9ef5d0;text-shadow:0 0 30px #77f0c255}\n.spinner{border-color:#344767;border-top-color:#79ebd0}\n@media(max-width:760px){#menus .screen{background:rgba(7,11,23,.97)!important}.lobby-side{border-color:#354767}}\n";
const footColor = "\n/* FLOCKO FOOT — VIBRANT STADIUM / TEAM COLOURS */\n:root{--grass:#102b22;--lime:#baff68;--mint:#53efba;--blue:#6abfff;--red:#ff778c}\nhtml,body{background:radial-gradient(ellipse at 50% 0%,#1d6b4533,transparent 48%),linear-gradient(145deg,#071b16,#0b211a 58%,#071812)!important;color:#eff8ed}\n#menu>h1{background:linear-gradient(90deg,#f3ffe5,#baff68 52%,#59e9be);-webkit-background-clip:text;background-clip:text;color:transparent!important;text-shadow:0 10px 32px #9dfc5b1c}\n#menu>.sub{color:#a0bba9!important}\n#menu .host-panel-title b,#menu .join-panel>b,#menu .directory-head .lbl{color:#d4f4d0!important}\n#menu .host-panel-title{border-color:#31583f}\n#menu .host-panel-title span{color:#80a990}\n#menu label{color:#a2bea9}\n#menu input,#menu select,#room input,#room select{background:#0d2219!important;border-bottom-color:#3d664d!important;color:#f0f8e9!important}\n#menu input:focus,#menu select:focus,#room input:focus,#room select:focus{border-bottom-color:#baff68!important;box-shadow:0 2px 0 #baff6833}\n#menu .btn,#room .btn,.btn{background:linear-gradient(145deg,#173b29,#102a20);border:1px solid #477451;color:#e8f7e5}\n#menu .btn:hover,#room .btn:hover{border-color:#baff68;background:linear-gradient(145deg,#225638,#153c2a);box-shadow:0 0 18px #baff6822}\n#menu .btn.primary,#room .btn.primary,.btn.primary{background:linear-gradient(110deg,#c8ff77,#55e8a7)!important;border-color:#baff68!important;color:#112318!important;box-shadow:0 7px 22px #8ff16a32!important}\n#menu .btn.primary:hover,#room .btn.primary:hover{filter:brightness(1.1)}\n#menu>.help{border-color:#31583f!important}\n#menu>.help summary{color:#baff68}\n#menu .directory-head .lbl{color:#d2edcf}\n#menu .directory-filters input,#menu .directory-filters select{border:1px solid #31583f!important;border-radius:5px!important;background:#0d2219!important}\n#rooms .server-room{border-color:#2d4d38!important}\n#rooms .server-room:hover{background:linear-gradient(90deg,#255b3b55,transparent)!important}\n.server-room-info b{color:#eff9ec}\n.server-room-info small{color:#91ae97}\n#room .top{border-color:#31583f}\n#rtitle{color:#9ab8a0}\n#rcode{background:linear-gradient(90deg,#c5ff76,#63e9b0);-webkit-background-clip:text;background-clip:text;color:transparent}\n#room .teams{gap:26px}\n#room .col.red{border-left:3px solid #ff778c!important;background:linear-gradient(90deg,#ff778c13,transparent)!important}\n#room .col.blue{border-left:3px solid #6abfff!important;background:linear-gradient(90deg,#6abfff13,transparent)!important}\n#room .col h3{color:#cce5d2}\n#room .col.red h3{color:#ff9ead}\n#room .col.blue h3{color:#88d0ff}\n#room .pl{border-color:#31503b;color:#e7f2e7}\n#room .pl.me{color:#caff80!important}\n#cfg{border-color:#31583f!important}\n#cfg label{color:#a6c2a9}\n#room .row.end{border:0}\n#rmsg{color:#a9c2ae}\n#hud{background:linear-gradient(100deg,#071a15e8,#102b20e8,#071a15e8)!important;border:1px solid #6aab704d!important;border-radius:8px!important;box-shadow:0 8px 30px #0006!important;color:#eaffdf}\n#hud .sq{background:#baff68!important;box-shadow:0 0 12px #baff68}\n#hud em{color:#9ff0bd}\n#hud u{color:#caff77}\n#sobar{background:#091e17c9!important;border:1px solid #73c37a55!important;border-radius:7px!important;color:#dbf8d7}\n#trbar{background:linear-gradient(90deg,#0b2119d9,#143a28dd,#0b2119d9)!important;border:1px solid #73c37a55!important;border-radius:9px!important;box-shadow:0 8px 26px #0005!important}\n#trbar .btn{background:transparent!important;color:#c6e5c7!important}\n#trbar .btn.on{color:#d5ff82!important;border-bottom-color:#baff68!important}\n#chat,#log div,#say{background:#07191191!important;border:0!important}\n#chat{border:1px solid #7db77a44!important;border-radius:8px!important;backdrop-filter:blur(4px)}\n#log div{color:#e1f3df}\n#say{border-bottom:1px solid #baff6888!important;color:#f2ffe9}\n#abil b,#abil i{background:#0a1e16d9!important;border:1px solid #81b57a77!important;border-radius:5px!important;color:#dcf7d8!important}\n#pick.panel{background:linear-gradient(145deg,#123b28,#0c281d)!important;border:1px solid #7fc577!important;border-radius:12px!important;box-shadow:0 20px 60px #0009!important}\n#banner{color:#eaffd8;text-shadow:0 0 22px #baff6877,0 3px 12px #000}\n#err{background:#682f3b!important;border:1px solid #ff889a!important;color:#ffe9ed}\n.net-badge{background:#0c2419!important;border-color:#6caf70!important;color:#caff83!important;box-shadow:0 5px 18px #0006}\n@media(max-width:820px){#room .col.red{border-left-width:2px!important}#room .col.blue{border-left-width:2px!important}}\n";
appendCss('public/css/style.css', '/* FLOCKO COLOUR DIRECTION V3 */', fpsColor);
appendCss('public/foot/foot.css', '/* FLOCKO COLOUR DIRECTION V3 */', footColor);
console.log('Flocko UI v3 : palettes néon tactiques et stade vibrant activées.');
// ---------- Flocko no-green palette + animated voxel backdrops v4 ----------
const fpsV4 = "\n/* FLOCKO V4 — VOXEL BACKDROP / ICE BLUE / VIOLET / CORAL */\n:root{--bg:#090b19;--panel:transparent;--line:#393554;--txt:#f2f1ff;--muted:#a3a6c8;--green:#75dfff;--red:#ff829f;--amber:#f1ca83;--violet:#b39aff}\nhtml,body{background:#090b19;color:#f2f1ff}\n#menus .screen{\n background-image:linear-gradient(180deg,rgba(8,10,25,.38),rgba(8,10,25,.82)),url('/assets/flocko-infection.svg')!important;\n background-size:cover!important;background-position:center!important;background-repeat:no-repeat!important;\n}\n#screen-menu .panel.hero>h1{background:linear-gradient(100deg,#fff,#88dfff 46%,#c2a5ff);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:0 12px 40px #707dff22}\n.tag,.hint,.muted,.lbl2{color:#a1a5c8}\n.btn,button{background:linear-gradient(145deg,#211e3d,#15152b);border:1px solid #504873;color:#eceaff;box-shadow:0 5px 18px #0005}\n.btn:hover{background:linear-gradient(145deg,#302952,#1c2040);border-color:#9f8bff;box-shadow:0 0 0 2px #a994ff1c,0 8px 24px #0006}\n.btn.primary{background:linear-gradient(110deg,#83e4ff,#b39aff)!important;border-color:#95dfff!important;color:#11152a!important;box-shadow:0 5px 22px #75caff35!important}\n.btn.spike{background:linear-gradient(110deg,#503d92,#8b477c)!important;border-color:#c0a1ff!important;color:#fff!important;box-shadow:0 0 20px #a77cff22}\ninput[type=text],input:not([type]),select{background:#11142b;border-color:#49436b;color:#f3f2ff}\ninput:focus,select:focus{border-color:#8fdbff;box-shadow:0 0 0 3px #8fdbff1c}\n.mode-card{color:#b0b2d1;border-bottom-color:#393554!important}\n.mode-card:hover{color:#fff;background:linear-gradient(90deg,#6e5bb52a,transparent)!important}\n.mode-card.sel{color:#9be9ff!important;border-bottom-color:#76dfff!important;background:linear-gradient(90deg,#5bc9ff20,transparent)!important}\n.mode-card[data-mode=\"spike\"].sel{color:#d5c1ff!important;border-bottom-color:#b39aff!important;background:linear-gradient(90deg,#a77cff24,transparent)!important}\n.map{background:linear-gradient(145deg,#1c2042,#14172f)!important;border-bottom-color:#4b4a75!important;color:#e5e7ff}\n.map:hover{background:linear-gradient(145deg,#2c3260,#1b2041)!important}\n.map.sel,.map.leading,.map.myvote{border-bottom-color:#8cddff!important;box-shadow:0 8px 24px #5bc4ff20!important}\n.lobby-head{border-color:#393554}.lobby-head h2{color:#f2f1ff}\n.codebox b{background:linear-gradient(90deg,#80e9ff,#ba9bff);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:0 0 22px #70dcff33}\n.lobby-side{border-color:#393554}\n.lobby-side .chat{background:#11142b!important;border-color:#49436b!important}\n.item,.players .item{border-color:#393554!important;color:#e8e8ff}\n.item:hover{background:#262347!important}\n.badge{background:#272546!important;border-color:#62558f!important;color:#a8e8ff!important}\n.badge.host{background:#292444!important;border-color:#8e76ca!important;color:#d4c2ff!important}\n.badge.off,.badge.z{background:#492638!important;border-color:#974a65!important;color:#ff9daf!important}\n.actions{border-color:#393554}\n#hud-top .pill,.pill{background:linear-gradient(145deg,#191a36e8,#10152de8)!important;border:1px solid #66609a66!important;border-radius:8px!important;box-shadow:0 6px 20px #0006!important;backdrop-filter:blur(8px)!important}\n.pill b{color:#f5f4ff;text-shadow:0 0 16px #91a6ff55}\n#hud-state,#hud-weapon{color:#d3d5f5;text-shadow:0 2px 6px #000}\n#scoreboard,#sp-board{background:linear-gradient(145deg,#15172ff5,#0d1124f5)!important;border:1px solid #625a9366!important;border-radius:12px!important;box-shadow:0 20px 55px #0009!important}\n#scoreboard h2,#sp-board h2{color:#e0e5ff}\n#feed div{background:#191a38ed!important;border-left-color:#75dfff!important;color:#f0f3ff;box-shadow:0 4px 16px #0005}\n.sp-team{background:linear-gradient(145deg,#102b48ed,#13213aed)!important;border:1px solid #63c8ff66!important;border-radius:8px!important;color:#a9e3ff}\n.sp-team.me{border-color:#6ad7ff!important;color:#b9efff}\n.sp-team.them{background:linear-gradient(145deg,#492038ed,#2e1b36ed)!important;border-color:#ff779f77!important;color:#ffb1c6}\n#sp-mid{background:linear-gradient(145deg,#28234b,#171a39)!important;border:1px solid #9985e877!important;border-radius:9px!important;box-shadow:0 0 25px #788aff22!important}\n#sp-mid b{color:#fff}\n#sp-map,#sp-kills div{background:#11162f!important;border:1px solid #4a4b77!important;border-radius:7px!important}\n#sp-vitals{background:linear-gradient(90deg,#172b4d,#292043)!important;border:1px solid #7789d055!important;border-radius:8px!important}\n#sp-shop{background:linear-gradient(145deg,#15172ff9,#0d1126f9)!important;border:1px solid #5b548c!important;border-radius:13px!important;box-shadow:0 24px 70px #0009!important}\n.shop-item,.shop-team div{background:#1b1d3b!important;border:1px solid #494875!important;border-radius:8px!important;color:#eef0ff}\n.shop-item:hover{border-color:#78dfff!important;background:#22294c!important}\n#game-chat-log div{background:#0d1530dd!important;border-radius:5px!important;color:#e5e9ff}\n#toasts div{background:linear-gradient(110deg,#203457,#32254e)!important;border:1px solid #80dfff!important;color:#eefaff;box-shadow:0 8px 24px #0006!important}\n#countdown{background:radial-gradient(circle,#1e2750e8,#090b1be8)!important}\n#countdown b{color:#9be9ff;text-shadow:0 0 30px #77dff255}\n.spinner{border-color:#393554;border-top-color:#8fdbff}\n";
const footV4 = "\n/* FLOCKO FOOT V4 — VOXEL BACKDROP / ICE BLUE / VIOLET / CORAL */\nhtml,body{background:#090b19;color:#f2f1ff}\n#menu.panel,#room.panel{position:relative;isolation:isolate}\n#menu.panel::before,#room.panel::before{\n content:\"\";position:fixed;inset:0;z-index:-1;pointer-events:none;\n background-image:linear-gradient(180deg,rgba(8,10,25,.38),rgba(8,10,25,.82)),url('/assets/flocko-foot.svg');\n background-size:cover;background-position:center;background-repeat:no-repeat;\n}\n#menu>h1{background:linear-gradient(90deg,#f5f2ff,#8ce5ff 50%,#c5a5ff);-webkit-background-clip:text;background-clip:text;color:transparent!important;text-shadow:0 10px 32px #9d8aff22}\n#menu>.sub{color:#a4a8c7!important}\n#menu .host-panel-title b,#menu .join-panel>b,#menu .directory-head .lbl{color:#e0ddff!important}\n#menu .host-panel-title{border-color:#3a385a}\n#menu .host-panel-title span{color:#9ca4c8}\n#menu label{color:#a8adcc}\n#menu input,#menu select,#room input,#room select{background:#11142b!important;border-bottom-color:#4d4a76!important;color:#f2f1ff!important}\n#menu input:focus,#menu select:focus,#room input:focus,#room select:focus{border-bottom-color:#84ddff!important;box-shadow:0 2px 0 #84ddff33}\n#menu .btn,#room .btn,.btn{background:linear-gradient(145deg,#242044,#151a34);border:1px solid #514b7d;color:#e8e8ff}\n#menu .btn:hover,#room .btn:hover{border-color:#a994ff;background:linear-gradient(145deg,#342b5c,#20264a);box-shadow:0 0 18px #a994ff22}\n#menu .btn.primary,#room .btn.primary,.btn.primary{background:linear-gradient(110deg,#87e5ff,#b49aff)!important;border-color:#92dfff!important;color:#13162c!important;box-shadow:0 7px 22px #8b8bff32!important}\n#menu>.help{border-color:#393554!important}\n#menu>.help summary{color:#9fe6ff}\n#menu .directory-head .lbl{color:#dedcff}\n#menu .directory-filters input,#menu .directory-filters select{border:1px solid #45436e!important;border-radius:5px!important;background:#11142b!important}\n#rooms .server-room{border-color:#393554!important}\n#rooms .server-room:hover{background:linear-gradient(90deg,#51418d44,transparent)!important}\n.server-room-info b{color:#f3f1ff}.server-room-info small{color:#a4a8c7}\n#room .top{border-color:#393554}\n#rtitle{color:#a0a4c5}\n#rcode{background:linear-gradient(90deg,#8feaff,#bd9cff);-webkit-background-clip:text;background-clip:text;color:transparent}\n#room .teams{gap:26px}\n#room .col.red{border-left:3px solid #ff829f!important;background:linear-gradient(90deg,#ff829f13,transparent)!important}\n#room .col.blue{border-left:3px solid #72caff!important;background:linear-gradient(90deg,#72caff13,transparent)!important}\n#room .col h3{color:#e0ddff}\n#room .col.red h3{color:#ff9eb2}\n#room .col.blue h3{color:#90dcff}\n#room .pl{border-color:#393554;color:#eceaff}\n#room .pl.me{color:#bca9ff!important}\n#cfg{border-color:#393554!important}\n#cfg label{color:#a7a5c6}\n#rmsg{color:#a9afd0}\n#hud{background:linear-gradient(100deg,#0c1027e8,#20204be8,#0c1027e8)!important;border:1px solid #8e7be555!important;border-radius:8px!important;box-shadow:0 8px 30px #0006!important;color:#f2f1ff}\n#hud .sq{background:#8adfff!important;box-shadow:0 0 12px #8adfff}\n#hud em{color:#8adfff}\n#hud u{color:#c3aaff}\n#sobar{background:#0c1128d9!important;border:1px solid #8e7be555!important;border-radius:7px!important;color:#e6e5ff}\n#trbar{background:linear-gradient(90deg,#0c1128e8,#252044e8,#0c1128e8)!important;border:1px solid #8e7be555!important;border-radius:9px!important;box-shadow:0 8px 26px #0005!important}\n#trbar .btn{background:transparent!important;color:#c5c6ea!important}\n#trbar .btn.on{color:#a8e6ff!important;border-bottom-color:#84ddff!important}\n#chat,#log div,#say{background:#0a10208c!important;border:0!important}\n#chat{border:1px solid #8e7be544!important;border-radius:8px!important;backdrop-filter:blur(4px)}\n#log div{color:#e1e9ff}\n#say{border-bottom:1px solid #8adfff88!important;color:#f2f1ff}\n#abil b,#abil i{background:#11132ad9!important;border:1px solid #8e7be577!important;border-radius:5px!important;color:#e8e5ff!important}\n#pick.panel{background:linear-gradient(145deg,#28204d,#10142c)!important;border:1px solid #9989dd!important;border-radius:12px!important;box-shadow:0 20px 60px #0009!important}\n#banner{color:#f0edff;text-shadow:0 0 22px #aa9bff77,0 3px 12px #000}\n#err{background:#682f48!important;border:1px solid #ff829f!important;color:#ffe9ed}\n.net-badge{background:#11142b!important;border-color:#8e7be5!important;color:#9be7ff!important;box-shadow:0 5px 18px #0006}\n@media(max-width:820px){#room .col.red{border-left-width:2px!important}#room .col.blue{border-left-width:2px!important}}\n";
appendCss('public/css/style.css', '/* FLOCKO VOXEL BACKDROP V4 */', fpsV4);
appendCss('public/foot/foot.css', '/* FLOCKO VOXEL BACKDROP V4 */', footV4);
console.log('Flocko UI v4 : fonds voxel animés et palettes sans vert.');
// ---------- FlockoBall name + full-window Gaussian-blurred background v5 ----------
patchFile('public/foot/index.html', [["<canvas id=\"cv\"></canvas>","<canvas id=\"cv\"></canvas>\n<div id=\"foot-backdrop\" aria-hidden=\"true\"></div>"],["<title>FOOT 2D — Infection Survival</title>","<title>FlockoBall — Football multijoueur</title>"],["<h1>⚽ FOOT 2D</h1>","<h1 class=\"flockoball-title\"><span>FLOCKO</span><em>BALL</em></h1>"],["<a class=\"link\" href=\"/infection/\">← Retour à Infection Survival</a>","<a class=\"link\" href=\"/\">← Retour à FlockoGames</a>"]]);
const footV5 = "\n/* FLOCKOBALL V5 — FULL-VIEWPORT BACKDROP SIZE + LIGHT GAUSSIAN BLUR */\nhtml,body{background:#090b19!important;overflow:hidden}\n#foot-backdrop{\n position:fixed;inset:-10px;z-index:4;pointer-events:none;\n opacity:0;\n background-image:\n  linear-gradient(180deg,rgba(8,10,25,.34),rgba(8,10,25,.64)),\n  url('/assets/flocko-foot.svg');\n background-position:center center;\n background-size:cover;\n background-repeat:no-repeat;\n filter:blur(2.5px);\n transform:scale(1.02);\n transition:opacity .24s ease;\n will-change:opacity,filter,transform;\n}\nbody:has(#menu:not(.hide)) #foot-backdrop,\nbody:has(#room:not(.hide)) #foot-backdrop{opacity:1}\n#menu.panel::before,#room.panel::before{content:none!important;display:none!important}\n#menu.panel,#room.panel{\n background:rgba(10,12,30,.62)!important;\n border-color:#8d7ce477!important;\n backdrop-filter:blur(8px);\n -webkit-backdrop-filter:blur(8px);\n}\n#menu .flockoball-title{\n display:flex;align-items:baseline;gap:12px;\n margin:0 0 8px;\n font-size:clamp(34px,5vw,58px)!important;\n font-weight:900;letter-spacing:-2px!important;\n text-shadow:0 6px 30px #0008!important;\n}\n#menu .flockoball-title span{font-size:inherit;letter-spacing:inherit;color:#f5f2ff}\n#menu .flockoball-title em{\n font-style:normal;color:transparent;\n background:linear-gradient(100deg,#8de7ff,#b69aff 55%,#ff91b5);\n -webkit-background-clip:text;background-clip:text;\n}\n#menu>.sub{max-width:780px}\n#menu>.help{background:rgba(13,16,39,.48)!important}\n#room.panel{background:rgba(10,12,30,.76)!important}\n@media(max-width:820px){\n #foot-backdrop{background-position:center center;filter:blur(2px);transform:scale(1.025)}\n #menu .flockoball-title{font-size:38px!important}\n}\n@media(max-width:520px){\n #menu .flockoball-title{font-size:32px!important;gap:8px}\n #foot-backdrop{background-position:56% center}\n}\n@media(prefers-reduced-motion:reduce){#foot-backdrop{transition:none}}\n";
appendCss('public/foot/foot.css', '/* FLOCKOBALL FULLSCREEN BACKDROP V5 */', footV5);
console.log('FlockoBall : nom, fond plein écran et flou gaussien activés.');
