// Règles partagées par le client et le serveur (aucune dépendance).

export const MODES = {
  conquest: {
    id: 'conquest', name: 'Conquête', maxPlayers: 12, teams: true,
    duration: 8 * 60, scoreToWin: 250, zonePoints: 1, killPoints: 4,
    zoneRadius: 5.5, zoneMove: 60, zoneWarn: 10, respawn: 4, hp: 100, regenDelay: 5, regenRate: 20,
  },
  brawl: {
    id: 'brawl', name: 'Baston', maxPlayers: 12, teams: false,
    duration: 5 * 60, koPoints: 1, ejectPoints: 2, respawn: 2, koTime: 3, ejectCredit: 8,
  },
};

export const END_PAUSE = 10; // secondes d'écran de fin avant la partie suivante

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

// Gants de Baston : on monte de rareté selon le score (KO = 1, éjection = 2).
export const GLOVES = [
  { name: 'Gants de base', rarity: 'Commun', min: 0, power: 1, color: 0xe8e8e8 },
  { name: 'Gants en cuir', rarity: 'Rare', min: 3, power: 1.25, color: 0x3b82f6 },
  { name: 'Gants de boxe', rarity: 'Épique', min: 6, power: 1.5, color: 0xa855f7 },
  { name: 'Gants dorés', rarity: 'Légendaire', min: 10, power: 1.8, color: 0xfbbf24 },
  { name: 'Gants cosmiques', rarity: 'Mythique', min: 15, power: 2.2, color: 0xff3d8b },
];
export function gloveFor(score) {
  let g = GLOVES[0];
  for (const x of GLOVES) if (score >= x.min) g = x;
  return g;
}

export const PUNCH = { range: 2.4, cooldown: 0.42, knock: 9, lift: 4.5, dizzy: 24, dizzyDecay: 10, stun: 0.45 };

// Indicateurs d'état envoyés à 20 Hz (bits)
export const F = { CROUCH: 1, ADS: 2, DEAD: 4, KO: 8, PUNCH: 16, RELOAD: 32, FLY: 64, AIR: 128 };
