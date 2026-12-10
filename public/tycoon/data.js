/* Données et économie de Flocko Packs (pur JS, sans DOM : testable sous Node).
   Inspiré des jeux Roblox à packs / œufs (Steal a Brainrot, Pet Simulator…) : on ouvre des packs, on obtient des variantes
   de Flocko de plus ou moins rare, on les place sur ses toilettes et elles mangent tes cacas pour rapporter de l'argent. */

export const NS = 8;                                   // nombre d'emplacements de toilettes
export const SLOT_COST = [0, 0, 250, 2500, 20000, 150000, 1000000, 6000000];   // les deux premiers sont offerts
export const START_SLOTS = 2;
export const FREE_EVERY = 4 * 60 * 1000;               // un pack Bois gratuit toutes les 4 minutes

export const RARITIES = [
  { id: 'commun', name: 'Commun', color: '#c9d1d9', eat: 1.6 },
  { id: 'rare', name: 'Rare', color: '#4aa8ff', eat: 1.2 },
  { id: 'epique', name: 'Épique', color: '#b86bff', eat: 0.9 },
  { id: 'legendaire', name: 'Légendaire', color: '#ffb02e', eat: 0.7 },
  { id: 'mythique', name: 'Mythique', color: '#ff4f86', eat: 0.5 },
  { id: 'secret', name: 'Secret', color: '#3affd0', eat: 0.4 },
];

/* Toutes les variantes sont le perso (Flocko) : autre couleur, plus petit / plus grand, doré, arc-en-ciel, en voiture…
   look : { tint, glow, gold, rainbow, car, scale } (lu par chars.js / plot.js) */
export const VARIANTS = [
  { id: 'flocko', name: 'Flocko', icon: '🧑', rar: 0, mult: 1, look: {} },
  { id: 'rouge', name: 'Flocko Rouge', icon: '❤️', rar: 0, mult: 1.5, look: { tint: 0xff8a8a } },
  { id: 'bleu', name: 'Flocko Bleu', icon: '💙', rar: 0, mult: 1.5, look: { tint: 0x8ab8ff } },
  { id: 'vert', name: 'Flocko Vert', icon: '💚', rar: 0, mult: 1.5, look: { tint: 0x9aff9a } },
  { id: 'rose', name: 'Flocko Rose', icon: '💗', rar: 0, mult: 2, look: { tint: 0xffa6d8 } },

  { id: 'violet', name: 'Flocko Violet', icon: '💜', rar: 1, mult: 6, look: { tint: 0xc79aff } },
  { id: 'noir', name: 'Flocko Ombre', icon: '🖤', rar: 1, mult: 7, look: { tint: 0x4a4a5a } },
  { id: 'bebe', name: 'Bébé Flocko', icon: '🍼', rar: 1, mult: 8, look: { scale: 0.8, tint: 0xfff0b0 } },
  { id: 'grand', name: 'Grand Flocko', icon: '💪', rar: 1, mult: 10, look: { scale: 1.3 } },

  { id: 'glace', name: 'Flocko Glace', icon: '🧊', rar: 2, mult: 35, look: { tint: 0x9ff0ff, glow: 0x1f9ac0 } },
  { id: 'lave', name: 'Flocko Lave', icon: '🌋', rar: 2, mult: 40, look: { tint: 0xff7a3a, glow: 0xc23200 } },
  { id: 'voiture', name: 'Flocko Voiture', icon: '🚗', rar: 2, mult: 60, look: { car: true, scale: 1.15 } },

  { id: 'dore', name: 'Flocko Doré', icon: '👑', rar: 3, mult: 200, look: { gold: true, scale: 1.2 } },
  { id: 'cyber', name: 'Flocko Cyber', icon: '🤖', rar: 3, mult: 250, look: { tint: 0x33ffd0, glow: 0x00a884, scale: 1.2 } },
  { id: 'voiture-or', name: 'Flocko Voiture Or', icon: '🏎️', rar: 3, mult: 400, look: { car: true, gold: true, scale: 1.25 } },

  { id: 'mega', name: 'Méga Flocko', icon: '🗿', rar: 4, mult: 1500, look: { scale: 1.8, tint: 0xff9f9f, glow: 0x7a1010 } },
  { id: 'arc', name: 'Flocko Arc-en-ciel', icon: '🌈', rar: 4, mult: 2200, look: { rainbow: true, scale: 1.5 } },
  { id: 'galaxie', name: 'Flocko Galaxie', icon: '🌌', rar: 4, mult: 3000, look: { tint: 0x6a4aff, glow: 0x3a1aff, scale: 1.6 } },

  { id: 'roi', name: 'Roi Flocko', icon: '🤴', rar: 5, mult: 20000, look: { rainbow: true, gold: true, scale: 2.1 } },
  { id: 'voiture-arc', name: 'Flocko Voiture Arc-en-ciel', icon: '🦄', rar: 5, mult: 60000, look: { car: true, rainbow: true, scale: 1.7 } },
];
export const NV = VARIANTS.length;
/** Échelle de la station (toilette + mangeur) : on garde la cuvette lisible pour les petits. */
export const stationScale = (v) => Math.max(1, (VARIANTS[v].look.scale || 1) * 0.95);
export const eatTime = (v) => RARITIES[VARIANTS[v].rar].eat;

