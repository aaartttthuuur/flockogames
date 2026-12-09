/* Données et économie de Flocko Factory : des compagnons Flocko pilotent des chaînes de production. */

export const NS = 16;                                  // 8 lignes au rez-de-chaussée et 8 à l'étage
export const SLOT_COST = [0, 0, 650, 6500, 55000, 450000, 4000000, 35000000, 300000000, 1500000000, 7500000000, 37500000000, 187500000000, 937500000000, 4687500000000, 23437500000000];
export const START_SLOTS = 2;
export const FREE_EVERY = 4 * 60 * 1000;               // un pack Bois gratuit toutes les 4 minutes

export const RARITIES = [
  { id: 'commun', name: 'Commun', color: '#c9d1d9' },
  { id: 'rare', name: 'Rare', color: '#4aa8ff' },
  { id: 'epique', name: 'Épique', color: '#b86bff' },
  { id: 'legendaire', name: 'Légendaire', color: '#ffb02e' },
  { id: 'mythique', name: 'Mythique', color: '#ff4f86' },
  { id: 'secret', name: 'Secret', color: '#3affd0' },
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
  { id: 'noir', name: 'Flocko Ombre', icon: '🖤', rar: 1, mult: 7, look: { tint: 0x4a4a5a, aura: 0x7777aa } },
  { id: 'bebe', name: 'Bébé Flocko', icon: '🍼', rar: 1, mult: 8, look: { scale: 0.8, tint: 0xfff0b0 } },
  { id: 'grand', name: 'Grand Flocko', icon: '💪', rar: 1, mult: 10, look: { scale: 1.3 } },

  { id: 'glace', name: 'Flocko Glace', icon: '🧊', rar: 2, mult: 35, look: { tint: 0x9ff0ff, glow: 0x1f9ac0, aura: 0x74eaff } },
  { id: 'lave', name: 'Flocko Lave', icon: '🌋', rar: 2, mult: 40, look: { tint: 0xff7a3a, glow: 0xc23200, horns: 0xe94b24 } },
  { id: 'voiture', name: 'Flocko Voiture', icon: '🚗', rar: 2, mult: 60, look: { car: true, scale: 1.15 } },
  { id: 'ninja', name: 'Flocko Ninja', icon: '🥷', rar: 2, mult: 80, look: { tint: 0x34364e, scarf: 0xe5484d, mask: 0x171724 } },

  { id: 'dore', name: 'Flocko Doré', icon: '👑', rar: 3, mult: 200, look: { gold: true, scale: 1.2, crown: 0xffd75a } },
  { id: 'cyber', name: 'Flocko Cyber', icon: '🤖', rar: 3, mult: 250, look: { tint: 0x33ffd0, glow: 0x00a884, scale: 1.2, aura: 0x33ffd0 } },
  { id: 'voiture-or', name: 'Flocko Voiture Or', icon: '🏎️', rar: 3, mult: 400, look: { car: true, gold: true, scale: 1.25 } },
  { id: 'ange', name: 'Flocko Ange', icon: '😇', rar: 3, mult: 650, look: { tint: 0xfff1d2, wings: 0xffe6a3, halo: 0xffd75a } },
  { id: 'demon', name: 'Flocko Démon', icon: '😈', rar: 3, mult: 800, look: { tint: 0x8e334b, horns: 0xff4b54, wings: 0x6b203e, aura: 0xff344f } },

  { id: 'mega', name: 'Méga Flocko', icon: '🗿', rar: 4, mult: 1500, look: { scale: 1.8, tint: 0xff9f9f, glow: 0x7a1010 } },
  { id: 'arc', name: 'Flocko Arc-en-ciel', icon: '🌈', rar: 4, mult: 2200, look: { rainbow: true, scale: 1.5, halo: 0xffffff } },
  { id: 'galaxie', name: 'Flocko Galaxie', icon: '🌌', rar: 4, mult: 3000, look: { tint: 0x6a4aff, glow: 0x3a1aff, scale: 1.6, aura: 0x654bff, halo: 0x8adfff } },
  { id: 'dragon', name: 'Flocko Dragon', icon: '🐉', rar: 4, mult: 8000, look: { tint: 0x39a77c, horns: 0xe8c06a, wings: 0x216d59, scarf: 0xe85a3b } },
  { id: 'neon', name: 'Flocko Néon', icon: '💠', rar: 4, mult: 12000, look: { tint: 0x6bfff1, glow: 0x16b9ff, aura: 0x18eaff, halo: 0x9dffff } },

  { id: 'roi', name: 'Roi Flocko', icon: '🤴', rar: 5, mult: 20000, look: { rainbow: true, gold: true, scale: 2.1, crown: 0xffd75a, halo: 0xffffff } },
  { id: 'voiture-arc', name: 'Flocko Voiture Arc-en-ciel', icon: '🦄', rar: 5, mult: 60000, look: { car: true, rainbow: true, scale: 1.7 } },
  { id: 'celeste', name: 'Flocko Céleste', icon: '🌟', rar: 5, mult: 80000, look: { tint: 0xfff4bd, wings: 0xffffff, crown: 0xffdf70, halo: 0xffef9c, aura: 0xffe7a1, scale: 1.35 } },
  { id: 'void', name: 'Flocko du Néant', icon: '🪐', rar: 5, mult: 120000, look: { tint: 0x39305f, glow: 0x7c49ff, horns: 0xb18aff, halo: 0x9c6aff, aura: 0x7142e8, scale: 1.5 } },
  { id: 'titan', name: 'Flocko Titan', icon: '🦾', rar: 5, mult: 180000, look: { tint: 0x65768a, glow: 0x9fbad7, scale: 2.0, aura: 0x8db6de } },
  { id: 'phoenix', name: 'Flocko Phénix', icon: '🔥', rar: 5, mult: 240000, look: { tint: 0xff8a35, glow: 0xff3d16, wings: 0xffb33e, halo: 0xffdf70, aura: 0xff5d20 } },
  { id: 'ufo', name: 'Flocko OVNI', icon: '🛸', rar: 5, mult: 320000, look: { tint: 0x7be6d6, glow: 0x29b9dc, halo: 0xc3ffff, aura: 0x45dfff, scale: 1.35 } },
  { id: 'samourai', name: 'Flocko Samouraï', icon: '🥷', rar: 5, mult: 450000, look: { tint: 0x9d2638, scarf: 0xe7bd7a, horns: 0xe7bd7a, mask: 0x20202a, scale: 1.4 } },
  { id: 'pirate', name: 'Flocko Pirate', icon: '🏴‍☠️', rar: 5, mult: 600000, look: { tint: 0x4f6b83, scarf: 0x9b392b, crown: 0xc99a44, scale: 1.45 } },
  { id: 'glitch', name: 'Flocko Glitch', icon: '👾', rar: 5, mult: 800000, look: { tint: 0x56ffb7, glow: 0xff3de2, aura: 0x9a51ff, halo: 0xffffff, scale: 1.55 } },
  { id: 'infinity', name: 'Flocko Infini', icon: '♾️', rar: 5, mult: 1200000, look: { rainbow: true, gold: true, halo: 0xffffff, aura: 0x9b8cff, scale: 1.8 } },
  { id: 'abyss', name: 'Flocko Abyssal', icon: '🐙', rar: 5, mult: 1800000, look: { tint: 0x252044, glow: 0x8e4cff, horns: 0x5be5e7, wings: 0x40306d, aura: 0x874dff, scale: 1.7 } },
];
export const NV = VARIANTS.length;
/** Durée d'un cycle de fabrication : les compagnons rares optimisent légèrement les machines. */
export const productionCycle = (S, v) => Math.max(1.7, (8 / (1 + 0.22 * S.up.toiletSpeed)) * (1 - 0.045 * VARIANTS[v].rar));
/** Valeur du colis produit. Les pets les plus puissants augmentent la valeur, pas une mécanique de clic répétitif. */
export const productValue = (S, v) => Math.max(1, Math.round(28 * Math.sqrt(VARIANTS[v].mult) * cashMult(S) * (1 + 0.12 * S.up.manual)));

