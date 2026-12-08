// FLOCKO BASTON — commandes tactiles.
// Joystick dynamique à gauche (apparaît sous le pouce, poussé à fond = courir),
// boutons à droite : SAUT, POING, PIED et AGRIPPER (bascule : les deux bras restent levés sans garder le doigt).
// Multi-touch : chaque doigt est suivi par son identifiant, on peut courir, agripper et sauter en même temps.

export const isTouch = matchMedia('(pointer: coarse)').matches;
export const touch = { ix: 0, iy: 0, run: false, jump: false, punch: false, kick: false, grab: false, armL: false, armR: false };

const BTN = { run: 1, jump: 2, armL: 4, armR: 8, punch: 16, kick: 32 };
export function touchBits() {
  let b = 0;
  if (touch.run) b |= BTN.run;
  if (touch.jump) b |= BTN.jump;
  if (touch.punch) b |= BTN.punch;
  if (touch.kick) b |= BTN.kick;
  if (touch.grab || touch.armL) b |= BTN.armL;
  if (touch.grab || touch.armR) b |= BTN.armR;
  return b;
}
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };
export const haptic = buzz;

export function setupTouch({ onCam }) {
  if (!isTouch) return;
  document.body.classList.add('touch');
  const root = document.getElementById('touch');
  const zone = document.getElementById('stickzone'), base = document.getElementById('stick'), knob = document.getElementById('knob');
  const R = 56;   // rayon utile du joystick (px)
  let stickId = null, ox = 0, oy = 0;

  const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId; zone.setPointerCapture(e.pointerId);
    ox = e.clientX; oy = e.clientY;
    base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('on'); setKnob(0, 0);
    e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const d = Math.hypot(dx, dy);
    // le socle suit le pouce s'il dépasse beaucoup : pas besoin de revenir au centre
    if (d > R * 1.6) { const k = (d - R * 1.6) / d; ox += dx * k; oy += dy * k; base.style.left = ox + 'px'; base.style.top = oy + 'px'; dx = e.clientX - ox; dy = e.clientY - oy; }
    const dd = Math.hypot(dx, dy), cl = Math.min(1, dd / R), nx = dd ? dx / dd : 0, ny = dd ? dy / dd : 0;
    const v = cl < 0.15 ? 0 : (cl - 0.15) / 0.85;
    touch.ix = nx * v; touch.iy = -ny * v;
    const wasRun = touch.run; touch.run = dd > R * 1.15;
    if (touch.run && !wasRun) buzz(8);
    base.classList.toggle('run', touch.run);
    setKnob(nx * Math.min(dd, R), ny * Math.min(dd, R));
    e.preventDefault();
  });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null; touch.ix = touch.iy = 0; touch.run = false; base.classList.remove('on', 'run'); setKnob(0, 0);
  };
  zone.addEventListener('pointerup', endStick); zone.addEventListener('pointercancel', endStick); zone.addEventListener('lostpointercapture', endStick);

  // boutons maintenus
  for (const el of root.querySelectorAll('[data-hold]')) {
    const key = el.dataset.hold, ids = new Set();
    const up = (e) => { if (!ids.delete(e.pointerId)) return; if (!ids.size) { touch[key] = false; el.classList.remove('down'); } };
    el.addEventListener('pointerdown', (e) => { ids.add(e.pointerId); el.setPointerCapture(e.pointerId); touch[key] = true; el.classList.add('down'); buzz(10); e.preventDefault(); });
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  }
  // agripper : bascule
  const grab = document.getElementById('tgrab');
  grab.addEventListener('pointerdown', (e) => { setGrab(!touch.grab); buzz(15); e.preventDefault(); });
  for (const el of root.querySelectorAll('[data-cam]')) el.addEventListener('pointerdown', (e) => { onCam(+el.dataset.cam); buzz(6); e.preventDefault(); });
  // pas de menu contextuel / loupe / zoom sur appui long ou double tap
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}
export function setGrab(on) {
  touch.grab = on;
  document.getElementById('tgrab')?.classList.toggle('active', on);
}
export function resetTouch() { Object.assign(touch, { ix: 0, iy: 0, run: false, jump: false, punch: false, kick: false, armL: false, armR: false }); setGrab(false); }

// plein écran + paysage (sur action de l'utilisateur, sinon refusé par le navigateur)
export async function goFullscreen() {
  if (!isTouch) return;
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch {}
}
