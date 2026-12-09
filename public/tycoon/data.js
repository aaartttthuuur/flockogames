/* Données et économie de Toilettes Tycoon (pur JS, sans DOM : testable sous Node). */

export const NS = 8;                                   // nombre d'emplacements de toilettes
export const STATION_COST = [0, 60, 300, 1500, 8000, 40000, 200000, 1000000];
export const TIERS = [                                 // tous les mangeurs sont le perso : plus grand, doré, en voiture…
  { id: 'perso', name: 'Perso', icon: '🧑', mult: 1, eat: 1.6, cost: 0, scale: 1 },
  { id: 'grand', name: 'Grand Perso', icon: '💪', mult: 3, eat: 1.2, cost: 250, scale: 1.25 },
  { id: 'car', name: 'Voiture-Perso', icon: '🚗', mult: 10, eat: 0.9, cost: 2500, scale: 1.2 },
  { id: 'gold', name: 'Perso doré', icon: '👑', mult: 40, eat: 0.7, cost: 30000, scale: 1.45 },
  { id: 'mega', name: 'Méga-Perso', icon: '🗿', mult: 150, eat: 0.5, cost: 300000, scale: 1.8 },
  { id: 'king', name: 'Roi des Toilettes', icon: '🌈', mult: 600, eat: 0.4, cost: 3000000, scale: 2.1 },
];
export const LINES = [
  { id: 'perso', name: 'Usine à Persos', icon: '🧑', unlock: 400, income: 1.5, interval: 9 },
  { id: 'car', name: 'Usine à Voitures-Perso', icon: '🚗', unlock: 5000, income: 6, interval: 12 },
  { id: 'dog', name: 'Élevage de Chiens fous', icon: '🐶', unlock: 25000, income: 20, interval: 15 },
];
export const UPGRADES = [
  { id: 'toiletSpeed', icon: '🚽', name: 'Chasse turbo', desc: '+25 % de vitesse de caca par niveau', base: 200, mult: 1.9, max: 25 },
  { id: 'cashMult', icon: '💵', name: 'Pourboires', desc: '+30 % de gains par niveau', base: 500, mult: 2.1, max: 40 },
  { id: 'factSpeed', icon: '🏭', name: 'Chaîne rapide', desc: '+30 % de vitesse des usines', base: 300, mult: 1.9, max: 20 },
  { id: 'park', icon: '🌳', name: 'Parc agrandi', desc: '+5 places dans le parc', base: 300, mult: 1.8, max: 14 },
  { id: 'register', icon: '🧾', name: 'Grande caisse', desc: 'Capacité de la caisse x2', base: 150, mult: 2.2, max: 14 },
  { id: 'manual', icon: '💪', name: 'Gros pousseur', desc: 'Les cacas poussés à la main rapportent +50 %', base: 100, mult: 1.8, max: 20 },
  { id: 'hands', icon: '✋', name: 'Mains douces', desc: 'Les câlins rapportent plus de pourboires', base: 400, mult: 1.8, max: 15 },
  { id: 'magnet', icon: '🧲', name: 'Aimant à billets', desc: 'Les gains vont directement dans ton portefeuille', base: 20000, mult: 1, max: 1 },
  { id: 'pet', icon: '🐕', name: 'Chien fou de compagnie', desc: 'Un chien fou aux langues partout te suit (+25 % de gains)', base: 5000, mult: 1, max: 1 },
];

export const upgradeCost = (u, lvl) => Math.round(u.base * Math.pow(u.mult, lvl));
export const tierCost = (tier, k) => Math.round(TIERS[tier].cost * Math.pow(1.5, k));
export const rebirthCost = (r) => 2e6 * Math.pow(4, r);

