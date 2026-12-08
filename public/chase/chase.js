// FLOCKO CHASE — course-poursuite en voiture contre la police (3D, navigateur).
// Ville de nuit générée (gratte-ciel éclairés au centre, maisons et parcs autour), conduite arcade avec dérapage
// et nitro, police qui traque le joueur en suivant les rues, circulation, bonus, étoiles de recherche, classement.
// Modèles : « Car Kit » de Kenney (CC0). Moteur : three.js (celui d'Infection Survival, déjà servi par le site).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = (id) => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

// ---------------- VILLE ----------------
const N = 10, BLOCK = 46, ROAD = 14, CELL = BLOCK + ROAD, SIZE = N * CELL;   // routes centrées sur k*CELL (k = 0..N)
const LANE = 3.4;                                                            // décalage d'une voie par rapport au centre
const CARS = {
  race: { name: 'Bolide', desc: 'Très rapide, fragile', model: 'race', max: 50, acc: 24, hp: 80, grip: 9.5, mass: 0.9, scale: 1.75 },
  'sedan-sports': { name: 'Sportive', desc: 'Équilibrée', model: 'sedan-sports', max: 46, acc: 21, hp: 110, grip: 9, mass: 1, scale: 1.65 },
  'suv-luxury': { name: 'SUV blindé', desc: 'Lourd et solide, moins vif', model: 'suv-luxury', max: 41, acc: 17, hp: 170, grip: 8, mass: 1.5, scale: 1.6 },
};
const CIVIL = ['sedan', 'suv', 'van', 'taxi', 'hatchback-sports', 'delivery', 'truck', 'garbage-truck', 'ambulance'];
const STARS = [0, 0, 70, 160, 280, 420];                                    // chaleur nécessaire pour chaque étoile
const COPS = [0, 2, 3, 5, 7, 9];

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x161a2e, 60, 330);
const camera = new THREE.PerspectiveCamera(68, 1, 0.3, 900);
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ciel : dégradé + étoiles
{
  const g = new THREE.SphereGeometry(800, 24, 12);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: {},
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec3 p; void main(){ float h = clamp(p.y*1.6, 0., 1.); vec3 c = mix(vec3(.32,.13,.30), vec3(.02,.03,.09), pow(h,.55)); c += vec3(.25,.08,.05)*pow(1.-h,8.); gl_FragColor = vec4(c,1.); }' });
  const sky = new THREE.Mesh(g, m); sky.renderOrder = -1; scene.add(sky); scene.userData.sky = sky;
  const pts = []; for (let i = 0; i < 700; i++) { const a = Math.random() * 6.283, y = rnd(0.15, 1); const r = Math.sqrt(1 - y * y); pts.push(Math.cos(a) * r * 780, y * 780, Math.sin(a) * r * 780); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const st = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 }));
  sky.add(st);
}
const hemi = new THREE.HemisphereLight(0x5a6aa8, 0x2a1c14, 0.95); scene.add(hemi);
const moon = new THREE.DirectionalLight(0xb0c0ff, 0.75); moon.position.set(-60, 120, 40); moon.castShadow = true;
moon.shadow.mapSize.set(1024, 1024); Object.assign(moon.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 300 }); moon.shadow.bias = -0.0008;
scene.add(moon, moon.target);

// textures procédurales
function canvasTex(w, h, draw, repeat) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } t.anisotropy = 4; return t; }
const asphaltTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#26282e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5000; i++) { const v = 30 + Math.random() * 28; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); } }, true);
const windowTex = canvasTex(128, 128, (g) => {
  g.fillStyle = '#1a1d26'; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
    const lit = Math.random() < 0.42, c = lit ? ['#ffd98a', '#ffe9b8', '#9fd4ff', '#ffc46a'][(Math.random() * 4) | 0] : '#232838';
    g.fillStyle = c; g.fillRect(x * 32 + 5, y * 16 + 4, 22, 9);
  }
}, true);
const glowTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });

// collisions statiques : rectangles (pâtés de maisons, murs) et cercles (arbres, lampadaires)
const rects = [], circles = [], cgrid = new Map();
const ckey = (x, z) => Math.floor(x / 20) + ',' + Math.floor(z / 20);
function addCircle(x, z, r) { const c = { x, z, r }; circles.push(c); const k = ckey(x, z); if (!cgrid.has(k)) cgrid.set(k, []); cgrid.get(k).push(c); }
const blocks = [];                                                         // {i, j, x0, z0, x1, z1, type}

// ---------------- MODÈLES ----------------
const MODELS = new Map();
async function loadModels() {
  const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
  const g = await L.loadAsync('chase.glb');
  const mats = new Map();
  for (const sc of g.scenes) {
    sc.updateMatrixWorld(true); const parts = []; let map = null, front = 1;
    sc.traverse((o) => {
      if (/wheel-front/i.test(o.name || '')) { const p = new THREE.Vector3(); o.getWorldPosition(p); front = p.z >= 0 ? 1 : -1; }
      if (!o.isMesh) return;
      if (!map && o.material && o.material.map) map = o.material.map;
      let src = o.geometry; if (src.index) src = src.toNonIndexed();
      const geo = new THREE.BufferGeometry();
      for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const a = src.attributes[k]; if (!a) continue; const f = new Float32Array(a.count * n);
        for (let i = 0; i < a.count; i++) { f[i * n] = a.getX(i); f[i * n + 1] = a.getY(i); if (n === 3) f[i * n + 2] = a.getZ(i); }
        geo.setAttribute(k, new THREE.BufferAttribute(f, n));
      }
      geo.applyMatrix4(o.matrixWorld); parts.push(geo);
    });
    if (!parts.length) continue;
    const geo = mergeGeometries(parts); if (front < 0) geo.rotateY(Math.PI);      // tous les véhicules regardent +Z
    geo.computeBoundingBox();
    if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; }
    if (!mats.has(map)) mats.set(map, new THREE.MeshLambertMaterial({ map }));
    const name = (sc.name || '').replace(/^b-/, 'building-type-');
    MODELS.set(name, { geo, mat: mats.get(map), box: geo.boundingBox });
  }
}

