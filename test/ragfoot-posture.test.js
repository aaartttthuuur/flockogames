// Ragdoll Foot : la posture du joueur doit revenir à la normale après un tacle, des dribbles et des changements de direction.
// (régression : la pose de début de tacle restait appliquée ~50° vers l'avant après chaque tacle)
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const runtime = path.join(root, 'public', 'infection', 'infection-runtime', 'public');

async function load() {
  execFileSync(process.execPath, [path.join(root, 'public', 'infection', 'tools', 'prepare-infection.cjs')], { stdio: 'ignore' });
  // le serveur sert /shared à côté de /foot ; on reproduit ce chemin pour les import relatifs du navigateur
  const link = path.join(runtime, 'shared');
  if (!fs.existsSync(link)) fs.symlinkSync('../shared', link, 'dir');
  const body = await import(path.join(runtime, 'foot', 'body.js'));
  const sh = await import(path.join(runtime, 'shared', 'ragfoot.js'));
  return { Avatar: body.Avatar, ...sh };
}

// inclinaison du buste (bassin → cou) dans le repère du joueur, en degrés : + = vers l'avant, - = vers l'arrière
const lean = (a) => { const W = a.world, p = a.toLocal(W[6], W[7], W[8]), n = a.toLocal(W[3], W[4], W[5]); return Math.atan2(n[2] - p[2], n[1] - p[1]) * 180 / Math.PI; };

test('posture : retour à la normale après tacle, chute, dribbles et virages', async () => {
  const { Avatar, RF, BAL, movePlayer, dribbleStep, startSkill, newDrib } = await load();
  let seed = 4242; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; Math.random = rnd;
  const dt = 1 / 60, P = { x: 0, y: 0, vy: 0, z: 0, vx: 0, vz: 0, yaw: 0, gph: 0, dr: null }, B = { x: 0, y: RF.br, z: -0.6, vx: 0, vy: 0, vz: 0, spin: 0 };
  P.dr = newDrib(P);
  const av = new Avatar(1, 0, false); let t = 100, bal = 1, st = 0;
  const frame = (mx, mz, sprint, skill) => {
    t += dt;
    if (skill && !P.dr.sk && startSkill(P, B, skill, rnd() < 0.5 ? 1 : -1, {})) av.skillAnim(skill, P.dr.sk.s, P.dr.sk.T, t, P.dr.sk.f1);
    const sp0 = Math.hypot(P.vx, P.vz);
    if (st === 0) {
      movePlayer(P, mx, mz, sprint, dt, 1, null);
      const ev = dribbleStep(B, P, { mx, mz, sp: sprint ? 1 : 0, cl: 0, sh: null }, dt).ev;
      for (const e of ev) { if (e.k === 'plant') av.contact(e.f, t + e.T, 'cut', e.T, [mx, mz]); else if (e.k === 'feint') av.feint(e.f, t); else if (e.k !== 'trap' && !['stepgo', 'turngo', 'croqgo', 'croq'].includes(e.k)) av.contact(e.f, t, e.k, e.k === 'touch' ? 0.13 : 0.001); }
      if (sp0 > 6.5 && (mx * P.vx + mz * P.vz) / sp0 < -0.3) bal -= 0.55 * dt;
      bal = Math.min(1, bal + BAL.rec * dt);
    }
    av.update(dt, t, { x: P.x, y: P.y, z: P.z, yaw: P.yaw, vx: P.vx, vz: P.vz, st, hold: false, team: 0, bal, ph: P.gph, me: true, own: true, fl: 1, ball: [B.x, B.y, B.z], bv: [B.vx, B.vz], mood: 0, side: 1 });
    if (Math.abs(P.x) > 25) { P.x = 0; P.vx = 0; } if (Math.abs(P.z) > 40) { P.z = 0; P.vz = 0; }
  };
  const mean = (n, f) => { let s = 0; for (let i = 0; i < n; i++) s += f(); return s / n; };
  const rest = () => { for (let i = 0; i < 60 * 6; i++) frame(0, 0, false); return mean(60, () => (frame(0, 0, false), lean(av))); };
  const base = rest();
  assert.ok(base > 0 && base < 4, `posture de base : ${base.toFixed(1)}°`);
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
  let dd = dirs[0];
  for (let r = 1; r <= 50; r++) {
    for (let i = 0; i < 90; i++) { if (i % 12 === 0) dd = dirs[Math.floor(rnd() * 8)]; frame(dd[0], dd[1], true, i === 5 ? ['turn', 'step', 'croq'][r % 3] : null); }
    if (r % 5 === 0) {                                                     // tacle glissé (0,62 s) puis au sol (1,7 s) puis relevé
      st = 1; for (let i = 0; i < 38; i++) frame(0, -1, true); st = 2; for (let i = 0; i < 102; i++) frame(0, 0, false); st = 0; bal = 1;
    }
    if (r % 10 === 0) {
      const a = rest();
      assert.ok(Math.abs(a - base) < 1.5, `après ${r} tours : ${a.toFixed(1)}° (base ${base.toFixed(1)}°)`);
    }
  }
});
