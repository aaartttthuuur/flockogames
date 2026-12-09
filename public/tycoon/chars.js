import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import * as D from './data.js';

/* Personnages de Flocko Factory : le modèle Flocko, ses variantes et ses compagnons 3D. */

export const clock = { t: { value: 0 } };        // temps partagé par les shaders de langues
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------- shader du perso : marche, pencher, cou, ventre, balancement ---------- */
const GLSL = `
uniform float uBend, uNeck, uYaw, uCrouch, uBelly, uSquash, uTilt, uWalk, uWalkAmp;
mat3 rX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0., 0.,c,s, 0.,-s,c);}
mat3 rY(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s, 0.,1.,0., s,0.,c);}
mat3 rZ(float a){float c=cos(a),s=sin(a);return mat3(c,s,0., -s,c,0., 0.,0.,1.);}
vec3 deformP(vec3 p){
  float y0 = p.y;
  float side = smoothstep(-0.04,0.04,p.x)*2.0-1.0;
  float legW = 1.0 - smoothstep(0.80,1.0,y0);
  vec3 H0 = vec3(0.,0.95,0.);
  p = H0 + rX(sin(uWalk)*uWalkAmp*side*legW) * (p - H0);
  float armW = smoothstep(0.18,0.3,abs(p.x))*smoothstep(1.0,1.2,y0)*(1.0-smoothstep(1.45,1.6,y0));
  vec3 S0 = vec3(sign(p.x)*0.2,1.45,0.);
  p = S0 + rX(-sin(uWalk)*uWalkAmp*side*0.9*armW) * (p - S0);
  float bw = smoothstep(0.78,1.0,y0)*(1.0-smoothstep(1.12,1.38,y0));
  p.xz *= 1.0 + uBelly*0.55*bw;
  p.y *= 1.0 - uSquash*0.06; p.xz *= 1.0 + uSquash*0.05;
  float wN = smoothstep(1.50,1.66,y0), wB = smoothstep(0.80,1.15,y0);
  vec3 N0 = vec3(0.,1.56,0.); p = N0 + rY(uYaw*wN) * (rX(uNeck*wN) * (p - N0));
  vec3 H1 = vec3(0.,0.95,0.); p = H1 + rX(uBend*wB) * (p - H1);
  p.y -= uCrouch * smoothstep(0.12,0.6,y0);
  p.z += uCrouch * 0.5 * smoothstep(0.2,0.6,y0);
  return rZ(uTilt*smoothstep(0.1,1.3,y0)) * p;
}
vec3 deformN(vec3 n, float y0){
  float wN = smoothstep(1.50,1.66,y0), wB = smoothstep(0.80,1.15,y0);
  n = rY(uYaw*wN) * (rX(uNeck*wN) * n);
  n = rX(uBend*wB) * n;
  return rZ(uTilt*smoothstep(0.1,1.3,y0)) * n;
}`;
function injectDeform(material, U, withNormal) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL).replace('#include <begin_vertex>', 'vec3 transformed = deformP(vec3(position));');
    if (withNormal) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = deformN(vec3(normal), position.y);');
  };
  material.customProgramCacheKey = () => 'tycoon-perso' + (withNormal ? 'N' : 'D');
}