/* odds : poids de chaque rareté pour le pack */
export const PACKS = [
  { id: 'bois', name: 'Pack Bois', icon: '📦', cost: 100, color: 0xc08a4a, odds: [78, 19, 2.6, 0.4, 0, 0], blurb: 'Surtout des communs, un peu de rares.' },
  { id: 'or', name: 'Pack Or', icon: '🎁', cost: 5000, color: 0xffc83a, odds: [30, 45, 20, 4.5, 0.5, 0], blurb: 'Des rares et des épiques, parfois un légendaire.' },
  { id: 'cosmique', name: 'Pack Cosmique', icon: '🌌', cost: 250000, color: 0x7a4aff, odds: [0, 25, 45, 25, 4.5, 0.5], blurb: 'Épiques, légendaires et même des mythiques.' },
];

export const UPGRADES = [
  { id: 'luck', icon: '🍀', name: 'Trèfle porte-bonheur', desc: 'Plus de chances de tirer des Flockos rares dans les packs', base: 1500, mult: 2.1, max: 12 },
  { id: 'toiletSpeed', icon: '🚽', name: 'Chasse turbo', desc: '+25 % de vitesse de caca par niveau', base: 200, mult: 1.9, max: 25 },
  { id: 'cashMult', icon: '💵', name: 'Pourboires', desc: '+30 % de gains par niveau', base: 500, mult: 2.1, max: 40 },
  { id: 'register', icon: '🧾', name: 'Grande caisse', desc: 'Capacité de la caisse x2', base: 150, mult: 2.2, max: 14 },
  { id: 'manual', icon: '💪', name: 'Gros pousseur', desc: 'Les cacas poussés à la main rapportent +50 %', base: 100, mult: 1.8, max: 20 },
  { id: 'hands', icon: '✋', name: 'Mains douces', desc: 'Les câlins rapportent plus de pourboires', base: 400, mult: 1.8, max: 15 },
  { id: 'magnet', icon: '🧲', name: 'Aimant à billets', desc: 'Les gains vont directement dans ton portefeuille', base: 20000, mult: 1, max: 1 },
  { id: 'pet', icon: '🐕', name: 'Chien fou de compagnie', desc: 'Un chien fou aux langues partout te suit (+25 % de gains)', base: 5000, mult: 1, max: 1 },
];

export const upgradeCost = (u, lvl) => Math.round(u.base * Math.pow(u.mult, lvl));
export const rebirthCost = (r) => 2e6 * Math.pow(4, r);