export function freshState() {
  return {
    v: 1, name: '', cash: 50, runEarned: 0, lifetime: 0, rebirths: 0,
    stations: [0, -1, -1, -1, -1, -1, -1, -1],         // palier du mangeur, -1 = pas encore acheté
    lines: { perso: { owned: false, units: 0 }, car: { owned: false, units: 0 }, dog: { owned: false, units: 0 } },
    up: Object.fromEntries(UPGRADES.map((u) => [u.id, 0])),
    register: 0, look: 0, mute: false, lastSeen: Date.now(),
    stats: { eaten: 0, pets: 0, produced: 0, golden: 0 },
    quests: [],
  };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** Fusionne une sauvegarde (non fiable) dans un état neuf, en bornant tout. */
export function loadState(raw) {
  const S = freshState();
  if (!raw || typeof raw !== 'object') return S;
  for (const k of ['cash', 'runEarned', 'lifetime', 'register']) if (isNum(raw[k]) && raw[k] >= 0) S[k] = Math.min(raw[k], 1e18);
  if (isNum(raw.rebirths)) S.rebirths = Math.min(1000, Math.max(0, Math.floor(raw.rebirths)));
  if (typeof raw.name === 'string') S.name = raw.name.slice(0, 16);
  if (Array.isArray(raw.stations)) S.stations = S.stations.map((d, i) => (isNum(raw.stations[i]) ? Math.max(-1, Math.min(TIERS.length - 1, Math.floor(raw.stations[i]))) : d));
  if (S.stations[0] < 0) S.stations[0] = 0;
  if (raw.lines && typeof raw.lines === 'object') for (const l of LINES) { const r = raw.lines[l.id]; if (r) S.lines[l.id] = { owned: !!r.owned, units: isNum(r.units) ? Math.min(500, Math.max(0, Math.floor(r.units))) : 0 }; }
  if (raw.up && typeof raw.up === 'object') for (const u of UPGRADES) if (isNum(raw.up[u.id])) S.up[u.id] = Math.min(u.max, Math.max(0, Math.floor(raw.up[u.id])));
  S.look = isNum(raw.look) ? Math.max(0, Math.min(5, Math.floor(raw.look))) : 0;
  S.mute = !!raw.mute;
  if (isNum(raw.lastSeen)) S.lastSeen = raw.lastSeen;
  if (raw.stats && typeof raw.stats === 'object') for (const k of Object.keys(S.stats)) if (isNum(raw.stats[k])) S.stats[k] = Math.max(0, raw.stats[k]);
  if (Array.isArray(raw.quests)) S.quests = raw.quests.filter((q) => q && ['eat', 'produce', 'pet', 'earn'].includes(q.type) && isNum(q.target) && isNum(q.p) && isNum(q.reward)).slice(0, 3).map((q) => ({ type: q.type, target: q.target, p: Math.min(q.p, q.target), reward: q.reward }));
  return S;
}

export const cashMult = (S) => (1 + 0.3 * S.up.cashMult) * (1 + 0.5 * S.rebirths) * (S.up.pet ? 1.25 : 1);
export const poopPeriod = (S) => 4 / (1 + 0.25 * S.up.toiletSpeed);
export const stationCycle = (S, tier) => Math.max(poopPeriod(S), TIERS[tier].eat + 0.4);
export const poopValue = (S, tier) => 4 * TIERS[tier].mult * cashMult(S);
export const manualMult = (S) => 2 * (1 + 0.5 * S.up.manual);
export const unitRate = (S, lineId) => LINES.find((l) => l.id === lineId).income * cashMult(S);
export const registerCap = (S) => 1500 * Math.pow(2, S.up.register);
export const parkCap = (S) => 10 + 5 * S.up.park;
export const lineInterval = (S, l) => l.interval / (1 + 0.3 * S.up.factSpeed);
export const totalUnits = (S) => LINES.reduce((n, l) => n + S.lines[l.id].units, 0);
export const petTip = (S, lineId) => unitRate(S, lineId) * 8 * (1 + 0.5 * S.up.hands);

export function incomePerSec(S) {
  let r = 0;
  S.stations.forEach((t) => { if (t >= 0) r += poopValue(S, t) / stationCycle(S, t); });
  for (const l of LINES) r += S.lines[l.id].units * unitRate(S, l.id);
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

export function newQuest(S, rnd = Math.random) {
  const per = Math.max(1, incomePerSec(S));
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const type = pick(['eat', 'eat', 'produce', 'pet', 'earn']);
  const target = type === 'eat' ? pick([10, 25, 50, 100]) : type === 'produce' ? pick([2, 4, 8]) : type === 'pet' ? pick([3, 6, 10]) : Math.round(per * pick([90, 180, 300]));
  const reward = Math.max(60, Math.round(per * (type === 'earn' ? 60 : 45 + target * (type === 'eat' ? 1 : 12))));
  return { type, target, p: 0, reward };
}
export function questText(q) {
  return { eat: `Fais manger ${q.target} cacas`, produce: `Produis ${q.target} unités à l’usine`, pet: `Câline ${q.target} unités du parc`, earn: `Gagne ${fmt(q.target)} $` }[q.type];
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

/** Remise à zéro pour une renaissance : garde le prestige, le chien, les stats et le pseudo. */
export function rebirth(S) {
  const keep = { name: S.name, lifetime: S.lifetime, rebirths: S.rebirths + 1, stats: S.stats, mute: S.mute, look: S.look, pet: S.up.pet };
  const N = freshState();
  Object.assign(N, keep); N.up.pet = keep.pet;
  N.quests = [];
  return N;
}