/* ---------- chargement des ressources ---------- */
export async function loadAssets() {
  // Les ressources distantes ne doivent jamais empêcher le jeu de démarrer.
  const optionalLoad = (promise, ms) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(null); },
    );
  });

  let mesh = null;
  const gltf = await optionalLoad(new GLTFLoader().loadAsync('/tycoon/models/perso.glb?v=1'), 4500);
  if (gltf?.scene) gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });

  let collage = await optionalLoad(new THREE.TextureLoader().loadAsync('/tycoon/models/collage.jpg?v=1'), 2500);
  if (!collage) {
    // Texture de remplacement locale : aucune requête réseau supplémentaire.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffb8d7'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#fff0f7';
    for (let y = 16; y < 256; y += 48) for (let x = 16; x < 256; x += 48) {
      ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill();
    }
    collage = new THREE.CanvasTexture(canvas);
  }
  collage.colorSpace = THREE.SRGBColorSpace;
  collage.wrapS = collage.wrapT = THREE.RepeatWrapping;
  collage.anisotropy = 4;

  let persoGeo = mesh?.geometry;
  let persoMat = Array.isArray(mesh?.material) ? mesh.material[0] : mesh?.material;
  if (!persoGeo || !persoMat) {
    // Avatar de secours 3D, à proportions Flocko, si le GLB est inaccessible.
    persoGeo = new THREE.CapsuleGeometry(0.48, 0.82, 6, 16);
    persoGeo.translate(0, 0.91, 0);
    persoMat = new THREE.MeshStandardMaterial({ color: 0xffc7df, roughness: 0.78 });
  }

  const tongueMat = new THREE.MeshStandardMaterial({ color: 0xff4f86, roughness: 0.3, emissive: 0x4a0a1c, side: THREE.DoubleSide });
  tongueMat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = clock.t;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
      float k = position.y*0.5; float ph = dot(modelMatrix[3].xyz, vec3(1.7,0.9,2.3));
      transformed.x += sin(uT*9.0 + position.y*4.0 + ph)*0.32*k*k;
      transformed.z += cos(uT*7.0 + position.y*3.0 + ph)*0.22*k*k;`);
  };
  tongueMat.customProgramCacheKey = () => 'tycoon-tongue';
  const dogMat = new THREE.MeshStandardMaterial({ map: collage, roughness: 0.65 });
  const carMat = new THREE.MeshStandardMaterial({ map: collage, roughness: 0.35, metalness: 0.25 });
  return { persoGeo, persoMat, collage, tongueMat, dogMat, carMat, sph: new THREE.SphereGeometry(1, 14, 10), box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 14), tongueGeo: new THREE.SphereGeometry(1, 8, 14).scale(0.07, 1, 0.032).translate(0, 1, 0) };
}


/* Accessoires 3D attachés au même mesh Flocko : les pets gardent tous la tête et le visage du personnage d'origine. */
function addFlockoAccessories(parent, look = {}, A) {
  const mat = (color, metalness = 0.2, emissive = 0) => new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.32, emissive, emissiveIntensity: emissive ? 0.45 : 0 });
  const piece = (geo, material, pos, scale, rot = null) => {
    const m = new THREE.Mesh(geo, material); m.position.set(pos[0], pos[1], pos[2]); m.scale.set(scale[0], scale[1], scale[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]); m.castShadow = true; parent.add(m); return m;
  };
  if (look.halo) piece(new THREE.TorusGeometry(0.39, 0.045, 10, 40), mat(look.halo, 0.5, look.halo), [0, 2.13, 0], [1, 0.78, 1], [Math.PI / 2, 0, 0]);
  if (look.crown) {
    const gold = mat(look.crown, 0.72, look.crown);
    piece(new THREE.TorusGeometry(0.27, 0.055, 8, 28), gold, [0, 1.91, 0], [1, 0.7, 1], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI * 0.82 + i * Math.PI * 0.41;
      piece(new THREE.ConeGeometry(0.07, 0.22, 8), gold, [Math.sin(a) * 0.25, 2.04 + (i % 2) * 0.035, Math.cos(a) * 0.18], [1, 1, 1]);
    }
    piece(new THREE.SphereGeometry(0.07, 12, 8), mat(0xff5d85, 0.4, 0xff5d85), [0, 2.17, 0.2], [1, 1, 0.7]);
  }
  if (look.horns) {
    const horn = mat(look.horns, 0.25, look.horns);
    for (const side of [-1, 1]) piece(new THREE.ConeGeometry(0.13, 0.42, 10), horn, [side * 0.3, 1.91, -0.02], [1, 1, 0.8], [0, 0, side * -0.32]);
  }
  if (look.wings) {
    const wing = mat(look.wings, 0.16, look.wings);
    for (const side of [-1, 1]) {
      const root = new THREE.Group(); root.position.set(side * 0.45, 1.34, -0.16); root.rotation.z = side * -0.18; parent.add(root);
      for (let i = 0; i < 4; i++) {
        const feather = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), wing);
        feather.scale.set(0.6, 1.25, 0.22); feather.position.set(side * (0.14 + i * 0.07), -0.04 - i * 0.1, -i * 0.035);
        feather.rotation.z = side * (0.35 + i * 0.13); feather.castShadow = true; root.add(feather);
      }
    }
  }
  if (look.scarf) {
    const scarf = mat(look.scarf, 0.08, look.scarf);
    piece(new THREE.TorusGeometry(0.28, 0.105, 10, 32), scarf, [0, 1.46, 0], [1, 0.76, 1], [Math.PI / 2, 0, 0]);
    piece(new THREE.SphereGeometry(0.12, 10, 8), scarf, [0.2, 1.35, 0.24], [0.7, 1.8, 0.55], [0, 0, -0.35]);
  }
  if (look.mask) piece(new THREE.SphereGeometry(0.25, 18, 12), mat(look.mask, 0.1, look.mask), [0, 1.65, 0.22], [1.35, 0.42, 0.36]);
  if (look.aura) piece(new THREE.TorusGeometry(0.72, 0.045, 8, 48), mat(look.aura, 0.35, look.aura), [0, 0.08, 0], [1, 0.76, 1], [Math.PI / 2, 0, 0]);
}

/* ---------- le perso ---------- */
export class Perso {
  constructor(A, { scale = 1, gold = false, rainbow = false, tint = 0, glow = 0, shadow = false, crown = false, wings = 0, horns = 0, halo = 0, scarf = 0, mask = 0, aura = 0 } = {}) {
    this.rainbow = rainbow;
    this.U = Object.fromEntries(['Bend', 'Neck', 'Yaw', 'Crouch', 'Belly', 'Squash', 'Tilt', 'Walk', 'WalkAmp'].map((k) => ['u' + k, { value: 0 }]));
    const m = A.persoMat.clone(); m.roughness = 0.8; m.metalness = 0;
    if (tint) { m.color.set(tint); m.emissive = new THREE.Color(tint).multiplyScalar(0.1); }
    if (glow) m.emissive = new THREE.Color(glow);
    if (rainbow) { m.emissive = new THREE.Color(0x222222); m.emissiveIntensity = 1; }
    if (gold) { m.color.set(0xffd75a); m.metalness = 0.35; m.roughness = 0.35; m.emissive = new THREE.Color(0x6b4a00); }
    injectDeform(m, this.U, true);
    this.mesh = new THREE.Mesh(A.persoGeo, m);
    this.mesh.frustumCulled = false; this.mesh.castShadow = shadow;
    if (shadow) { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); injectDeform(d, this.U, false); this.mesh.customDepthMaterial = d; }
    this.group = new THREE.Group(); this.group.add(this.mesh);
    addFlockoAccessories(this.group, { crown, wings, horns, halo, scarf, mask, aura }, A);
    this.group.scale.setScalar(scale);
    this.walk = 0; this.e = 0; this.chew = 0;
  }
  set(o) { for (const k in o) this.U['u' + k[0].toUpperCase() + k.slice(1)].value = o[k]; }
  /** m = { move: 0..1 (vitesse de marche), eat: 0..1 (penché dans la cuvette), chewing } */
  update(dt, t, m) {
    const mv = m.move || 0, eatT = m.eat || 0;
    this.walk += dt * (6 + 8 * mv); this.e += (eatT - this.e) * (1 - Math.exp(-12 * dt));
    this.chew += dt * 24;
    if (this.rainbow) { const m = this.mesh.material; m.emissive.setHSL((t * 0.25) % 1, 0.9, 0.28); m.color.setHSL(((t * 0.25) + 0.5) % 1, 0.65, 0.78); }
    const e = this.e;
    this.set({
      walk: this.walk, walkAmp: 0.75 * mv,
      bend: 0.05 + 1.4 * e + Math.sin(t * 1.6) * 0.012, crouch: 0.44 * e,
      neck: 0.7 * e + (m.chewing ? Math.sin(this.chew) * 0.1 * e : 0),
      yaw: m.look || 0, tilt: Math.sin(t * 11) * (m.wiggle || 0) * 0.1, squash: m.squash || 0, belly: m.belly || 0,
    });
  }
}

/* ---------- langues folles ---------- */
function addTongue(A, parent, pos, dir, len, w = 1) {
  const m = new THREE.Mesh(A.tongueGeo, A.tongueMat);
  m.scale.set(w, len / 2, w); m.position.copy(pos);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  parent.add(m); return m;
}
function googly(A, parent, pos, r, crazy) {
  const white = new THREE.Mesh(A.sph, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 })); white.scale.setScalar(r); white.position.copy(pos);
  const pupil = new THREE.Mesh(A.sph, new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 })); pupil.scale.setScalar(0.45); pupil.position.set(0, 0, 0.62);
  white.add(pupil); parent.add(white); white.userData = { pupil, r, crazy, ph: rnd(0, 6) }; return white;
}

/* ---------- le chien fou : collage sur le corps, yeux de travers, langues partout ---------- */
export class Dog {
  constructor(A, { scale = 1, tongues = 7, shadow = false } = {}) {
    const g = (this.group = new THREE.Group()), mk = (geo, mat, s, p, castS = shadow) => { const m = new THREE.Mesh(geo, mat); m.scale.set(...s); m.position.set(...p); m.castShadow = castS; g.add(m); return m; };
    this.body = mk(A.sph, A.dogMat, [0.42, 0.36, 0.62], [0, 0.62, 0]);
    this.head = new THREE.Group(); this.head.position.set(0, 0.88, 0.5); g.add(this.head);
    const hm = (geo, mat, s, p) => { const m = new THREE.Mesh(geo, mat); m.scale.set(...s); m.position.set(...p); m.castShadow = shadow; this.head.add(m); return m; };
    hm(A.sph, A.dogMat, [0.3, 0.27, 0.3], [0, 0, 0]);
    hm(A.sph, new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.6 }), [0.17, 0.12, 0.2], [0, -0.07, 0.24]);
    hm(A.sph, new THREE.MeshStandardMaterial({ color: 0x1a0a0a, roughness: 0.5 }), [0.07, 0.045, 0.05], [0, 0.0, 0.43]);   // truffe
    const earMat = new THREE.MeshStandardMaterial({ color: 0xff8fb7, roughness: 0.7 });
    this.ears = [-1, 1].map((s) => { const e = hm(A.sph, earMat, [0.07, 0.2, 0.12], [s * 0.27, 0.0, -0.02]); e.rotation.z = s * 0.7; return e; });
    this.eyes = [googly(A, this.head, new THREE.Vector3(-0.13, 0.17, 0.2), 0.12, 1), googly(A, this.head, new THREE.Vector3(0.14, 0.2, 0.2), 0.085, 1)];
    for (const [x, z, y] of [[-0.22, 0.38, 0.28], [0.22, 0.38, 0.28], [-0.22, -0.4, 0.28], [0.22, -0.4, 0.28]]) { const l = mk(A.cyl, A.dogMat, [0.07, 0.3, 0.07], [x, y, z]); l.castShadow = false; }
    this.tail = mk(A.sph, A.dogMat, [0.06, 0.06, 0.3], [0, 0.78, -0.62]);
    // langues : bouche, côtés de la tête, oreilles, flancs, derrière, queue
    this.tongues = [];
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const spots = [
      [this.head, V(0, -0.1, 0.34), V(0, -0.4, 1), 0.95], [this.head, V(-0.28, 0.05, 0.05), V(-1, 0.1, 0.2), 0.7], [this.head, V(0.28, 0.05, 0.05), V(1, 0.1, 0.2), 0.7],
      [this.head, V(0, 0.27, 0.0), V(0, 1, 0.1), 0.6], [g, V(-0.4, 0.62, 0.1), V(-1, 0.2, 0), 0.75], [g, V(0.4, 0.62, -0.1), V(1, 0.2, 0), 0.75], [g, V(0, 0.7, -0.6), V(0, 0.3, -1), 0.85],
      [g, V(0, 0.98, 0.1), V(0, 1, 0), 0.7], [this.head, V(0.1, -0.2, 0.3), V(0.4, -1, 0.5), 0.6],
    ];
    for (let i = 0; i < Math.min(tongues, spots.length); i++) { const [p, pos, dir, len] = spots[i]; const t = addTongue(A, p, pos, dir, len); t.userData.base = len; this.tongues.push(t); }
    g.scale.setScalar(scale); this.ph = rnd(0, 6); this.e = 0; this.gallop = 0;
  }
  /** m = { move, eat, excited } */
  update(dt, t, m) {
    this.e += (m.eat - this.e) * (1 - Math.exp(-10 * dt));
    this.gallop += dt * (4 + 10 * m.move);
    const e = this.e, ex = 1 + (m.excited || 0) * 1.5;
    this.head.rotation.x = 0.1 + 0.95 * e + Math.sin(t * 22) * 0.12 * e;
    this.head.position.y = 0.88 - 0.12 * e; this.head.position.z = 0.5 + 0.12 * e;
    this.head.rotation.z = Math.sin(t * 5 + this.ph) * 0.12 * ex;
    this.body.rotation.x = 0.35 * e; this.body.position.y = 0.62 + Math.abs(Math.sin(this.gallop)) * 0.1 * m.move;
    this.tail.rotation.y = Math.sin(t * 18) * 0.7; this.ears.forEach((ear, i) => { ear.rotation.z = (i ? 1 : -1) * (0.7 + Math.sin(t * 9 + i) * 0.4 * ex); });
    for (const eye of this.eyes) { const u = eye.userData; u.pupil.position.set(Math.sin(t * 7 + u.ph) * 0.28, Math.cos(t * 5.3 + u.ph * 2) * 0.28, 0.62); }
    for (const [i, tg] of this.tongues.entries()) { const s = 1 + Math.sin(t * 6 + i * 1.7) * 0.22 + (m.excited || 0) * 0.35 + e * 0.2; tg.scale.y = (tg.userData.base / 2) * s; }
  }
}

/* ---------- la voiture-perso : une variante du même Flocko, intégrée à la ligne de fabrication ---------- */
export class Car {
  constructor(A, { scale = 1, shadow = false, gold = false, rainbow = false, tint = 0, glow = 0, crown = false, wings = 0, horns = 0, halo = 0, scarf = 0, mask = 0, aura = 0 } = {}) {
    this.rainbow = rainbow;
    const g = (this.group = new THREE.Group()), mk = (geo, mat, s, p, parent = g) => { const m = new THREE.Mesh(geo, mat); m.scale.set(...s); m.position.set(...p); m.castShadow = shadow; parent.add(m); return m; };
    this.body = new THREE.Group(); g.add(this.body);
    const paint = this.paint = new THREE.MeshStandardMaterial({ map: gold || rainbow ? null : A.collage, color: gold ? 0xffc83a : rainbow ? 0xff7aa8 : 0xffd0e8, roughness: 0.3, metalness: gold ? 0.6 : 0.25, emissive: gold ? 0x4a3200 : 0x000000 });
    mk(A.box, paint, [1.15, 0.28, 1.6], [0, 0.42, 0.1], this.body);                                   // châssis
    mk(A.box, new THREE.MeshStandardMaterial({ color: 0xe5484d, roughness: 0.35 }), [1.2, 0.12, 0.4], [0, 0.62, 0.78], this.body);   // capot
    mk(A.box, new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5 }), [1.25, 0.12, 0.16], [0, 0.4, 0.95], this.body);  // pare-chocs
    for (const s of [-1, 1]) mk(A.sph, new THREE.MeshStandardMaterial({ color: 0xfff2a0, emissive: 0xffd24a, emissiveIntensity: 1.2 }), [0.15, 0.11, 0.07], [s * 0.42, 0.66, 0.97], this.body);
    mk(A.box, new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5 }), [0.5, 0.06, 0.06], [0, 1.12, 0.56], this.body);   // volant
    this.perso = new Perso(A, { shadow, gold, rainbow, tint, glow, crown, wings, horns, halo, scarf, mask, aura });
    this.perso.group.position.set(0, 0.54, 0.12); this.perso.group.scale.setScalar(0.9); this.body.add(this.perso.group);
    this.wheels = [];
    for (const [x, z] of [[-0.66, 0.6], [0.66, 0.6], [-0.66, -0.45], [0.66, -0.45]]) {
      const w = new THREE.Group(); w.position.set(x, 0.32, z); g.add(w);
      const tire = mk(A.cyl, new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.8 }), [0.32, 0.24, 0.32], [0, 0, 0], w); tire.rotation.z = Math.PI / 2;
      const rim = mk(A.cyl, new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.9, roughness: 0.2 }), [0.18, 0.26, 0.18], [0, 0, 0], w); rim.rotation.z = Math.PI / 2;
      this.wheels.push(w);
    }
    g.scale.setScalar(scale); this.roll = 0; this.e = 0;
  }
  /** m = { move, eat, chewing, wiggle } */
  update(dt, t, m) {
    if (this.rainbow) this.paint.color.setHSL((t * 0.25) % 1, 0.85, 0.6);
    this.e += ((m.eat || 0) - this.e) * (1 - Math.exp(-10 * dt));
    this.roll += dt * (3 + 14 * (m.move || 0));
    this.wheels.forEach((w) => { w.children.forEach((c) => { c.rotation.x = this.roll; }); });
    this.perso.update(dt, t, { move: 0, eat: Math.min(1, 0.25 + this.e * 0.8), chewing: m.chewing, wiggle: (m.wiggle || 0) + (m.move || 0) * 0.5 });
    this.body.rotation.x = 0.12 * this.e + Math.sin(t * 9) * 0.015 * (m.move || 0); this.body.position.y = Math.abs(Math.sin(t * 12)) * 0.04 * (m.move || 0);
  }
}

/* Les anciens objets de toilette et de caca ont été retirés : l’économie passe désormais par les chaînes de production. */

/* ---------- le soldat d'Infection : le personnage du joueur (modèle Mixamo, animations repos / marche / course) ---------- */
export const TINTS = [[1, 1, 1], [0.62, 0.8, 0.55], [0.6, 0.72, 0.95], [0.95, 0.6, 0.5], [1, 0.85, 0.4], [0.8, 0.6, 1]];
export async function loadSoldier() {
  const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
  const g = await L.loadAsync('/infection/models/soldier.glb');
  g.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g.scene);
  return { scene: g.scene, clips: g.animations, h: box.max.y - box.min.y, minY: box.min.y };
}
export class Soldier {
  constructor(SD, look = 0, { height = 1.8, shadow = false } = {}) {
    const root = cloneSkinned(SD.scene), k = height / SD.h, tint = TINTS[look % TINTS.length];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; o.castShadow = shadow;
      o.material = o.material.clone();
      if (!/visor/i.test(o.name) && o.material.color) o.material.color.setRGB(tint[0], tint[1], tint[2]);
    });
    root.scale.setScalar(k); root.position.y = -SD.minY * k; root.rotation.y = Math.PI;    // le modèle regarde vers -Z : on le retourne
    this.group = new THREE.Group(); this.group.add(root);
    this.mixer = new THREE.AnimationMixer(root); this.act = {}; this.w = { Idle: 1, Walk: 0, Run: 0 };
    for (const n of ['Idle', 'Walk', 'Run']) { const c = SD.clips.find((x) => x.name === n); if (c) { const a = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(n === 'Idle' ? 1 : 0); this.act[n] = a; } }
  }
  /** speed : 0 = à l'arrêt, 1 = marche, 2 = course */
  update(dt, speed) {
    const tg = { Idle: speed < 0.2 ? 1 : 0, Walk: speed >= 0.2 && speed < 1.5 ? 1 : 0, Run: speed >= 1.5 ? 1 : 0 }, f = 1 - Math.exp(-10 * dt);
    for (const n in this.act) { this.w[n] += (tg[n] - this.w[n]) * f; this.act[n].setEffectiveWeight(this.w[n]); }
    if (this.act.Walk) this.act.Walk.timeScale = 0.8 + Math.min(speed, 1) * 0.5;
    this.mixer.update(dt);
  }
}

/* ---------- portrait : la tête du perso, photographiée une fois dans une texture pour la coller partout dans le monde ---------- */
export function makePortrait(renderer, A) {
  const size = 256, rt = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.SRGBColorSpace });
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0xffe9a8);
  sc.add(new THREE.AmbientLight(0xffffff, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(1, 2, 3); sc.add(d);
  const p = new Perso(A); p.set({ bend: 0, neck: 0 }); sc.add(p.group);
  const cam = new THREE.PerspectiveCamera(15, 1, 0.5, 10); cam.position.set(0, 1.7, 2.6); cam.lookAt(0, 1.7, 0);
  const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(prev);
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  return rt.texture;
}


/* ---------- compagnon Flocko 3D : même modèle GLB, couleurs et accessoires propres à chaque pet ---------- */
export function makeFlockoPet(A, variantIndex, { scale = 0.62, shadow = false } = {}) {
  const v = variantIndex >= 0 && variantIndex < D.NV ? variantIndex : 0;
  const look = D.VARIANTS[v]?.look || {};
  const opts = { ...look, shadow, scale: 1 };
  const obj = look.car ? new Car(A, opts) : new Perso(A, opts);
  obj.group.scale.setScalar(scale * (look.scale || 1));
  return {
    group: obj.group,
    update(dt, t, motion = {}) {
      obj.update(dt, t, { move: motion.move || 0, eat: 0, chewing: false, wiggle: motion.wiggle || 0.35, squash: 0, excited: motion.excited || 0 });
    },
  };
}

/* Image 3D d'une seule carte, appelée progressivement après l'ouverture du jeu pour éviter un blocage. */
export function makeVariantShot(renderer, A, v, w = 168, h = 224) {
  const rt = new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.SRGBColorSpace, samples: 2 });
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 1.5));
  const d = new THREE.DirectionalLight(0xffffff, 2.4); d.position.set(1.5, 3, 4); sc.add(d);
  const cam = new THREE.PerspectiveCamera(28, w / h, 0.5, 30);
  const prev = renderer.getRenderTarget(), pc = renderer.getClearColor(new THREE.Color()), pa = renderer.getClearAlpha();
  const buf = new Uint8Array(w * h * 4);
  const L = v.look || {}, sc1 = L.scale || 1;
  const o = L.car ? new Car(A, { ...L, scale: 1 }) : new Perso(A, { ...L, scale: 1 });
  if (L.car) o.update(0, 0.3, { move: 0, eat: 0 }); else o.update(0, 0.9, { move: 0, eat: 0 });
  o.group.rotation.y = L.car ? 0.7 : 0.35; sc.add(o.group);
  const hgt = L.car ? 1.6 : 1.9 * sc1, wid = L.car ? 2 : 1.2 * sc1;
  const dist = Math.max(hgt / (2 * Math.tan(THREE.MathUtils.degToRad(14))), wid / (2 * Math.tan(THREE.MathUtils.degToRad(14)) * (w / h))) * 1.12;
  if (!L.car) o.group.scale.setScalar(sc1);
  const cy = L.car ? 0.7 : 0.95 * sc1; cam.position.set(0, cy + 0.15, dist); cam.lookAt(0, cy, 0);
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  ctx.putImageData(img, 0, 0);
  sc.remove(o.group); rt.dispose(); renderer.setRenderTarget(prev); renderer.setClearColor(pc, pa);
  return cv.toDataURL('image/webp', 0.82);
}

/* ---------- cartes de collection : chaque variante est « photographiée » une fois (fond transparent) et réutilisée dans l'interface ---------- */
export function makeVariantShots(renderer, A, variants, w = 168, h = 224) {
  const rt = new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.SRGBColorSpace, samples: 4 });
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 1.5)); const d = new THREE.DirectionalLight(0xffffff, 2.4); d.position.set(1.5, 3, 4); sc.add(d);
  const cam = new THREE.PerspectiveCamera(28, w / h, 0.5, 30);
  const prev = renderer.getRenderTarget(), pc = renderer.getClearColor(new THREE.Color()), pa = renderer.getClearAlpha();
  const buf = new Uint8Array(w * h * 4), out = [];
  renderer.setClearColor(0x000000, 0);
  for (const v of variants) {
    const L = v.look || {}, sc1 = L.scale || 1;
    const o = L.car ? new Car(A, { ...L, scale: 1 }) : new Perso(A, { ...L, scale: 1 });
    if (L.car) { o.update(0, 0.3, { move: 0, eat: 0 }); } else o.update(0, 0.9, { move: 0, eat: 0 });
    o.group.rotation.y = L.car ? 0.7 : 0.35; sc.add(o.group);
    const hgt = L.car ? 1.6 : 1.9 * sc1, wid = L.car ? 2 : 1.2 * sc1, dist = Math.max(hgt / (2 * Math.tan(THREE.MathUtils.degToRad(14))), wid / (2 * Math.tan(THREE.MathUtils.degToRad(14)) * (w / h))) * 1.12;
    if (!L.car) o.group.scale.setScalar(sc1);
    const cy = L.car ? 0.7 : 0.95 * sc1; cam.position.set(0, cy + 0.15, dist); cam.lookAt(0, cy, 0);
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d'), img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    ctx.putImageData(img, 0, 0); out.push(cv.toDataURL('image/png'));
    sc.remove(o.group);
  }
  renderer.setRenderTarget(prev); renderer.setClearColor(pc, pa); rt.dispose();
  return out;
}
