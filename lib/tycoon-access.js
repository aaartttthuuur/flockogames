'use strict';

// Code d'accès de Flocko Packs (par défaut 0000, modifiable avec TYCOON_ACCESS_CODE).
// Le client envoie le code une fois ; le serveur répond avec une clé dérivée qui est ensuite exigée pour rejoindre un salon en ligne.
const crypto = require('node:crypto');

const CODE = String(process.env.TYCOON_ACCESS_CODE || '0000');
const keyFor = (code) => crypto.createHash('sha256').update('flocko-packs:' + String(code)).digest('hex').slice(0, 32);
const KEY = keyFor(CODE);
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/** Route POST /api/tycoon/access { code } ou { key } -> { ok, key }. Limitée à quelques essais par IP. */
function accessHandler() {
  const fails = new Map();
  return (req, res) => {
    const ip = req.ip || 'x', now = Date.now(), f = fails.get(ip) || { n: 0, t: now };
    if (now - f.t > 10 * 60 * 1000) { f.n = 0; f.t = now; }
    if (f.n >= 30) return res.status(429).json({ ok: false, error: 'Trop d’essais, réessaie plus tard.' });
    const b = req.body || {};
    const ok = (typeof b.key === 'string' && safeEq(b.key, KEY)) || (typeof b.code === 'string' && safeEq(b.code.trim(), CODE));
    if (!ok) { f.n++; fails.set(ip, f); if (fails.size > 5000) fails.clear(); return res.status(403).json({ ok: false, error: 'Code incorrect.' }); }
    res.json({ ok: true, key: KEY });
  };
}

module.exports = { KEY, keyFor, accessHandler, safeEq };