// ---------------- CONSTRUCTION DE LA VILLE ----------------
function buildCity() {
  // sol (asphalte) et limite
  asphaltTex.repeat.set(SIZE / 8, SIZE / 8);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE + 400, SIZE + 400), new THREE.MeshLambertMaterial({ map: asphaltTex, color: 0x9a9aa4 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(SIZE / 2, 0, SIZE / 2); ground.receiveShadow = true; scene.add(ground);
  const W = ROAD / 2 + 1;
  for (const [x0, z0, x1, z1] of [[-60, -60, -W, SIZE + 60], [SIZE + W, -60, SIZE + 60, SIZE + 60], [-60, -60, SIZE + 60, -W], [-60, SIZE + W, SIZE + 60, SIZE + 60]]) rects.push({ x0, z0, x1, z1 });
  // pâtés de maisons
  const sideGeos = [], parkGeos = [], towerGeos = [], roofGeos = [], instances = new Map(), lampPos = [];
  const addInst = (name, x, y, z, ry, s) => { if (!MODELS.has(name)) return; if (!instances.has(name)) instances.set(name, []); instances.get(name).push([x, y, z, ry, s]); };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x0 = i * CELL + ROAD / 2, z0 = j * CELL + ROAD / 2, x1 = x0 + BLOCK, z1 = z0 + BLOCK, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const dc = Math.max(Math.abs(i - 4.5), Math.abs(j - 4.5));
    const type = (i === 2 && j === 6) || (i === 7 && j === 3) || (i === 5 && j === 8) ? 'park' : dc < 2 ? 'tower' : 'house';
    blocks.push({ i, j, x0, z0, x1, z1, type });
    // trottoir surélevé
    const sw = new THREE.BoxGeometry(BLOCK, 0.25, BLOCK); sw.translate(cx, 0.125, cz);
    (type === 'park' ? parkGeos : sideGeos).push(sw);
    if (type !== 'park') rects.push({ x0: x0 + 0.6, z0: z0 + 0.6, x1: x1 - 0.6, z1: z1 - 0.6, block: true });
    for (const [lx, lz] of [[x0 + 1, z0 + 1], [x1 - 1, z0 + 1], [x0 + 1, z1 - 1], [x1 - 1, z1 - 1]]) lampPos.push([lx, lz]);
    if (type === 'tower') {
      // 1 à 4 tours de verre et de lumière par pâté
      const n = Math.random() < 0.4 ? 1 : Math.random() < 0.6 ? 2 : 4, sub = n === 1 ? [[cx, cz, BLOCK - 8]] : n === 2 ? [[cx - 11, cz, 18], [cx + 11, cz, 18]] : [[cx - 11, cz - 11, 18], [cx + 11, cz - 11, 18], [cx - 11, cz + 11, 18], [cx + 11, cz + 11, 18]];
      for (const [tx, tz, s] of sub) {
        const w = s * rnd(0.75, 1), d = s * rnd(0.75, 1), h = (dc < 1 ? rnd(70, 140) : rnd(30, 80)) * (n === 1 ? 1.1 : 1);
        const b = new THREE.BoxGeometry(w, h, d); const uv = b.attributes.uv;
        for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
          const k = f * 4 + v, fw = f < 2 ? d : w;
          if (f === 2 || f === 3) uv.setXY(k, 0.02, 0.02); else uv.setXY(k, uv.getX(k) * fw / 12, uv.getY(k) * h / 12);
        }
        b.translate(tx, h / 2 + 0.25, tz); towerGeos.push(b);
        const r = new THREE.BoxGeometry(w * 0.4, 3, d * 0.4); r.translate(tx, h + 1.75, tz); roofGeos.push(r);
        if (h > 100) { const ant = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshBasicMaterial({ color: 0xff2020 })); ant.position.set(tx, h + 4, tz); ant.userData.blink = Math.random() * 6; scene.add(ant); (scene.userData.blinks ||= []).push(ant); }
      }
    } else if (type === 'house') {
      // 4 maisons par pâté, tournées vers la rue + arbres et clôtures
      const types = 'abcdefghijklmnopqrstu';
      for (const [ox, oz, ry] of [[-11, -11, Math.PI], [11, -11, Math.PI], [-11, 11, 0], [11, 11, 0]]) {
        const name = 'building-type-' + types[(Math.random() * types.length) | 0], M = MODELS.get(name); if (!M) continue;
        const bw = M.box.max.x - M.box.min.x, bd = M.box.max.z - M.box.min.z, s = 17 / Math.max(bw, bd);
        addInst(name, cx + ox, 0.25, cz + oz, ry, s);
      }
      for (let k = 0; k < 4; k++) { const tx = cx + rnd(-20, 20), tz = cz + (Math.random() < 0.5 ? -1 : 1) * rnd(0.5, 2); addInst(Math.random() < 0.5 ? 'tree-large' : 'tree-small', tx, 0.25, tz, rnd(0, 6), rnd(9, 13)); }
    } else {
      // parc : pelouse, arbres (obstacles), on peut le traverser en voiture
      for (let k = 0; k < 16; k++) { const tx = rnd(x0 + 4, x1 - 4), tz = rnd(z0 + 4, z1 - 4); addInst('tree-large', tx, 0.25, tz, rnd(0, 6), rnd(11, 15)); addCircle(tx, tz, 0.9); }
      for (let k = 0; k < 6; k++) addInst('planter', rnd(x0 + 4, x1 - 4), 0.25, rnd(z0 + 4, z1 - 4), rnd(0, 6), 6);
    }
  }
  // ceinture d'immeubles autour de la ville (décor) : la ville semble continuer au-delà des limites
  for (let i = -1; i <= N; i++) for (let j = -1; j <= N; j++) {
    if (i >= 0 && i < N && j >= 0 && j < N) continue;
    const cx = i * CELL + ROAD / 2 + BLOCK / 2 + (i < 0 ? -6 : i >= N ? 6 : 0), cz = j * CELL + ROAD / 2 + BLOCK / 2 + (j < 0 ? -6 : j >= N ? 6 : 0);
    for (const [ox, oz] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
      const w = rnd(14, 20), d = rnd(14, 20), h = rnd(18, 70), b = new THREE.BoxGeometry(w, h, d), uv = b.attributes.uv;
      for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const k = f * 4 + v, fw = f < 2 ? d : w; if (f === 2 || f === 3) uv.setXY(k, 0.02, 0.02); else uv.setXY(k, uv.getX(k) * fw / 12, uv.getY(k) * h / 12); }
      b.translate(cx + ox, h / 2, cz + oz); towerGeos.push(b);
    }
  }
  const concrete = new THREE.MeshLambertMaterial({ color: 0x5a5d66 }), grass = new THREE.MeshLambertMaterial({ color: 0x24502a });
  const addMerged = (geos, mat, shadow) => { if (!geos.length) return; const m = new THREE.Mesh(mergeGeometries(geos), mat); m.receiveShadow = true; m.castShadow = !!shadow; scene.add(m); return m; };
  addMerged(sideGeos, concrete); addMerged(parkGeos, grass);
  addMerged(towerGeos, new THREE.MeshLambertMaterial({ map: windowTex, emissiveMap: windowTex, emissive: 0xffffff, emissiveIntensity: 0.95, color: 0x8a90a0 }), true);
  addMerged(roofGeos, new THREE.MeshLambertMaterial({ color: 0x3a3d46 }), true);
  for (const [name, list] of instances) {
    const M = MODELS.get(name), im = new THREE.InstancedMesh(M.geo, M.mat, list.length), mat = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    list.forEach(([x, y, z, ry, s], k) => { q.setFromAxisAngle(up, ry); mat.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)); im.setMatrixAt(k, mat); });
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
  }
  // marquages : pointillés au centre des routes, passages piétons
  const dash = [];
  for (let k = 0; k <= N; k++) for (let t = 0; t < SIZE; t += 6) {
    const m = t % CELL; if (m < ROAD / 2 + 1 || m > CELL - ROAD / 2 - 1) continue;
    const a = new THREE.PlaneGeometry(0.25, 3); a.rotateX(-Math.PI / 2); a.translate(k * CELL, 0.03, t); dash.push(a);
    const b2 = new THREE.PlaneGeometry(3, 0.25); b2.rotateX(-Math.PI / 2); b2.translate(t, 0.03, k * CELL); dash.push(b2);
  }
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) for (const [dx, dz, rot] of [[0, ROAD / 2 + 1.5, 0], [0, -ROAD / 2 - 1.5, 0], [ROAD / 2 + 1.5, 0, 1], [-ROAD / 2 - 1.5, 0, 1]]) for (let s = -5; s <= 5; s += 1.6) {
    const p = new THREE.PlaneGeometry(rot ? 2.6 : 0.8, rot ? 0.8 : 2.6); p.rotateX(-Math.PI / 2); p.translate(i * CELL + dx + (rot ? 0 : s), 0.031, j * CELL + dz + (rot ? s : 0)); dash.push(p);
  }
  const dm = new THREE.Mesh(mergeGeometries(dash), new THREE.MeshLambertMaterial({ color: 0xd8d4c4 })); dm.receiveShadow = true; scene.add(dm);
  // lampadaires (poteau + tête lumineuse + flaque de lumière au sol), sans vraie lumière pour rester fluide
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 7, 6), new THREE.MeshLambertMaterial({ color: 0x2a2c32 }), lampPos.length);
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.25, 0.5), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), lampPos.length);
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffb86a, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }), lampPos.length);
  const mm = new THREE.Matrix4();
  lampPos.forEach(([x, z], k) => { mm.makeTranslation(x, 3.5, z); pole.setMatrixAt(k, mm); mm.makeTranslation(x, 7, z); head.setMatrixAt(k, mm); mm.makeTranslation(x, 0.06, z); pool.setMatrixAt(k, mm); addCircle(x, z, 0.35); });
  scene.add(pole, head, pool);
}

