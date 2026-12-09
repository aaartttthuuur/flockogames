'use strict';

// Décode les blocs versionnés de l'archive puis prépare l'arborescence ESM du jeu.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const sourceDir = path.join(root, 'infection-source');
const targetDir = path.join(root, 'infection-runtime');
const chunks = fs.readdirSync(sourceDir)
  .filter((name) => /^part-\d{3}\.b64$/.test(name))
  .sort();
if (!chunks.length) throw new Error('Archive Infection Survival absente : infection-source/part-XXX.b64');

for (let i = 0; i < chunks.length; i++) {
  const expected = `part-${String(i).padStart(3, '0')}.b64`;
  if (chunks[i] !== expected) throw new Error(`Bloc manquant ou mal nommé : ${expected}`);
}

const encoded = chunks.map((name) => fs.readFileSync(path.join(sourceDir, name), 'utf8').trim()).join('');
if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('Archive Infection Survival : base64 invalide');
const archive = Buffer.from(encoded, 'base64');
const digest = crypto.createHash('sha256').update(archive).digest('hex');
const expectedDigest = 'ebc488eeeb813f5e1ec11e6620f38e848451943b9476aa2688606700bc1faf7e';
if (digest !== expectedDigest) throw new Error(`Archive Infection Survival corrompue (SHA-256 ${digest})`);

const archivePath = path.join(os.tmpdir(), 'flockogames-infection-runtime.tar.xz');
fs.writeFileSync(archivePath, archive);
fs.rmSync(targetDir, { recursive: true, force: true });
fs.mkdirSync(targetDir, { recursive: true });
try {
  execFileSync('tar', ['-xJf', archivePath, '-C', targetDir], { stdio: 'inherit' });
} finally {
  fs.rmSync(archivePath, { force: true });
}
// Déplacer Ragdoll Flocko dans son propre runtime avant de valider le runtime Infection.
const ragdollTarget = path.resolve(root, '..', 'ragdoll-flocko-runtime');
const ragdollPublic = path.join(ragdollTarget, 'public');
fs.rmSync(ragdollTarget, { recursive: true, force: true });
fs.mkdirSync(path.join(ragdollTarget, 'server'), { recursive: true });
fs.mkdirSync(path.join(ragdollTarget, 'shared'), { recursive: true });
fs.mkdirSync(ragdollPublic, { recursive: true });
fs.copyFileSync(path.join(targetDir, 'package.json'), path.join(ragdollTarget, 'package.json'));
fs.copyFileSync(path.join(targetDir, 'server', 'ragfoot.js'), path.join(ragdollTarget, 'server', 'ragfoot.js'));
fs.copyFileSync(path.join(targetDir, 'shared', 'ragfoot.js'), path.join(ragdollTarget, 'shared', 'ragfoot.js'));
const oldFootPublic = path.join(targetDir, 'public', 'foot');
if (!fs.existsSync(path.join(oldFootPublic, 'index.html'))) throw new Error('Ragdoll Flocko absent de l’archive source.');
fs.cpSync(oldFootPublic, ragdollPublic, { recursive: true });

// Réécrire les imports partagés dans le nouvel espace d'URL.
for (const name of ['rf.js', 'body.js', 'stadium.js']) {
  const file = path.join(ragdollPublic, name);
  if (!fs.existsSync(file)) continue;
  let source = fs.readFileSync(file, 'utf8');
  source = source.replaceAll('../shared/ragfoot.js', '/ragdoll-flocko/shared/ragfoot.js');
  source = source.replaceAll('RAGDOLL FOOT', 'RAGDOLL FLOCKO').replaceAll('Ragdoll Foot', 'Ragdoll Flocko');
  if (name === 'rf.js') {
    const wsLine = source.split(String.fromCharCode(10)).find((line) => line.includes('function wsUrl()'));
    if (!wsLine) throw new Error('Fonction WebSocket introuvable dans rf.js.');
    source = source.replace(wsLine,
      "function wsUrl() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ragdoll-flocko-ws'; }");
    if (!source.includes('/ragdoll-flocko-ws')) throw new Error('Impossible de réécrire le WebSocket Ragdoll Flocko.');
  }
  fs.writeFileSync(file, source);
}

