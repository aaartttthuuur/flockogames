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
const expectedDigest = '739ac578db459f9919e5622f72102a4f3ae8dac7e09f7813a7558291f208906c';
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
for (const required of [
  'package.json',
  'server/lobby.js',
  'server/ragfoot.js',
  'public/index.html',
  'public/foot/index.html',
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

console.log(`Infection Survival et Ragdoll Foot préparés (${chunks.length} blocs vérifiés).`);