/* odds : poids de chaque rareté pour le pack */
export const PACKS = [
  { id: 'bois', name: 'Capsule Débutant', icon: '📦', cost: 250, color: 0xc08a4a, odds: [78, 19, 2.6, 0.4, 0, 0], blurb: 'La capsule idéale pour lancer ton atelier.' },
  { id: 'or', name: 'Capsule Industrielle', icon: '🎁', cost: 15000, color: 0xffc83a, odds: [30, 45, 20, 4.5, 0.5, 0], blurb: 'Des compagnons rares et épiques.' },
  { id: 'cosmique', name: 'Capsule Cosmique', icon: '🌌', cost: 900000, color: 0x7a4aff, odds: [0, 25, 45, 25, 4.5, 0.5], blurb: 'Des Flockos puissants, jusque mythiques.' },
  { id: 'celeste', name: 'Capsule Céleste', icon: '✨', cost: 60000000, color: 0x55dbe8, odds: [0, 0, 0, 10, 52, 38], blurb: 'Les compagnons les plus rares de l’usine.' },
];

export const UPGRADES = [
  { id: 'luck', icon: '🍀', name: 'Chance de capsule', desc: 'Augmente les chances de trouver des compagnons rares.', base: 4500, mult: 2.35, max: 12 },
  { id: 'toiletSpeed', icon: '⚙️', name: 'Chaîne turbo', desc: 'Réduit le temps de fabrication de toutes tes lignes.', base: 850, mult: 2.05, max: 25 },
  { id: 'cashMult', icon: '💼', name: 'Contrats premium', desc: 'Augmente la valeur de chaque colis vendu.', base: 2500, mult: 2.2, max: 40 },
  { id: 'register', icon: '📦', name: 'Entrepôt XXL', desc: 'Double la capacité de stockage des colis.', base: 650, mult: 2.25, max: 14 },
  { id: 'manual', icon: '🚀', name: 'Emballage expert', desc: 'Augmente la valeur des colis fabriqués.', base: 900, mult: 2.15, max: 20 },
  { id: 'hands', icon: '💖', name: 'Lien avec les Flockos', desc: 'Prolonge le bonus de production obtenu en câlinant tes compagnons.', base: 2000, mult: 2.05, max: 15 },
  { id: 'magnet', icon: '🚚', name: 'Expédition automatique', desc: 'Les colis sont vendus directement, sans passer par l’entrepôt.', base: 90000000, mult: 1, max: 1 },
  { id: 'pet', icon: '🧑‍🏭', name: 'Chef d’atelier Flocko', desc: 'Un manager augmente de 25 % toute ta production.', base: 25000000, mult: 1, max: 1 },
];