// Le HTML autonome charge ses ressources depuis /ragdoll-flocko/.
const ragIndex = path.join(ragdollPublic, 'index.html');
let ragHtml = fs.readFileSync(ragIndex, 'utf8');
ragHtml = ragHtml.replace('../vendor/three.module.js', '/ragdoll-flocko/vendor/three.module.js');
ragHtml = ragHtml.replace('../jsm/', '/ragdoll-flocko/jsm/');
ragHtml = ragHtml.replace('"../shared/ragfoot.js": "../shared/ragfoot.js?v=14"',
  '"/ragdoll-flocko/shared/ragfoot.js": "/ragdoll-flocko/shared/ragfoot.js?v=15"');
ragHtml = ragHtml.replaceAll('RAGDOLL FOOT', 'RAGDOLL FLOCKO').replaceAll('Ragdoll Foot', 'Ragdoll Flocko');
if (!ragHtml.includes('/mobile.css')) ragHtml = ragHtml.replace('</head>', '<link rel="stylesheet" href="/mobile.css?v=1"></head>');
if (!ragHtml.includes('/mobile-pointerlock.js')) ragHtml = ragHtml.replace('</head>', '<script src="/mobile-pointerlock.js?v=1"></script></head>');
if (!ragHtml.includes('/mobile-ux.js')) ragHtml = ragHtml.replace('</body>', '<script src="/mobile-ux.js?v=1" defer></script></body>');
if (!ragHtml.includes('/ragdoll-flocko/vendor/three.module.js')) throw new Error('Import map Three.js Ragdoll Flocko non migrée.');
fs.writeFileSync(ragIndex, ragHtml);

// Retirer les anciens fichiers du runtime Infection après leur déplacement.
fs.rmSync(oldFootPublic, { recursive: true, force: true });
fs.rmSync(path.join(targetDir, 'server', 'ragfoot.js'), { force: true });
fs.rmSync(path.join(targetDir, 'shared', 'ragfoot.js'), { force: true });

for (const required of [
  'package.json',
  'server/lobby.js',
  'public/index.html',
  'public/models/CREDITS.txt',
  'shared/constants.js'
]) {
  if (!fs.existsSync(path.join(targetDir, required))) {
    throw new Error('Fichier Infection Survival manquant après extraction : ' + required);
  }
}
// Modèles 3D (personnages + vraies armes), stockés tels quels à côté de l'archive
const assetsDir = path.join(root, 'infection-assets');
if (fs.existsSync(assetsDir)) fs.cpSync(assetsDir, path.join(targetDir, 'public'), { recursive: true });

// Contrôles tactiles et plein écran : ajoutés après extraction pour préserver l'archive source.
const mobileUxSource = path.join(root, 'mobile-ux.js');
const mobileUxTarget = path.join(targetDir, 'public', 'mobile-ux.js');
if (fs.existsSync(mobileUxSource)) {
  fs.copyFileSync(mobileUxSource, mobileUxTarget);
  const gamePage = path.join(targetDir, 'public', 'index.html');
  let html = fs.readFileSync(gamePage, 'utf8');
  if (!html.includes('/infection/mobile-ux.js')) {
    const scriptTag = '<script src="/infection/mobile-ux.js" defer></script>';
    html = html.replace(/<\/body>/i, scriptTag + '\\n</body>');
    fs.writeFileSync(gamePage, html);
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(targetDir, 'package.json'), 'utf8'));
if (manifest.type !== 'module') throw new Error('Le runtime Infection doit conserver son package.json ESM');
const patchScript = path.resolve(root, '../..', 'tools', 'patch-foot-runtime.cjs');
execFileSync(process.execPath, [patchScript, targetDir], { stdio: 'inherit' });

console.log(`Infection Survival et Ragdoll Flocko séparés et préparés (${chunks.length} blocs vérifiés).`);
