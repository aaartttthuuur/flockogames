import * as THREE from 'three';
import { makePoop } from './chars.js';
import { makeLabel, setLabel, rnd, clamp } from './kit.js';
import { PLAZA_R } from './hub.js';

/* Les trois stands de mini-jeux de la place centrale, et l'arène 3D de l'attrape-cacas.
   Les stands sont posés entre deux entrées de bases (angles 15°, 135°, 255°) pour ne rien bloquer. */
export const KIOSK_R = 37;
export const KIOSKS = [
  { id: 'wheel', ang: 15, ico: '🎡', name: 'Roue de la chance', color: 0xffb02e },
  { id: 'catch', ang: 135, ico: '🎯', name: 'Attrape-cacas', color: 0x41d36b },
  { id: 'memory', ang: 255, ico: '🃏', name: 'Memory Flocko', color: 0x9a6bff },
];
export const ARENA_R = 9;

const stdMat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });

function emblem(id, color) {
  const g = new THREE.Group();
  if (id === 'wheel') {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.22, 16), stdMat(0xfff4dc)); disc.rotation.x = Math.PI / 2; g.add(disc);
    for (let i = 0; i < 8; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.26, 3, 1, false, (i / 8) * Math.PI * 2, Math.PI / 4), stdMat(i % 2 ? 0xff4f86 : 0xffd54a)); w.rotation.x = Math.PI / 2; g.add(w);
    }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), stdMat(0x3a2308)); hub.position.z = 0.16; g.add(hub);
  } else if (id === 'catch') {
    const p = makePoop(true, 5.2); p.position.y = -0.55; g.add(p);
  } else {
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.2, 0.08), stdMat([0xffffff, 0xff7aa8, 0x7ad7ff][i])); c.position.set((i - 1) * 0.75, 0, i === 1 ? 0.1 : 0); c.rotation.z = (i - 1) * -0.25; g.add(c);
    }
  }
  return g;
}