export const upgradeCost = (u, lvl) => Math.round(u.base * Math.pow(u.mult, lvl));
export const rebirthCost = (r) => 25e6 * Math.pow(5, r);

export function freshState() {
  const S = {
    v: 2, name: '', cash: 150, runEarned: 0, lifetime: 0, rebirths: 0,
    slots: START_SLOTS,
    stations: Array(NS).fill(-1),                      // compagnon affecté à chaque ligne (-1 = vide)
    inv: Array(NV).fill(0),                            // exemplaires possédés de chaque variante
    freeAt: 0,                                         // moment (ms) où le prochain pack gratuit est prêt
    up: Object.fromEntries(UPGRADES.map((u) => [u.id, 0])),
    register: 0, look: 0, mute: false, lastSeen: Date.now(), taxRate: 0, taxGames: 0,
    boostUntil: 0, boostReadyAt: 0, dailyAt: 0, dailyStreak: 0,
    stats: { produced: 0, pets: 0, opened: 0, golden: 0 },
    parkourWins: 0, parkourBestMs: 0, parkourCheckpoint: 0, seasonPoints: 0,
    quests: [],
  };
  S.inv[0] = 1; S.stations[0] = 0;                     // premier compagnon déjà affecté à une ligne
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
  // cohérence : on ne peut placer que ce qu'on possède, sur des lignes débloquées
  const used = Array(NV).fill(0);
  S.stations = S.stations.map((v, k) => { if (v < 0 || k >= S.slots || used[v] >= S.inv[v]) return -1; used[v]++; return v; });
  if (isNum(raw.freeAt)) S.freeAt = Math.max(0, raw.freeAt);
  if (isNum(raw.boostUntil)) S.boostUntil = Math.max(0, raw.boostUntil);
  if (isNum(raw.boostReadyAt)) S.boostReadyAt = Math.max(0, raw.boostReadyAt);
  if (isNum(raw.dailyAt)) S.dailyAt = Math.max(0, raw.dailyAt);
  if (isNum(raw.dailyStreak)) S.dailyStreak = Math.max(0, Math.min(7, Math.floor(raw.dailyStreak)));
  if (isNum(raw.taxRate)) S.taxRate = Math.max(0, Math.min(50, Math.floor(raw.taxRate)));
  if (isNum(raw.taxGames)) S.taxGames = Math.max(0, Math.min(3, Math.floor(raw.taxGames)));
  if (raw.up && typeof raw.up === 'object') for (const u of UPGRADES) if (isNum(raw.up[u.id])) S.up[u.id] = Math.min(u.max, Math.max(0, Math.floor(raw.up[u.id])));
  S.look = isNum(raw.look) ? Math.max(0, Math.min(5, Math.floor(raw.look))) : 0;
  S.mute = !!raw.mute;
  if (isNum(raw.parkourWins)) S.parkourWins = Math.max(0, Math.min(1e7, Math.floor(raw.parkourWins)));
  if (isNum(raw.parkourBestMs)) S.parkourBestMs = Math.max(0, Math.min(30 * 60 * 1000, Math.floor(raw.parkourBestMs)));
  if (isNum(raw.parkourCheckpoint)) S.parkourCheckpoint = Math.max(0, Math.min(11, Math.floor(raw.parkourCheckpoint)));
  if (isNum(raw.seasonPoints)) S.seasonPoints = Math.max(0, Math.min(1e9, Math.floor(raw.seasonPoints)));
  if (isNum(raw.lastSeen)) S.lastSeen = raw.lastSeen;
  if (raw.stats && typeof raw.stats === 'object') for (const k of Object.keys(S.stats)) if (isNum(raw.stats[k])) S.stats[k] = Math.max(0, raw.stats[k]);
  if (Array.isArray(raw.quests)) S.quests = raw.quests.filter((q) => q && QUEST_TYPES.includes(q.type) && isNum(q.target) && isNum(q.p) && isNum(q.reward)).slice(0, 3).map((q) => ({ type: q.type, target: q.target, p: Math.min(q.p, q.target), reward: q.reward }));
  return S;
}

