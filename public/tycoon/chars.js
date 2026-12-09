import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* Personnages de Toilettes Tycoon : le perso (mesh animé par shader), le chien fou
   aux langues partout, la voiture-perso, plus les toilettes et les cacas. */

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
  const gltf = await new GLTFLoader().loadAsync('/toilettes/models/perso.glb?v=1');
  let mesh; gltf.scene.traverse((o) => { if (o.isMesh) mesh = o; });
  const collage = await new THREE.TextureLoader().loadAsync('/tycoon/models/collage.jpg?v=1');
  collage.colorSpace = THREE.SRGBColorSpace; collage.wrapS = collage.wrapT = THREE.RepeatWrapping; collage.anisotropy = 4;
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
  return { persoGeo: mesh.geometry, persoMat: mesh.material, collage, tongueMat, dogMat, carMat, sph: new THREE.SphereGeometry(1, 14, 10), box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 14), tongueGeo: new THREE.SphereGeometry(1, 8, 14).scale(0.07, 1, 0.032).translate(0, 1, 0) };
}

/* ---------- le perso ---------- */
export class Perso {
  constructor(A, { scale = 1, gold = false, shadow = false } = {}) {
    this.U = Object.fromEntries(['Bend', 'Neck', 'Yaw', 'Crouch', 'Belly', 'Squash', 'Tilt', 'Walk', 'WalkAmp'].map((k) => ['u' + k, { value: 0 }]));
    const m = A.persoMat.clone(); m.roughness = 0.8; m.metalness = 0;
    if (gold) { m.color.set(0xffe27a); m.metalness = 0.7; m.roughness = 0.3; m.emissive = new THREE.Color(0x4a3200); }
    injectDeform(m, this.U, true);
    this.mesh = new THREE.Mesh(A.persoGeo, m);
    this.mesh.frustumCulled = false; this.mesh.castShadow = shadow;
    if (shadow) { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); injectDeform(d, this.U, false); this.mesh.customDepthMaterial = d; }
    this.group = new THREE.Group(); this.group.add(this.mesh); this.group.scale.setScalar(scale);
    this.walk = 0; this.e = 0; this.chew = 0;
  }
  set(o) { for (const k in o) this.U['u' + k[0].toUpperCase() + k.slice(1)].value = o[k]; }
  /** m = { move: 0..1 (vitesse de marche), eat: 0..1 (penché dans la cuvette), chewing } */
  update(dt, t, m) {
    this.walk += dt * (6 + 8 * m.move); this.e += (m.eat - this.e) * (1 - Math.exp(-12 * dt));
    this.chew += dt * 24;
    const e = this.e;
    this.set({
      walk: this.walk, walkAmp: 0.75 * m.move,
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

/* ---------- la voiture-perso : livrée collage, yeux fous, langues au pare-chocs ---------- */
export class Car {
  constructor(A, { scale = 1, shadow = false } = {}) {
    const g = (this.group = new THREE.Group()), mk = (geo, mat, s, p, parent = g) => { const m = new THREE.Mesh(geo, mat); m.scale.set(...s); m.position.set(...p); m.castShadow = shadow; parent.add(m); return m; };
    this.body = new THREE.Group(); g.add(this.body);
    mk(A.box, A.carMat, [1.25, 0.5, 2.3], [0, 0.58, 0], this.body);
    mk(A.box, new THREE.MeshStandardMaterial({ map: A.collage, roughness: 0.3, metalness: 0.2, color: 0xffd0e8 }), [1.0, 0.42, 1.1], [0, 1.0, -0.25], this.body);
    mk(A.box, new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.05, metalness: 0.6 }), [1.02, 0.28, 0.5], [0, 1.02, 0.3], this.body);
    mk(A.box, new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5 }), [1.3, 0.12, 0.2], [0, 0.4, 1.18], this.body);
    for (const s of [-1, 1]) mk(A.sph, new THREE.MeshStandardMaterial({ color: 0xfff2a0, emissive: 0xffd24a, emissiveIntensity: 1.2 }), [0.16, 0.12, 0.08], [s * 0.45, 0.62, 1.15], this.body);
    this.wheels = [];
    for (const [x, z] of [[-0.66, 0.78], [0.66, 0.78], [-0.66, -0.78], [0.66, -0.78]]) {
      const w = new THREE.Group(); w.position.set(x, 0.32, z); g.add(w);
      const tire = mk(A.cyl, new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.8 }), [0.32, 0.24, 0.32], [0, 0, 0], w); tire.rotation.z = Math.PI / 2;
      const rim = mk(A.cyl, new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.9, roughness: 0.2 }), [0.18, 0.26, 0.18], [0, 0, 0], w); rim.rotation.z = Math.PI / 2;
      this.wheels.push(w);
    }
    this.eyes = [googly(A, this.body, new THREE.Vector3(-0.28, 1.34, 0.18), 0.2, 1), googly(A, this.body, new THREE.Vector3(0.3, 1.3, 0.15), 0.15, 1)];
    this.tongues = [];
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const [pos, dir, len] of [[V(0, 0.4, 1.25), V(0, -0.1, 1), 1.1], [V(-0.3, 0.42, 1.25), V(-0.5, 0.2, 1), 0.8], [V(0.3, 0.42, 1.25), V(0.5, 0.2, 1), 0.8], [V(-0.64, 0.7, 0.2), V(-1, 0.1, 0), 0.7], [V(0.64, 0.7, -0.2), V(1, 0.1, 0), 0.7], [V(0, 0.84, -1.15), V(0, 0.2, -1), 0.8]]) {
      const t = addTongue(A, this.body, pos, dir, len); t.userData.base = len; this.tongues.push(t);
    }
    g.scale.setScalar(scale); this.roll = 0; this.e = 0;
  }
  /** m = { move, eat } */
  update(dt, t, m) {
    this.e += (m.eat - this.e) * (1 - Math.exp(-10 * dt));
    this.roll += dt * (3 + 14 * m.move);
    this.wheels.forEach((w) => { w.children.forEach((c) => { c.rotation.x = this.roll; }); });
    this.body.rotation.x = 0.22 * this.e + Math.sin(t * 8) * 0.02 * m.move; this.body.position.y = Math.abs(Math.sin(t * 12)) * 0.05 * m.move - 0.05 * this.e;
    this.body.rotation.z = Math.sin(t * 5) * 0.03;
    for (const eye of this.eyes) { const u = eye.userData; u.pupil.position.set(Math.sin(t * 6 + u.ph) * 0.28, Math.cos(t * 4.4 + u.ph * 2) * 0.28, 0.62); }
    this.tongues.forEach((tg, i) => { tg.scale.y = (tg.userData.base / 2) * (1 + Math.sin(t * 7 + i * 1.3) * 0.25 + this.e * 0.4); });
  }
}

