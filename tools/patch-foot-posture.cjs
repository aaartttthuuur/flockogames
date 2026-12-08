'use strict';
// Ragdoll Foot : posture du joueur après un tacle / un dribble.
//
// Cause : dans buildPose (public/foot/body.js), la pose « il se jette en avant » du début de tacle était gardée par
// `q.slide > 0 && q.slideAge < 0.14`. Or `slide` décroît par lerp exponentiel et n'atteint jamais exactement 0, alors que
// `slideAge` est remis à 0 dès que le tacle est fini : le poids 1 - slideAge/0.14 valait donc 1 en permanence et le buste
// restait figé (≈ 52°, bassin abaissé, jambe en arrière) pendant plusieurs dizaines de secondes après chaque tacle.
// Correction : la pose de début de tacle ne dépend plus d'un poids résiduel mais de l'état réel (`sliding`), et les poids
// lissés (slide, air) sont ramenés à 0 pile quand ils sont négligeables.
const fs = require('node:fs');
const path = require('node:path');
const targetDir = path.resolve(process.argv[2] || '');
const file = path.join(targetDir, 'public', 'foot', 'body.js');
if (!fs.existsSync(file)) { console.log('Ragdoll Foot : body.js absent, correctif de posture ignoré.'); process.exit(0); }
let source = fs.readFileSync(file, 'utf8');
const edits = [
  [
    'if (q.slide > 0 && q.slideAge < 0.14) { const w = 1 - q.slideAge / 0.14;',
    'if (q.sliding && q.slideAge < 0.14) { const w = 1 - q.slideAge / 0.14;'
  ],
  [
    'slide: this.slide, slideAge: this.slideAge,',
    'slide: this.slide, slideAge: this.slideAge, sliding: this.st === 1,'
  ],
  [
    'this.slide = lerp(this.slide, this.st === 1 ? 1 : 0, Math.min(1, dt * (this.st === 1 ? 9 : 6)));',
    'this.slide = lerp(this.slide, this.st === 1 ? 1 : 0, Math.min(1, dt * (this.st === 1 ? 9 : 6))); if (this.st !== 1 && this.slide < 0.003) this.slide = 0;'
  ],
  [
    "this.air = lerp(this.air, this.y > 0.08 ? 1 : 0, Math.min(1, dt * 12));",
    "this.air = lerp(this.air, this.y > 0.08 ? 1 : 0, Math.min(1, dt * 12)); if (this.y <= 0.08 && this.air < 0.003) this.air = 0;"
  ]
];
for (const [before, after] of edits) {
  if (source.includes(after)) continue;
  if (!source.includes(before)) throw new Error('Patch posture Ragdoll Foot impossible : motif introuvable (' + before.slice(0, 50) + '…)');
  source = source.replace(before, after);
}
fs.writeFileSync(file, source);
console.log('Ragdoll Foot : posture après tacle corrigée.');