/* ---------- collection ---------- */
export const collectionCount = (S) => S.inv.reduce((n, c) => n + (c > 0 ? 1 : 0), 0);
export const placedCount = (S, v) => S.stations.reduce((n, x) => n + (x === v ? 1 : 0), 0);
/** exemplaires qu'on peut vendre : on garde toujours 1 exemplaire en collection, et ceux qui sont placés */
export const sellable = (S, v) => Math.max(0, S.inv[v] - Math.max(1, placedCount(S, v)));
export const sellValue = (v) => Math.round(8 * Math.pow(VARIANTS[v].mult, 0.85) * (1 + VARIANTS[v].rar));
/** place un Flocko : sur la première ligne débloquée vide, sinon à la place du moins rentable (si on fait mieux). Renvoie l'index ou -1. */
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
/** remplit les lignes débloquées avec les meilleurs Flockos possédés */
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
export const freePackReady = (S, now = Date.now()) => now >= S.freeAt;
export const freePackIn = (S, now = Date.now()) => Math.max(0, S.freeAt - now);

/* ---------- économie ---------- */
export const collectionMult = (S) => 1 + 0.04 * collectionCount(S);
export const cashMult = (S) => (1 + 0.3 * S.up.cashMult) * (1 + 0.5 * S.rebirths) * (S.up.pet ? 1.25 : 1) * collectionMult(S);
export const registerCap = (S) => 1500 * Math.pow(2, S.up.register);

