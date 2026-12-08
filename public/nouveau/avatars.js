// Personnages des autres joueurs.
// Conquête : soldat animé (modèle d'Infection) avec sa vraie arme en main.
import * as THREE from 'three';
import { soldierInstance, gunMesh, Assets } from './assets.js';
import { F } from './rules.js';

export const TEAM_COLORS = [0x4f8fe8, 0xf0803a];
const TEAM_TINT = [[0.62, 0.74, 1.0], [1.0, 0.68, 0.52]];
const GUN_LEN = { m4: 0.92, ak: 0.9, smg: 0.82, shotgun: 1.0, sniper: 1.15, pistol: 0.24 };

function nameTag(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(0,0,0,.75)';
  g.strokeText(text, 128, 42);
  g.fillStyle = '#' + color.toString(16).padStart(6, '0');
  g.fillText(text, 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1);
  s.renderOrder = 10;
  return s;
}

const angLerp = (a, b, k) => a + (Math.atan2(Math.sin(b - a), Math.cos(b - a))) * k;

// ---------------- Soldat (Conquête) ----------------
export class Soldier {
  constructor(scene, info, friendly) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.friendly = friendly;
    this.team = info.team;
    this.tag = nameTag(info.name, friendly ? 0x9fd0ff : 0xffb38a);
    this.tag.position.y = 2.15;
    this.tag.visible = friendly; // pas de nom au-dessus des ennemis : il faut les repérer
    this.group.add(this.tag);
    this.deadT = 0;
    this.w = null;
    this.gun = null;
    this.yaw = 0;
    this.build();
  }

  build() {
    const inst = soldierInstance(TEAM_TINT[this.team] || [1, 1, 1]);
    if (!inst) return;
    this.body = inst.holder;
    this.group.add(this.body);
    this.mixer = new THREE.AnimationMixer(inst.root);
    this.acts = {};
    for (const c of inst.clips) this.acts[c.name] = this.mixer.clipAction(c);
    this.bones = {};
    inst.root.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    this.play('Idle');
  }

  play(name, speed = 1) {
    const a = this.acts[name];
    if (!a) return;
    a.timeScale = speed;
    if (this.cur === a) return;
    a.reset().fadeIn(0.2).play();
    if (this.cur) this.cur.fadeOut(0.2);
    this.cur = a;
  }

  setWeapon(w) {
    if (w === this.w || !Assets.guns[w]) return;
    this.w = w;
    if (this.gun) this.scene.remove(this.gun);
    const t = Assets.guns[w];
    const len = t.box.max.z - t.box.min.z;
    this.gun = gunMesh(w, GUN_LEN[w] / len);
    this.gun.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(this.gun);
  }

  update(dt, s, speed) {
    this.group.position.set(s.x, s.y, s.z);
    this.yaw = angLerp(this.yaw, s.yaw, Math.min(1, dt * 15));
    this.group.rotation.y = this.yaw;
    const dead = s.f & F.DEAD;
    if (dead) this.deadT = Math.min(1, this.deadT + dt * 3);
    else this.deadT = 0;
    this.group.rotation.x = 0;
    if (this.body) {
      // pas d'animation de mort dans le modèle : le corps bascule en arrière
      this.body.rotation.x = -this.deadT * Math.PI / 2;
      this.body.position.y = this.deadT * 0.25;
      this.body.scale.y = s.f & F.CROUCH ? 0.74 : 1;
      if (dead) this.play('Idle', 0);
      else if (speed > 4.2) this.play('Run', speed / 5.2);
      else if (speed > 0.5) this.play('Walk', 0.7 + speed * 0.3);
      else this.play('Idle');
      this.mixer.update(dt);
    }
    this.tag.visible = this.friendly && !dead;
    this.setWeapon(s.w);
    if (this.gun) {
      this.gun.visible = !dead;
      const hand = this.bones.RightHand;
      if (hand) {
        this.group.updateMatrixWorld(true);
        hand.getWorldPosition(this.gun.position);
      } else this.gun.position.set(s.x, s.y + 1.3, s.z);
      this.gun.rotation.set(s.pitch, this.yaw, 0, 'YXZ');
    }
  }

  dispose() {
    this.scene.remove(this.group);
    if (this.gun) this.scene.remove(this.gun);
  }
}
