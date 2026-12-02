'use strict';
// Thème visuel de FlockoBall : ajoute foot-theme.css à la fin de foot.css et allège les textes du menu.
const fs = require('node:fs');
const path = require('node:path');
const targetDir = path.resolve(process.argv[2] || '');
const marker = '/* FLOCKOBALL THEME V7';
const cssFile = path.join(targetDir, 'public/foot/foot.css');
let css = fs.readFileSync(cssFile, 'utf8');
if (!css.includes(marker)) fs.writeFileSync(cssFile, css.trimEnd() + '\n\n' + fs.readFileSync(path.join(__dirname, 'foot-theme.css'), 'utf8'));
const ball = '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><clipPath id="fbc"><circle cx="32" cy="30" r="22"/></clipPath><radialGradient id="fbg" cx=".35" cy=".3"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d1d5db"/></radialGradient></defs><ellipse cx="32" cy="57" rx="20" ry="4.5" fill="#16a34a"/><ellipse cx="32" cy="57" rx="13" ry="2.5" fill="#4ade80"/><circle cx="32" cy="30" r="22" fill="url(#fbg)"/><g clip-path="url(#fbc)" fill="#1e1b4b"><path d="M32 22l8 6-3 9H27l-3-9z"/><circle cx="32" cy="6" r="6"/><circle cx="55" cy="23" r="6"/><circle cx="46" cy="52" r="6"/><circle cx="18" cy="52" r="6"/><circle cx="9" cy="23" r="6"/></g><circle cx="32" cy="30" r="22" fill="none" stroke="#1e1b4b" stroke-width="2.5"/></svg>';
const htmlFile = path.join(targetDir, 'public/foot/index.html');
let html = fs.readFileSync(htmlFile, 'utf8');
const swaps = [
  ['<h1 class="flockoball-title"><span>FLOCKO</span>', '<h1 class="flockoball-title">' + ball + '<span>FLOCKO</span>'],
  [/<p class="sub">Comme HaxBall[^<]*<\/p>/, '<p class="sub">Football 2D · Multijoueur</p>'],
  ['<b>HÉBERGER UN SALON</b><span>Crée ton espace de jeu</span>', '<b>🏟️ Créer un salon</b>'],
  ['<b>REJOINDRE UN SALON</b>', '<b>🔑 Rejoindre</b>'],
  ['Liste des salons publics', 'Salons publics'],
  ['<summary>Commandes et règles</summary>', '<summary>🎮 Commandes</summary>'],
  [/<small>Seul l’hôte[^<]*<\/small>/, '<small>Réservé à l’hôte</small>'],
  ['<h3>ROUGES</h3>', '<h3>🔴 ROUGES</h3>'],
  ['<h3>SPECTATEURS</h3>', '<h3>👀 SPECTATEURS</h3>'],
  ['<h3>BLEUS</h3>', '<h3>🔵 BLEUS</h3>']
];
for (const [before, after] of swaps) html = html.replace(before, after);
html = html.replace('<link rel="preconnect" href="https://fonts.googleapis.com">', '');
if (!html.includes('fonts.googleapis.com/css2')) html = html.replace('</head>', '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700;800&display=swap" rel="stylesheet></head>');
fs.writeFileSync(htmlFile, html);
console.log('Flocko Foot : thème visuel V7 appliqué.');