// ---------------- AUDIO ----------------
const A = { ctx: null };
function audioInit() {
  if (A.ctx) return; const C = new (window.AudioContext || window.webkitAudioContext)(); A.ctx = C;
  A.master = C.createGain(); A.master.gain.value = 0.55; A.master.connect(C.destination);
  // moteur
  A.eng = C.createOscillator(); A.eng.type = 'sawtooth'; A.eng2 = C.createOscillator(); A.eng2.type = 'square';
  A.engF = C.createBiquadFilter(); A.engF.type = 'lowpass'; A.engF.frequency.value = 600; A.engG = C.createGain(); A.engG.gain.value = 0.0;
  A.eng.connect(A.engF); A.eng2.connect(A.engF); A.engF.connect(A.engG); A.engG.connect(A.master); A.eng.start(); A.eng2.start();
  // sirène
  A.sir = C.createOscillator(); A.sir.type = 'triangle'; A.sirG = C.createGain(); A.sirG.gain.value = 0; A.sir.connect(A.sirG); A.sirG.connect(A.master); A.sir.start();
  // bruit (chocs, explosions, rotor)
  const buf = C.createBuffer(1, C.sampleRate * 1.5, C.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; A.noise = buf;
  A.rot = C.createBufferSource(); A.rot.buffer = buf; A.rot.loop = true; A.rotF = C.createBiquadFilter(); A.rotF.type = 'lowpass'; A.rotF.frequency.value = 300; A.rotG = C.createGain(); A.rotG.gain.value = 0;
  A.rot.connect(A.rotF); A.rotF.connect(A.rotG); A.rotG.connect(A.master); A.rot.start();
}
function sfx(kind, vol = 1) {
  const C = A.ctx; if (!C) return; const t = C.currentTime, g = C.createGain(); g.connect(A.master);
  if (kind === 'crash' || kind === 'boom') {
    const s = C.createBufferSource(); s.buffer = A.noise; const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'boom' ? 500 : 1800;
    s.connect(f); f.connect(g); const L = kind === 'boom' ? 1.3 : 0.35; g.gain.setValueAtTime(0.9 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + L); s.start(t); s.stop(t + L);
  } else {
    const o = C.createOscillator(); o.type = kind === 'nitro' ? 'sawtooth' : 'sine'; o.connect(g);
    const f0 = { pick: 880, star: 520, nitro: 180, miss: 1200 }[kind] || 600; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * (kind === 'star' ? 0.5 : 2), t + 0.25);
    g.gain.setValueAtTime(0.25 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.start(t); o.stop(t + 0.32);
  }
}

// ---------------- PARTICULES ----------------
const parts = [];
const partMats = { smoke: new THREE.SpriteMaterial({ map: glowTex, color: 0x8a8a92, transparent: true, opacity: 0.5, depthWrite: false }), fire: new THREE.SpriteMaterial({ map: glowTex, color: 0xff7a20, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), spark: new THREE.SpriteMaterial({ map: glowTex, color: 0xffd060, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }) };
function emit(kind, x, y, z, n = 1, sp = 3, life = 0.8, size = 1.2) {
  for (let i = 0; i < n; i++) {
    if (parts.length > 260) { const o = parts.shift(); scene.remove(o.s); }
    const s = new THREE.Sprite(partMats[kind].clone()); s.position.set(x, y, z); s.scale.setScalar(size); scene.add(s);
    parts.push({ s, vx: rnd(-sp, sp), vy: rnd(0.5, sp), vz: rnd(-sp, sp), life, t: 0, size, kind });
  }
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.t += dt; const k = p.t / p.life;
    if (k >= 1) { scene.remove(p.s); p.s.material.dispose(); parts.splice(i, 1); continue; }
    p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt; if (p.kind === 'spark') p.vy -= 12 * dt;
    p.s.scale.setScalar(p.size * (p.kind === 'smoke' ? 1 + k * 2.5 : 1 - k * 0.6)); p.s.material.opacity = (p.kind === 'smoke' ? 0.45 : 1) * (1 - k);
  }
}

// ---------------- VÉHICULES ----------------
const v3 = new THREE.Vector3();
class Car {
  constructor(model, o = {}) {
    const M = MODELS.get(model); this.model = model;
    this.mesh = new THREE.Group(); const body = new THREE.Mesh(M.geo, o.mat || M.mat); body.castShadow = true; body.scale.setScalar(o.scale || 1.6); this.mesh.add(body); this.body = body;
    const s = o.scale || 1.6; this.len = (M.box.max.z - M.box.min.z) * s; this.wid = (M.box.max.x - M.box.min.x) * s; this.hgt = (M.box.max.y - M.box.min.y) * s;
    this.r = Math.max(1.3, this.wid * 0.62);
    // phares avant (blancs) et feux arrière (rouges)
    const hl = new THREE.MeshBasicMaterial({ color: 0xfff2d0 }), tl = new THREE.MeshBasicMaterial({ color: 0xff2020 });
    for (const sx of [-1, 1]) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.18, 0.06), hl); a.position.set(sx * this.wid * 0.33, this.hgt * 0.38, M.box.max.z * s + 0.02); this.mesh.add(a);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.06), tl); b.position.set(sx * this.wid * 0.33, this.hgt * 0.42, M.box.min.z * s - 0.02); this.mesh.add(b); (this.tails ||= []).push(b);
    }
    if (o.police) {                                                          // gyrophares
      this.red = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.3), new THREE.MeshBasicMaterial({ color: 0xff1020 }));
      this.blue = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.3), new THREE.MeshBasicMaterial({ color: 0x1040ff }));
      this.red.position.set(-0.32, this.hgt + 0.08, 0); this.blue.position.set(0.32, this.hgt + 0.08, 0); this.mesh.add(this.red, this.blue);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff2040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glow.scale.setScalar(5); glow.position.y = this.hgt + 0.4; this.mesh.add(glow); this.glow = glow;
    }
    // poussière : quelques voitures plus sales
    this.x = 0; this.z = 0; this.th = 0; this.vx = 0; this.vz = 0; this.w = 0;
    this.max = o.max || 40; this.acc = o.acc || 18; this.grip = o.grip || 9; this.mass = o.mass || 1; this.hp = this.maxHp = o.hp || 100;
    this.police = !!o.police; this.civil = !!o.civil; this.dead = false; this.in = { gas: 0, brake: 0, steer: 0, hand: 0, nitro: 0 };
    scene.add(this.mesh);
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  fwd() { return [Math.sin(this.th), Math.cos(this.th)]; }
  step(dt, boost = 0) {
    const [fx, fz] = this.fwd(), rx = fz, rz = -fx, I = this.in;
    let vf = this.vx * fx + this.vz * fz, vr = this.vx * rx + this.vz * rz;
    const max = this.max + boost;
    if (!this.dead) {
      if (I.gas) vf += (vf < max ? this.acc * (1 - Math.max(0, vf) / (max * 1.15)) + boost * 1.2 : 0) * I.gas * dt;
      if (I.brake) vf += (vf > 0.5 ? -38 : vf > -14 ? -12 : 0) * I.brake * dt;
    }
    vf -= vf * 0.12 * dt + Math.sign(vf) * (this.dead ? 9 : 1.4) * dt * (Math.abs(vf) > 0.2 ? 1 : 0);
    if (!I.gas && !I.brake && Math.abs(vf) < 0.3) vf = 0;
    const grip = I.hand ? 1.6 : this.grip; vr -= vr * Math.min(1, grip * dt);
    if (I.hand) vf -= vf * 0.5 * dt;
    // direction : plus serrée à basse vitesse, sens inversé en marche arrière
    const sp = Math.abs(vf), st = I.steer * 2.3 * clamp(sp / 7, 0, 1) * (1 - 0.5 * clamp(sp / 50, 0, 1)) * (I.hand ? 1.45 : 1) * Math.sign(vf || 1);
    if (!this.dead) this.w += (st - this.w) * Math.min(1, dt * 10); else this.w *= 0.9;
    this.th += this.w * dt;
    const [gx, gz] = this.fwd(); this.vx = gx * vf + gz * vr; this.vz = gz * vf - gx * vr;
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.drift = Math.abs(vr);
  }
  // collisions avec la ville (rectangles et cercles) : rebond + dégâts selon la violence du choc
  collide(onHit) {
    for (const R of rects) {
      if (this.x < R.x0 - this.r || this.x > R.x1 + this.r || this.z < R.z0 - this.r || this.z > R.z1 + this.r) continue;
      const cx = clamp(this.x, R.x0, R.x1), cz = clamp(this.z, R.z0, R.z1); let dx = this.x - cx, dz = this.z - cz, d = Math.hypot(dx, dz);
      if (d >= this.r) continue;
      if (d < 1e-4) { const m = [this.x - R.x0, R.x1 - this.x, this.z - R.z0, R.z1 - this.z], k = m.indexOf(Math.min(...m)); dx = [-1, 1, 0, 0][k]; dz = [0, 0, -1, 1][k]; d = 0; } else { dx /= d; dz /= d; }
      this.push(dx, dz, this.r - d, onHit);
    }
    const kx = Math.floor(this.x / 20), kz = Math.floor(this.z / 20);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const c of cgrid.get((kx + a) + ',' + (kz + b)) || []) {
      let dx = this.x - c.x, dz = this.z - c.z; const d = Math.hypot(dx, dz), m = this.r * 0.8 + c.r; if (d >= m || d < 1e-4) continue; dx /= d; dz /= d; this.push(dx, dz, m - d, onHit);
    }
  }
  push(nx, nz, depth, onHit) {
    this.x += nx * depth; this.z += nz * depth;
    const vn = this.vx * nx + this.vz * nz;
    if (vn < 0) { this.vx -= 1.3 * vn * nx; this.vz -= 1.3 * vn * nz; this.vx *= 0.82; this.vz *= 0.82; if (onHit) onHit(-vn, this); }
  }
  sync(t) {
    this.mesh.position.set(this.x, 0.02, this.z); this.mesh.rotation.y = this.th;
    const k = clamp(this.w * this.speed * 0.004, -0.08, 0.08); this.body.rotation.z = -k;     // roulis en virage
    if (this.police && !this.dead) { const on = Math.floor(t * 7) % 2; this.red.visible = !!on; this.blue.visible = !on; this.glow.material.color.setHex(on ? 0xff2040 : 0x2050ff); }
    for (const b of this.tails || []) b.material.color.setHex(this.in.brake ? 0xff5050 : 0x901010);
  }
  remove() { scene.remove(this.mesh); }
}

