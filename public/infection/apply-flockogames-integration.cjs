'use strict';

// Run this script from the root of a fresh clone of aaartttthuuur/flockojack.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const bundle = __dirname;
const root = process.cwd();
const mustExist = ['package.json', 'server.js', 'public/index.html', 'public/home.css'];
for (const rel of mustExist) {
  if (!fs.existsSync(path.join(root, rel))) {
    throw new Error(`Lance ce script depuis la racine du dépôt FlockoGames ; fichier absent : ${rel}`);
  }
}

for (const rel of ['server.js', 'package.json', 'infection-integration.js']) {
  fs.copyFileSync(path.join(bundle, rel), path.join(root, rel));
}
fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
fs.copyFileSync(path.join(bundle, 'tools', 'prepare-infection.cjs'), path.join(root, 'tools', 'prepare-infection.cjs'));
fs.cpSync(path.join(bundle, 'infection-source'), path.join(root, 'infection-source'), { recursive: true, force: true });

const htmlPath = path.join(root, 'public', 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const marker = '    </section>\n    <section class="footer-note">';
const cards = fs.readFileSync(path.join(bundle, 'home-cards.html'), 'utf8');
if (!html.includes('/infection/')) {
  if (!html.includes(marker)) throw new Error('Repère de la page d’accueil introuvable ; aucune modification HTML appliquée.');
  html = html.replace(marker, `${cards}${marker}`);
  html = html.replace('poker, blackjack et simulation boursière multijoueur.', 'poker, blackjack, simulation boursière, FPS Infection et football multijoueur.');
  fs.writeFileSync(htmlPath, html);
}

const cssPath = path.join(root, 'public', 'home.css');
let css = fs.readFileSync(cssPath, 'utf8');
const extraCss = fs.readFileSync(path.join(bundle, 'home-infection.css'), 'utf8');
if (!css.includes('.infection-art')) fs.writeFileSync(cssPath, `${css.trimEnd()}\n\n${extraCss}`);

const readmePath = path.join(root, 'README.md');
const readmeAddition = fs.readFileSync(path.join(bundle, 'README-addition.md'), 'utf8');
if (fs.existsSync(readmePath)) {
  let readme = fs.readFileSync(readmePath, 'utf8');
  if (!readme.includes('## Infection Survival et Flocko Foot')) {
    readme = `${readme.trimEnd()}\n\n${readmeAddition}`;
    fs.writeFileSync(readmePath, readme);
  }
}

console.log('Fichiers intégrés. Exécute maintenant : npm install puis npm start');
console.log('Routes : /infection/ et /infection/foot/');
