// Arme tenue à la première personne (Conquête) : position hanche / visée, recul, balancement, rechargement, flamme.
import * as THREE from 'three';
import { gunMesh, Assets } from './assets.js';
import { WEAPONS } from './rules.js';

export class ViewModel {
  // parent : scène dédiée à l'arme, dessinée par-dessus le monde (l'arme ne rentre jamais dans les murs)
  constructor(parent) {
    this.root = new THREE.Group();
    parent.add(this.root);
    this.guns = {};
    this.cur = null;
    this.kick = 0; this.kickRot = 0; this.bob = 0; this.ads = 0; this.reload = 0; this.swap = 0;
    this.sway = new THREE.Vector2();
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), flashMat);
    this.flash.visible = false;
    this.flashT = 0;
    this.light = new THREE.PointLight(0xffb35a, 0, 6);
    this.root.add(this.light);
  }

  set(id) {
    if (this.id === id) return;
    this.id = id;
    if (this.cur) this.cur.visible = false;
    if (!this.guns[id] && Assets.guns[id]) {
      const g = gunMesh(id, WEAPONS[id].scale * 0.55);
      g.traverse((o) => { if (o.isMesh) { o.renderOrder = 5; o.material = o.material.clone(); o.material.depthTest = true; } });
      this.root.add(g);
      this.guns[id] = g;
    }
    this.cur = this.guns[id] || null;
    if (this.cur) {
      this.cur.visible = true;
      this.cur.add(this.flash);
      this.flash.position.copy(this.cur.userData.muzzle).add(new THREE.Vector3(0, 0, -0.03)).divideScalar(this.cur.scale.x);
      this.flash.scale.setScalar(1 / this.cur.scale.x);
    }
    this.swap = 1;
  }

  fire() {
    const w = WEAPONS[this.id];
    this.kick = Math.min(0.09, this.kick + 0.025 + w.recoil * 0.6);
    this.kickRot = Math.min(0.25, this.kickRot + w.recoil * 3);
    this.flashT = 0.045;
    this.flash.rotation.z = Math.random() * Math.PI;
  }

  // ads : 0..1 ; moving : vitesse 0..1 ; reload : fraction 0..1 du rechargement (ou -1)
  update(dt, { ads, moving, reloading, look }) {
    if (!this.cur) return;
    const w = WEAPONS[this.id];
    this.ads += ((ads ? 1 : 0) - this.ads) * Math.min(1, dt * 14);
    this.kick *= Math.max(0, 1 - dt * 14);
    this.kickRot *= Math.max(0, 1 - dt * 10);
    this.swap = Math.max(0, this.swap - dt * 4);
    this.bob += dt * (4 + moving * 7);
    this.sway.x += (-look.x * 0.0009 - this.sway.x) * Math.min(1, dt * 8);
    this.sway.y += (look.y * 0.0009 - this.sway.y) * Math.min(1, dt * 8);
    const a = this.ads, b = (1 - a * 0.85) * moving;
    const box = this.cur.userData.box, sc = this.cur.scale.x;
    // en visée, le haut de l'arme passe juste sous le centre de l'écran
    const adsY = -(box.max.y * sc) - 0.012;
    const hip = new THREE.Vector3(0.17, -0.19, -0.36), aim = new THREE.Vector3(0, adsY, -0.28);
    const p = hip.lerp(aim, a);
    p.x += Math.sin(this.bob) * 0.012 * b + this.sway.x * (1 - a);
    p.y += Math.abs(Math.cos(this.bob)) * 0.01 * b + this.sway.y * (1 - a) - this.swap * 0.25;
    p.z += this.kick;
    const rl = reloading >= 0 ? Math.sin(Math.min(1, reloading) * Math.PI) : 0;
    p.y -= rl * 0.12;
    this.cur.position.copy(p);
    this.cur.rotation.set(this.kickRot * (1 - a * 0.6) + rl * 0.6, 0, rl * 0.5 + (1 - a) * 0.03);
    this.cur.visible = !(w.scope && a > 0.85);
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0;
    this.light.intensity = this.flashT > 0 ? 3 : 0;
    this.light.position.copy(p).add(new THREE.Vector3(0, 0, -0.5));
  }

  get adsAmount() { return this.ads; }
}