// ---------------- PARTIE ----------------
const G = { state: 'load', carId: 'sedan-sports', cam: 0 };
const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Escape' && G.state === 'play') pause(true); else if (e.code === 'Escape' && G.state === 'pause') pause(false);
  if (e.code === 'KeyC' && G.state === 'play') G.cam = (G.cam + 1) % 3;
  if (e.code === 'KeyR' && G.state === 'play') resetCar();
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); if (G.state === 'play') pause(true); });
const touch = { left: 0, right: 0, gas: 0, brake: 0, nitro: 0 };
for (const b of document.querySelectorAll('#touch button')) {
  const k = b.dataset.k, on = (v) => (e) => { e.preventDefault(); touch[k] = v; };
  b.addEventListener('pointerdown', on(1)); b.addEventListener('pointerup', on(0)); b.addEventListener('pointerleave', on(0)); b.addEventListener('pointercancel', on(0));
}
const isTouch = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;

const nearestRoad = (v) => Math.round(v / CELL) * CELL;
function roadSpot(minD, maxD, from) {
  // point au hasard sur une route, entre minD et maxD du joueur
  for (let k = 0; k < 60; k++) {
    const onX = Math.random() < 0.5, line = Math.round(rnd(0, N)) * CELL, t = rnd(0, SIZE);
    const x = onX ? line : t, z = onX ? t : line, d = Math.hypot(x - from.x, z - from.z);
    if (d >= minD && d <= maxD) return { x, z, th: onX ? (Math.random() < 0.5 ? 0 : Math.PI) : (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2) };
  }
  return { x: nearestRoad(from.x + maxD), z: nearestRoad(from.z), th: 0 };
}
function blocked(x0, z0, x1, z1) {                                         // le segment traverse-t-il un pâté de maisons ?
  for (const R of rects) {
    if (!R.block) continue;
    let t0 = 0, t1 = 1; const dx = x1 - x0, dz = z1 - z0;
    for (const [p, d, a, b] of [[x0, dx, R.x0, R.x1], [z0, dz, R.z0, R.z1]]) {
      if (Math.abs(d) < 1e-6) { if (p < a || p > b) { t0 = 2; break; } continue; }
      let ta = (a - p) / d, tb = (b - p) / d; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) break;
    }
    if (t0 <= t1) return true;
  }
  return false;
}