export function freshState() {
  const S = {
    v: 2, name: '', cash: 150, runEarned: 0, lifetime: 0, rebirths: 0,
    slots: START_SLOTS,
    stations: Array(NS).fill(-1),                      // variante placée sur chaque toilette (-1 = vide)
    inv: Array(NV).fill(0),                            // exemplaires possédés de chaque variante
    freeAt: 0,                                         // moment (ms) où le prochain pack gratuit est prêt
    up: Object.fromEntries(UPGRADES.map((u) => [u.id, 0])),
    register: 0, look: 0, mute: false, lastSeen: Date.now(),
    stats: { eaten: 0, pets: 0, opened: 0, golden: 0, fused: 0, sold: 0, games: 0, wheel: 0 },
    quests: [],
    boost: { m: 1, until: 0 },                         // boost temporaire de gains (roue, mini-jeux)
    mg: { wheelAt: 0, catchAt: 0, memAt: 0, bestCatch: 0, bestMem: 0 },   // fin des temps de recharge + meilleurs scores
    ach: [],                                           // succès déjà récupérés
    streak: { day: '', n: 0 },                         // série de connexions quotidiennes
    autoSell: false,                                   // vend automatiquement les doublons après chaque pack
  };
  S.inv[0] = 1; S.stations[0] = 0;                     // un Flocko de départ, déjà sur sa toilette
  return S;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** Fusionne une sauvegarde (non fiable) dans un état neuf, en bornant tout. */
export function loadState(raw) {
  const S = freshState();
  if (!raw || typeof raw !== 'object' || raw.v !== 2) return S;
  for (const k of ['cash', 'runEarned', 'lifetime', 'register']) if (isNum(raw[k]) && raw[k] >= 0) S[k] = Math.min(raw[k], 1e18);
  if (isNum(raw.rebirths)) S.rebirths = Math.min(1000, Math.max(0, Math.floor(raw.rebirths)));
  if (typeof raw.name === 'string') S.name = raw.name.slice(0, 16);
  if (isNum(raw.slots)) S.slots = Math.max(START_SLOTS, Math.min(NS, Math.floor(raw.slots)));
  if (Array.isArray(raw.inv)) S.inv = S.inv.map((d, i) => (isNum(raw.inv[i]) ? Math.max(0, Math.min(9999, Math.floor(raw.inv[i]))) : 0));
  if (Array.isArray(raw.stations)) S.stations = S.stations.map((d, i) => (isNum(raw.stations[i]) ? Math.max(-1, Math.min(NV - 1, Math.floor(raw.stations[i]))) : -1));
  // cohérence : on ne peut placer que ce qu'on possède, sur des toilettes débloquées
  const used = Array(NV).fill(0);
  S.stations = S.stations.map((v, k) => { if (v < 0 || k >= S.slots || used[v] >= S.inv[v]) return -1; used[v]++; return v; });
  if (isNum(raw.freeAt)) S.freeAt = Math.max(0, raw.freeAt);
  if (raw.up && typeof raw.up === 'object') for (const u of UPGRADES) if (isNum(raw.up[u.id])) S.up[u.id] = Math.min(u.max, Math.max(0, Math.floor(raw.up[u.id])));
  S.look = isNum(raw.look) ? Math.max(0, Math.min(5, Math.floor(raw.look))) : 0;
  S.mute = !!raw.mute;
  if (isNum(raw.lastSeen)) S.lastSeen = raw.lastSeen;
  if (raw.stats && typeof raw.stats === 'object') for (const k of Object.keys(S.stats)) if (isNum(raw.stats[k])) S.stats[k] = Math.max(0, raw.stats[k]);
  if (Array.isArray(raw.quests)) S.quests = raw.quests.filter((q) => q && QUEST_TYPES.includes(q.type) && isNum(q.target) && isNum(q.p) && isNum(q.reward)).slice(0, 3).map((q) => ({ type: q.type, target: q.target, p: Math.min(q.p, q.target), reward: q.reward }));
  if (raw.boost && typeof raw.boost === 'object' && isNum(raw.boost.m) && isNum(raw.boost.until)) S.boost = { m: Math.max(1, Math.min(10, raw.boost.m)), until: Math.max(0, raw.boost.until) };
  if (raw.mg && typeof raw.mg === 'object') for (const k of Object.keys(S.mg)) if (isNum(raw.mg[k])) S.mg[k] = Math.max(0, Math.min(k.startsWith('best') ? 1e6 : 4e12, raw.mg[k]));
  if (Array.isArray(raw.ach)) S.ach = [...new Set(raw.ach.filter((id) => ACHIEVEMENTS.some((a) => a.id === id)))];
  if (raw.streak && typeof raw.streak === 'object' && typeof raw.streak.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.streak.day) && isNum(raw.streak.n)) S.streak = { day: raw.streak.day, n: Math.max(0, Math.min(9999, Math.floor(raw.streak.n))) };
  S.autoSell = !!raw.autoSell;
  return S;
}

