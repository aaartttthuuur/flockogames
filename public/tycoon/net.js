/* Client du classement global (API /api/tycoon/*). */
const KEY = 'flocko-tycoon-token';
export function getToken() {
  try {
    const t = localStorage.getItem(KEY);
    if (t && /^[a-f0-9]{32}$/.test(t)) return t;
  } catch { /* stockage indisponible */ }
  const a = new Uint8Array(16); crypto.getRandomValues(a);
  const t = [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
  try { localStorage.setItem(KEY, t); } catch { /* ignore */ }
  return t;
}
const token = getToken();
async function call(path, opts = {}) {
  const r = await fetch('/api/tycoon' + path, { ...opts, headers: { 'x-player-token': token, ...(opts.body ? { 'content-type': 'application/json' } : {}) } });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
export const fetchBoard = (limit = 50) => call('/leaderboard?limit=' + limit);
export const submitScore = (S, unitsCount) => call('/score', { method: 'POST', body: JSON.stringify({ token, name: S.name, earned: Math.floor(S.lifetime), rebirths: S.rebirths, units: unitsCount }) });

/* ---------- salon multijoueur (Socket.IO, espace /tycoon) : jusqu'à 12 joueurs, chacun sa base ---------- */
export function createLobby(h) {
  // h : { onJoined, onJoin, onLeft, onPos, onPlot, onEmote, onError, onState }
  if (typeof window.io !== 'function') { setTimeout(() => h.onError?.('Connexion en ligne indisponible (socket.io non chargé).'), 0); return { join() {}, pos() {}, plot() {}, emote() {}, tradeRequest() {}, tradeRespond() {}, tradeOffer() {}, tradeConfirm() {}, tradeCancel() {}, miniJoin() {}, miniLeave() {}, miniAction() {}, leave() {}, get connected() { return false; } }; }
  const s = window.io('/tycoon', { transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 });
  let last = null, joined = false;
  s.on('joined', (d) => { joined = true; if (last) { last.code = d.code; last._re = false; } h.onJoined?.(d); });
  s.on('pj', (p) => h.onJoin?.(p));
  s.on('left', (d) => h.onLeft?.(d.id));
  s.on('p', (a) => h.onPos?.(a));
  s.on('pl', (p) => h.onPlot?.(p));
  s.on('em', (d) => h.onEmote?.(d.id, d.e));
  s.on('tradeRequest', (d) => h.onTradeRequest?.(d));
  s.on('tradeRequestSent', (d) => h.onTradeRequestSent?.(d));
  s.on('tradeRequestEnded', (d) => h.onTradeRequestEnded?.(d));
  s.on('tradeStarted', (d) => h.onTradeStarted?.(d));
  s.on('tradeUpdated', (d) => h.onTradeUpdated?.(d));
  s.on('tradeCompleted', (d) => h.onTradeCompleted?.(d));
  s.on('tradeCancelled', (d) => h.onTradeCancelled?.(d));
  s.on('tradeDeclined', (d) => h.onTradeDeclined?.(d));
  s.on('tradeError', (m) => h.onTradeError?.(String(m)));
  s.on('miniGameSchedule', (d) => h.onMiniGameSchedule?.(d));
  s.on('miniGameStarted', (d) => h.onMiniGameStart?.(d));
  s.on('miniGameUpdate', (d) => h.onMiniGameUpdate?.(d));
  s.on('miniGameActionResult', (d) => h.onMiniGameActionResult?.(d));
  s.on('miniGamePhase', (d) => h.onMiniGamePhase?.(d));
  s.on('miniGameBomb', (d) => h.onMiniGameBomb?.(d));
  s.on('miniGameJoined', (d) => h.onMiniGameJoined?.(d));
  s.on('miniGameLeft', (d) => h.onMiniGameLeft?.(d));
  s.on('miniGameCargo', (d) => h.onMiniGameCargo?.(d));
  s.on('miniGameWinner', (d) => h.onMiniGameWinner?.(d));
  s.on('miniGameEnded', (d) => h.onMiniGameEnded?.(d));
  s.on('miniGameDisqualified', (d) => h.onMiniGameDisqualified?.(d));
  s.on('miniGameError', (m) => h.onMiniGameError?.(String(m)));
  s.on('err', (m) => { if (last && last._re) { last._re = false; delete last.code; s.emit('join', { ...last, mode: 'auto' }); return; } h.onError?.(String(m)); });
  s.on('connect_error', () => h.onState?.('offline'));
  s.on('disconnect', () => { joined = false; h.onState?.('offline'); });
  // après une coupure, on retente le même salon (sinon un salon public)
  s.on('connect', () => { if (last) { last._re = !!last.code; s.emit('join', { ...last, mode: last.code ? 'code' : 'auto' }); h.onState?.('online'); } });
  return {
    join(opts) { last = { ...opts }; if (s.connected) s.emit('join', opts); else s.connect(); },
    pos(a, reliable = false) { if (joined) { const payload = reliable ? [...a, true] : a; if (reliable) s.emit('pos', payload); else s.volatile.emit('pos', payload); } },
    plot(name, plot) { if (joined) s.emit('plot', { name, plot }); },
    emote(i) { if (joined) s.emit('emote', i); },
    tradeRequest(target) { if (joined) s.emit('tradeRequest', { target }); },
    tradeRespond(requestId, accept) { if (joined) s.emit('tradeRespond', { requestId, accept }); },
    tradeOffer(tradeId, items, plot) { if (joined) s.emit('tradeOffer', { tradeId, items, plot }); },
    tradeConfirm(tradeId, plot) { if (joined) s.emit('tradeConfirm', { tradeId, plot }); },
    tradeCancel(tradeId) { if (joined) s.emit('tradeCancel', { tradeId }); },
    miniJoin(id) { if (joined) s.emit('miniGameJoin', { id }); },
    miniLeave(id) { if (joined) s.emit('miniGameLeave', { id }); },
    miniAction(data) { if (joined) s.emit('miniGameAction', data); },
    leave() { last = null; joined = false; s.emit('leave'); },
    get connected() { return joined; },
  };
}