function newGame() {
  for (const c of G.cops || []) c.remove(); for (const c of G.civ || []) c.remove(); for (const p of G.pick || []) scene.remove(p.m); if (G.player) G.player.remove();
  for (const w of G.wrecks || []) w.remove(); for (const b of G.blocks || []) for (const m of b.meshes) scene.remove(m);
  const def = CARS[G.carId];
  const P = new Car(def.model, { scale: def.scale, max: def.max, acc: def.acc, hp: def.hp, grip: def.grip, mass: def.mass });
  P.x = 5 * CELL; P.z = 5 * CELL + LANE; P.th = Math.PI / 2;
  G.player = P; G.cops = []; G.civ = []; G.pick = []; G.wrecks = []; G.blocks = [];
  G.t = 0; G.score = 0; G.heat = 0; G.stars = 1; G.nitro = 60; G.bust = 0; G.copKills = 0; G.driftAcc = 0; G.shake = 0; G.camTh = P.th; G.nextBlock = 25; G.lastStar = 1;
  // lumière des phares du joueur
  if (!G.head) { G.head = new THREE.SpotLight(0xfff0d0, 60, 70, 0.55, 0.5, 1.4); G.headT = new THREE.Object3D(); scene.add(G.head, G.headT); G.head.target = G.headT; }
  if (!G.heli) {
    G.heli = new THREE.SpotLight(0xe8f0ff, 0, 140, 0.22, 0.6, 1); G.heliT = new THREE.Object3D(); scene.add(G.heli, G.heliT); G.heli.target = G.heliT;
    G.heliBeam = new THREE.Mesh(new THREE.ConeGeometry(9, 70, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    scene.add(G.heliBeam); G.copLight = new THREE.PointLight(0xff2040, 0, 30, 1.6); scene.add(G.copLight);
  }
  for (let i = 0; i < 16; i++) spawnCivil(true);
  for (let i = 0; i < 12; i++) spawnPick();
  G.state = 'play'; $('menu').classList.add('hidden'); $('over').classList.add('hidden'); $('hud').classList.remove('hidden'); $('touch').classList.toggle('hidden', !isTouch);
  banner('ILS ARRIVENT !', 2);
}
function spawnCop(heavy) {
  const s = roadSpot(110, 190, G.player);
  const c = new Car(heavy ? 'suv' : 'police', { police: true, scale: heavy ? 1.7 : 1.6, max: 33 + G.stars * 3.2, acc: 17 + G.stars * 1.5, hp: heavy ? 130 : 70, grip: 9, mass: heavy ? 1.6 : 1.1 });
  if (heavy) c.body.material = MODELS.get('suv').mat;
  c.x = s.x; c.z = s.z; c.th = s.th; c.ai = { stuck: 0, rev: 0, wp: null }; G.cops.push(c);
}
function spawnCivil(anywhere) {
  const s = roadSpot(anywhere ? 30 : 120, anywhere ? 260 : 220, G.player);
  const c = new Car(CIVIL[(Math.random() * CIVIL.length) | 0], { civil: true, scale: 1.6, max: rnd(11, 16), hp: 60 });
  const ax = Math.abs(Math.sin(s.th)) > 0.5;                              // roule sur une route est-ouest ?
  c.th = s.th; c.x = s.x; c.z = s.z;
  // voie de droite
  const [fx, fz] = c.fwd(); c.x += fz * LANE; c.z += -fx * LANE;
  if (ax) c.z = nearestRoad(c.z) - fx * LANE; else c.x = nearestRoad(c.x) + fz * LANE;
  c.cruise = c.max; const [gx, gz] = c.fwd(); c.vx = gx * c.cruise; c.vz = gz * c.cruise; c.lastI = null; G.civ.push(c);
}
const PICKS = { cash: { color: 0x40ff70, label: '💰' }, nitro: { color: 0x40c8ff, label: '⚡' }, repair: { color: 0xffa030, label: '🔧' } };
function spawnPick() {
  const s = roadSpot(40, 230, G.player), kind = Math.random() < 0.55 ? 'cash' : Math.random() < 0.6 ? 'nitro' : 'repair';
  const m = new THREE.Group(), col = PICKS[kind].color;
  const core = new THREE.Mesh(kind === 'cash' ? new THREE.OctahedronGeometry(0.9) : kind === 'nitro' ? new THREE.CylinderGeometry(0.45, 0.45, 1.5, 12) : new THREE.TorusGeometry(0.6, 0.22, 8, 16), new THREE.MeshBasicMaterial({ color: col }));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.1, 14, 12, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  core.position.y = 1.4; beam.position.y = 7; m.add(core, beam); m.position.set(s.x + rnd(-3, 3), 0, s.z + rnd(-3, 3)); scene.add(m);
  G.pick.push({ m, core, kind, x: m.position.x, z: m.position.z });
}
// BARRAGE (3 étoiles et plus) : deux voitures de police en travers de la route, devant le joueur
function spawnBlock() {
  const P = G.player, [fx, fz] = P.fwd(), ax = Math.abs(fx) > Math.abs(fz);
  const ix = nearestRoad(P.x + fx * 130), iz = nearestRoad(P.z + fz * 130);
  if (ix < 0 || iz < 0 || ix > SIZE || iz > SIZE) return;
  const meshes = [], cars = [];
  for (const o of [-3.2, 3.2]) {
    const c = new Car('police', { police: true, scale: 1.6, hp: 50 });
    if (ax) { c.x = ix - Math.sign(fx) * 16; c.z = iz + o; c.th = 0; } else { c.x = ix + o; c.z = iz - Math.sign(fz) * 16; c.th = Math.PI / 2; }
    c.parked = true; c.ai = { stuck: 0, rev: 0 }; G.cops.push(c); cars.push(c);
  }
  G.blocks.push({ meshes, cars, t: 30 }); banner('BARRAGE DEVANT !', 1.5);
}
function feed(txt) { const d = document.createElement('div'); d.textContent = txt; $('feed').appendChild(d); setTimeout(() => d.remove(), 1600); }
function banner(txt, s) { const b = $('banner'); b.textContent = txt; b.classList.add('on'); clearTimeout(banner.t); banner.t = setTimeout(() => b.classList.remove('on'), s * 1000); }
function addScore(n, txt) { G.score += Math.round(n * (1 + (G.stars - 1) * 0.25)); if (txt) feed(txt + ' +' + Math.round(n * (1 + (G.stars - 1) * 0.25))); }
function resetCar() {
  const P = G.player; if (G.t - (G.lastReset || -9) < 3) return; G.lastReset = G.t;
  const ax = Math.abs(P.x - nearestRoad(P.x)) < Math.abs(P.z - nearestRoad(P.z));
  if (ax) P.x = nearestRoad(P.x); else P.z = nearestRoad(P.z);
  P.th = ax ? (Math.cos(P.th) >= 0 ? 0 : Math.PI) : (Math.sin(P.th) >= 0 ? Math.PI / 2 : -Math.PI / 2); P.vx = P.vz = 0; P.hp = Math.max(1, P.hp - 10);
}
function wreck(c, why) {
  if (c.dead) return; c.dead = true; c.hp = 0;
  c.body.material = c.body.material.clone(); c.body.material.color.setHex(0x303030);
  if (c.red) { c.red.visible = c.blue.visible = false; c.glow.visible = false; }
  emit('fire', c.x, 1.2, c.z, 14, 6, 0.9, 3); emit('smoke', c.x, 1.5, c.z, 10, 3, 2.2, 3); sfx('boom', 0.8); G.shake = Math.max(G.shake, 0.6);
  c.wreckT = 25; G.wrecks.push(c);
  if (c.police) { G.cops = G.cops.filter(q => q !== c); G.copKills++; G.heat += 25; addScore(500, why || 'POLICIER HORS JEU'); }
  else if (c.civil) G.civ = G.civ.filter(q => q !== c);
}
function hurt(c, imp, other) {
  if (c.dead || imp < 6) return;
  const dmg = (imp - 6) * (c === G.player ? 0.95 : 1.6) / (c.mass || 1);
  c.hp -= dmg;
  if (c === G.player) { G.shake = Math.max(G.shake, clamp(imp / 25, 0.2, 1)); sfx('crash', clamp(imp / 30, 0.2, 1)); emit('spark', c.x, 0.9, c.z, 6, 5, 0.4, 0.5); }
  if (c.hp <= 0) { if (c === G.player) return gameOver('VOITURE DÉTRUITE', 'Ta voiture est en miettes.'); wreck(c, other === G.player ? 'POLICIER DÉMOLI' : 'CARAMBOLAGE'); }
}

// ---------------- BOUCLE DE JEU ----------------
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.state === 'play') { acc += dt; while (acc > 1 / 60) { tick(1 / 60); acc -= 1 / 60; } }
  if (G.player) { render(dt); }
  else { camera.position.set(SIZE / 2 + Math.cos(now / 9000) * 220, 120, SIZE / 2 + Math.sin(now / 9000) * 220); camera.lookAt(SIZE / 2, 0, SIZE / 2); }
  for (const a of scene.userData.blinks || []) a.visible = ((now / 1000 + a.userData.blink) % 1.6) < 0.4;
  updateParts(dt);
  renderer.render(scene, camera);
}
function tick(dt) {
  if (G.state !== 'play') return;
  const P = G.player; G.t += dt;
  // commandes
  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
  P.in.gas = Math.max(k('KeyW', 'KeyZ', 'ArrowUp'), touch.gas); P.in.brake = Math.max(k('KeyS', 'ArrowDown'), touch.brake);
  P.in.steer = (Math.max(k('KeyA', 'KeyQ', 'ArrowLeft'), touch.left) - Math.max(k('KeyD', 'ArrowRight'), touch.right));
  P.in.hand = k('Space'); const wantN = k('ShiftLeft', 'ShiftRight') || touch.nitro;
  const boosting = wantN && G.nitro > 0 && P.in.gas; if (boosting) { G.nitro = Math.max(0, G.nitro - dt * 22); if (!G.wasN) sfx('nitro'); emit('fire', P.x - Math.sin(P.th) * P.len * 0.5, 0.6, P.z - Math.cos(P.th) * P.len * 0.5, 1, 0.5, 0.25, 0.9); } G.wasN = boosting;
  P.step(dt, boosting ? 16 : 0); P.collide((imp) => hurt(P, imp));
  // dérapage : points tant qu'on glisse vite, encaissés quand on se redresse
  if (P.drift > 6 && P.speed > 14) { G.driftAcc += dt * P.drift * 6; if (Math.random() < 0.5) emit('smoke', P.x - Math.sin(P.th) * 1.8, 0.4, P.z - Math.cos(P.th) * 1.8, 1, 0.8, 1, 1.4); }
  else if (G.driftAcc > 0) { if (G.driftAcc > 60) addScore(G.driftAcc, 'DÉRAPAGE'); G.driftAcc = 0; }
  // chaleur -> étoiles
  G.heat += dt * (1 + P.speed / 40);
  let s = 1; for (let i = 2; i <= 5; i++) if (G.heat >= STARS[i]) s = i; if (s > G.stars) { G.stars = s; banner(s + ' ÉTOILES !', 1.8); sfx('star'); } G.stars = Math.max(G.stars, s);
  G.score += dt * 10 * G.stars;
  // police
  const want = COPS[G.stars]; if (G.cops.filter(c => !c.parked).length < want && Math.random() < dt * 1.2) spawnCop(G.stars >= 5 && Math.random() < 0.35);
  if (G.stars >= 3) { G.nextBlock -= dt; if (G.nextBlock <= 0) { G.nextBlock = rnd(28, 45) - G.stars * 3; spawnBlock(); } }
  let near = 0, nearD = 1e9, nearCop = null;
  for (const c of G.cops) {
    const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < nearD) { nearD = d; nearCop = c; }
    if (d > 300 && !c.parked) { c.remove(); c.gone = true; continue; }
    if (!c.parked) copAI(c, dt, d);
    c.step(dt); c.collide((imp) => hurt(c, imp));
    if (d < 9 && P.speed < 4 && c.speed < 6) near++;
    // frôlé
    if (d < 3.6 && P.speed > 24 && !c.missT) { c.missT = 3; } if (c.missT) { c.missT -= dt; if (c.missT <= 0) c.missT = 0; }
  }
  G.cops = G.cops.filter(c => !c.gone);
  // circulation
  for (const c of G.civ) civAI(c, dt);
  G.civ = G.civ.filter(c => { if (Math.hypot(c.x - P.x, c.z - P.z) > 280) { c.remove(); return false; } return true; });
  while (G.civ.length < 16) spawnCivil(false);
  // chocs entre véhicules
  const all = [P, ...G.cops, ...G.civ, ...G.wrecks];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = a.r + b.r;
    if (d >= m || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d, pen = m - d, ma = a.mass, mb = b.mass, tot = ma + mb;
    a.x -= nx * pen * mb / tot; a.z -= nz * pen * mb / tot; b.x += nx * pen * ma / tot; b.z += nz * pen * ma / tot;
    const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (rv >= 0) continue;
    const jimp = -(1.35) * rv / (1 / ma + 1 / mb);
    a.vx -= jimp / ma * nx; a.vz -= jimp / ma * nz; b.vx += jimp / mb * nx; b.vz += jimp / mb * nz;
    if (a.civil) a.hit = true; if (b.civil) b.hit = true;
    const imp = -rv; hurt(a, imp * (b.police && a === P ? 1.1 : 1), b); hurt(b, imp, a);
    if ((a === P || b === P) && imp > 8) { const o = a === P ? b : a; emit('spark', (a.x + b.x) / 2, 0.9, (a.z + b.z) / 2, 8, 6, 0.4, 0.5); if (o.civil && !o.scored) { o.scored = true; addScore(80, 'ACCROCHAGE'); } }
  }
  // épaves
  for (const w of G.wrecks) { w.in = { gas: 0, brake: 0, steer: 0, hand: 0 }; w.step(dt); w.collide(); w.wreckT -= dt; if (Math.random() < dt * 6) emit('smoke', w.x, 1.2, w.z, 1, 1, 2, 2.2); }
  G.wrecks = G.wrecks.filter(w => { if (w.wreckT <= 0) { w.remove(); return false; } return true; });
  // barrages : disparaissent après un moment
  for (const b of G.blocks) { b.t -= dt; if (b.t <= 0) for (const c of b.cars) { if (!c.dead) { c.remove(); G.cops = G.cops.filter(q => q !== c); } } }
  G.blocks = G.blocks.filter(b => b.t > 0);
  // bonus
  for (const p of G.pick) {
    p.core.rotation.y += dt * 2.5; p.core.position.y = 1.4 + Math.sin(G.t * 3 + p.x) * 0.25;
    if (Math.hypot(p.x - P.x, p.z - P.z) < 3.2) {
      p.taken = true; scene.remove(p.m); sfx('pick');
      if (p.kind === 'cash') addScore(250, 'BUTIN'); else if (p.kind === 'nitro') { G.nitro = Math.min(100, G.nitro + 45); feed('NITRO ⚡'); } else { P.hp = Math.min(P.maxHp, P.hp + P.maxHp * 0.35); feed('RÉPARATION 🔧'); }
    } else if (Math.hypot(p.x - P.x, p.z - P.z) > 300) { p.taken = true; scene.remove(p.m); }
  }
  G.pick = G.pick.filter(p => !p.taken); while (G.pick.length < 12) spawnPick();
  // arrestation : à l'arrêt, encerclé
  if (near > 0) G.bust += dt * (near >= 2 ? 1.6 : 1); else G.bust = Math.max(0, G.bust - dt * 1.5);
  if (G.bust >= 3) return gameOver('ARRÊTÉ !', 'La police t\'a coincé.');
  // sons
  if (A.ctx) {
    const sp = P.speed; A.eng.frequency.value = 42 + sp * 3.2 + (boosting ? 30 : 0); A.eng2.frequency.value = (42 + sp * 3.2) * 0.5; A.engF.frequency.value = 400 + sp * 30; A.engG.gain.value = 0.05 + Math.min(0.12, sp / 400) + (P.in.gas ? 0.04 : 0);
    A.sir.frequency.value = (Math.floor(G.t * 1.6) % 2 ? 950 : 700); A.sirG.gain.value = nearCop ? clamp(0.12 * (1 - nearD / 160), 0, 0.12) : 0;
    A.rotG.gain.value = G.stars >= 4 ? 0.06 : 0; A.rotF.frequency.value = 220 + Math.sin(G.t * 75) * 120;
  }
  G.nearCop = nearCop; G.nearD = nearD;
}
// IA DE LA POLICIE : vise la position future du joueur ; si un pâté de maisons gêne, suit les rues de carrefour en carrefour
function copAI(c, dt, d) {
  const P = G.player, lead = clamp(d / 35, 0, 1.3);
  let tx = P.x + P.vx * lead, tz = P.z + P.vz * lead;
  if (d > 22 && blocked(c.x, c.z, tx, tz)) {
    const ci = Math.round(c.x / CELL), cj = Math.round(c.z / CELL), onX = Math.abs(c.x - ci * CELL) < Math.abs(c.z - cj * CELL); // sur une route nord-sud ?
    const pi = Math.round(P.x / CELL), pj = Math.round(P.z / CELL);
    let ni = ci, nj = cj;
    if (onX) { if (pj !== cj && !(Math.abs(c.z - cj * CELL) > 8 && Math.sign(pj - cj) !== Math.sign(cj * CELL - c.z))) nj = cj + Math.sign(pj - cj); else ni = ci + Math.sign(pi - ci); }
    else { if (pi !== ci && !(Math.abs(c.x - ci * CELL) > 8 && Math.sign(pi - ci) !== Math.sign(ci * CELL - c.x))) ni = ci + Math.sign(pi - ci); else nj = cj + Math.sign(pj - cj); }
    // le carrefour le plus proche d'abord si on n'est pas encore dessus
    if (Math.hypot(c.x - ci * CELL, c.z - cj * CELL) > 9 && blocked(c.x, c.z, ni * CELL, nj * CELL)) { ni = ci; nj = cj; }
    tx = clamp(ni, 0, N) * CELL; tz = clamp(nj, 0, N) * CELL;
  }
  const want = Math.atan2(tx - c.x, tz - c.z), err = angDiff(want, c.th);
  const A2 = c.ai;
  if (A2.rev > 0) { A2.rev -= dt; c.in.gas = 0; c.in.brake = 1; c.in.steer = -Math.sign(err); c.in.hand = 0; return; }
  // le fuyard est (presque) à l'arrêt : on l'encercle et on l'arrête au lieu de le percuter
  if (P.speed < 5 && d < 16) { c.in.steer = clamp(err * 2.2, -1, 1); c.in.gas = d > 7 ? 0.4 : 0; c.in.brake = c.speed > 3 && d < 11 ? 1 : 0; c.in.hand = 0; return; }
  c.in.steer = clamp(err * 2.2, -1, 1); c.in.gas = Math.abs(err) < 1.4 ? 1 : 0.35; c.in.brake = Math.abs(err) > 1.9 && c.speed > 10 ? 1 : 0; c.in.hand = Math.abs(err) > 0.9 && c.speed > 18 ? 1 : 0;
  if (c.speed < 2 && c.in.gas) { A2.stuck += dt; if (A2.stuck > 1.2) { A2.stuck = 0; A2.rev = 1.1; } } else A2.stuck = 0;
}
// CIRCULATION : roule sur la voie de droite, tourne parfois aux carrefours ; percutée, elle part en glissade
function civAI(c, dt) {
  if (c.hit || c.dead) { c.in = { gas: 0, brake: 1, steer: 0, hand: 1 }; c.step(dt); c.collide(); return; }
  const ci = Math.round(c.x / CELL), cj = Math.round(c.z / CELL), key = ci + ',' + cj, ix = ci * CELL, iz = cj * CELL;
  const [fx, fz] = c.fwd();
  if (Math.hypot(c.x - ix, c.z - iz) < LANE + 0.8 && c.lastI !== key) {
    c.lastI = key; const r = Math.random();
    if (r < 0.5) {
      const turn = r < 0.25 ? 1 : -1; c.th += turn * Math.PI / 2;
      const [gx, gz] = c.fwd(); c.x = ix + gz * LANE; c.z = iz - gx * LANE;
    }
    if (ci <= 0 && Math.sin(c.th) < -0.5 || ci >= N && Math.sin(c.th) > 0.5 || cj <= 0 && Math.cos(c.th) < -0.5 || cj >= N && Math.cos(c.th) > 0.5) { c.th += Math.PI; const [gx, gz] = c.fwd(); c.x = ix + gz * LANE; c.z = iz - gx * LANE; }
  }
  // freine si quelque chose devant
  let sp = c.cruise; const [gx, gz] = c.fwd();
  for (const o of [G.player, ...G.cops, ...G.civ]) { if (o === c) continue; const dx = o.x - c.x, dz = o.z - c.z, ahead = dx * gx + dz * gz, side = Math.abs(dx * gz - dz * gx); if (ahead > 0 && ahead < 12 && side < 2.4) sp = Math.min(sp, Math.max(0, (ahead - 5) * 1.5)); }
  c.vx = gx * sp; c.vz = gz * sp; c.x += c.vx * dt; c.z += c.vz * dt;
}
function render(dt) {
  const P = G.player, t = G.t;
  for (const c of [P, ...G.cops, ...G.civ, ...G.wrecks]) c.sync(t);
  // caméra de poursuite
  G.camTh += angDiff(P.th, G.camTh) * Math.min(1, dt * (P.speed > 3 ? 4 : 1.5));
  const sp = P.speed, back = [9.5, 15, 4.5][G.cam], up = [3.6, 7, 1.7][G.cam];
  const tx = P.x - Math.sin(G.camTh) * back, tz = P.z - Math.cos(G.camTh) * back;
  camera.position.lerp(v3.set(tx, up + sp * 0.03, tz), Math.min(1, dt * 8));
  G.shake = Math.max(0, G.shake - dt * 2); if (G.shake > 0) camera.position.add(v3.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(G.shake * 0.5));
  camera.lookAt(P.x + Math.sin(P.th) * 6, 1.2, P.z + Math.cos(P.th) * 6);
  camera.fov += ((66 + sp * 0.35 + (G.wasN ? 10 : 0)) - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
  // lumières qui suivent le joueur
  moon.position.set(P.x - 60, 120, P.z + 40); moon.target.position.set(P.x, 0, P.z);
  scene.userData.sky.position.set(P.x, 0, P.z);
  G.head.position.set(P.x + Math.sin(P.th) * 1.5, 1.2, P.z + Math.cos(P.th) * 1.5); G.headT.position.set(P.x + Math.sin(P.th) * 25, 0, P.z + Math.cos(P.th) * 25);
  const heli = G.stars >= 4; G.heli.intensity = heli ? 260 : 0; G.heliBeam.visible = heli;
  if (heli) { const hx = P.x + Math.sin(t * 0.7) * 6, hz = P.z + Math.cos(t * 0.5) * 6; G.heli.position.set(hx, 70, hz); G.heliT.position.set(P.x, 0, P.z); G.heliBeam.position.set((hx + P.x) / 2, 35, (hz + P.z) / 2); G.heliBeam.lookAt(P.x, 0, P.z); G.heliBeam.rotateX(Math.PI / 2); }
  const nc = G.nearCop; G.copLight.intensity = nc && G.nearD < 60 ? 40 : 0; if (nc) { G.copLight.position.set(nc.x, 3, nc.z); G.copLight.color.setHex(Math.floor(t * 7) % 2 ? 0xff2040 : 0x2050ff); }
  if (G.state === 'play') hud();
}
// ---------------- HUD ----------------
function hud() {
  const P = G.player;
  $('speed').textContent = Math.round(P.speed * 3.6);
  $('score').textContent = Math.floor(G.score).toLocaleString('fr-FR');
  const s = Math.floor(G.t); $('time').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const st = '★★★★★'.split('').map((c, i) => `<span class="${i < G.stars ? 'on' : ''}">★</span>`).join(''); if ($('stars').innerHTML !== st) $('stars').innerHTML = st;
  $('stars').classList.toggle('flash', G.nearD < 50);
  $('hp').style.width = Math.max(0, P.hp / P.maxHp * 100) + '%'; $('hp').style.background = P.hp / P.maxHp < 0.3 ? 'linear-gradient(90deg,#ff3b5c,#ff8a5c)' : '';
  $('ni').style.width = G.nitro + '%';
  $('bust').classList.toggle('hidden', G.bust < 0.05); $('bust').querySelector('i').style.width = Math.min(100, G.bust / 3 * 100) + '%';
  // mini-carte qui tourne avec la voiture
  const c = $('map').getContext('2d'), W = 180, sc = W / 2 / 220;
  c.clearRect(0, 0, W, W); c.save(); c.beginPath(); c.arc(W / 2, W / 2, W / 2, 0, 6.283); c.clip();
  c.fillStyle = 'rgba(10,14,24,.85)'; c.fillRect(0, 0, W, W);
  c.translate(W / 2, W / 2); c.rotate(P.th + Math.PI); c.scale(-sc, sc); c.translate(-P.x, -P.z);
  c.fillStyle = '#2a3346'; for (const b of blocks) if (Math.abs(b.x0 - P.x) < 300 && Math.abs(b.z0 - P.z) < 300) { c.fillStyle = b.type === 'park' ? '#1d3a22' : b.type === 'tower' ? '#3a3350' : '#2a3346'; c.fillRect(b.x0, b.z0, BLOCK, BLOCK); }
  for (const p of G.pick) { c.fillStyle = '#' + PICKS[p.kind].color.toString(16).padStart(6, '0'); c.beginPath(); c.arc(p.x, p.z, 5, 0, 6.283); c.fill(); }
  for (const cp of G.cops) { c.fillStyle = Math.floor(G.t * 6) % 2 ? '#ff3050' : '#3060ff'; c.beginPath(); c.arc(cp.x, cp.z, 6, 0, 6.283); c.fill(); }
  c.restore();
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(W / 2, W / 2 - 9); c.lineTo(W / 2 - 6, W / 2 + 7); c.lineTo(W / 2 + 6, W / 2 + 7); c.fill();
}
// ---------------- MENUS / CLASSEMENT ----------------
function pause(on) { G.state = on ? 'pause' : 'play'; $('pause').classList.toggle('hidden', !on); if (A.ctx) (on ? A.ctx.suspend() : A.ctx.resume()); }
async function board(el, me) {
  try {
    const r = await fetch('/chase-api/top'); const list = await r.json();
    el.innerHTML = '<h3>🏆 MEILLEURS FUYARDS</h3>' + (list.length ? list.map((e, i) => `<div class="row${me && e.id === me ? ' me' : ''}"><span>${i + 1}. ${esc(e.name)}</span><span>${e.score.toLocaleString('fr-FR')} · ${Math.floor(e.time / 60)}:${String(e.time % 60).padStart(2, '0')} · ${'★'.repeat(e.stars)}</span></div>`).join('') : '<div class="row"><span>Personne encore — sois le premier !</span></div>');
  } catch { el.innerHTML = '<h3>🏆 MEILLEURS FUYARDS</h3><div class="row"><span>Classement indisponible</span></div>'; }
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function gameOver(title, why) {
  if (G.state !== 'play') return; G.state = 'over';
  const P = G.player; emit('fire', P.x, 1, P.z, 10, 5, 0.8, 3); sfx('boom');
  if (A.ctx) { A.engG.gain.value = 0; A.sirG.gain.value = 0.05; A.rotG.gain.value = 0; }
  const score = Math.floor(G.score), time = Math.floor(G.t), best = Math.max(score, +localStorage.getItem('chase-best') || 0); localStorage.setItem('chase-best', best);
  $('ovt').textContent = title; $('ovs').textContent = why + ' Score : ' + score.toLocaleString('fr-FR') + ' · ' + Math.floor(time / 60) + ' min ' + (time % 60) + ' s · ' + G.stars + ' étoile(s) · ' + G.copKills + ' policier(s) hors jeu · record : ' + best.toLocaleString('fr-FR');
  setTimeout(() => { $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('over').classList.remove('hidden'); }, 1300);
  let id = null;
  try { const r = await fetch('/chase-api/score', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: $('name').value.trim() || 'Anonyme', score, time, stars: G.stars, cops: G.copKills }) }); id = (await r.json()).id; } catch { }
  board($('board2'), id);
}
function menu() {
  G.state = 'menu'; $('load').classList.add('hidden'); $('menu').classList.remove('hidden');
  $('name').value = localStorage.getItem('chase-name') || '';
  const box = $('cars'); box.innerHTML = '';
  for (const [id, c] of Object.entries(CARS)) { const b = document.createElement('button'); b.innerHTML = `<b>${c.name}</b><span>${c.desc} · ${Math.round(c.max * 3.6)} km/h · ${c.hp} PV</span>`; b.className = id === G.carId ? 'on' : ''; b.onclick = () => { G.carId = id; for (const x of box.children) x.className = ''; b.className = 'on'; }; box.appendChild(b); }
  board($('board'));
}
$('play').onclick = () => { localStorage.setItem('chase-name', $('name').value.trim()); audioInit(); A.ctx.resume(); newGame(); };
$('again').onclick = () => { audioInit(); A.ctx.resume(); newGame(); };
$('resume').onclick = () => pause(false);
$('quit').onclick = () => { pause(false); gameOver('ABANDON', 'Tu as rendu les clés.'); };

(async () => {
  try { await loadModels(); } catch (e) { $('loadt').textContent = 'Impossible de charger les modèles 3D : ' + e.message; return; }
  buildCity(); menu(); requestAnimationFrame(frame);
  window.__chase = { G, keys, CARS, blocks, tick, newGame };                                // tests
})();