/* ---------- collection ---------- */
export const collectionCount = (S) => S.inv.reduce((n, c) => n + (c > 0 ? 1 : 0), 0);
export const placedCount = (S, v) => S.stations.reduce((n, x) => n + (x === v ? 1 : 0), 0);
/** exemplaires qu'on peut vendre : on garde toujours 1 exemplaire en collection, et ceux qui sont placés */
export const sellable = (S, v) => Math.max(0, S.inv[v] - Math.max(1, placedCount(S, v)));
export const sellValue = (v) => Math.round(8 * Math.pow(VARIANTS[v].mult, 0.85) * (1 + VARIANTS[v].rar));
/** place un Flocko : sur la première toilette débloquée vide, sinon à la place du moins rentable (si on fait mieux). Renvoie l'index ou -1. */
export function equip(S, v) {
  if (S.inv[v] <= placedCount(S, v)) return -1;
  let k = -1;
  for (let i = 0; i < S.slots; i++) if (S.stations[i] < 0) { k = i; break; }
  if (k < 0) {
    let worst = -1, wm = Infinity;
    for (let i = 0; i < S.slots; i++) { const m = VARIANTS[S.stations[i]].mult; if (m < wm) { wm = m; worst = i; } }
    if (worst < 0 || wm >= VARIANTS[v].mult) return -1;
    k = worst;
  }
  S.stations[k] = v; return k;
}
/** remplit les toilettes débloquées avec les meilleurs Flockos possédés */
export function autoEquip(S) {
  const left = S.inv.slice(), order = VARIANTS.map((_, i) => i).sort((a, b) => VARIANTS[b].mult - VARIANTS[a].mult);
  for (let i = 0; i < NS; i++) S.stations[i] = -1;
  let k = 0;
  for (const v of order) while (left[v] > 0 && k < S.slots) { S.stations[k++] = v; left[v]--; }
}

/* ---------- packs ---------- */
export function rollPack(S, pack, rnd = Math.random) {
  const w = pack.odds.map((o, r) => o * (1 + 0.25 * S.up.luck * r));
  let x = rnd() * w.reduce((a, b) => a + b, 0), rar = 0;
  for (let r = 0; r < w.length; r++) { if (x < w[r]) { rar = r; break; } x -= w[r]; rar = r; }
  const pool = VARIANTS.map((v, i) => i).filter((i) => VARIANTS[i].rar === rar);
  return pool[Math.floor(rnd() * pool.length) % pool.length];
}
/** Achète et ouvre un pack : renvoie { v, isNew } ou null si pas assez d'argent. */
export function openPack(S, pack, { free = false, rnd = Math.random } = {}) {
  if (!free && S.cash < pack.cost) return null;
  if (!free) S.cash -= pack.cost;
  const v = rollPack(S, pack, rnd), isNew = S.inv[v] === 0;
  S.inv[v] = Math.min(9999, S.inv[v] + 1); S.stats.opened++;
  return { v, isNew };
}
/** Ouvre n packs d'un coup (n limité par l'argent). Renvoie la liste des résultats, ou null si on ne peut pas payer ne serait-ce qu'un pack. */
export function openPacks(S, pack, n, opts = {}) {
  const k = Math.max(0, Math.min(n, Math.floor(S.cash / pack.cost)));
  if (k < 1) return null;
  const out = []; for (let i = 0; i < k; i++) { const r = openPack(S, pack, opts); if (!r) break; out.push(r); }
  return out;
}
/** Le meilleur résultat d'une liste d'ouvertures (variante la plus rentable). */
export const bestOf = (res) => res.reduce((b, r) => (!b || VARIANTS[r.v].mult > VARIANTS[b.v].mult ? r : b), null);
export const freePackReady = (S, now = Date.now()) => now >= S.freeAt;
export const freePackIn = (S, now = Date.now()) => Math.max(0, S.freeAt - now);

