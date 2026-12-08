// Règles partagées par le client et le serveur (aucune dépendance).

export const MODES = {
  conquest: {
    id: 'conquest', name: 'Conquête', maxPlayers: 12, teams: true,
    duration: 5 * 60, scoreRate: 0.52, zonePoints: 1, killPoints: 4,
    zoneRadius: 5.5, zoneMove: 60, zoneWarn: 10, respawn: 4, hp: 100, regenDelay: 5, regenRate: 20,
  },
  // Mêlée : combat physique à la première personne (simulation côté navigateur de l'hôte, voir public/nouveau/melee/)
  melee: { id: 'melee', name: 'Mêlée', maxPlayers: 8, teams: false, duration: 5 * 60 },
};

// Écran de fin de manche avant la manche suivante (secondes) : même valeur pour tous les modes
export const END_PAUSE = 15;

// ---------- Paramètres d'une partie (communs à Conquête et Mêlée, solo comme multijoueur) ----------
// duration : durée de la manche en secondes · maxPlayers : joueurs humains max · bots / botCount : adversaires de l'ordinateur
// (Mêlée seulement ; désactivés par défaut : on peut jouer uniquement contre de vrais joueurs).
export const DURATIONS = [180, 300, 600, 900];
export const BOT_LIMITS = { min: 1, max: 8, def: 3 };
export const PLAYER_LIMITS = { conquest: { min: 2, max: 12 }, melee: { min: 2, max: 8 } };
export const MODE_BOTS = { conquest: false, melee: true }; // le mode accepte-t-il des bots ?

const clampInt = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };

// Valide des paramètres venus du menu ou du réseau : valeurs inconnues → valeurs par défaut.
export function normalizeSettings(mode, raw) {
  const cfg = MODES[mode] || MODES.conquest, lim = PLAYER_LIMITS[cfg.id], r = raw && typeof raw === 'object' ? raw : {};
  const d = Number(r.duration);
  return {
    duration: DURATIONS.includes(d) ? d : DURATIONS.includes(cfg.duration) ? cfg.duration : 300,
    maxPlayers: clampInt(r.maxPlayers, lim.min, lim.max, cfg.maxPlayers),
    bots: MODE_BOTS[cfg.id] && r.bots === true,
    botCount: clampInt(r.botCount, BOT_LIMITS.min, BOT_LIMITS.max, BOT_LIMITS.def),
  };
}
// Score d'équipe à atteindre en Conquête : proportionnel à la durée choisie (250 points pour 8 minutes)
export const scoreToWin = (duration) => Math.max(5, Math.round((duration * MODES.conquest.scoreRate) / 5) * 5);

// Armes de Conquête. Les modèles 3D viennent d'Infection (/infection/models/weapons/w_*.glb).
// dmg : dégâts par balle · head : multiplicateur tête · rpm : cadence · range : portée max
// fall : [début, fin, multiplicateur minimal] de la baisse de dégâts avec la distance
export const WEAPONS = {
  m4: { name: 'M4', file: 'm4', slot: 0, dmg: 26, head: 1.8, rpm: 750, auto: true, mag: 30, reload: 2.2, range: 200, fall: [30, 70, 0.7], hip: 0.022, ads: 0.003, recoil: 0.011, zoom: 1.35, scale: 0.8, pitch: 1 },
  ak: { name: 'AK-47', file: 'ak', slot: 0, dmg: 31, head: 1.8, rpm: 600, auto: true, mag: 30, reload: 2.4, range: 200, fall: [30, 70, 0.7], hip: 0.026, ads: 0.004, recoil: 0.016, zoom: 1.35, scale: 0.8, pitch: 0.85 },
  smg: { name: 'Suomi', file: 'suomi', slot: 0, dmg: 20, head: 1.6, rpm: 900, auto: true, mag: 50, reload: 2.6, range: 120, fall: [12, 32, 0.55], hip: 0.018, ads: 0.006, recoil: 0.008, zoom: 1.25, scale: 0.82, pitch: 1.2 },
  shotgun: { name: 'Fusil à pompe', file: 'shotgun', slot: 0, dmg: 14, pellets: 8, head: 1.3, rpm: 70, auto: false, mag: 6, reload: 3.2, range: 45, fall: [7, 20, 0.3], hip: 0.065, ads: 0.05, recoil: 0.05, zoom: 1.15, scale: 0.72, pitch: 0.6 },
  sniper: { name: 'Sniper', file: 'sniper', slot: 0, dmg: 95, head: 2, rpm: 45, auto: false, mag: 5, reload: 3.0, range: 400, fall: [400, 400, 1], hip: 0.09, ads: 0.0, recoil: 0.06, zoom: 4, scale: 0.74, pitch: 0.7, scope: true },
  pistol: { name: 'Luger', file: 'luger', slot: 1, dmg: 28, head: 1.8, rpm: 380, auto: false, mag: 8, reload: 1.6, range: 90, fall: [15, 40, 0.6], hip: 0.02, ads: 0.006, recoil: 0.02, zoom: 1.2, scale: 1.05, pitch: 1.4, flip: true },
};
export const PRIMARIES = ['m4', 'ak', 'smg', 'shotgun', 'sniper'];

export function damageAt(w, dist, part) {
  const [a, b, min] = w.fall;
  const k = dist <= a ? 1 : dist >= b ? min : 1 - ((dist - a) / (b - a)) * (1 - min);
  return Math.round(w.dmg * k * (part === 'head' ? w.head : 1));
}

// Indicateurs d'état envoyés à 20 Hz (bits)
export const F = { CROUCH: 1, ADS: 2, DEAD: 4, RELOAD: 32, AIR: 128 };
