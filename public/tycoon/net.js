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
