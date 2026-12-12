import * as THREE from 'three';

export const rnd = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- étiquettes 3D (sprites dessinés sur un canvas) ---------- */
export function makeLabel(w = 1.9, h = 0.95) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 160;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(w, h, 1); sp.userData = { c, tex, key: '' }; sp.renderOrder = 10; return sp;
}
export function setLabel(sp, title, sub, color = '#ffd54a', bar = -1) {
  const u = sp.userData, key = title + '|' + sub + '|' + color + '|' + (bar < 0 ? '' : bar.toFixed(2)); if (u.key === key) return; u.key = key;
  const g = u.c.getContext('2d'); g.clearRect(0, 0, 320, 160);
  g.fillStyle = 'rgba(24,14,8,.82)'; g.beginPath(); g.roundRect(6, 14, 308, 132, 26); g.fill();
  g.textAlign = 'center'; g.fillStyle = '#fff4dc'; g.font = '800 34px Outfit, system-ui, sans-serif'; g.fillText(title, 160, 62, 290);
  if (bar >= 0) { g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.roundRect(30, 88, 260, 26, 13); g.fill(); g.fillStyle = color; g.beginPath(); g.roundRect(30, 88, Math.max(26, 260 * bar), 26, 13); g.fill(); g.fillStyle = '#fff'; g.font = '700 22px Outfit, sans-serif'; g.fillText(sub, 160, 109, 250); }
  else { g.fillStyle = color; g.font = '800 40px Outfit, system-ui, sans-serif'; g.fillText(sub, 160, 112, 290); }
  u.tex.needsUpdate = true;
}

/** Pseudo flottant au-dessus d'un joueur. */
export function nameTag(text, color = '#fff') {
  const c = document.createElement('canvas'); c.width = 320; c.height = 56; const g = c.getContext('2d');
  g.font = '800 30px Outfit, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(310, g.measureText(text).width + 28);
  g.fillStyle = 'rgba(20,10,5,.7)'; g.beginPath(); g.roundRect(160 - w / 2, 6, w, 44, 22); g.fill();
  g.fillStyle = color; g.fillText(text, 160, 29, 296);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  s.scale.set(1.9, 0.33, 1); s.renderOrder = 20; return s;
}

/** Bulle d'emote (un emoji au-dessus de la tête). */
const emoTex = new Map();
export function emoteSprite(emoji) {
  let tex = emoTex.get(emoji);
  if (!tex) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.arc(64, 62, 54, 0, 7); g.fill();
    g.font = '78px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji, 64, 70);
    tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; emoTex.set(emoji, tex);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false }));
  s.scale.set(0.95, 0.95, 1); s.renderOrder = 21; return s;
}

export function tileTex(base, grout, step, rx, ry) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256); g.strokeStyle = grout; g.lineWidth = 4;
  for (let i = 0; i <= 256; i += step) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function stripeTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#2d3035'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#ffd54a';
  for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 12, 32);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 1); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** Masque rond (pour des sprites en médaillon). */
export function circleMask() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
  return new THREE.CanvasTexture(c);
}
