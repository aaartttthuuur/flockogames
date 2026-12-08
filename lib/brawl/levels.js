'use strict';

// Niveaux de Flocko Baston. Chaque boîte : [cx, cy, cz, sx, sy, sz] (centre et taille, en mètres) + options.
//  k     : aspect côté client (beton, metal, bois, tapis, glace, brique, corde, verre)
//  move  : plateforme mobile { ax: 'x'|'y'|'z', amp, period, phase }
//  belt  : surface roulante [vx, vz] (m/s)
//  fr    : frottement (1 par défaut, glace ≈ 0.08)
//  deco  : rendu seulement, pas de collision
// Tomber sous KILL_Y élimine le combattant.

const KILL_Y = -12;

const LEVELS = [
  {
    id: 'toit', name: 'Le Toit', sky: 'soir', cam: 0.6,
    boxes: [
      { b: [0, -0.5, 0, 16, 1, 12], k: 'beton' },
      { b: [0, 0.3, -6.15, 16, 0.6, 0.3], k: 'brique' },          // muret nord
      { b: [-8.15, 0.3, 0, 0.3, 0.6, 12.6], k: 'brique' },        // muret ouest
      { b: [5, 1.5, -3.5, 2, 3, 2], k: 'metal' },                 // château d'eau
      { b: [-4, 0.6, 3, 2.4, 1.2, 1.6], k: 'metal' },             // climatiseur
      { b: [-4.5, 1.25, -3.4, 3, 2.5, 2.4], k: 'brique' },        // cage d'escalier
      { b: [8.9, -1.95, 1, 1.8, 0.3, 7], k: 'bois' },             // échafaudage en contrebas
      { b: [0, 0.05, 6.5, 6, 0.1, 1], k: 'verre', deco: true },
    ],
    spawns: [[-6, 0, 1], [6, 0, 1], [0, 0, -4], [0, 0, 4], [-2, 0, -1], [2, 0, -1], [-6, 0, 5], [6, 0, 5], [3, 0, 3], [1.5, 0, -4.8]],
  },
  {
    id: 'grues', name: 'Les Grues', sky: 'jour', cam: 2.2,
    boxes: [
      { b: [-3.5, -0.25, 0, 8, 0.5, 8], k: 'metal' },
      { b: [-5.6, 0.75, -2.6, 2.6, 1.5, 2.4], k: 'bois' },        // conteneur
      { b: [1.1, -0.1, 0, 1.4, 0.2, 0.7], k: 'bois' },            // passerelle étroite
      { b: [5.3, -0.25, 0, 4.4, 0.5, 4.4], k: 'metal', move: { ax: 'z', amp: 4.5, period: 9, phase: 0 } },
      { b: [-3.5, 0.55, 3.85, 8, 0.12, 0.12], k: 'corde' },        // garde-corps sud
    ],
    spawns: [[-6, 0, 2], [-1, 0, 2], [-1, 0, -2], [-4, 0, -0.5], [5.3, 0, 0], [-6.5, 0, 0.5], [-2.5, 0, 2.5], [-2.5, 0, -2.8], [-0.5, 0, 0], [5.3, 0, 1.2]],
  },
  {
    id: 'tapis', name: 'Le Tapis', sky: 'usine', cam: 3.1,
    boxes: [
      { b: [0, -0.25, 0, 5, 0.5, 18], k: 'tapis', belt: [0, 1.7] },
      { b: [-4.2, -0.25, -2, 3, 0.5, 14], k: 'metal' },
      { b: [4.2, -0.25, -2, 3, 0.5, 14], k: 'metal' },
      { b: [0, 1.75, -9.5, 11.4, 4, 1], k: 'brique' },
      { b: [-4.2, 0.9, 0, 0.8, 1.8, 0.8], k: 'metal' },
      { b: [4.2, 0.9, -4, 0.8, 1.8, 0.8], k: 'metal' },
      { b: [-5.6, 0.45, -2, 0.12, 0.12, 14], k: 'corde' },
    ],
    spawns: [[0, 0, -6], [-4, 0, -6], [4, 0, -6], [-4, 0, 2], [4, 0, 2], [0, 0, -2], [-3.5, 0, -2], [3.5, 0, -2], [0, 0, -8], [4, 0, -8]],
  },
  {
    id: 'banquise', name: 'La Banquise', sky: 'neige', cam: 1.2,
    boxes: [
      { b: [0, -0.4, 0, 7, 0.8, 7], k: 'glace', fr: 0.12 },
      { b: [-6.5, -0.4, 2, 4, 0.8, 4], k: 'glace', fr: 0.12, move: { ax: 'x', amp: 1.2, period: 7, phase: 1 } },
      { b: [6.2, -0.4, -2.5, 4, 0.8, 4.5], k: 'glace', fr: 0.12, move: { ax: 'z', amp: 1.5, period: 8, phase: 2 } },
      { b: [1.5, 0.6, -1.5, 1.6, 1.2, 1.6], k: 'glace', fr: 0.3 },
      { b: [0, -6, 0, 60, 0.1, 60], k: 'eau', deco: true },
    ],
    spawns: [[-2, 0, -2], [2, 0, 2], [-2, 0, 2], [2, 0, -2.6], [-6.5, 0, 2], [6.2, 0, -2.5], [0, 0, 0], [-6.5, 0, 3.2], [6.2, 0, -1], [0, 0, 2.6]],
  },
  {
    id: 'ring', name: 'Le Ring', sky: 'nuit', cam: 0.8,
    boxes: [
      { b: [0, -0.3, 0, 8, 0.6, 8], k: 'ring' },
      { b: [-3.85, 0.7, -3.85, 0.3, 1.4, 0.3], k: 'metal' },
      { b: [3.85, 0.7, -3.85, 0.3, 1.4, 0.3], k: 'metal' },
      { b: [-3.85, 0.7, 3.85, 0.3, 1.4, 0.3], k: 'metal' },
      { b: [3.85, 0.7, 3.85, 0.3, 1.4, 0.3], k: 'metal' },
      { b: [0, 0.75, -3.85, 7.4, 0.08, 0.08], k: 'corde' },
      { b: [0, 1.15, -3.85, 7.4, 0.08, 0.08], k: 'corde' },
      { b: [-3.85, 0.75, 0, 0.08, 0.08, 7.4], k: 'corde' },
      { b: [-3.85, 1.15, 0, 0.08, 0.08, 7.4], k: 'corde' },
      { b: [0, -8, 0, 3, 15, 3], k: 'metal', deco: true },
    ],
    spawns: [[-2.5, 0, -2.5], [2.5, 0, 2.5], [-2.5, 0, 2.5], [2.5, 0, -2.5], [0, 0, -2.8], [0, 0, 2.8], [-2.8, 0, 0], [2.8, 0, 0], [-1, 0, 1], [1, 0, -1]],
  },
];

const LOBBY_ID = 'toit';
function levelById(id) { return LEVELS.find(l => l.id === id) || LEVELS[0]; }

module.exports = { LEVELS, KILL_Y, LOBBY_ID, levelById };
