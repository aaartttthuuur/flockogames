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
console.log('Flocko Foot et Infection : HUD épuré activé.');