/* ---------- économie ---------- */
export const collectionMult = (S) => 1 + 0.04 * collectionCount(S);
export const boostActive = (S, now = Date.now()) => S.boost.until > now && S.boost.m > 1;
export const boostLeft = (S, now = Date.now()) => Math.max(0, S.boost.until - now);
/** Lance (ou prolonge) un boost : on garde le meilleur multiplicateur, et la durée s'additionne s'il est identique. */
export function addBoost(S, m, ms, now = Date.now()) {
  if (boostActive(S, now)) {
    if (S.boost.m > m) return S.boost;                 // un boost plus fort est déjà actif
    if (S.boost.m === m) { S.boost.until = Math.min(now + 30 * 60000, S.boost.until + ms); return S.boost; }
  }
  S.boost = { m, until: now + ms }; return S.boost;
}
export const cashMult = (S) => (1 + 0.3 * S.up.cashMult) * (1 + 0.5 * S.rebirths) * (S.up.pet ? 1.25 : 1) * collectionMult(S) * (boostActive(S) ? S.boost.m : 1);
export const poopPeriod = (S) => 4 / (1 + 0.25 * S.up.toiletSpeed);
export const stationCycle = (S, v) => Math.max(poopPeriod(S), eatTime(v) + 0.4);
export const poopValue = (S, v) => 4 * VARIANTS[v].mult * cashMult(S);
export const manualMult = (S) => 2 * (1 + 0.5 * S.up.manual);
export const registerCap = (S) => 1500 * Math.pow(2, S.up.register);

export function incomePerSec(S) {
  let r = 0;
  S.stations.forEach((v) => { if (v >= 0) r += poopValue(S, v) / stationCycle(S, v); });
  return r;
}

const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
export function fmt(n) {
  if (!isNum(n) || n < 0) return '0';
  if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : String(Math.floor(n));
  const e = Math.min(SUFFIX.length - 1, Math.floor(Math.log10(n) / 3));
  const v = n / Math.pow(1000, e);
  return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace('.', ',') + SUFFIX[e];
}

/* ---------- quêtes ---------- */
const QUEST_TYPES = ['eat', 'open', 'pet', 'earn'];
export function newQuest(S, rnd = Math.random) {
  const per = Math.max(1, incomePerSec(S));
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const type = pick(['eat', 'eat', 'open', 'pet', 'earn']);
  const target = type === 'eat' ? pick([10, 25, 50, 100]) : type === 'open' ? pick([2, 3, 5]) : type === 'pet' ? pick([3, 6, 10]) : Math.round(per * pick([90, 180, 300]));
  const reward = Math.max(60, Math.round(per * (type === 'earn' ? 60 : type === 'open' ? 40 + target * 25 : 45 + target * (type === 'eat' ? 1 : 8))));
  return { type, target, p: 0, reward };
}
export function questText(q) {
  return { eat: `Fais manger ${q.target} cacas`, open: `Ouvre ${q.target} packs`, pet: `Câline ${q.target} fois un Flocko`, earn: `Gagne ${fmt(q.target)} $` }[q.type];
}
/** Ajoute de la progression ; renvoie les quêtes terminées (remplacées par de nouvelles). */
export function progressQuests(S, type, amount, rnd) {
  const done = [];
  S.quests.forEach((q, i) => {
    if (q.type !== type) return;
    q.p = Math.min(q.target, q.p + amount);
    if (q.p >= q.target) { done.push(q.reward); S.quests[i] = newQuest(S, rnd); }
  });
  return done;
}

/** Renaissance : on garde la collection de Flockos, le prestige, le chien, les stats et le pseudo ; argent, toilettes et améliorations repartent à zéro. */
export function rebirth(S) {
  const keep = { name: S.name, lifetime: S.lifetime, rebirths: S.rebirths + 1, stats: S.stats, mute: S.mute, look: S.look, pet: S.up.pet, inv: S.inv.slice(), freeAt: S.freeAt, mg: S.mg, ach: S.ach, streak: S.streak, autoSell: S.autoSell };
  const N = freshState();
  Object.assign(N, keep); N.up.pet = keep.pet; N.quests = [];
  autoEquip(N);
  return N;
}


