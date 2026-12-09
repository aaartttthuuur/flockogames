import * as THREE from 'three';
import { Perso, makeToilet } from './chars.js';
import { circleMask, rnd } from './kit.js';
import { RING } from './plot.js';

/* La place centrale : le monde tourne autour du perso. Statue dorée géante qui te regarde, manège de minis-persos et de toilettes dorées
   autour d'elle, fans qui l'acclament, ballons et médaillons à sa tête, drapeaux, et sa tête géante qui dépasse à l'horizon. */
export const PLAZA_R = 49;

function plazaTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), m = 512;
  g.fillStyle = '#e8e0cf'; g.fillRect(0, 0, 1024, 1024);
  const rings = [[500, '#e8e0cf'], [440, '#f3c1d6'], [400, '#e8e0cf'], [300, '#ffd98a'], [250, '#e8e0cf'], [170, '#f3c1d6'], [120, '#ffc83a']];
  for (const [r, col] of rings) { g.fillStyle = col; g.beginPath(); g.arc(m, m, r, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(120,100,80,.35)'; g.lineWidth = 3;
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; g.beginPath(); g.moveTo(m + Math.cos(a) * 130, m + Math.sin(a) * 130); g.lineTo(m + Math.cos(a) * 500, m + Math.sin(a) * 500); g.stroke(); }
  const t = new THREE.CanvasTexture(g.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildHub(scene, A, portrait, { shadow = true } = {}) {
  const hub = new THREE.Group(); scene.add(hub);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(PLAZA_R, 72), new THREE.MeshStandardMaterial({ map: plazaTexture(), roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02; floor.receiveShadow = true; hub.add(floor);

  // statue : le perso en or, géant, sur son piédestal. Il tourne la tête et le corps vers le joueur.
  const statue = new Perso(A, { gold: true, scale: 5.2, shadow }); statue.group.position.y = 1.4;
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 1.4, 32), new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.8, roughness: 0.3 })); ped.position.y = 0.7; ped.castShadow = ped.receiveShadow = true;
  const sign = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.15, 8, 48), new THREE.MeshStandardMaterial({ color: 0xff7aa8, emissive: 0x551028 })); sign.rotation.x = Math.PI / 2; sign.position.y = 0.15;
  hub.add(ped, statue.group, sign);

  // manège : toilettes dorées et minis-persos qui tournent autour de la statue
  const carousel = new THREE.Group(); hub.add(carousel);
  const plat = new THREE.Mesh(new THREE.RingGeometry(9.5, 14.5, 64), new THREE.MeshStandardMaterial({ color: 0xff7aa8, roughness: 0.5, side: THREE.DoubleSide })); plat.rotation.x = -Math.PI / 2; plat.position.y = 0.12; plat.receiveShadow = true; carousel.add(plat);
  const minis = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, r = 12;
    if (i % 2) { const t = makeToilet(true); t.scale.setScalar(1.5); t.position.set(Math.sin(a) * r, 0.12, Math.cos(a) * r); t.rotation.y = a + Math.PI / 2; t.traverse((o) => { if (o.isMesh) o.castShadow = shadow; }); carousel.add(t); }
    else { const p = new Perso(A, { scale: 1.1, shadow }); p.group.position.set(Math.sin(a) * r, 0.12, Math.cos(a) * r); p.group.rotation.y = a + Math.PI / 2 + 0.3; carousel.add(p.group); minis.push(p); }
  }

  // fans : un cercle de persos qui acclament la statue
  const fans = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2, r = 27, p = new Perso(A, { scale: 1, shadow });
    p.group.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); p.group.rotation.y = a + Math.PI; hub.add(p.group); fans.push({ p, ph: rnd(0, 6) });
  }

  // médaillons et ballons à la tête du perso
  const mask = circleMask();
  const medMat = new THREE.SpriteMaterial({ map: portrait, alphaMap: mask, transparent: true, fog: false });
  const balloons = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(medMat); const sc = rnd(2.2, 3.6); s.scale.set(sc, sc, 1);
    const a = (i / 14) * Math.PI * 2, r = rnd(17, 40), h = rnd(8, 18); s.position.set(Math.sin(a) * r, h, Math.cos(a) * r); hub.add(s);
    balloons.push({ s, a, r, h, ph: rnd(0, 6), sp: rnd(0.03, 0.07) * (i % 2 ? 1 : -1) });
  }
  // sa tête géante à l'horizon, partout autour du monde
  const skyMat = new THREE.SpriteMaterial({ map: portrait, alphaMap: mask, transparent: true, fog: false });
  for (let i = 0; i < 12; i++) { const s = new THREE.Sprite(skyMat); const a = (i / 12) * Math.PI * 2 + 0.26; s.position.set(Math.sin(a) * 170, 55, Math.cos(a) * 170); s.scale.setScalar(52); hub.add(s); }

  // mâts et drapeaux sur le pourtour de la place
  const nF = 24, poleGeo = new THREE.BoxGeometry(0.1, 5, 0.1), flagGeo = new THREE.PlaneGeometry(1.9, 1.9);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0xc9c2b4 }), nF);
  const flags = new THREE.InstancedMesh(flagGeo, new THREE.MeshBasicMaterial({ map: portrait, side: THREE.DoubleSide }), nF);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), ps = new THREE.Vector3();
  for (let i = 0; i < nF; i++) {
    const a = ((i >> 1) * 30 + 15 + (i & 1 ? 6 : -6)) * Math.PI / 180, r = PLAZA_R - 1.2, x = Math.sin(a) * r, z = Math.cos(a) * r;
    m4.compose(ps.set(x, 2.5, z), q.identity(), one); poles.setMatrixAt(i, m4);
    m4.compose(ps.set(x, 4.2, z), q.setFromEuler(e.set(0, a, 0)), one); flags.setMatrixAt(i, m4);
  }
  hub.add(poles, flags);

  // arbres autour du monde (instanciés, sans ombre)
  const nT = 70, trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.4, 3, 7), new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 }), nT);
  const leaf = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 7), new THREE.MeshStandardMaterial({ color: 0x3d9a3d, roughness: 0.9 }), nT);
  for (let i = 0; i < nT; i++) {
    const a = (i / nT) * Math.PI * 2 + rnd(-0.03, 0.03), r = RING + 28 + rnd(0, 40), x = Math.sin(a) * r, z = Math.cos(a) * r, s = rnd(1.3, 2.4), h = rnd(2.2, 3.6);
    m4.compose(ps.set(x, h / 2, z), q.identity(), one.set(1, h / 3, 1)); trunk.setMatrixAt(i, m4);
    m4.compose(ps.set(x, h + s * 0.5, z), q.identity(), one.set(s, s, s)); leaf.setMatrixAt(i, m4);
  }
  hub.add(trunk, leaf);

  return {
    hub, statue,
    update(dt, t, px, pz) {
      carousel.rotation.y += dt * 0.25;
      for (const p of minis) p.update(dt, t, { move: 0, wiggle: 0.6, squash: 0.6 });
      for (const f of fans) f.p.update(dt, t, { move: 0, wiggle: 0.8 + Math.sin(t * 3 + f.ph) * 0.2, squash: Math.sin(t * 6 + f.ph) * 0.5 + 0.5 });
      // la statue suit le joueur du regard
      const want = Math.atan2(px, pz); let d = want - statue.group.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      statue.group.rotation.y += d * Math.min(1, dt * 1.5);
      statue.update(dt, t, { move: 0, wiggle: 0.3, squash: Math.sin(t * 2) * 0.3 + 0.3, look: 0 });
      for (const b of balloons) { b.a += b.sp * dt; b.s.position.set(Math.sin(b.a) * b.r, b.h + Math.sin(t * 0.8 + b.ph) * 1.2, Math.cos(b.a) * b.r); }
    },
  };
}
