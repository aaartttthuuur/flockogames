'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const COOKIE = 'flocko_account';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const UPGRADES = { luck: 12, toiletSpeed: 25, cashMult: 40, register: 14, manual: 20, hands: 15, magnet: 1, pet: 1 };
const QUEST_TYPES = new Set(['produce', 'open', 'pet', 'earn', 'mini', 'event']);
const PROGRESSION_RESET_VERSION = 'factory-world-reset-2026-12-09-urssaf';
const clampInt = (v, min, max, fallback = 0) => Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : fallback;
const cleanName = (v) => String(typeof v === 'string' ? v : '').normalize('NFKC').replace(/[\u0000-\u001f\u007f<>&"'\x60\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');

function cleanSave(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== 2) return null;
  const money = (v) => typeof v === 'number' && Number.isFinite(v) ? Math.min(1e18, Math.max(0, v)) : 0;
  const inv = Array.from({ length: 36 }, (_, i) => clampInt(raw.inv?.[i], 0, 9999));
  const slots = clampInt(raw.slots, 2, 16, 2);
  const used = Array(36).fill(0);
  const stations = Array.from({ length: 16 }, (_, i) => {
    const v = clampInt(raw.stations?.[i], -1, 35, -1);
    if (i >= slots || v < 0 || used[v] >= inv[v]) return -1;
    used[v]++;
    return v;
  });
  const up = {};
  for (const [id, max] of Object.entries(UPGRADES)) up[id] = clampInt(raw.up?.[id], 0, max);
  const stats = {};
  for (const id of ['produced', 'pets', 'opened', 'golden', 'fused', 'sold', 'games', 'wheel']) stats[id] = money(raw.stats?.[id]);
  const mg = {};
  for (const id of ['wheelAt', 'catchAt', 'memAt']) mg[id] = Math.min(4e12, money(raw.mg?.[id]));
  for (const id of ['bestCatch', 'bestMem']) mg[id] = Math.min(1e6, money(raw.mg?.[id]));
  const ach = Array.isArray(raw.ach) ? [...new Set(raw.ach.filter(id => typeof id === 'string' && /^[a-z0-9]{2,12}$/.test(id)))].slice(0, 60) : [];
  const quests = Array.isArray(raw.quests) ? raw.quests.slice(0, 3).filter(q => q && QUEST_TYPES.has(q.type)).map(q => {
    const target = clampInt(q.target, 1, 1e9, 1);
    return { type: q.type, target, p: clampInt(q.p, 0, target), reward: money(q.reward) };
  }) : [];
  return {
    v: 2, name: cleanName(raw.name), cash: money(raw.cash), runEarned: money(raw.runEarned),
    lifetime: money(raw.lifetime), rebirths: clampInt(raw.rebirths, 0, 1000), slots,
    stations, inv, freeAt: money(raw.freeAt), up, register: money(raw.register),
    look: clampInt(raw.look, 0, 5), mute: !!raw.mute, lastSeen: money(raw.lastSeen),
    taxSystemVersion: 1,
    taxRate: raw.taxSystemVersion === 1 ? clampInt(raw.taxRate, 0, 50) : 0, taxGames: 0,
    taxPaid: raw.taxSystemVersion === 1 ? money(raw.taxPaid) : 0,
    taxCarry: raw.taxSystemVersion === 1 && typeof raw.taxCarry === 'number' && Number.isFinite(raw.taxCarry) ? Math.max(0, Math.min(0.999999, raw.taxCarry)) : 0,
    sideQuest: raw.sideQuest && typeof raw.sideQuest === 'object' && ['produce','open','pet','mini'].includes(raw.sideQuest.type) ? {
      id: String(raw.sideQuest.id || '').slice(0,32), npcId: String(raw.sideQuest.npcId || '').slice(0,32), npcName: String(raw.sideQuest.npcName || 'PNJ').slice(0,48),
      title: String(raw.sideQuest.title || 'Mission').slice(0,80), description: String(raw.sideQuest.description || '').slice(0,180),
      type: raw.sideQuest.type, target: clampInt(raw.sideQuest.target,1,1000,1), p: clampInt(raw.sideQuest.p,0,1000), reward: money(raw.sideQuest.reward),
    } : null,
    boostUntil: money(raw.boostUntil), boostReadyAt: money(raw.boostReadyAt),
    dailyAt: money(raw.dailyAt), dailyStreak: clampInt(raw.dailyStreak, 0, 7),
    stats, quests, mg, ach, autoSell: !!raw.autoSell,
    parkourWins: clampInt(raw.parkourWins, 0, 1e7),
    parkourBestMs: clampInt(raw.parkourBestMs, 0, 30 * 60 * 1000),
    parkourCheckpoint: clampInt(raw.parkourCheckpoint, 0, 11),
    seasonPoints: clampInt(raw.seasonPoints, 0, 1e9),
  };
}

function createAccounts({ file } = {}) {
  const storeFile = file || process.env.TYCOON_ACCOUNTS_FILE || path.join(process.env.TYCOON_DATA_DIR || path.join(__dirname, '..', 'data'), 'tycoon-accounts.json');
  const data = { users: {}, sessions: {} };
  const limits = new Map();
  let resetProgression = false;

  try {
    const loaded = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
    if (loaded && typeof loaded === 'object') {
      Object.assign(data, loaded);
      if (!data.users || typeof data.users !== 'object') data.users = {};
      if (!data.sessions || typeof data.sessions !== 'object') data.sessions = {};
    }
  } catch { /* first launch */ }

  if (data.progressionResetVersion !== PROGRESSION_RESET_VERSION) {
    // Réinitialisation de saison : on conserve les comptes et leurs mots de passe,
    // mais toutes les progressions de jeu repartent d'un état neuf, une seule fois.
    const stamp = Date.now();
    for (const user of Object.values(data.users)) { user.save = null; user.updatedAt = stamp; }
    data.progressionResetVersion = PROGRESSION_RESET_VERSION;
    resetProgression = true;
  }

  if (process.env.NODE_ENV === 'production' && !process.env.TYCOON_DATA_DIR && !process.env.TYCOON_ACCOUNTS_FILE) {
    console.warn('Flocko accounts: set TYCOON_DATA_DIR=/data and mount a persistent Northflank volume at /data.');
  }

  function flush() {
    try {
      fs.mkdirSync(path.dirname(storeFile), { recursive: true });
      const tmp = storeFile + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, storeFile);
    } catch (error) {
      console.error('Flocko accounts: database write failed:', error.message);
      throw error;
    }
  }

  if (resetProgression) flush();

  function rateAllowed(req, action) {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = action + ':' + ip;
    const now = Date.now();
    const recent = (limits.get(key) || []).filter(t => now - t < 60_000);
    if (recent.length >= 12) { limits.set(key, recent); return false; }
    recent.push(now); limits.set(key, recent);
    if (limits.size > 5000) for (const [k, v] of limits) if (!v.length || now - v[v.length - 1] > 60_000) limits.delete(k);
    return true;
  }

  function cookieToken(req) {
    const header = String(req.headers.cookie || '');
    const part = header.split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='));
    if (!part) return '';
    try { return decodeURIComponent(part.slice(COOKIE.length + 1)); } catch { return ''; }
  }
  function setCookie(req, res, token) {
    const secure = req.secure || req.get?.('x-forwarded-proto') === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', COOKIE + '=' + encodeURIComponent(token) + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + Math.floor(SESSION_MS / 1000) + secure);
  }
  function clearCookie(req, res) {
    const secure = req.secure || req.get?.('x-forwarded-proto') === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', COOKIE + '=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + secure);
  }
  function sessionUser(req) {
    const token = cookieToken(req);
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const key = sha(token), session = data.sessions[key];
    if (!session || session.expiresAt < Date.now()) {
      if (session) { delete data.sessions[key]; flush(); }
      return null;
    }
    const user = data.users[session.userId];
    return user || null;
  }
  function createSession(req, res, user) {
    const token = crypto.randomBytes(32).toString('hex');
    data.sessions[sha(token)] = { userId: user.id, expiresAt: Date.now() + SESSION_MS };
    setCookie(req, res, token);
    flush();
  }
  function publicUser(user) {
    return { username: user.username, createdAt: user.createdAt, updatedAt: user.updatedAt || 0 };
  }
  function usernameInfo(value) {
    const username = String(value || '').normalize('NFKC').trim();
    if (!/^[\p{L}\p{N}_-]{3,16}$/u.test(username)) return null;
    return { username, normalized: username.toLocaleLowerCase('fr-FR') };
  }
  function authRequired(req, res) {
    const user = sessionUser(req);
    if (!user) { res.status(401).json({ error: 'Connecte-toi à ton compte Flocko.' }); return null; }
    return user;
  }

  function createRouter(express) {
    const router = express.Router();
    router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
    // Connexion : on choisit un compte dans la liste. Un compte sans mot de passe (créé avant, ou par pseudo seul)
    // enregistre le mot de passe saisi à la première connexion ; ensuite ce mot de passe est demandé.
    const hashOf = (password, salt) => crypto.scryptSync(password, salt, 64).toString('hex');
    const passwordOk = (p) => p.length >= 4 && p.length <= 128;
    const findUser = (normalized) => Object.values(data.users).find(u => u.normalized === normalized);
    router.get('/list', (_req, res) => {
      const accounts = Object.values(data.users)
        .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
        .slice(0, 300)
        .map(u => ({ username: u.username, hasPassword: !!u.passwordHash, updatedAt: u.updatedAt || 0 }));
      res.json({ accounts });
    });
    router.post('/login', express.json({ limit: '2kb' }), (req, res) => {
      if (!rateAllowed(req, 'login')) return res.status(429).json({ error: 'Trop de tentatives. Réessaie dans une minute.' });
      const info = usernameInfo(req.body?.username), password = String(req.body?.password || '');
      const user = info && findUser(info.normalized);
      if (!user) return res.status(404).json({ error: 'Ce compte n’existe pas.' });
      if (!user.passwordHash) {
        if (!passwordOk(password)) return res.status(400).json({ error: 'Choisis un mot de passe de 4 à 128 caractères.' });
        user.salt = crypto.randomBytes(16).toString('hex'); user.passwordHash = hashOf(password, user.salt);
        createSession(req, res, user);
        return res.json({ user: publicUser(user), passwordSet: true });
      }
      if (password.length > 128) return res.status(401).json({ error: 'Mot de passe incorrect.' });
      const actual = Buffer.from(hashOf(password, user.salt), 'hex'), expected = Buffer.from(user.passwordHash, 'hex');
      if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return res.status(401).json({ error: 'Mot de passe incorrect.' });
      createSession(req, res, user);
      return res.json({ user: publicUser(user) });
    });
    router.post('/register', express.json({ limit: '2kb' }), (req, res) => {
      if (!rateAllowed(req, 'register')) return res.status(429).json({ error: 'Trop de tentatives. Réessaie dans une minute.' });
      const info = usernameInfo(req.body?.username), password = String(req.body?.password || '');
      if (!info) return res.status(400).json({ error: 'Le pseudo doit contenir 3 à 16 lettres, chiffres, _ ou -.' });
      if (!passwordOk(password)) return res.status(400).json({ error: 'Choisis un mot de passe de 4 à 128 caractères.' });
      if (findUser(info.normalized)) return res.status(409).json({ error: 'Ce pseudo existe déjà : choisis-le dans la liste des comptes.' });
      const salt = crypto.randomBytes(16).toString('hex');
      const user = {
        id: crypto.randomBytes(12).toString('hex'), username: info.username, normalized: info.normalized,
        salt, passwordHash: hashOf(password, salt), createdAt: Date.now(), updatedAt: 0, save: null,
      };
      data.users[user.id] = user;
      createSession(req, res, user);
      return res.status(201).json({ user: publicUser(user), created: true });
    });
    router.get('/me', (req, res) => {
      const user = authRequired(req, res);
      if (user) res.json({ user: publicUser(user) });
    });
    router.post('/logout', (req, res) => {
      const token = cookieToken(req);
      if (token) delete data.sessions[sha(token)];
      clearCookie(req, res);
      flush();
      res.json({ ok: true });
    });
    router.get('/save', (req, res) => {
      const user = authRequired(req, res);
      if (user) res.json({ save: user.save, updatedAt: user.updatedAt || 0 });
    });
    router.post('/save', express.json({ limit: '48kb' }), (req, res) => {
      const user = authRequired(req, res);
      if (!user) return;
      const save = cleanSave(req.body?.save);
      if (!save) return res.status(400).json({ error: 'Sauvegarde invalide.' });
      user.save = save;
      user.updatedAt = Date.now();
      try { flush(); } catch { return res.status(503).json({ error: 'Sauvegarde impossible pour le moment.' }); }
      res.json({ ok: true, updatedAt: user.updatedAt });
    });
    router.get('/obby-leaderboard', (req, res) => {
      const me = sessionUser(req);
      const rows = Object.values(data.users).filter(u => u.save && (u.save.parkourWins || u.save.parkourBestMs));
      rows.sort((a, b) => {
        const ap = a.save.seasonPoints || 0, bp = b.save.seasonPoints || 0;
        if (ap !== bp) return bp - ap;
        const at = a.save.parkourBestMs || Number.MAX_SAFE_INTEGER;
        const bt = b.save.parkourBestMs || Number.MAX_SAFE_INTEGER;
        if (at !== bt) return at - bt;
        return (b.save.parkourWins || 0) - (a.save.parkourWins || 0);
      });
      const list = rows.slice(0, 10).map((u, i) => ({
        rank: i + 1, username: u.username, wins: u.save.parkourWins || 0,
        bestMs: u.save.parkourBestMs || 0, points: u.save.seasonPoints || 0,
        me: !!me && me.id === u.id,
      }));
      res.json({ list, total: rows.length, me: list.find(x => x.me) || null });
    });
    router.use((err, _req, res, _next) => {
      if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Données trop volumineuses.' });
      res.status(400).json({ error: 'Requête invalide.' });
    });
    return router;
  }

  return { createRouter, _data: data, _flush: flush, _file: storeFile };
}

module.exports = { createAccounts, cleanSave };