/* ============ récompenses (roue, mini-jeux, série quotidienne, succès) ============ */
/** Une récompense = de l'argent (en secondes de revenu, avec un minimum), des packs offerts, un boost. */
export function makeReward(S, { secs = 0, min = 0, packs = [], boost = null } = {}) {
  const cash = secs || min ? Math.max(min, Math.round(incomePerSec(S) * secs)) : 0;
  return { cash, packs: packs.slice(), boost };
}
export const rewardText = (r) => [r.cash ? '$' + fmt(r.cash) : '', ...r.packs.map((id) => PACKS.find((p) => p.id === id).icon + ' ' + PACKS.find((p) => p.id === id).name), r.boost ? `⚡ ×${r.boost.m} pendant ${r.boost.ms >= 60000 ? Math.round(r.boost.ms / 60000) + ' min' : Math.round(r.boost.ms / 1000) + ' s'}` : ''].filter(Boolean).join(' + ');

/* ---------- roue de la chance ---------- */
export const WHEEL_EVERY = 5 * 60 * 1000;
export const WHEEL = [
  { id: 'miettes', ico: '🪙', name: 'Miettes', color: '#9aa4b2', w: 14, rw: { secs: 15, min: 40 } },
  { id: 'cash', ico: '💵', name: 'Pécule', color: '#41b96b', w: 26, rw: { secs: 60, min: 120 } },
  { id: 'boost2', ico: '⚡', name: 'Boost ×2', color: '#ffb02e', w: 16, rw: { boost: { m: 2, ms: 120000 } } },
  { id: 'bois', ico: '📦', name: 'Pack Bois', color: '#c08a4a', w: 16, rw: { packs: ['bois'] } },
  { id: 'cash2', ico: '💰', name: 'Gros billet', color: '#2fa8a0', w: 14, rw: { secs: 240, min: 500 } },
  { id: 'boost3', ico: '🔥', name: 'Boost ×3', color: '#ff4f86', w: 6, rw: { boost: { m: 3, ms: 90000 } } },
  { id: 'or', ico: '🎁', name: 'Pack Or', color: '#e5b80b', w: 6, rw: { packs: ['or'] } },
  { id: 'jackpot', ico: '🌌', name: 'JACKPOT', color: '#7a4aff', w: 2, rw: { packs: ['cosmique'] } },
];
export const wheelReady = (S, now = Date.now()) => now >= S.mg.wheelAt;
export const wheelIn = (S, now = Date.now()) => Math.max(0, S.mg.wheelAt - now);
/** Tire un secteur de la roue (le tirage est fait AVANT l'animation, qui ne fait que l'afficher). */
export function spinWheel(S, rnd = Math.random) {
  const tot = WHEEL.reduce((a, w) => a + w.w, 0); let x = rnd() * tot, idx = WHEEL.length - 1;
  for (let i = 0; i < WHEEL.length; i++) { if (x < WHEEL[i].w) { idx = i; break; } x -= WHEEL[i].w; }
  return { idx, seg: WHEEL[idx], reward: makeReward(S, WHEEL[idx].rw) };
}

/* ---------- attrape-cacas (arcade 3D sur la place) et memory Flocko ---------- */
export const CATCH_EVERY = 2 * 60 * 1000, MEM_EVERY = 2 * 60 * 1000;
export const CATCH_TIME = 30, MEM_TIME = 45, MEM_PAIRS = 6;
export const catchReady = (S, now = Date.now()) => now >= S.mg.catchAt;
export const memReady = (S, now = Date.now()) => now >= S.mg.memAt;
export const stars = (score, t1, t2, t3) => (score >= t3 ? 3 : score >= t2 ? 2 : score >= t1 ? 1 : 0);
export const catchStars = (score) => stars(score, 12, 28, 45);
export function catchReward(S, score) {
  const st = catchStars(score), packs = [];
  if (st >= 1) packs.push('bois'); if (st >= 3) packs.push('or');
  return { stars: st, reward: makeReward(S, { secs: 15 + 6 * Math.max(0, score), min: 100, packs, boost: st >= 2 ? { m: 2, ms: 90000 } : null }) };
}
export const memStars = (left) => (left <= 0 ? 0 : stars(left, 1, 15, 28));
/** left = secondes restantes quand toutes les paires sont trouvées (0 = temps écoulé). */
export function memReward(S, left, found = 0) {
  const st = memStars(left), packs = [];
  if (st >= 2) packs.push('bois'); if (st >= 3) packs.push('or');
  return { stars: st, reward: makeReward(S, { secs: left > 0 ? 45 + left * 5 : 8 * found, min: left > 0 ? 100 : 0, packs, boost: st >= 3 ? { m: 2, ms: 90000 } : null }) };
}

