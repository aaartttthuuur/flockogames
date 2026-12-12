// Personnages des autres joueurs.
// Conquête : soldat animé (modèle d'Infection) avec sa vraie arme en main.
// Baston : bonhomme mou et rigolo (corps en haricot, gros gants, membres qui ballottent, KO à plat ventre).
import * as THREE from 'three';
import { soldierInstance, gunMesh, Assets } from './assets.js';
import { GLOVES, F } from './rules.js';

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

// ---------------- Bonhomme mou (Baston) ----------------
const BEAN_COLORS = [0xff6b6b, 0x4ecdc4, 0xffd93d, 0x6c5ce7, 0xff9ff3, 0x54a0ff, 0x1dd1a1, 0xff9f43, 0xa29bfe, 0xfd79a8, 0x00cec9, 0xe17055];
const unitSphere = new THREE.SphereGeometry(1, 18, 14);
const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 12);

export class Bean {
  constructor(scene, info, isLocal = false) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    const color = BEAN_COLORS[(info.id * 7) % BEAN_COLORS.length];
    const skin = new THREE.MeshLambertMaterial({ color });
    this.gloveMat = new THREE.MeshLambertMaterial({ color: GLOVES[0].color, emissive: 0x000000 });
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff }), black = new THREE.MeshBasicMaterial({ color: 0x111111 });

    this.pivot = new THREE.Group(); // pivote autour des pieds (penché, à plat ventre…)
    this.group.add(this.pivot);
    this.torso = new THREE.Group();
    this.torso.position.y = 0.55;
    this.pivot.add(this.torso);
    const body = new THREE.Mesh(capsule(0.36, 0.55), skin);
    body.position.y = 0.42;
    body.castShadow = true;
    this.torso.add(body);
    // visage
    this.head = new THREE.Group();
    this.head.position.y = 0.88;
    this.torso.add(this.head);
    for (const sx of [-0.13, 0.13]) {
      const e = new THREE.Mesh(unitSphere, white);
      e.scale.setScalar(0.1); e.position.set(sx, 0.02, -0.3);
      this.head.add(e);
      const p = new THREE.Mesh(unitSphere, black);
      p.scale.setScalar(0.05); p.position.set(sx, 0.02, -0.385);
      this.head.add(p);
    }
    this.mouth = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 12, Math.PI), black);
    this.mouth.position.set(0, -0.12, -0.33);
    this.mouth.rotation.z = Math.PI;
    this.head.add(this.mouth);
    // bras (pivot à l'épaule) + gants
    this.arms = [-1, 1].map((sx) => {
      const p = new THREE.Group();
      p.position.set(sx * 0.4, 0.62, 0);
      this.torso.add(p);
      const a = new THREE.Mesh(capsule(0.09, 0.4), skin);
      a.position.y = -0.27; a.castShadow = true;
      p.add(a);
      const gl = new THREE.Mesh(unitSphere, this.gloveMat);
      gl.scale.set(0.2, 0.18, 0.22); gl.position.y = -0.58; gl.castShadow = true;
      p.add(gl);
      return { p, gl, sx, swing: 0, lag: 0 };
    });
    // jambes
    this.legs = [-1, 1].map((sx) => {
      const p = new THREE.Group();
      p.position.set(sx * 0.17, 0.58, 0);
      this.pivot.add(p);
      const l = new THREE.Mesh(capsule(0.11, 0.32), skin);
      l.position.y = -0.3; l.castShadow = true;
      p.add(l);
      const f = new THREE.Mesh(unitSphere, black);
      f.scale.set(0.13, 0.08, 0.18); f.position.set(0, -0.55, -0.04);
      p.add(f);
      return p;
    });
    if (!isLocal) {
      this.tag = nameTag(info.name, 0xffffff);
      this.tag.position.y = 2.2;
      this.group.add(this.tag);
    }
    this.phase = Math.random() * 6;
    this.lean = 0; this.leanV = 0; this.side = 0; this.sideV = 0;
    this.fall = 0; this.spin = 0; this.punchT = 1; this.punchArm = 0;
    this.yaw = 0;
    this.setTier(info.tier || 0);
  }

  setTier(t) {
    const g = GLOVES[t] || GLOVES[0];
    this.gloveMat.color.setHex(g.color);
    this.gloveMat.emissive.setHex(t >= 3 ? g.color : 0x000000);
    this.gloveMat.emissiveIntensity = t >= 3 ? 0.35 : 0;
    const k = 1 + t * 0.12;
    for (const a of this.arms) a.gl.scale.set(0.2 * k, 0.18 * k, 0.22 * k);
  }

  swing() {
    this.punchT = 0;
    this.punchArm = 1 - this.punchArm;
  }

  // s : { x, y, z, yaw, f } ; vel : vitesse horizontale ; air : en l'air
  update(dt, s, vel) {
    this.group.position.set(s.x, s.y, s.z);
    this.yaw = angLerp(this.yaw, s.yaw, Math.min(1, dt * 12));
    this.group.rotation.y = this.yaw;
    const ko = s.f & F.KO, flying = s.f & F.FLY, dead = s.f & F.DEAD;
    this.group.visible = !dead;
    this.phase += dt * (3 + vel * 2.2);
    const walk = Math.min(1, vel / 4);
    // ressort sur l'inclinaison : le corps « ballotte »
    const leanTarget = walk * 0.28 + (flying ? -0.5 : 0);
    this.leanV += ((leanTarget - this.lean) * 60 - this.leanV * 7) * dt;
    this.lean += this.leanV * dt;
    const sideTarget = Math.sin(this.phase) * 0.12 * walk;
    this.sideV += ((sideTarget - this.side) * 80 - this.sideV * 6) * dt;
    this.side += this.sideV * dt;
    // KO : tombe en arrière et reste à plat ; en vol après un gros coup : tourne sur lui-même
    this.fall += ((ko ? 1 : 0) - this.fall) * Math.min(1, dt * (ko ? 6 : 3));
    this.spin = flying && !ko ? this.spin + dt * 9 : this.spin * Math.max(0, 1 - dt * 6);
    this.pivot.rotation.set(this.lean * (1 - this.fall) + this.fall * (Math.PI / 2 - 0.1) + this.spin, 0, this.side * (1 - this.fall));
    this.pivot.position.y = this.fall * 0.38;
    this.torso.position.y = 0.55 + Math.abs(Math.sin(this.phase)) * 0.06 * walk;
    // jambes
    const leg = Math.sin(this.phase) * 0.8 * walk;
    this.legs[0].rotation.x = leg + this.fall * Math.sin(this.phase * 3) * 0.4;
    this.legs[1].rotation.x = -leg - this.fall * Math.sin(this.phase * 3) * 0.4;
    this.legs[0].rotation.z = -this.fall * 0.5;
    this.legs[1].rotation.z = this.fall * 0.5;
    // bras : ballants avec du retard, coup de poing, bras en croix quand on est KO
    this.punchT = Math.min(1, this.punchT + dt * 4.5);
    for (let i = 0; i < 2; i++) {
      const a = this.arms[i];
      const target = -Math.sin(this.phase + i * Math.PI) * 0.7 * walk + (flying ? -2.2 : 0);
      a.lag += (target - a.lag) * Math.min(1, dt * 6);
      let rx = a.lag, rz = a.sx * (0.15 + this.fall * 1.1 + (flying ? 0.6 : 0));
      if (i === this.punchArm && this.punchT < 1) {
        const k = Math.sin(this.punchT * Math.PI);
        rx = rx * (1 - k) - Math.PI / 2 * k;
        rz *= 1 - k;
        a.p.position.z = -0.25 * k;
      } else a.p.position.z = 0;
      if (this.fall > 0.5) rx += Math.sin(this.phase * 4 + i) * 0.3;
      a.p.rotation.set(rx, 0, rz);
    }
    this.mouth.scale.y = ko ? -1 : 1;
    if (this.tag) this.tag.position.y = 2.2 - this.fall * 1.2;
  }

  dispose() { this.scene.remove(this.group); }
}