/* ---------- toilettes et cacas ---------- */
const porcelain = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12 });
const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.22, metalness: 0.9 });
const seatMat = new THREE.MeshStandardMaterial({ color: 0xff6fa5, roughness: 0.35 });
const prof = [[0, 0], [0.16, 0], [0.19, 0.08], [0.26, 0.2], [0.31, 0.34], [0.325, 0.42], [0.285, 0.43], [0.27, 0.36], [0.2, 0.22], [0.1, 0.16], [0, 0.15]].map((p) => new THREE.Vector2(p[0], p[1]));
const bowlGeo = new THREE.LatheGeometry(prof, 28);
const waterMat = new THREE.MeshStandardMaterial({ color: 0x78c7e6, roughness: 0.05, transparent: true, opacity: 0.85 });
export function makeToilet(gold = false) {
  const g = new THREE.Group(), pm = gold ? goldMat : porcelain, parts = [];
  const add = (geo, x, y, z, sx = 1, sy = 1, sz = 1, mat = pm) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true; g.add(m); parts.push(m); return m; };
  add(bowlGeo, 0, 0, 0, 1, 1, 1.28);
  add(new THREE.CylinderGeometry(0.15, 0.2, 0.28, 16), 0, 0.14, -0.28, 1, 1, 1.1);
  add(new THREE.BoxGeometry(0.62, 0.5, 0.2), 0, 0.72, -0.56);
  const seat = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.032, 8, 28), seatMat); seat.rotation.x = Math.PI / 2; seat.scale.set(1, 1.28, 1); seat.position.y = 0.435; g.add(seat);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.035, 24), seatMat); lid.scale.set(1, 1, 1.25); lid.position.set(0, 0.73, -0.31); lid.rotation.x = -Math.PI / 2 + 0.2; g.add(lid);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), waterMat); water.rotation.x = -Math.PI / 2; water.scale.set(1, 1.28, 1); water.position.y = 0.2; g.add(water);
  return g;
}
const poopMat = new THREE.MeshStandardMaterial({ color: 0x7a4a22, roughness: 0.35, metalness: 0.05 });
const poopGold = new THREE.MeshStandardMaterial({ color: 0xffcf3a, roughness: 0.2, metalness: 1, emissive: 0x6a4a00, emissiveIntensity: 0.6 });
const sphG = new THREE.SphereGeometry(1, 14, 10), coneG = new THREE.ConeGeometry(1, 1, 10);
const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }), black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 });
export function makePoop(gold, size = 1) {
  const g = new THREE.Group(), mt = gold ? poopGold : poopMat;
  [[0.11, 0.055, 0.045], [0.085, 0.05, 0.1], [0.06, 0.045, 0.15]].forEach(([r, h, y]) => { const m = new THREE.Mesh(sphG, mt); m.scale.set(r, h, r); m.position.y = y; m.castShadow = true; g.add(m); });
  const tip = new THREE.Mesh(coneG, mt); tip.scale.set(0.035, 0.08, 0.035); tip.position.set(0.012, 0.225, 0); tip.rotation.z = -0.35; g.add(tip);
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(sphG, white); e.scale.setScalar(0.026); e.position.set(sx * 0.033, 0.105, 0.07); g.add(e);
    const p = new THREE.Mesh(sphG, black); p.scale.setScalar(0.012); p.position.set(sx * 0.033, 0.105, 0.093); g.add(p);
  }
  g.scale.setScalar(size); return g;
}