/* ---------- série quotidienne ---------- */
export const dayKey = (ms = Date.now()) => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
export const DAILY = [
  { secs: 180, min: 200 }, { secs: 360, min: 400 }, { secs: 600, min: 600, packs: ['bois'] }, { secs: 900, min: 900 },
  { secs: 1500, min: 1500, packs: ['or'] }, { secs: 2400, min: 2400 }, { secs: 3600, min: 4000, packs: ['or', 'bois'], boost: { m: 3, ms: 300000 } },
];
export const dailyReady = (S, now = Date.now()) => S.streak.day !== dayKey(now);
/** Numéro (1..7) du prochain jour de la série si on récupère aujourd'hui. */
export function dailyNext(S, now = Date.now()) {
  const today = dayKey(now), cont = S.streak.day === dayKey(now - 86400000) || S.streak.day === today;
  const n = cont ? S.streak.n + (S.streak.day === today ? 0 : 1) : 1;
  return n;
}
export function claimDaily(S, now = Date.now()) {
  if (!dailyReady(S, now)) return null;
  const n = dailyNext(S, now); S.streak = { day: dayKey(now), n };
  return { n, reward: makeReward(S, DAILY[(n - 1) % DAILY.length]) };
}

/* ---------- succès ---------- */
const cnt = (S) => S.stats;
export const ACHIEVEMENTS = [
  { id: 'eat1', ico: '💩', name: 'Premier repas', desc: 'Fais manger 100 cacas', val: (S) => cnt(S).eaten, goal: 100, rw: { secs: 60, min: 150 } },
  { id: 'eat2', ico: '🍽️', name: 'Gros mangeur', desc: 'Fais manger 2 000 cacas', val: (S) => cnt(S).eaten, goal: 2000, rw: { secs: 300, min: 1500, packs: ['bois'] } },
  { id: 'eat3', ico: '🏭', name: 'Usine à cacas', desc: 'Fais manger 25 000 cacas', val: (S) => cnt(S).eaten, goal: 25000, rw: { secs: 900, min: 20000, packs: ['or'] } },
  { id: 'open1', ico: '📦', name: 'Déballeur', desc: 'Ouvre 10 packs', val: (S) => cnt(S).opened, goal: 10, rw: { secs: 60, min: 200 } },
  { id: 'open2', ico: '🎁', name: 'Accro aux packs', desc: 'Ouvre 100 packs', val: (S) => cnt(S).opened, goal: 100, rw: { secs: 300, min: 3000, packs: ['or'] } },
  { id: 'coll1', ico: '🧸', name: 'Petit collectionneur', desc: 'Possède 6 variantes différentes', val: collectionCount, goal: 6, rw: { secs: 120, min: 300 } },
  { id: 'coll2', ico: '🌈', name: 'Grand collectionneur', desc: 'Possède 12 variantes différentes', val: collectionCount, goal: 12, rw: { secs: 600, min: 5000, packs: ['or'] } },
  { id: 'coll3', ico: '👑', name: 'Collection complète', desc: 'Possède toutes les variantes', val: collectionCount, goal: NV, rw: { secs: 3600, min: 500000, packs: ['cosmique'] } },
  { id: 'rare', ico: '💎', name: 'Chasseur de légendes', desc: 'Possède un Flocko Légendaire ou mieux', val: (S) => (S.inv.some((c, i) => c > 0 && VARIANTS[i].rar >= 3) ? 1 : 0), goal: 1, rw: { secs: 300, min: 2000, boost: { m: 2, ms: 180000 } } },
  { id: 'secret', ico: '🕵️', name: 'Secret trouvé', desc: 'Possède une variante Secret', val: (S) => (S.inv.some((c, i) => c > 0 && VARIANTS[i].rar >= 5) ? 1 : 0), goal: 1, rw: { secs: 1800, min: 50000, packs: ['cosmique'] } },
  { id: 'slots', ico: '🚽', name: 'Toilettes en folie', desc: 'Débloque les 8 toilettes', val: (S) => S.slots, goal: NS, rw: { secs: 600, min: 10000, packs: ['or'] } },
  { id: 'gold', ico: '✨', name: 'Chasseur d’or', desc: 'Mange 10 cacas dorés', val: (S) => cnt(S).golden, goal: 10, rw: { secs: 240, min: 1000, boost: { m: 2, ms: 120000 } } },
  { id: 'pets', ico: '💖', name: 'Câlin-man', desc: 'Câline 50 fois', val: (S) => cnt(S).pets, goal: 50, rw: { secs: 180, min: 500 } },
  { id: 'fuse', ico: '⚗️', name: 'Apprenti alchimiste', desc: 'Fais 5 fusions', val: (S) => cnt(S).fused, goal: 5, rw: { secs: 300, min: 1500, packs: ['bois'] } },
  { id: 'games', ico: '🎮', name: 'Joueur de la place', desc: 'Joue 10 fois aux mini-jeux', val: (S) => cnt(S).games, goal: 10, rw: { secs: 300, min: 1500, packs: ['bois'] } },
  { id: 'catch', ico: '🎯', name: 'Filet d’or', desc: 'Atteins 28 points à l’attrape-cacas', val: (S) => S.mg.bestCatch, goal: 28, rw: { secs: 400, min: 2500, packs: ['or'] } },
  { id: 'streak', ico: '📅', name: 'Fidèle', desc: 'Série de 7 jours de connexion', val: (S) => S.streak.n, goal: 7, rw: { secs: 1800, min: 5000, packs: ['or'] } },
  { id: 'reb', ico: '⭐', name: 'Renaissance', desc: 'Fais une renaissance', val: (S) => S.rebirths, goal: 1, rw: { secs: 600, min: 5000, packs: ['or'] } },
  { id: 'rich1', ico: '💵', name: 'Millionnaire', desc: 'Gagne 1M $ au total', val: (S) => S.lifetime, goal: 1e6, rw: { secs: 300, min: 5000 } },
  { id: 'rich2', ico: '🏦', name: 'Milliardaire', desc: 'Gagne 1B $ au total', val: (S) => S.lifetime, goal: 1e9, rw: { secs: 600, min: 5e6, packs: ['cosmique'] } },
];
export const achProgress = (S, a) => Math.min(a.goal, a.val(S));
export const achDone = (S, a) => a.val(S) >= a.goal;
export const achClaimed = (S, a) => S.ach.includes(a.id);
export const achClaimable = (S) => ACHIEVEMENTS.filter((a) => achDone(S, a) && !achClaimed(S, a));
export function claimAch(S, id) {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a || !achDone(S, a) || achClaimed(S, a)) return null;
  S.ach.push(id); return makeReward(S, a.rw);
}

