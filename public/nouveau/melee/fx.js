// MÊLÉE — effets : gouttes de sang (particules avec gravité qui laissent une tache là où elles tombent, au sol comme sur les murs),
// traces, étincelles.
// Tout est déclenché par les événements physiques (coupe, blessure, choc) avec une intensité proportionnelle ; réservoirs de taille
// fixe (InstancedMesh) : le coût ne grimpe jamais, et le réglage « effets » réduit encore le nombre.
import * as THREE from 'three';
import { collide, CONTACT } from './body.js';

const UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), SC = new THREE.Vector3(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
export const QUALITY = [
  { name: 'Réduits', drops: 140, decals: 70, blood: 0.4 },
  { name: 'Normaux', drops: 420, decals: 180, blood: 1 },
  { name: 'Élevés', drops: 900, decals: 360, blood: 1.6 },
];
export class Fx {
  constructor(scene, world, q = 1) {
    this.world = world; this.setQuality(q, scene);
  }
  setQuality(q, scene = this.scene) {
    if (this.dropMesh) { this.scene.remove(this.dropMesh, this.decalMesh, this.sparkMesh); }
    this.q = QUALITY[q]; this.scene = scene;
    const Q = this.q;
    this.dropMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x8a0d10 }), Q.drops);
    this.decalMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5c0708, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), Q.decals);
    this.sparkMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd27a }), 60);
    for (const m of [this.dropMesh, this.decalMesh, this.sparkMesh]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
    this.drops = []; this.decals = []; this.spk = []; this.di = 0;
  }
  // jet de sang : n gouttes depuis p, direction d, vitesse v
  blood(p, d, v, n) {
    n = Math.round(n * this.q.blood);
    for (let i = 0; i < n; i++) {
      if (this.drops.length >= this.q.drops) this.drops.shift();
      const s = v * (0.4 + Math.random() * 0.8);
      this.drops.push({ p: new Float32Array(p), o: new Float32Array([p[0] - (d[0] * s + (Math.random() - 0.5) * v * 0.6) / 60, p[1] - (d[1] * s + Math.random() * v * 0.4) / 60, p[2] - (d[2] * s + (Math.random() - 0.5) * v * 0.6) / 60]), r: 0.012 + Math.random() * 0.02, t: 0 });
    }
  }
  sparks(p, n = 8) { for (let i = 0; i < n; i++) { if (this.spk.length >= 60) this.spk.shift(); this.spk.push({ p: [...p], v: [(Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6], t: 0.25 + Math.random() * 0.2 }); } }
  // tache sur la surface touchée (sol, mur, meuble), orientée selon sa normale n : taille selon la quantité de sang
  decal(x, y, z, s, n = [0, 1, 0]) {
    if (!this.q.decals) return;
    const i = this.di++ % this.q.decals, off = 0.012 + (i % 7) * 0.0004; this.decals[i] = { x, y, z, s, n };
    Q1.setFromUnitVectors(UP, V.set(n[0], n[1], n[2]).normalize()); Q2.setFromAxisAngle(UP, Math.random() * 6.28); Q1.multiply(Q2);
    const m = new THREE.Matrix4().compose(V.set(x + n[0] * off, y + n[1] * off, z + n[2] * off), Q1, SC.set(s, 1, s * (0.6 + Math.random() * 0.5)));
    this.decalMesh.setMatrixAt(i, m); this.decalMesh.count = Math.min(this.q.decals, Math.max(this.decalMesh.count, i + 1)); this.decalMesh.instanceMatrix.needsUpdate = true;
  }
  update(dt) {
    const m = new THREE.Matrix4(), g = 15 * dt * dt;
    let n = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]; d.t += dt;
      const vx = d.p[0] - d.o[0], vy = d.p[1] - d.o[1], vz = d.p[2] - d.o[2]; d.o.set(d.p); d.p[0] += vx * 0.995; d.p[1] += vy * 0.995 - g; d.p[2] += vz * 0.995;
      const y0 = d.p[1], hit = collide(this.world, d.p, d.o, 0, d.r);
      if (hit > 0 || d.p[1] > y0 + 1e-4 || d.t > 3) { if (hit > 0 && Math.random() < 0.45) { const n = CONTACT.n; this.decal(d.p[0] - n[0] * d.r, d.p[1] - n[1] * d.r, d.p[2] - n[2] * d.r, 0.05 + d.r * 4 + Math.random() * 0.06, n.slice()); } this.drops.splice(i, 1); continue; }
    }
    for (const d of this.drops) { m.makeScale(d.r, d.r * 1.6, d.r).setPosition(d.p[0], d.p[1], d.p[2]); this.dropMesh.setMatrixAt(n++, m); }
    this.dropMesh.count = n; this.dropMesh.instanceMatrix.needsUpdate = true;
    n = 0;
    for (let i = this.spk.length - 1; i >= 0; i--) { const s = this.spk[i]; s.t -= dt; if (s.t <= 0) { this.spk.splice(i, 1); continue; } s.v[1] -= 12 * dt; for (let k = 0; k < 3; k++) s.p[k] += s.v[k] * dt; }
    for (const s of this.spk) { m.makeScale(0.015, 0.015, 0.05).setPosition(...s.p); this.sparkMesh.setMatrixAt(n++, m); }
    this.sparkMesh.count = n; this.sparkMesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.drops.length = 0; this.spk.length = 0; this.decalMesh.count = 0; this.di = 0; }
}
