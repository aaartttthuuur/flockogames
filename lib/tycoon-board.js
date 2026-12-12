'use strict';
/**
 * Classement global de Toilettes Tycoon.
 * Stockage : fichier JSON (écriture atomique, différée). Sur un hébergeur à disque
 * éphémère (Render gratuit) le classement repart de zéro à chaque redéploiement :
 * pointer TYCOON_BOARD_FILE vers un disque persistant pour le conserver.
 * Les scores sont envoyés par le navigateur : c'est un classement « entre amis »,
 * protégé par des plafonds et une limite de débit, pas contre un tricheur déterminé.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const TOKEN_RE = /^[a-f0-9]{32}$/;
const MAX_PLAYERS = 5000;
const MAX_EARNED = 1e18;
const MIN_INTERVAL_MS = 4000;
const IP_WINDOW_MS = 60_000;
const IP_MAX = 90;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex').slice(0, 16);

function cleanName(value) {
  const raw = typeof value === 'string' ? value : '';
  // eslint-disable-next-line no-control-regex
  const name = raw.normalize('NFKC').replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return name.length >= 2 ? name : '';
}
const num = (v, max) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, max) : null);

function createBoard({ file, now = Date.now } = {}) {
  const players = new Map();      // id public -> { id, name, earned, rebirths, units, at, last }
  const ipHits = new Map();
  let timer = null;

  if (file) {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(data)) for (const p of data) if (p && typeof p.id === 'string') players.set(p.id, { ...p, last: 0 });
    } catch { /* premier lancement ou fichier absent */ }
  }

  function flush() {
    timer = null;
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify([...players.values()].map(({ last, ...p }) => p)));
      fs.renameSync(tmp, file);
    } catch (error) { console.error('Classement Tycoon : écriture impossible :', error.message); }
  }
  function schedule() { if (file && !timer) { timer = setTimeout(flush, 2000); timer.unref?.(); } }

  function ipAllowed(ip) {
    const t = now();
    const h = (ipHits.get(ip) || []).filter((x) => t - x < IP_WINDOW_MS);
    if (h.length >= IP_MAX) { ipHits.set(ip, h); return false; }
    h.push(t); ipHits.set(ip, h);
    if (ipHits.size > 5000) for (const [k, v] of ipHits) if (!v.length || t - v[v.length - 1] > IP_WINDOW_MS) ipHits.delete(k);
    return true;
  }

  function submit(body, ip = 'x') {
    if (!ipAllowed(ip)) return { status: 429, error: 'Trop de requêtes.' };
    if (!body || typeof body.token !== 'string' || !TOKEN_RE.test(body.token)) return { status: 400, error: 'Jeton invalide.' };
    const name = cleanName(body.name);
    if (!name) return { status: 400, error: 'Pseudo invalide (2 à 16 caractères).' };
    const earned = num(body.earned, MAX_EARNED), rebirths = num(body.rebirths, 1000), units = num(body.units, 100000);
    if (earned === null || rebirths === null || units === null) return { status: 400, error: 'Score invalide.' };
    const id = hashToken(body.token), t = now();
    let p = players.get(id);
    if (p && t - p.last < MIN_INTERVAL_MS) return { status: 429, error: 'Trop rapide.' };
    if (!p) {
      if (players.size >= MAX_PLAYERS) {
        let worst = null; for (const q of players.values()) if (!worst || q.earned < worst.earned) worst = q;
        if (worst && worst.earned >= earned) return { status: 503, error: 'Classement complet.' };
        if (worst) players.delete(worst.id);
      }
      p = { id, name, earned: 0, rebirths: 0, units: 0, at: t, last: 0 };
      players.set(id, p);
    }
    p.name = name; p.last = t;
    if (earned >= p.earned) { p.earned = Math.round(earned); p.rebirths = Math.round(rebirths); p.units = Math.round(units); p.at = t; }
    schedule();
    return { status: 200, id };
  }

  function sorted() { return [...players.values()].sort((a, b) => b.earned - a.earned || a.at - b.at); }
  function top(limit = 50, token) {
    const all = sorted(), meId = typeof token === 'string' && TOKEN_RE.test(token) ? hashToken(token) : null;
    const pub = (p, i) => ({ rank: i + 1, id: p.id, name: p.name, earned: p.earned, rebirths: p.rebirths, units: p.units, me: p.id === meId });
    const list = all.slice(0, limit).map(pub);
    let me = null;
    if (meId) { const i = all.findIndex((p) => p.id === meId); if (i >= 0) me = pub(all[i], i); }
    return { total: all.length, list, me };
  }
  function remove(id) { const ok = players.delete(id); if (ok) schedule(); return ok; }

  return { submit, top, remove, flush, size: () => players.size, _players: players };
}

function createRouter(express, board, { adminKey } = {}) {
  const router = express.Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.use(express.json({ limit: '2kb' }));

  router.get('/leaderboard', (req, res) => {
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    res.json(board.top(limit, req.get('x-player-token')));
  });
  router.post('/score', (req, res) => {
    const r = board.submit(req.body, req.ip);
    if (r.status !== 200) return res.status(r.status).json({ error: r.error });
    res.json(board.top(50, req.body.token));
  });
  // Modération : suppression d'un joueur par son identifiant public (clé admin facultative).
  router.delete('/player/:id', (req, res) => {
    const given = Buffer.from(String(req.get('x-admin-key') || ''));
    const real = Buffer.from(String(adminKey || ''));
    if (!adminKey || given.length !== real.length || !crypto.timingSafeEqual(given, real)) return res.status(403).json({ error: 'Interdit.' });
    res.json({ removed: board.remove(String(req.params.id)) });
  });
  router.use((err, _req, res, _next) => res.status(400).json({ error: 'Requête invalide.' }));
  return router;
}

module.exports = { createBoard, createRouter, cleanName, hashToken };
