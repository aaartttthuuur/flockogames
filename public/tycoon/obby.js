import * as THREE from 'three';

/* Parcours 3D de Flocko Factory : plateformes précises, plateforme mobile,
   barre rotative, checkpoints et arrivée chronométrée. */
export function createObby(scene) {
  const root = new THREE.Group();
  root.name = 'Flocko Obby';
  scene.add(root);
  root.visible = false; // Le Sky Run n'apparaît que pendant une manche ou un départ volontaire.

  const mats = {
    start: new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.55, roughness: 0.28, emissive: 0x684000, emissiveIntensity: 0.25 }),
    normal: new THREE.MeshStandardMaterial({ color: 0x5bc7ff, metalness: 0.35, roughness: 0.32, emissive: 0x073d68, emissiveIntensity: 0.22 }),
    moving: new THREE.MeshStandardMaterial({ color: 0xff8ad1, metalness: 0.42, roughness: 0.25, emissive: 0x6a1246, emissiveIntensity: 0.35 }),
    checkpoint: new THREE.MeshStandardMaterial({ color: 0x52ffd0, metalness: 0.45, roughness: 0.2, emissive: 0x08765c, emissiveIntensity: 0.45 }),
    finish: new THREE.MeshStandardMaterial({ color: 0xffe17a, metalness: 0.75, roughness: 0.18, emissive: 0x9b6700, emissiveIntensity: 0.5 }),
    hazard: new THREE.MeshStandardMaterial({ color: 0xff4b57, metalness: 0.25, roughness: 0.24, emissive: 0x9e0717, emissiveIntensity: 0.9 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x26344f, metalness: 0.35, roughness: 0.5 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf6f7ff, roughness: 0.4 }),
  };

  const defs = [
    { x: -41, z: -10, y: 0.25, w: 5.4, d: 5.4, name: 'Départ', checkpoint: true, start: true },
    { x: -34, z: -10, y: 1.2, w: 4.3, d: 4.3 },
    { x: -27, z: -14, y: 2.15, w: 4.3, d: 4.3 },
    { x: -20, z: -10, y: 3.1, w: 4.3, d: 4.3, checkpoint: true },
    { x: -13, z: -14, y: 4.05, w: 4.3, d: 4.3 },
    { x: -6, z: -10, y: 5.0, w: 4.5, d: 4.5, moving: true },
    { x: 1, z: -14, y: 5.95, w: 4.3, d: 4.3, checkpoint: true },
    { x: 8, z: -10, y: 6.9, w: 5.8, d: 5.8, spinner: true },
    { x: 15, z: -14, y: 7.85, w: 4.3, d: 4.3 },
    { x: 22, z: -10, y: 8.8, w: 4.3, d: 4.3, checkpoint: true },
    { x: 29, z: -14, y: 9.75, w: 4.3, d: 4.3 },
    { x: 36, z: -10, y: 10.7, w: 6.0, d: 6.0, checkpoint: true, finish: true },
  ];

  const platforms = defs.map((p, index) => {
    const group = new THREE.Group();
    group.position.set(p.x, p.y, p.z);
    const mat = p.finish ? mats.finish : p.checkpoint ? mats.checkpoint : p.moving ? mats.moving : p.start ? mats.start : mats.normal;
    const top = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.5, p.d), mat);
    top.position.y = -0.25; top.castShadow = true; top.receiveShadow = true; group.add(top);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.16, 0.13, p.d + 0.16), mats.dark);
    edge.position.y = -0.54; edge.castShadow = true; group.add(edge);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(p.w * 0.72, 0.055, 0.12), p.finish ? mats.finish : mat);
    glow.position.set(0, 0.025, -p.d * 0.36); group.add(glow);
    if (p.checkpoint) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(p.w, p.d) * 0.34, 0.09, 8, 28), p.finish ? mats.finish : mats.checkpoint);
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.25; group.add(ring);
    }
    if (p.spinner) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 1.25, 12), mats.dark); pole.position.y = 0.38; pole.castShadow = true; group.add(pole);
    }
    root.add(group);
    return { ...p, index, group, mesh: top, baseX: p.x, topY: p.y, movingOffset: 0 };
  });

  // Portique d'entrée : piliers, arche et faisceau lumineux.
  const gate = new THREE.Group(); gate.position.set(defs[0].x, 0, defs[0].z - 2.7); root.add(gate);
  for (const x of [-2.4, 2.4]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.3, 0.65), mats.start);
    pillar.position.set(x, 2.15, 0); pillar.castShadow = true; gate.add(pillar);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.9), mats.white); cap.position.set(x, 4.3, 0); gate.add(cap);
  }
  const arch = new THREE.Mesh(new THREE.BoxGeometry(5.35, 0.5, 0.7), mats.start); arch.position.y = 4.15; gate.add(arch);
  const portal = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.11, 12, 42), mats.finish);
  portal.position.set(0, 2.35, 0.1); gate.add(portal);

  // Grandes bornes de checkpoint visibles depuis la place.
  for (const p of platforms.filter(x => x.checkpoint && !x.start && !x.finish)) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.2, 10), mats.checkpoint);
    pole.position.set(p.x, p.y + 1.2, p.z); pole.castShadow = true; root.add(pole);
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), mats.white);
    orb.position.set(p.x, p.y + 2.45, p.z); root.add(orb); p.orb = orb;
  }

  // Barre qui tourne au-dessus de la plateforme rouge : il faut sauter par-dessus.
  const spinnerDef = platforms.find(p => p.spinner);
  const spinner = new THREE.Group();
  spinner.position.set(spinnerDef.x, spinnerDef.y + 0.55, spinnerDef.z);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 0.5, 14), mats.hazard); hub.castShadow = true; spinner.add(hub);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 0.38), mats.hazard);
  arm.position.y = 0.15; arm.castShadow = true; spinner.add(arm);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), mats.finish);
  tip.position.set(2.28, 0.15, 0); spinner.add(tip); root.add(spinner);

  // Cristaux flottants à récupérer sur le parcours pour de petites récompenses bonus.
  const crystalMat = new THREE.MeshStandardMaterial({ color: 0x8ffaff, metalness: 0.72, roughness: 0.16, emissive: 0x0b9ab2, emissiveIntensity: 1.1 });
  const crystals = [1, 3, 5, 7, 9, 10].map((platformIndex, i) => {
    const p = platforms[platformIndex];
    const g = new THREE.Group();
    g.position.set(p.x + (i % 2 ? 0.55 : -0.55), p.y + 1.15, p.z);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 1), crystalMat);
    gem.castShadow = true; g.add(gem);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.045, 8, 24), mats.white);
    ring.rotation.x = Math.PI / 2; g.add(ring);
    root.add(g);
    return { group: g, baseY: g.position.y, phase: i * 1.7, collected: false, value: 1500 };
  });

  // Décor du sommet : colonnes, trophée et halo.
  const end = platforms[platforms.length - 1];
  const trophy = new THREE.Group(); trophy.position.set(end.x, end.y + 0.3, end.z); root.add(trophy);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.6, 8), mats.dark); base.position.y = 0.3; trophy.add(base);
  const cup = new THREE.Mesh(new THREE.TorusKnotGeometry(0.7, 0.22, 72, 12), mats.finish); cup.position.y = 1.35; cup.castShadow = true; trophy.add(cup);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.075, 8, 48), mats.finish); halo.rotation.x = Math.PI / 2; halo.position.y = 2.8; trophy.add(halo);

  // Panneau de départ simple en 3D, avec texte dessiné dans une texture locale.
  const labelCanvas = document.createElement('canvas'); labelCanvas.width = 512; labelCanvas.height = 160;
  const ctx = labelCanvas.getContext('2d');
  ctx.fillStyle = '#17243a'; ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#ffd75a'; ctx.lineWidth = 10; ctx.strokeRect(6, 6, 500, 148);
  ctx.fillStyle = '#fff4dc'; ctx.font = '900 48px system-ui'; ctx.textAlign = 'center'; ctx.fillText('FLOCKO SKY RUN', 256, 68);
  ctx.fillStyle = '#ffd75a'; ctx.font = '700 25px system-ui'; ctx.fillText('SAUTE • ATTEINS LE SOMMET', 256, 116);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(labelCanvas), transparent: false, side: THREE.DoubleSide }));
  label.position.set(defs[0].x, 4.8, defs[0].z - 3.35); label.rotation.y = Math.PI; root.add(label);

  function update(dt, time, rider = null) {
    const moving = platforms.find(p => p.moving);
    if (moving) {
      const previousX = moving.group.position.x;
      const riding = rider && rider.grounded &&
        Math.abs(rider.y - moving.topY) < 0.16 &&
        Math.abs(rider.x - previousX) < moving.w * 0.5 - 0.22 &&
        Math.abs(rider.z - moving.group.position.z) < moving.d * 0.5 - 0.22;
      moving.movingOffset = Math.sin(time * 1.25) * 0.42;
      moving.group.position.x = moving.baseX + moving.movingOffset;
      if (riding) rider.x += moving.group.position.x - previousX;
    }
    spinner.rotation.y = time * 1.65;
    for (const p of platforms) if (p.orb) p.orb.rotation.y += dt * 1.3;
    for (const c of crystals) { c.group.rotation.y += dt * 1.6; c.group.position.y = c.baseY + Math.sin(time * 2.2 + c.phase) * 0.18; }
    trophy.rotation.y += dt * 0.65;
    halo.rotation.z += dt * 0.45;
  }

  function landing(x, z, prevY, nextY, vy, prevX = x, prevZ = z) {
    if (vy > 0 || nextY >= prevY) return null;
    const dy = nextY - prevY;
    for (const p of platforms) {
      const px = p.group.position.x, pz = p.group.position.z, top = p.topY;
      if (prevY < top - 0.03 || nextY > top + 0.03) continue;
      const t = THREE.MathUtils.clamp((top - prevY) / dy, 0, 1);
      const crossX = prevX + (x - prevX) * t;
      const crossZ = prevZ + (z - prevZ) * t;
      // Collision sur la trajectoire complète du joueur, pas uniquement sa position finale.
      if (Math.abs(crossX - px) <= p.w * 0.5 - 0.12 &&
          Math.abs(crossZ - pz) <= p.d * 0.5 - 0.12) return p;
    }
    return null;
  }

  function hazardHit(x, y, z) {
    const cx = spinner.position.x, cz = spinner.position.z, cy = spinner.position.y + 0.15;
    // Hauteur mesurée au torse : sauter au-dessus de la barre évite le contact.
    if (Math.abs((y + 0.9) - cy) > 0.62) return false;
    const dx = x - cx, dz = z - cz, a = -spinner.rotation.y;
    const along = dx * Math.cos(a) + dz * Math.sin(a);
    const across = -dx * Math.sin(a) + dz * Math.cos(a);
    return Math.abs(along) < 2.55 && Math.abs(across) < 0.5;
  }

  return {
    group: root,
    platforms,
    update,
    landing,
    hazardHit,
    collect(x, y, z) {
      let reward = 0;
      for (const c of crystals) {
        if (c.collected) continue;
        const dx = x - c.group.position.x, dy = y + 0.9 - c.group.position.y, dz = z - c.group.position.z;
        if (dx * dx + dy * dy + dz * dz < 1.7 * 1.7) {
          c.collected = true; c.group.visible = false; reward += c.value;
        }
      }
      return reward;
    },
    resetCrystals() {
      for (const c of crystals) { c.collected = false; c.group.visible = true; }
    },
    start: { x: defs[0].x, y: defs[0].y, z: defs[0].z },
    get finishIndex() { return platforms.length - 1; },
    checkpoint(index) { return platforms[Math.max(0, Math.min(platforms.length - 1, index))]; },
    moveToPlatform(p) {
      return { x: p.group.position.x, y: p.topY, z: p.group.position.z };
    },
  };
}