export function buildArcade(scene) {
  const root = new THREE.Group(); scene.add(root);
  const kiosks = [], colliders = [];
  for (const K of KIOSKS) {
    const a = (K.ang * Math.PI) / 180, x = Math.sin(a) * KIOSK_R, z = Math.cos(a) * KIOSK_R;
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = a + Math.PI; root.add(g);   // la face du stand regarde la statue
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.9, 0.18, 36), stdMat(K.color, { emissive: K.color, emissiveIntensity: 0.18 })); ring.position.y = 0.09; ring.receiveShadow = true; g.add(ring);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.22, 28), stdMat(0xfff4dc, { emissive: 0x20ff60, emissiveIntensity: 0 })); pad.position.set(0, 0.11, 2.6); pad.receiveShadow = true; g.add(pad);
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.4, 1.5), stdMat(0xfff4dc)); body.position.set(0, 1.2, -0.9); body.castShadow = body.receiveShadow = true; g.add(body);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.5, 1.6), stdMat(K.color)); stripe.position.set(0, 2.2, -0.9); g.add(stripe);
    for (const sx of [-2.1, 2.1]) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 4.3, 8), stdMat(0x7a5a3a)); pl.position.set(sx, 2.15, -0.2); pl.castShadow = true; g.add(pl); }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.28, 2.6), stdMat(K.color)); roof.position.set(0, 4.35, -0.55); roof.castShadow = true; g.add(roof);
    const em = emblem(K.id, K.color); em.position.set(0, 3.35, -0.15); g.add(em);
    const label = makeLabel(5.2, 2.6); label.position.set(0, 6.5, -0.4); g.add(label);
    colliders.push({ x, z, r: 2.1 });
    kiosks.push({ ...K, x, z, padX: x - Math.sin(a) * 2.6, padZ: z - Math.cos(a) * 2.6, g, pad, em, label, inside: false, ph: rnd(0, 6) });
  }

  /* ----- l'arène de l'attrape-cacas : un cercle autour du stand, des cacas qui tombent du ciel ----- */
  const ck = kiosks.find((k) => k.id === 'catch');
  const arena = new THREE.Group(); arena.position.set(ck.x, 0, ck.z); arena.visible = false; root.add(arena);
  const arenaRing = new THREE.Mesh(new THREE.RingGeometry(ARENA_R - 0.25, ARENA_R, 56), new THREE.MeshBasicMaterial({ color: 0x41ff7a, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false })); arenaRing.rotation.x = -Math.PI / 2; arenaRing.position.y = 0.08; arena.add(arenaRing);
  const arenaFloor = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R, 48), new THREE.MeshBasicMaterial({ color: 0x41ff7a, transparent: true, opacity: 0.12, depthWrite: false })); arenaFloor.rotation.x = -Math.PI / 2; arenaFloor.position.y = 0.06; arena.add(arenaFloor);
  const green = new THREE.MeshStandardMaterial({ color: 0x6fae2a, roughness: 0.7, emissive: 0x1a3a05 });
  const shadowGeo = new THREE.CircleGeometry(1, 16), shadowMats = { poop: new THREE.MeshBasicMaterial({ color: 0x3a2308, transparent: true, opacity: 0.35, depthWrite: false }), gold: new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.5, depthWrite: false }), bad: new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.45, depthWrite: false }) };
  const POOL = 16, items = [];
  for (let i = 0; i < POOL; i++) {
    const mk = (type) => { const m = makePoop(type === 'gold', type === 'gold' ? 3.6 : 3.2); if (type === 'bad') for (let j = 0; j < 4; j++) m.children[j].material = green; m.visible = false; arena.add(m); return m; };
    const sh = new THREE.Mesh(shadowGeo, shadowMats.poop); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.1; sh.visible = false; arena.add(sh);
    items.push({ meshes: { poop: mk('poop'), gold: mk('gold'), bad: mk('bad') }, sh, type: 'poop', live: false, x: 0, y: 0, z: 0, vy: 0, spin: 0 });
  }
  const game = { active: false, time: 0, score: 0, spawn: 0, elapsed: 0, caught: 0 };
  const hideItem = (it) => { it.live = false; it.meshes[it.type].visible = false; it.sh.visible = false; };
  function startCatch(dur) { game.active = true; game.time = dur; game.score = 0; game.spawn = 0.4; game.elapsed = 0; game.caught = 0; arena.visible = true; for (const it of items) hideItem(it); }
  function stopCatch() { game.active = false; arena.visible = false; for (const it of items) hideItem(it); }
  /** Avance la partie ; renvoie les évènements { pts, x, z, kind } des cacas attrapés pendant ce pas. */
  function updateCatch(dt, px, pz) {
    const ev = [];
    if (!game.active) return ev;
    game.time -= dt; game.elapsed += dt;
    game.spawn -= dt;
    const rate = 0.62 - Math.min(0.32, game.elapsed * 0.012);
    while (game.spawn <= 0) {
      game.spawn += rate;
      const it = items.find((o) => !o.live); if (!it) break;
      const r = Math.sqrt(Math.random()) * (ARENA_R - 1), th = rnd(0, 6.283), roll = Math.random(), bad = Math.min(0.26, 0.12 + game.elapsed * 0.004);
      it.type = roll < bad ? 'bad' : roll < bad + 0.14 ? 'gold' : 'poop';
      it.x = Math.cos(th) * r; it.z = Math.sin(th) * r; it.y = 15; it.vy = -(it.type === 'gold' ? 7.5 : 5) - rnd(0, 2.4) - game.elapsed * 0.05; it.spin = rnd(-3, 3);
      it.live = true; it.meshes.poop.visible = it.type === 'poop'; it.meshes.gold.visible = it.type === 'gold'; it.meshes.bad.visible = it.type === 'bad'; it.sh.material = shadowMats[it.type]; it.sh.visible = true;
    }
    const lx = px - arena.position.x, lz = pz - arena.position.z;
    for (const it of items) {
      if (!it.live) continue;
      it.y += it.vy * dt; const m = it.meshes[it.type]; m.position.set(it.x, Math.max(0.05, it.y), it.z); m.rotation.y += it.spin * dt;
      const k = clamp(1 - (it.y - 0.2) / 15, 0, 1); it.sh.position.set(it.x, 0.1, it.z); it.sh.scale.setScalar(0.25 + k * 0.7);
      if (Math.hypot(it.x - lx, it.z - lz) < 1.15 && it.y < 2.5 && it.y > -0.2) {
        const pts = it.type === 'gold' ? 5 : it.type === 'bad' ? -3 : 1; game.score = Math.max(0, game.score + pts); game.caught++;
        ev.push({ pts, kind: it.type, x: arena.position.x + it.x, z: arena.position.z + it.z }); hideItem(it);
      } else if (it.y <= 0.05) hideItem(it);
    }
    return ev;
  }

  const wheelK = kiosks.find((k) => k.id === 'wheel');
  return {
    kiosks, colliders, game, startCatch, stopCatch, updateCatch, arenaCenter: () => ({ x: ck.x, z: ck.z }),
    /** états : { wheel: 'PRÊT' | '1:23', … } */
    update(dt, t, px, pz, status) {
      for (const k of kiosks) {
        k.em.rotation.y = k.id === 'wheel' ? 0 : t * 1.4; k.em.position.y = 3.35 + Math.sin(t * 2 + k.ph) * 0.12;
        if (k.id === 'wheel') wheelK.em.rotation.z = t * 0.8;
        const st = status[k.id], ready = st.ready;
        setLabel(k.label, `${k.ico} ${k.name}`, ready ? 'À TOI DE JOUER !' : st.text, ready ? '#b6ffb0' : '#ffb0b0');
        k.pad.material.emissiveIntensity = ready ? 0.45 + Math.sin(t * 4) * 0.25 : 0; k.pad.material.emissive.setHex(ready ? 0x20ff60 : 0x000000);
        k.dist = Math.hypot(px - k.padX, pz - k.padZ);
      }
    },
  };
}
export { PLAZA_R };