export function incomePerSec(S) {
  let total = 0;
  S.stations.forEach((v) => { if (v >= 0) total += productValue(S, v) / productionCycle(S, v); });
  return total * (S.boostUntil > Date.now() ? 2 : 1);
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
const QUEST_TYPES = ['produce', 'open', 'pet', 'earn', 'mini', 'event'];
export function newQuest(S, rnd = Math.random) {
  const per = Math.max(1, incomePerSec(S));
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const type = pick(['produce', 'produce', 'open', 'pet', 'earn', 'mini', 'event']);
  const target = type === 'produce' ? pick([20, 40, 80, 150])
    : type === 'open' ? pick([3, 5, 8])
    : type === 'pet' ? pick([5, 10, 15])
    : type === 'earn' ? Math.round(per * pick([180, 360, 600]))
    : type === 'mini' ? pick([1, 2, 3])
    : type === 'event' ? pick([1, 2]) : 1;
  const factor = type === 'earn' ? 30
    : type === 'open' ? 40 + target * 15
    : type === 'produce' ? 35 + target * 1.1
    : type === 'pet' ? 35 + target * 6
    : type === 'mini' ? 55 * target
    : 45 * target;
  const reward = Math.max(150, Math.round(per * factor));
  return { type, target, p: 0, reward };
}
export function questText(q) {
  return {
    produce: 'Fabrique ' + q.target + ' colis',
    open: 'Ouvre ' + q.target + ' capsules',
    pet: 'Câline ' + q.target + ' fois un Flocko',
    earn: 'Gagne ' + fmt(q.target) + ' 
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


/** Récompense quotidienne : une fois toutes les 24 h, avec un bonus de série plafonné à 7 jours. */
export const dailyReady = (S, now = Date.now()) => !S.dailyAt || now - S.dailyAt >= 24 * 60 * 60 * 1000;
export const dailyRemaining = (S, now = Date.now()) => Math.max(0, 24 * 60 * 60 * 1000 - (now - S.dailyAt));
export function claimDailyReward(S, now = Date.now(), rnd = Math.random) {
  if (!dailyReady(S, now)) return null;
  S.dailyStreak = S.dailyAt && now - S.dailyAt < 48 * 60 * 60 * 1000 ? Math.min(7, S.dailyStreak + 1) : 1;
  S.dailyAt = now;
  const cash = Math.round(180 * Math.pow(1.32, S.dailyStreak - 1));
  let pet = -1;
  if (S.dailyStreak % 3 === 0) {
    pet = rollPack(S, PACKS[1], rnd);
    S.inv[pet] = Math.min(9999, S.inv[pet] + 1);
  }
  return { cash, streak: S.dailyStreak, pet };
}

/** Renaissance : on garde les pets, le prestige, les stats et les récompenses quotidiennes ; les lignes et améliorations repartent à zéro. */
export function rebirth(S) {
  const keep = { name: S.name, lifetime: S.lifetime, rebirths: S.rebirths + 1, stats: S.stats, mute: S.mute, look: S.look, pet: S.up.pet, inv: S.inv.slice(), freeAt: S.freeAt, dailyAt: S.dailyAt, dailyStreak: S.dailyStreak, taxRate: S.taxRate, taxGames: S.taxGames };
  const N = freshState();
  Object.assign(N, keep); N.up.pet = keep.pet; N.quests = [];
  autoEquip(N);
  return N;
}
,
    mini: 'Remporte ' + q.target + ' mini-jeu(x)',
    event: 'Participe à ' + q.target + ' événement(s)',
  }[q.type] || 'Contrat Flocko';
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


/** Récompense quotidienne : une fois toutes les 24 h, avec un bonus de série plafonné à 7 jours. */
export const dailyReady = (S, now = Date.now()) => !S.dailyAt || now - S.dailyAt >= 24 * 60 * 60 * 1000;
export const dailyRemaining = (S, now = Date.now()) => Math.max(0, 24 * 60 * 60 * 1000 - (now - S.dailyAt));
export function claimDailyReward(S, now = Date.now(), rnd = Math.random) {
  if (!dailyReady(S, now)) return null;
  S.dailyStreak = S.dailyAt && now - S.dailyAt < 48 * 60 * 60 * 1000 ? Math.min(7, S.dailyStreak + 1) : 1;
  S.dailyAt = now;
  const cash = Math.round(180 * Math.pow(1.32, S.dailyStreak - 1));
  let pet = -1;
  if (S.dailyStreak % 3 === 0) {
    pet = rollPack(S, PACKS[1], rnd);
    S.inv[pet] = Math.min(9999, S.inv[pet] + 1);
  }
  return { cash, streak: S.dailyStreak, pet };
}

/** Renaissance : on garde les pets, le prestige, les stats et les récompenses quotidiennes ; les lignes et améliorations repartent à zéro. */
export function rebirth(S) {
  const keep = { name: S.name, lifetime: S.lifetime, rebirths: S.rebirths + 1, stats: S.stats, mute: S.mute, look: S.look, pet: S.up.pet, inv: S.inv.slice(), freeAt: S.freeAt, dailyAt: S.dailyAt, dailyStreak: S.dailyStreak, taxRate: S.taxRate, taxGames: S.taxGames };
  const N = freshState();
  Object.assign(N, keep); N.up.pet = keep.pet; N.quests = [];
  autoEquip(N);
  return N;
}