/* ---------- fusion de doublons : 3 identiques -> 1 de la rareté au-dessus ---------- */
export const FUSE_N = 3;
export const canFuse = (S, v) => VARIANTS[v].rar < RARITIES.length - 1 && sellable(S, v) >= FUSE_N;
export function fuse(S, v, rnd = Math.random) {
  if (!canFuse(S, v)) return null;
  S.inv[v] -= FUSE_N;
  const pool = VARIANTS.map((x, i) => i).filter((i) => VARIANTS[i].rar === VARIANTS[v].rar + 1), out = pool[Math.floor(rnd() * pool.length) % pool.length], isNew = S.inv[out] === 0;
  S.inv[out] = Math.min(9999, S.inv[out] + 1); S.stats.fused++;
  return { from: v, v: out, isNew };
}
/** Fusionne tout ce qui peut l'être, des communs vers les plus rares (une fusion peut en alimenter une autre). */
export function fuseAll(S, rnd = Math.random) {
  const out = [];
  for (let r = 0; r < RARITIES.length - 1; r++) for (let v = 0; v < NV; v++) if (VARIANTS[v].rar === r) while (canFuse(S, v)) out.push(fuse(S, v, rnd));
  return out;
}
/** Vend tous les doublons ; renvoie l'argent obtenu (à créditer par l'appelant). */
export function sellAll(S) {
  let total = 0;
  for (let v = 0; v < NV; v++) { const n = sellable(S, v); if (n > 0) { S.inv[v] -= n; total += n * sellValue(v); S.stats.sold += n; } }
  return total;
}
