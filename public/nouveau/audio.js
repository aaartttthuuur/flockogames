// Sons synthétisés (aucun fichier) : tirs, impacts, coups de poing, KO, alertes de zone.
let ctx = null, master = null, noiseBuf = null;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function out(vol, pan) {
  const g = ctx.createGain();
  g.gain.value = vol;
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    g.connect(p); p.connect(master);
  } else g.connect(master);
  return g;
}

function noise(dur, freq, q, vol, pan, type = 'lowpass') {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = out(0, pan), t = ctx.currentTime;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g);
  s.start(t, Math.random() * 0.5); s.stop(t + dur);
}

function tone(f0, f1, dur, vol, type = 'sine', pan = 0) {
  const o = ctx.createOscillator(), g = out(0, pan), t = ctx.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); o.start(t); o.stop(t + dur);
}

// dist : distance au joueur, pan : -1 gauche … 1 droite
export function sfx(name, { dist = 0, pan = 0, pitch = 1 } = {}) {
  if (!ctx) return;
  const v = 1 / (1 + dist * 0.06);
  if (v < 0.02) return;
  switch (name) {
    case 'shot':
      noise(0.18, 2600 * pitch, 0.7, 0.9 * v, pan);
      tone(150 * pitch, 45, 0.16, 0.7 * v, 'triangle', pan);
      break;
    case 'shotgun':
      noise(0.35, 1500, 0.6, 1.1 * v, pan);
      tone(95, 35, 0.3, 0.9 * v, 'triangle', pan);
      break;
    case 'sniper':
      noise(0.5, 3200, 0.5, 1.1 * v, pan);
      tone(120, 30, 0.45, 1 * v, 'triangle', pan);
      break;
    case 'empty': tone(1800, 1200, 0.04, 0.2, 'square'); break;
    case 'reload': noise(0.08, 900, 2, 0.3, 0, 'bandpass'); setTimeout(() => ctx && noise(0.06, 1400, 3, 0.3, 0, 'bandpass'), 260); break;
    case 'hit': tone(1900, 1700, 0.06, 0.25, 'square'); break;
    case 'head': tone(2600, 2400, 0.09, 0.3, 'square'); break;
    case 'kill': tone(880, 880, 0.12, 0.3, 'sine'); setTimeout(() => ctx && tone(1320, 1320, 0.18, 0.3), 90); break;
    case 'hurt': noise(0.15, 500, 1, 0.5, pan); break;
    case 'swing': noise(0.14, 1800 * pitch, 1.5, 0.25 * v, pan, 'bandpass'); break;
    case 'punch': tone(220 * pitch, 60, 0.18, 0.9 * v, 'sine', pan); noise(0.08, 900, 1, 0.6 * v, pan); break;
    case 'ko': tone(500, 1400, 0.25, 0.5 * v, 'triangle', pan); setTimeout(() => ctx && tone(1400, 300, 0.4, 0.4 * v, 'triangle', pan), 200); break;
    case 'fall': tone(900, 120, 1.2, 0.35, 'sine'); break;
    case 'zone': tone(660, 660, 0.12, 0.25); setTimeout(() => ctx && tone(990, 990, 0.16, 0.25), 140); break;
    case 'glove': tone(523, 523, 0.12, 0.3); setTimeout(() => ctx && tone(659, 659, 0.12, 0.3), 110); setTimeout(() => ctx && tone(784, 784, 0.25, 0.3), 220); break;
    case 'step': noise(0.05, 400, 1, 0.08 * v, pan); break;
  }
}
