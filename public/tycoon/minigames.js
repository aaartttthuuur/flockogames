import * as THREE from 'three';

const CRYSTAL_POS = [
  [-14, 22], [-7, 28], [0, 34], [7, 40],
  [14, 46], [14, 28], [-14, 40], [0, 46],
];
const CHECKPOINT_POS = [[-14, 22], [-7, 28], [0, 34], [7, 40], [14, 46]];
const PARCEL_POS = [[-12, 23], [12, 23], [-12, 42], [12, 42]];
const COIN_POS = [[-12,22],[-5,27],[3,31],[12,37],[-10,42],[1,46],[13,47],[-1,38]];
const TREASURE_POS = [[-11,25],[10,25],[-10,37],[10,44],[0,48],[-2,31]];
const RING_POS = [[-13,22],[-8,28],[-3,34],[3,40],[9,46],[14,50]];
const BOOST_POS = [[-8,33],[8,43]];

function box(parent, size, pos, material, cast = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...pos); mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh);
  return mesh;
}
function makeArch(parent, x, z, material, label = false) {
  const g = new THREE.Group(); g.position.set(x, 0, z); parent.add(g);
  box(g, [0.28, 4.1, 0.32], [-1.4, 2.05, 0], material);
  box(g, [0.28, 4.1, 0.32], [1.4, 2.05, 0], material);
  box(g, [3.05, 0.3, 0.36], [0, 4.0, 0], material);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.07, 8, 28), material);
  ring.position.set(0, 2.25, 0.22); g.add(ring);
  if (label) {
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), material);
    light.position.set(0, 4.5, 0); g.add(light);
  }
  return g;
}


function cylinder(parent, radiusTop, radiusBottom, height, pos, material, segments = 12) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
  mesh.position.set(...pos); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
  return mesh;
}
function rock(parent, x, y, z, sx, sy, sz, material) {
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), material);
  mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
  mesh.rotation.set(x * 0.07, z * 0.04, (x + z) * 0.025);
  mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
  return mesh;
}
function pillar(parent, x, z, height, material) {
  const g = new THREE.Group(); g.position.set(x, 0, z); parent.add(g);
  cylinder(g, 0.48, 0.68, 0.42, [0, 0.21, 0], material, 10);
  cylinder(g, 0.36, 0.42, height, [0, height / 2 + 0.42, 0], material, 10);
  cylinder(g, 0.62, 0.5, 0.38, [0, height + 0.62, 0], material, 10);
  return g;
}
function cloud(parent, x, y, z, size, material) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  [[0,0,0,1],[0.8,0.1,0.1,0.72],[-0.75,-0.05,0.12,0.68],[0.1,0.28,-0.55,0.58]].forEach(([px,py,pz,s]) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(size * s, 12, 10), material);
    mesh.position.set(px * size, py * size, pz * size); mesh.scale.y = 0.64; g.add(mesh);
  });
  return g;
}
function palm(parent, x, z, scale, trunkMat, leafMat, fruitMat) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(scale); parent.add(g);
  const trunk = cylinder(g, 0.18, 0.34, 4.6, [0, 2.3, 0], trunkMat, 8);
  trunk.rotation.z = -0.09;
  const top = new THREE.Vector3(-0.2, 4.45, 0);
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI * 2 / 7;
    const dir = new THREE.Vector3(Math.cos(a), -0.3 - (i % 2) * 0.09, Math.sin(a)).normalize();
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.34, 3.2, 7), leafMat);
    leaf.position.copy(top).addScaledVector(dir, 1.5);
    leaf.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    leaf.castShadow = true; g.add(leaf);
  }
  for (let i = 0; i < 3; i++) {
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), fruitMat);
    fruit.position.set(-0.2 + Math.cos(i * 2.1) * 0.34, 4.2, Math.sin(i * 2.1) * 0.34);
    g.add(fruit);
  }
  return g;
}
function lampPost(parent, x, z, height, poleMat, glowMat) {
  const g = new THREE.Group(); g.position.set(x, 0, z); parent.add(g);
  cylinder(g, 0.09, 0.13, height, [0, height / 2, 0], poleMat, 8);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), glowMat);
  head.position.y = height + 0.08; g.add(head);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 20), glowMat);
  halo.position.y = height + 0.08; halo.rotation.x = Math.PI / 2; g.add(halo);
  return g;
}

/* Chaque mini-jeu possède maintenant son propre décor 3D, en plus de ses objets de gameplay. */
export function createMiniGames(scene) {
  const root = new THREE.Group(); root.name = 'Flocko Mini-Games'; root.position.z = 66; root.scale.z = 0.56; scene.add(root);
  const worldZ = (z) => root.position.z + z * root.scale.z;
  const mats = {
    floor: new THREE.MeshStandardMaterial({ color: 0x243449, metalness: 0.25, roughness: 0.72 }),
    edge: new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.7, roughness: 0.24, emissive: 0x604000, emissiveIntensity: 0.3 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x59d3ff, metalness: 0.55, roughness: 0.2, emissive: 0x087aa4, emissiveIntensity: 0.45 }),
    pink: new THREE.MeshStandardMaterial({ color: 0xff8ad1, metalness: 0.5, roughness: 0.25, emissive: 0x7d1a52, emissiveIntensity: 0.4 }),
    green: new THREE.MeshStandardMaterial({ color: 0x64ffb7, metalness: 0.45, roughness: 0.2, emissive: 0x0b7048, emissiveIntensity: 0.4 }),
    red: new THREE.MeshStandardMaterial({ color: 0xff4b57, metalness: 0.3, roughness: 0.22, emissive: 0x980b1c, emissiveIntensity: 0.8 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xffd75a, metalness: 0.78, roughness: 0.18, emissive: 0x805600, emissiveIntensity: 0.55 }),
    parcel: new THREE.MeshStandardMaterial({ color: 0xc98b50, roughness: 0.68 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf6f7ff, roughness: 0.45 }),
    caveFloor: new THREE.MeshStandardMaterial({ color: 0x182b3b, roughness: 0.9 }),
    rock: new THREE.MeshStandardMaterial({ color: 0x354351, roughness: 1 }),
    skyFloor: new THREE.MeshStandardMaterial({ color: 0x75b9d8, roughness: 0.82 }),
    cloud: new THREE.MeshStandardMaterial({ color: 0xf1fbff, roughness: 1 }),
    asphalt: new THREE.MeshStandardMaterial({ color: 0x202633, roughness: 0.95 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x687782, roughness: 0.92 }),
    containerBlue: new THREE.MeshStandardMaterial({ color: 0x176c98, roughness: 0.72 }),
    containerRed: new THREE.MeshStandardMaterial({ color: 0x9c4a3e, roughness: 0.72 }),
    moon: new THREE.MeshStandardMaterial({ color: 0x626b78, roughness: 1 }),
    sand: new THREE.MeshStandardMaterial({ color: 0xcaa76b, roughness: 1 }),
    water: new THREE.MeshStandardMaterial({ color: 0x1689a8, metalness: 0.22, roughness: 0.26, emissive: 0x06445a, emissiveIntensity: 0.22 }),
    palmLeaf: new THREE.MeshStandardMaterial({ color: 0x2d8b57, roughness: 0.9 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x805638, roughness: 0.95 }),
    neonFloor: new THREE.MeshStandardMaterial({ color: 0x161b35, metalness: 0.48, roughness: 0.48, emissive: 0x10102b, emissiveIntensity: 0.28 }),
    neonCyan: new THREE.MeshStandardMaterial({ color: 0x49eaff, emissive: 0x087d9a, emissiveIntensity: 1.2, metalness: 0.4 }),
    neonPink: new THREE.MeshStandardMaterial({ color: 0xff5ebc, emissive: 0x9a145b, emissiveIntensity: 1.1, metalness: 0.35 }),
    iceFloor: new THREE.MeshStandardMaterial({ color: 0x9bc7df, metalness: 0.16, roughness: 0.28 }),
    lavaFloor: new THREE.MeshStandardMaterial({ color: 0x32252a, roughness: 1 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x343b4b, metalness: 0.38, roughness: 0.7 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x566575, metalness: 0.72, roughness: 0.38 }),
    temple: new THREE.MeshStandardMaterial({ color: 0xa58a62, roughness: 0.95 }),
  };
  const groups = {};
  for (const id of ['crystal-rush', 'checkpoint-race', 'red-light', 'delivery-dash', 'meteor-dodge', 'coin-rush', 'treasure-hunt', 'ring-sprint', 'lava-escape', 'bomb-tag', 'factory-survival', 'king-of-hill']) {
    groups[id] = new THREE.Group(); groups[id].visible = false; root.add(groups[id]);
  }

  // CRYSTAL RUSH — cristaux flottants répartis sur une piste en zigzag.
  const crystalItems = CRYSTAL_POS.map(([x, z], i) => {
    const g = new THREE.Group(); g.position.set(x, 1.15, z); groups['crystal-rush'].add(g);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 1), i % 2 ? mats.pink : mats.blue);
    gem.castShadow = true; g.add(gem);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.045, 8, 28), mats.white);
    ring.rotation.x = Math.PI / 2; g.add(ring);
    return { group: g, collected: false, phase: i * 0.8 };
  });
  const crystalFloor = box(groups['crystal-rush'], [34, 0.18, 34], [0, -0.18, 34], mats.caveFloor, false);
  const crystalStripe = box(groups['crystal-rush'], [2, 0.04, 30], [0, -0.07, 34], mats.blue, false);
  const cave = groups['crystal-rush'];
  for (let z = 22; z <= 50; z += 7) {
    rock(cave, -18.1, 1.8, z, 2.2, 3.2, 2.4, mats.rock);
    rock(cave, 18.1, 1.6, z + 2, 2.1, 2.8, 2.3, mats.rock);
    const leftSpike = new THREE.Mesh(new THREE.ConeGeometry(0.62, 3.2, 7), mats.rock);
    leftSpike.position.set(-12.8, 5.2, z + 1); leftSpike.rotation.z = Math.PI; cave.add(leftSpike);
    const rightSpike = new THREE.Mesh(new THREE.ConeGeometry(0.7, 3.5, 7), mats.rock);
    rightSpike.position.set(13.2, 5.1, z - 1); rightSpike.rotation.z = Math.PI; cave.add(rightSpike);
  }
  for (let i = 0; i < 8; i++) {
    const x = i % 2 ? 17.1 : -17.1, z = 23 + Math.floor(i / 2) * 7.2;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.95 + (i % 3) * 0.22, 1), i % 2 ? mats.pink : mats.blue);
    shard.position.set(x, 1.3, z); shard.rotation.z = 0.2; shard.scale.y = 1.8; cave.add(shard);
  }
  makeArch(cave, 0, 52.4, mats.rock);

  // CHECKPOINT RACE — cinq arches visibles à travers l'arène.
  const checkpointItems = CHECKPOINT_POS.map(([x, z], i) => makeArch(groups['checkpoint-race'], x, z, i === 4 ? mats.gold : mats.blue, true));
  box(groups['checkpoint-race'], [33, 0.16, 33], [0, -0.18, 34], mats.skyFloor, false);
  const skyGroup = groups['checkpoint-race'];
  for (let i = 0; i < 7; i++) {
    const z = 20 + i * 5.2;
    cloud(skyGroup, -20.5 - (i % 2), 1.4 + (i % 3) * 0.45, z, 2.3, mats.cloud);
    cloud(skyGroup, 20.5 + (i % 2), 1.8 + (i % 2) * 0.5, z + 1.4, 2.5, mats.cloud);
  }
  for (const [x,z] of [[-18,23],[18,30],[-18,38],[18,46]]) {
    rock(skyGroup, x, -0.3, z, 2.8, 0.8, 3.2, mats.rock);
    const beacon = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.4, 8), mats.gold);
    beacon.position.set(x, 2.4, z); skyGroup.add(beacon);
  }
  const skyFinish = new THREE.Group(); skyFinish.position.set(0, 5.6, 54); skyGroup.add(skyFinish);
  const crownRing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.12, 10, 40), mats.gold);
  crownRing.rotation.x = Math.PI / 2; skyFinish.add(crownRing);
  for (let i = 0; i < 5; i++) {
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), mats.white);
    const a = i * Math.PI * 2 / 5; star.position.set(Math.cos(a) * 2.6, Math.sin(a) * 0.6, Math.sin(a) * 2.6); skyFinish.add(star);
  }

  // DELIVERY DASH — colis à ramasser, puis dépôt central.
  const parcels = PARCEL_POS.map(([x, z], i) => {
    const g = new THREE.Group(); g.position.set(x, 0.25, z); groups['delivery-dash'].add(g);
    const body = box(g, [0.9, 0.72, 0.8], [0, 0.45, 0], mats.parcel);
    box(g, [0.96, 0.1, 0.86], [0, 0.84, 0], mats.gold);
    box(g, [0.13, 0.76, 0.86], [0, 0.45, 0], mats.edge);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.055, 8, 24), mats.gold);
    glow.rotation.x = Math.PI / 2; glow.position.y = 0.1; g.add(glow);
    return { group: g, visible: true, phase: i * 1.4 };
  });
  const depot = new THREE.Group(); depot.position.set(0, 0, 48); groups['delivery-dash'].add(depot);
  box(depot, [5.4, 0.35, 4.4], [0, 0.18, 0], mats.green);
  box(depot, [0.35, 3.2, 0.35], [-2.4, 1.7, -1.9], mats.white);
  box(depot, [0.35, 3.2, 0.35], [2.4, 1.7, -1.9], mats.white);
  box(depot, [5.1, 0.35, 0.35], [0, 3.2, -1.9], mats.gold);
  const depotRing = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.09, 8, 32), mats.green);
  depotRing.rotation.x = Math.PI / 2; depotRing.position.y = 0.42; depot.add(depotRing);
  const port = groups['delivery-dash'];
  box(port, [33, 0.16, 33], [0, -0.2, 34], mats.concrete, false);
  for (let i = 0; i < 5; i++) {
    const z = 24 + i * 6;
    const color = i % 2 ? mats.containerRed : mats.containerBlue;
    box(port, [2.4, 3.5, 4.8], [-18.1, 1.75, z], color);
    box(port, [2.4, 3.5, 4.8], [18.1, 1.75, z + 1], i % 2 ? mats.containerBlue : mats.containerRed);
    for (let n = 0; n < 4; n++) {
      box(port, [0.07, 3.1, 0.08], [-16.86, 1.75, z - 1.8 + n * 1.2], mats.edge, false);
      box(port, [0.07, 3.1, 0.08], [16.86, 1.75, z - 0.8 + n * 1.2], mats.edge, false);
    }
  }
  for (const x of [-14.5, 14.5]) {
    box(port, [1.4, 0.28, 29], [x, 0.05, 35], mats.edge, false);
    for (let z = 23; z < 50; z += 5) box(port, [1.1, 0.18, 0.3], [x, 0.25, z], mats.white, false);
  }
  const crane = new THREE.Group(); crane.position.set(0, 0, 21); port.add(crane);
  box(crane, [17, 0.35, 0.35], [0, 7.4, 0], mats.gold);
  for (const x of [-7.8, 7.8]) {
    box(crane, [0.42, 7.3, 0.42], [x, 3.65, 0], mats.steel);
    box(crane, [2.5, 0.28, 0.32], [x, 1.3, 0], mats.edge);
  }

  // RED LIGHT / GREEN LIGHT — piste rectiligne et feu lisible.
  const redGroup = groups['red-light'];
  box(redGroup, [8, 0.18, 33], [0, -0.18, 34], mats.asphalt, false);
  box(redGroup, [1.9, 0.08, 33], [-5.0, -0.08, 34], mats.concrete, false);
  box(redGroup, [1.9, 0.08, 33], [5.0, -0.08, 34], mats.concrete, false);
  for (const x of [-6.6, 6.6]) {
    for (let z = 23; z <= 47; z += 8) {
      lampPost(redGroup, x, z, 5.2, mats.steel, mats.gold);
      const building = box(redGroup, [2.8, 5.4 + (z % 3), 4.6], [x * 1.85, 2.7 + (z % 3) / 2, z + 1], mats.rock);
      box(redGroup, [2.9, 0.18, 4.7], [x * 1.85, 5.5 + (z % 3), z + 1], mats.edge);
      for (let w = -1; w <= 1; w += 2) box(redGroup, [0.45, 0.8, 0.1], [x * 1.85 + w * 0.72, 2.6, z - 1.3], mats.neonCyan, false);
    }
  }
  for (let z = 20; z < 50; z += 3) box(redGroup, [0.16, 0.04, 1.2], [0, -0.06, z], mats.white, false);
  const redStart = makeArch(redGroup, 0, 19, mats.green, true);
  const redFinish = makeArch(redGroup, 0, 49, mats.gold, true);
  const signal = new THREE.Group(); signal.position.set(4.5, 0, 20); redGroup.add(signal);
  box(signal, [0.3, 5.2, 0.3], [0, 2.6, 0], mats.dark || mats.floor);
  const lamps = [
    new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), mats.red),
    new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), mats.gold),
    new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), mats.green),
  ];
  lamps.forEach((lamp, i) => { lamp.position.set(0, 4.5 - i * 1.1, 0.25); signal.add(lamp); });

  // METEOR DODGE — zone ouverte et grosses météorites avec ombre d'impact.
  const meteorGroup = groups['meteor-dodge'];
  box(meteorGroup, [30, 0.22, 30], [0, -0.2, 35], mats.moon, false);
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1, z = 22 + Math.floor(i / 2) * 7;
    rock(meteorGroup, side * (17.5 + (i % 3)), 0.3, z, 2.4, 1.2, 2.8, mats.rock);
    const crater = new THREE.Mesh(new THREE.TorusGeometry(1.7 + (i % 2) * 0.4, 0.16, 8, 24), mats.steel);
    crater.rotation.x = Math.PI / 2; crater.position.set(side * 14.5, 0.06, z + 2); crater.scale.y = 0.75; meteorGroup.add(crater);
  }
  const moonBase = new THREE.Group(); moonBase.position.set(19, 0, 47); meteorGroup.add(moonBase);
  box(moonBase, [3.8, 0.5, 3.8], [0, 0.25, 0], mats.steel);
  cylinder(moonBase, 0.26, 0.42, 3.4, [0, 2.1, 0], mats.white, 12);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.white);
  dish.position.set(0, 3.5, 0.3); dish.rotation.x = -0.35; moonBase.add(dish);
  box(moonBase, [4.8, 0.12, 2.1], [3.1, 2.3, 0], mats.blue);
  const planet = new THREE.Mesh(new THREE.SphereGeometry(4.5, 24, 18), mats.pink);
  planet.position.set(-18, 15, 48); meteorGroup.add(planet);
  const meteorItems = [
    [-10, 25], [-3, 29], [8, 30], [12, 38], [2, 43], [-9, 42],
  ].map(([x, z], i) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); meteorGroup.add(g);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.8, 24), new THREE.MeshBasicMaterial({ color: 0xff334f, transparent: true, opacity: 0.28, side: THREE.DoubleSide }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; g.add(shadow);
    const meteor = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), mats.red);
    meteor.position.y = 12; meteor.castShadow = true; g.add(meteor);
    const flames = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 10), mats.gold);
    flames.position.set(0, 12.9, -0.35); flames.rotation.x = Math.PI; g.add(flames);
    return { group: g, meteor, flames, shadow, phase: i * 1.18, impact: false };
  });
  const safe = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.09, 8, 32), mats.green);
  safe.rotation.x = Math.PI / 2; safe.position.set(0, 0.13, 47); meteorGroup.add(safe);

  // COIN RUSH — parcours de pièces brillantes à ramasser dans n'importe quel ordre.
  const coinGroup = groups['coin-rush'];
  box(coinGroup, [32,0.18,34], [0,-0.18,35], mats.neonFloor, false);
  for (let i = 0; i < 5; i++) {
    const z = 23 + i * 6;
    for (const side of [-1, 1]) {
      const x = side * (18 + (i % 2) * 1.3);
      const h = 6 + (i % 3) * 2.2;
      box(coinGroup, [4.2, h, 4.8], [x, h / 2 - 0.05, z], mats.rock);
      box(coinGroup, [4.35, 0.22, 4.95], [x, h + 0.08, z], mats.neonCyan);
      box(coinGroup, [3.5, 1.05, 0.14], [x, h * 0.62, z - 2.48], i % 2 ? mats.neonPink : mats.neonCyan, false);
      box(coinGroup, [0.14, h * 0.7, 0.14], [x - 1.75, h * 0.5, z - 2.5], mats.neonPink, false);
      box(coinGroup, [0.14, h * 0.7, 0.14], [x + 1.75, h * 0.5, z - 2.5], mats.neonPink, false);
      for (let w = -1; w <= 1; w++) box(coinGroup, [0.55, 0.7, 0.12], [x + w * 1.05, 1.9, z - 2.52], mats.gold, false);
    }
  }
  for (const z of [22, 35, 48]) {
    const arch = new THREE.Group(); arch.position.set(0, 0, z); coinGroup.add(arch);
    box(arch, [0.3, 4.2, 0.3], [-15.6, 2.1, 0], mats.neonPink);
    box(arch, [0.3, 4.2, 0.3], [15.6, 2.1, 0], mats.neonCyan);
    box(arch, [31.5, 0.22, 0.3], [0, 4.1, 0], mats.neonPink);
  }
  const coinItems = COIN_POS.map(([x,z],i) => {
    const g = new THREE.Group(); g.position.set(x,1.05,z); coinGroup.add(g);
    const coin = new THREE.Mesh(new THREE.TorusGeometry(0.52,0.16,10,24),mats.gold);
    coin.rotation.x = Math.PI/2; coin.castShadow = true; g.add(coin);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.32,0.32,0.1,18),mats.gold);
    core.castShadow = true; g.add(core);
    return {group:g,collected:false,phase:i*0.9};
  });
  const boostPads = BOOST_POS.map(([x,z],i) => {
    const g = new THREE.Group(); g.position.set(x,0,z); coinGroup.add(g);
    const disk = new THREE.Mesh(new THREE.CylinderGeometry(1.05,1.18,0.18,24),mats.blue);
    disk.position.y = 0.08; disk.receiveShadow = true; g.add(disk);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15,0.08,10,32),mats.white);
    ring.rotation.x = Math.PI/2; ring.position.y = 0.2; g.add(ring);
    const bolt = new THREE.Mesh(new THREE.TorusKnotGeometry(0.38,0.12,40,8),mats.gold);
    bolt.position.y = 0.8; g.add(bolt);
    return {group:g, ring, bolt, collected:false, phase:i*1.7};
  });

  // TREASURE HUNT — six coffres cachés dans les coins de l'arène.
  const treasureGroup = groups['treasure-hunt'];
  box(treasureGroup,[32,0.18,34],[0,-0.18,35],mats.sand,false);
  box(treasureGroup,[3.2,0.12,34],[-18,-0.06,35],mats.water,false);
  box(treasureGroup,[3.2,0.12,34],[18,-0.06,35],mats.water,false);
  for (const [x,z,s] of [[-18,22,1.05],[18,23,1.1],[-18,36,0.9],[18,39,1.15],[-18,51,1.0],[18,51,0.95]]) {
    palm(treasureGroup,x,z,s,mats.wood,mats.palmLeaf,mats.gold);
    rock(treasureGroup,x + (x < 0 ? 1.5 : -1.5),0.45,z + 1.2,1.2,0.7,1.0,mats.rock);
  }
  const boat = new THREE.Group(); boat.position.set(12.8, 0.05, 52); boat.rotation.y = -0.24; treasureGroup.add(boat);
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 1.1, 4.8, 8), mats.wood); hull.rotation.z = Math.PI / 2; hull.scale.set(1, 0.6, 1); boat.add(hull);
  box(boat,[0.16,3.8,0.16],[0,2.1,0],mats.white);
  const sail = new THREE.Mesh(new THREE.ConeGeometry(1.55, 3.3, 3), mats.white); sail.position.set(0, 2.8, 0.65); sail.rotation.z = -Math.PI / 2; boat.add(sail);
  const campfire = new THREE.Group(); campfire.position.set(-13.5,0,50); treasureGroup.add(campfire);
  for(let i=0;i<8;i++){const a=i*Math.PI/4; rock(campfire,Math.cos(a)*0.8,0.18,Math.sin(a)*0.8,0.28,0.25,0.28,mats.rock);}
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.48,1.5,8),mats.red); flame.position.y=0.85; campfire.add(flame);
  const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.22,0.9,8),mats.gold); flameCore.position.y=0.65; campfire.add(flameCore);
  const treasureItems = TREASURE_POS.map(([x,z],i) => {
    const g=new THREE.Group(); g.position.set(x,0.08,z); treasureGroup.add(g);
    box(g,[1.15,0.76,0.9],[0,0.48,0],mats.parcel);
    box(g,[1.22,0.16,0.96],[0,0.91,0],mats.gold);
    box(g,[0.17,0.8,0.98],[0,0.49,0],mats.edge);
    const lock=new THREE.Mesh(new THREE.SphereGeometry(0.17,12,10),mats.white); lock.position.set(0,0.52,0.5); g.add(lock);
    const glow=new THREE.Mesh(new THREE.TorusGeometry(0.92,0.05,8,24),mats.gold); glow.rotation.x=Math.PI/2; glow.position.y=0.08; g.add(glow);
    return {group:g,collected:false,phase:i*1.1};
  });

  // RING SPRINT — six anneaux à traverser obligatoirement dans l'ordre.
  const ringGroup=groups['ring-sprint'];
  box(ringGroup,[34,0.18,34],[0,-0.18,35],mats.iceFloor,false);
  for(let i=0;i<7;i++){
    const z=21+i*4.8;
    rock(ringGroup,-18.3,1.9,z,2.6,3.0,2.4,mats.rock);
    rock(ringGroup,18.3,2.0,z+1.5,2.7,3.2,2.5,mats.rock);
    for(const x of [-16.1,16.1]){
      const icicle=new THREE.Mesh(new THREE.ConeGeometry(0.34,2.7+(i%3)*0.5,7),mats.blue);
      icicle.position.set(x,3.4,z+2); icicle.rotation.z=Math.PI; ringGroup.add(icicle);
    }
  }
  for(const [x,z] of [[-12,21],[12,27],[-12,41],[12,48]]){
    const beacon=new THREE.Group(); beacon.position.set(x,0,z); ringGroup.add(beacon);
    cylinder(beacon,0.13,0.2,3.4,[0,1.7,0],mats.white,8);
    const light=new THREE.Mesh(new THREE.OctahedronGeometry(0.65,1),mats.pink); light.position.y=3.55; beacon.add(light);
  }
  const sprintRings=RING_POS.map(([x,z],i)=>{
    const g=makeArch(ringGroup,x,z,i===5?mats.gold:mats.pink,true);
    g.rotation.y = Math.PI/2;
    return g;
  });

  // LAVA ESCAPE — couloirs de lave et bunker vert à atteindre après le compte à rebours.
  const lavaGroup=groups['lava-escape'];
  box(lavaGroup,[34,0.2,36],[0,-0.2,36],mats.lavaFloor,false);
  for(let i=0;i<8;i++){
    const z=20+i*4.8;
    rock(lavaGroup,-18.8,2.0,z,2.7,3.4,2.5,mats.rock);
    rock(lavaGroup,18.8,2.0,z+1.7,2.8,3.1,2.5,mats.rock);
  }
  for(const x of [-18.1,18.1]){
    for(const z of [25,36,47]){
      const vent=new THREE.Group(); vent.position.set(x,0,z); lavaGroup.add(vent);
      cylinder(vent,0.8,1.05,0.5,[0,0.25,0],mats.steel,10);
      cylinder(vent,0.42,0.62,1.6,[0,1.1,0],mats.rock,10);
      const smoke=new THREE.Mesh(new THREE.SphereGeometry(0.75,12,10),new THREE.MeshStandardMaterial({color:0x9b8583,transparent:true,opacity:0.35}));
      smoke.position.y=2.3; vent.add(smoke);
    }
  }
  const volcano = new THREE.Mesh(new THREE.ConeGeometry(5.5,10,9),mats.rock);
  volcano.position.set(21,5,50); lavaGroup.add(volcano);
  const craterGlow = new THREE.Mesh(new THREE.TorusGeometry(1.5,0.18,8,24),mats.red);
  craterGlow.position.set(21,9.3,50); craterGlow.rotation.x=Math.PI/2; lavaGroup.add(craterGlow);
  const lavaMat=new THREE.MeshStandardMaterial({color:0xff3d24,emissive:0xb51b08,emissiveIntensity:0.9,roughness:0.45});
  for(let i=0;i<7;i++){
    const strip=box(lavaGroup,[2.2,0.12,26],[((i%2)?1:-1)*(3+i*1.4),-0.04,35],lavaMat,false);
    strip.rotation.y=(i%2?0.12:-0.12);
  }
  const bunker=new THREE.Group(); bunker.position.set(0,0,50); lavaGroup.add(bunker);
  box(bunker,[6,0.34,5],[0,0.17,0],mats.green);
  box(bunker,[0.3,3.8,0.3],[-2.65,2, -2.1],mats.white);
  box(bunker,[0.3,3.8,0.3],[2.65,2,-2.1],mats.white);
  box(bunker,[5.6,0.3,0.3],[0,3.9,-2.1],mats.gold);
  const bunkerRing=new THREE.Mesh(new THREE.TorusGeometry(2.7,0.12,10,36),mats.green);
  bunkerRing.rotation.x=Math.PI/2; bunkerRing.position.y=0.42; bunker.add(bunkerRing);

  // BOMB TAG — une bombe lumineuse suit le porteur désigné par le serveur.
  const bombGroup=groups['bomb-tag'];
  box(bombGroup,[34,0.2,34],[0,-0.2,35],mats.roof,false);
  for(const x of [-17,17]){
    box(bombGroup,[0.55,1.05,34],[x,0.5,35],mats.steel);
    for(const z of [23,31,40,48]){
      const vent=new THREE.Group();vent.position.set(x*0.78,0,z);bombGroup.add(vent);
      box(vent,[2.3,1.0,2.2],[0,0.5,0],mats.steel);
      box(vent,[2.45,0.14,2.34],[0,1.08,0],mats.edge);
      for(let n=-2;n<=2;n++)box(vent,[0.08,0.46,0.15],[n*0.36,0.78,1.13],mats.white,false);
    }
  }
  const waterTower=new THREE.Group();waterTower.position.set(18.2,0,23);bombGroup.add(waterTower);
  cylinder(waterTower,0.16,0.2,3.8,[0,1.9,0],mats.steel,8);
  cylinder(waterTower,1.2,1.35,1.8,[0,4.4,0],mats.roof,16);
  cylinder(waterTower,1.25,1.25,0.22,[0,5.35,0],mats.edge,16);
  for(const x of [-17,17]){
    for(const z of [25,47]) lampPost(bombGroup,x,z,3.8,mats.steel,mats.red);
  }
  for(let i=0;i<5;i++){const rail=box(bombGroup,[0.18,0.08,30],[(-14+i*7),-0.06,35],i%2?mats.blue:mats.edge,false);rail.material=rail.material.clone();rail.material.transparent=true;rail.material.opacity=0.42;}
  const bombMarker=new THREE.Group(); bombGroup.add(bombMarker);
  const bombBody=new THREE.Mesh(new THREE.SphereGeometry(0.58,20,16),mats.red); bombBody.castShadow=true; bombMarker.add(bombBody);
  const bombBand=new THREE.Mesh(new THREE.TorusGeometry(0.68,0.1,10,28),mats.gold); bombBand.rotation.x=Math.PI/2; bombMarker.add(bombBand);
  const fuse=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.14,0.38,10),mats.white); fuse.position.y=0.62; bombMarker.add(fuse);
  const fuseLight=new THREE.Mesh(new THREE.SphereGeometry(0.16,12,10),mats.gold); fuseLight.position.y=0.88; bombMarker.add(fuseLight); bombMarker.visible=false;

  // FACTORY SURVIVAL — quatre presses mécaniques glissent latéralement sur des rails.
  const factoryGroup=groups['factory-survival'];
  box(factoryGroup,[34,0.2,35],[0,-0.2,36],mats.steel,false);
  for(const x of [-17.2,17.2]){
    box(factoryGroup,[0.42,8,36],[x,4,36],mats.rock);
    for(const z of [22,34,46]){
      cylinder(factoryGroup,0.7,0.7,5.4,[x*1.08,3.8,z],mats.steel,12).rotation.z=Math.PI/2;
      const tank=cylinder(factoryGroup,1.2,1.2,2.7,[x*1.08,1.35,z+2],mats.rock,16);
      cylinder(factoryGroup,1.28,1.28,0.18,[x*1.08,2.75,z+2],mats.gold,16);
      lampPost(factoryGroup,x*0.99,z+3.8,3.2,mats.steel,z%2?mats.red:mats.green);
    }
  }
  for(let z=20;z<=52;z+=8){
    box(factoryGroup,[32,0.28,0.34],[0,7.7,z],mats.steel);
    for(const x of [-13,-7,7,13]) box(factoryGroup,[0.28,7.8,0.28],[x,3.9,z],mats.edge);
  }
  for(const x of [-12,12]){
    box(factoryGroup,[2.3,0.35,28],[x,0.12,36],mats.rock,false);
    for(let z=24;z<50;z+=3) box(factoryGroup,[2.5,0.08,0.18],[x,0.35,z],mats.gold,false);
  }
  const crusherLanes=[24,32,40,48];
  const crusherItems=crusherLanes.map((lane,i)=>{
    box(factoryGroup,[29,0.16,2.5],[0,-0.08,lane],mats.edge,false);
    for(let n=-12;n<=12;n+=4) box(factoryGroup,[0.3,0.05,2.65],[n,0.02,lane],mats.white,false);
    const g=new THREE.Group(); g.position.z=lane; factoryGroup.add(g);
    const body=box(g,[3.2,1.65,2.25],[0,2.2,0],mats.red);
    const top=box(g,[3.5,0.22,2.5],[0,3.12,0],mats.gold);
    const teeth=[]; for(let n=-1;n<=1;n++) teeth.push(box(g,[0.38,0.42,2.05],[n*0.9,1.15,0],mats.white));
    const warning=box(g,[3.8,0.08,2.65],[0,0.08,0],mats.pink,false);
    return {g,body,top,teeth,warning,lane,index:i};
  });

  // KING OF THE HILL — la zone de contrôle se déplace lentement dans l'arène.
  const hillGroup=groups['king-of-hill'];
  box(hillGroup,[34,0.2,35],[0,-0.2,36],mats.temple,false);
  for(const x of [-17.5,17.5]){
    for(const z of [22,33,44]) pillar(hillGroup,x,z,5.2,mats.temple);
  }
  const templeGate=new THREE.Group();templeGate.position.set(0,0,52.5);hillGroup.add(templeGate);
  box(templeGate,[15,0.65,2.2],[0,0.32,0],mats.rock);
  for(const x of [-6.8,-3.4,3.4,6.8]) pillar(templeGate,x,0,6.2,mats.temple);
  box(templeGate,[16,0.85,2.6],[0,6.6,0],mats.temple);
  const templeCrest=new THREE.Mesh(new THREE.ConeGeometry(4.2,3.4,4),mats.gold);
  templeCrest.position.set(0,8.5,0);templeCrest.rotation.y=Math.PI/4;templeGate.add(templeCrest);
  for(const x of [-17.2,17.2]){
    const torch=new THREE.Group();torch.position.set(x,0,49);hillGroup.add(torch);
    pillar(torch,0,0,2.7,mats.rock);
    const flame=new THREE.Mesh(new THREE.ConeGeometry(0.48,1.3,8),mats.red);flame.position.y=4.2;torch.add(flame);
    const core=new THREE.Mesh(new THREE.SphereGeometry(0.2,10,8),mats.gold);core.position.y=4.0;torch.add(core);
  }
  const hillZone=new THREE.Group(); hillGroup.add(hillZone);
  const hillBase=new THREE.Mesh(new THREE.CylinderGeometry(5.5,5.9,0.24,40),mats.blue); hillBase.position.y=0.13; hillZone.add(hillBase);
  const hillRing=new THREE.Mesh(new THREE.TorusGeometry(5.2,0.16,12,48),mats.gold); hillRing.rotation.x=Math.PI/2; hillRing.position.y=0.45; hillZone.add(hillRing);
  const hillBeacon=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.34,4.2,12),new THREE.MeshStandardMaterial({color:0x78edff,emissive:0x1686a8,emissiveIntensity:0.65,transparent:true,opacity:0.52})); hillBeacon.position.y=2.3; hillZone.add(hillBeacon);
  const hillCrown=new THREE.Mesh(new THREE.TorusGeometry(1.0,0.1,10,32),mats.white); hillCrown.position.y=4.5; hillZone.add(hillCrown);

  const crusherXAt=(i,time,startsAt=0)=>{
    const elapsed=Math.max(0,time-startsAt/1000);
    const speed=1.35+Math.min(0.55,elapsed/75*0.55);
    return Math.sin(time*speed+i*1.7)*10.5;
  };
  const particleGeometry=new THREE.IcosahedronGeometry(0.13,0);
  const particleColors={
    'crystal-rush':0x8ffaff,'coin-rush':0xffdf6c,'treasure-hunt':0xffc15c,
    'delivery-dash':0x78edc4,'checkpoint-race':0x66dfff,'ring-sprint':0xff8ad1
  };
  const particles=[];
  function setActive(mode) {
    for (const [id, group] of Object.entries(groups)) group.visible = id === mode;
    reset();
  }
  let raceTarget = { mode: null, index: 0 };
  function clearParticles() {
    for (const p of particles) { p.mesh.parent?.remove(p.mesh); p.mesh.material.dispose(); }
    particles.length=0;
  }
  function burstAt(mode,x,y,z) {
    const parent=groups[mode];
    if(!parent) return;
    const color=particleColors[mode]||0xffffff;
    for(let i=0;i<9;i++){
      const mat=new THREE.MeshBasicMaterial({color,transparent:true,opacity:0.95});
      const mesh=new THREE.Mesh(particleGeometry,mat);
      mesh.position.set(x,y,z); parent.add(mesh);
      const angle=Math.PI*2*i/9+(Math.random()-0.5)*0.25, speed=2.2+Math.random()*2.2;
      particles.push({mesh,vx:Math.cos(angle)*speed,vy:1.8+Math.random()*2.8,vz:Math.sin(angle)*speed,life:0.72,maxLife:0.72});
    }
  }
  function burst(mode,index=-1) {
    let pos={x:0,y:1.2,z:48};
    if(mode==='crystal-rush' && crystalItems[index]) pos=crystalItems[index].group.position;
    else if(mode==='coin-rush' && coinItems[index]) pos=coinItems[index].group.position;
    else if(mode==='treasure-hunt' && treasureItems[index]) pos=treasureItems[index].group.position;
    else if(mode==='delivery-dash' && parcels[index]) pos={x:parcels[index].group.position.x,y:1.4,z:parcels[index].group.position.z};
    else if(mode==='checkpoint-race' && CHECKPOINT_POS[index]) pos={x:CHECKPOINT_POS[index][0],y:2.4,z:CHECKPOINT_POS[index][1]};
    else if(mode==='ring-sprint' && RING_POS[index]) pos={x:RING_POS[index][0],y:2.4,z:RING_POS[index][1]};
    burstAt(mode,pos.x,pos.y,pos.z);
  }
  function setRaceTarget(mode,index) { raceTarget={mode,index:Math.max(0,Number(index)||0)}; }
  function treasureDistance(x,z) {
    let best=Infinity;
    for(const t of treasureItems) if(!t.collected) best=Math.min(best,Math.hypot(x-t.group.position.x,z-worldZ(t.group.position.z)));
    return best;
  }
  function collectBoost(x,z) {
    const i=boostPads.findIndex(p=>!p.collected&&Math.hypot(x-p.group.position.x,z-worldZ(p.group.position.z))<1.85);
    if(i<0)return -1;
    const pad=boostPads[i]; pad.collected=true; pad.group.visible=false;
    burstAt('coin-rush',pad.group.position.x,1.25,pad.group.position.z);
    return i;
  }
  function reset() {
    clearParticles();
    crystalItems.forEach((c) => { c.collected = false; c.group.visible = true; });
    parcels.forEach((p) => { p.visible = true; p.group.visible = true; });
    meteorItems.forEach((m) => { m.impact = false; m.shadow.scale.setScalar(1); });
    coinItems.forEach((c) => { c.collected = false; c.group.visible = true; });
    boostPads.forEach((p) => { p.collected=false; p.group.visible=true; });
    treasureItems.forEach((c) => { c.collected = false; c.group.visible = true; });
    raceTarget = { mode:null, index:0 };
    bombMarker.visible=false;
  }
  function update(dt, time, phase = 'green', startsAt = 0) {
    for (const c of crystalItems) if (groups['crystal-rush'].visible && !c.collected) {
      c.group.rotation.y += dt * 1.6;
      c.group.position.y = 1.15 + Math.sin(time * 2.1 + c.phase) * 0.18;
    }
    for (let i=0;i<checkpointItems.length;i++) if (groups['checkpoint-race'].visible) {
      const g=checkpointItems[i];
      g.rotation.y = Math.sin(time * 0.7) * 0.08;
      const target=raceTarget.mode==='checkpoint-race'&&i===raceTarget.index;
      g.scale.setScalar(target?1.08+Math.sin(time*5)*0.08:i<raceTarget.index?0.9:1);
    }
    if (groups['delivery-dash'].visible) {
      for (const p of parcels) if (p.visible) p.group.rotation.y = Math.sin(time * 1.7 + p.phase) * 0.1;
      depotRing.rotation.z += dt * 0.55;
    }
    if (groups['red-light'].visible) {
      lamps[0].material = phase === 'red' ? mats.red : mats.dark || mats.floor;
      lamps[2].material = phase === 'green' ? mats.green : mats.dark || mats.floor;
    }
    if (groups['coin-rush'].visible) {
      coinItems.forEach(c => { if(!c.collected){c.group.rotation.y+=dt*1.8;c.group.position.y=1.05+Math.sin(time*2.4+c.phase)*0.18;} });
      boostPads.forEach(p=>{if(!p.collected){p.ring.rotation.z+=dt*1.4;p.bolt.rotation.y+=dt*2.2;p.group.position.y=0.04+Math.sin(time*3+p.phase)*0.1;}});
    }
    if (groups['treasure-hunt'].visible) treasureItems.forEach(c => { if(!c.collected)c.group.rotation.y=Math.sin(time*1.5+c.phase)*0.08; });
    if (groups['ring-sprint'].visible) sprintRings.forEach((g,i)=>{
      g.rotation.y=Math.PI/2+Math.sin(time*0.8+i)*0.05;
      const target=raceTarget.mode==='ring-sprint'&&i===raceTarget.index;
      g.scale.setScalar(target?1.12+Math.sin(time*5)*0.09:i<raceTarget.index?0.88:1);
    });
    if (groups['lava-escape'].visible) bunkerRing.rotation.z+=dt*0.7;
    if (groups['bomb-tag'].visible) { bombMarker.rotation.y += dt*1.9; bombMarker.position.y = 2.35 + Math.sin(time*5)*0.12; fuseLight.material.emissiveIntensity = 0.6 + Math.sin(time*12)*0.35; }
    if (groups['factory-survival'].visible) crusherItems.forEach(item=>{
      item.g.position.x=crusherXAt(item.index,time,startsAt);
      item.body.rotation.z=Math.sin(time*5+item.index)*0.04;
      item.warning.material.emissiveIntensity=0.4+Math.sin(time*8+item.index)*0.4;
    });
    if (groups['king-of-hill'].visible) { hillZone.position.set(Math.sin(time*0.42)*7,0,35+Math.cos(time*0.36)*4); hillRing.rotation.z+=dt*1.1; hillCrown.rotation.y+=dt*1.4; }
    if (groups['meteor-dodge'].visible) {
      const elapsed=Math.max(0,time-startsAt/1000);
      const period=Math.max(4.8,7.5-elapsed/75*2.7);
      meteorItems.forEach((m) => {
        const cycle = (elapsed + m.phase) % period;
        const impactStart=period-0.72;
        m.impact = cycle > impactStart && cycle < period-0.12;
        const fall = Math.max(0, Math.min(1, (cycle - 0.8) / Math.max(0.5,impactStart-0.8)));
        m.meteor.position.y = cycle < 0.8 ? 12 : 12 - 12 * fall;
        m.flames.position.y = m.meteor.position.y + 0.9;
        const warning=cycle>impactStart-1.0&&cycle<impactStart;
        m.shadow.material.opacity = m.impact ? 0.72 : warning ? 0.48 : 0.18;
        const pulse=warning?1+Math.sin(time*17+m.phase)*0.18:1;
        m.shadow.scale.set(pulse,pulse,1);
      });
    }
    for(let i=particles.length-1;i>=0;i--){
      const p=particles[i]; p.life-=dt; p.vy-=4.2*dt;
      p.mesh.position.x+=p.vx*dt; p.mesh.position.y+=p.vy*dt; p.mesh.position.z+=p.vz*dt;
      p.mesh.material.opacity=Math.max(0,p.life/p.maxLife);
      p.mesh.scale.setScalar(Math.max(0.05,p.life/p.maxLife));
      if(p.life<=0){p.mesh.parent?.remove(p.mesh);p.mesh.material.dispose();particles.splice(i,1);}
    }
  }
  function startPosition(mode) {
    if (mode === 'sky-run') return { x: -41, y: 0.25, z: -10 };
    if (mode === 'crystal-rush') return { x: -17, y: 0, z: worldZ(20) };
    if (mode === 'checkpoint-race') return { x: -17, y: 0, z: worldZ(20) };
    if (mode === 'red-light') return { x: 0, y: 0, z: worldZ(17) };
    if (mode === 'delivery-dash') return { x: -12, y: 0, z: worldZ(20) };
    if (mode === 'meteor-dodge') return { x: 0, y: 0, z: worldZ(23) };
    if (mode === 'coin-rush' || mode === 'treasure-hunt') return { x: -16, y: 0, z: worldZ(19) };
    if (mode === 'ring-sprint') return { x: -16, y: 0, z: worldZ(19) };
    if (mode === 'lava-escape') return { x: 0, y: 0, z: worldZ(18) };
    if (mode === 'bomb-tag') return { x: -12, y: 0, z: worldZ(35) };
    if (mode === 'factory-survival') return { x: 0, y: 0, z: worldZ(18) };
    if (mode === 'king-of-hill') return { x: 0, y: 0, z: worldZ(18) };
    return { x: 0, y: 0, z: 0 };
  }
  function collectCrystal(x, z) {
    const index = crystalItems.findIndex((c) => !c.collected && Math.hypot(x - c.group.position.x, z - worldZ(c.group.position.z)) < 1.55);
    if (index < 0) return -1;
    crystalItems[index].collected = true; crystalItems[index].group.visible = false;
    return index;
  }
  function touchCheckpoint(x, z, nextIndex) {
    const p = CHECKPOINT_POS[nextIndex];
    if (!p || Math.hypot(x - p[0], z - worldZ(p[1])) > 1.9) return -1;
    return nextIndex;
  }
  function collectParcel(x, z) {
    const index = parcels.findIndex((p) => p.visible && Math.hypot(x - p.group.position.x, z - worldZ(p.group.position.z)) < 1.8);
    if (index < 0) return -1;
    parcels[index].visible = false; parcels[index].group.visible = false;
    return index;
  }
  function resetParcels() { parcels.forEach((p) => { p.visible = true; p.group.visible = true; }); }
  function atDepot(x, z) { return Math.hypot(x, z - worldZ(48)) < 3.1; }
  function atRedFinish(x, z) { return Math.hypot(x, z - worldZ(49)) < 2.4; }
  function meteorHit(x, z) {
    return meteorItems.some((m) => m.impact && Math.hypot(x - m.group.position.x, z - worldZ(m.group.position.z)) < 1.7);
  }
  function collectFrom(items,x,z,radius=1.8){
    const index=items.findIndex(item=>!item.collected && Math.hypot(x-item.group.position.x,z-worldZ(item.group.position.z))<radius);
    if(index<0)return -1; items[index].collected=true; items[index].group.visible=false; return index;
  }
  function restoreItem(mode,index){
    if(!Number.isInteger(Number(index)))return;
    const i=Number(index);
    const items=mode==='crystal-rush'?crystalItems:mode==='coin-rush'?coinItems:mode==='treasure-hunt'?treasureItems:mode==='delivery-dash'?parcels:null;
    const item=items?.[i]; if(!item)return;
    if(mode==='delivery-dash')item.visible=true; else item.collected=false;
    item.group.visible=true;
  }
  function syncItems(mode,indexes){
    const items=mode==='crystal-rush'?crystalItems:mode==='coin-rush'?coinItems:mode==='treasure-hunt'?treasureItems:null;
    if(!items)return;
    const collected=new Set(Array.isArray(indexes)?indexes.filter(Number.isInteger):[]);
    items.forEach((item,index)=>{item.collected=collected.has(index);item.group.visible=!item.collected;});
  }
  function touchRing(x,z,index){
    const p=RING_POS[index]; if(!p||Math.hypot(x-p[0],z-worldZ(p[1]))>2.7)return -1; return index;
  }
  function atLavaSafe(x,z){return Math.hypot(x,z-worldZ(50))<3.8;}
  function lavaHit(x,z,y=0){
    if(y>0.85)return false;
    for(let i=0;i<7;i++){
      const cx=((i%2)?1:-1)*(3+i*1.4), angle=(i%2?0.12:-0.12);
      const dx=x-cx, dz=(z-worldZ(35))/root.scale.z, c=Math.cos(angle), s=Math.sin(angle);
      const localX=dx*c-dz*s, localZ=dx*s+dz*c;
      if(Math.abs(localX)<1.25&&Math.abs(localZ)<13)return true;
    }
    return false;
  }
  function deactivate() {
    for (const group of Object.values(groups)) group.visible = false;
    bombMarker.visible=false;
  }
  function setBombPosition(x,z) {
    if(!Number.isFinite(x)||!Number.isFinite(z)){bombMarker.visible=false;return;}
    bombMarker.position.set(x,2.35,(z-root.position.z)/root.scale.z);
    bombMarker.visible=groups['bomb-tag'].visible;
  }
  function factoryHit(x,z,time,startsAt=0) {
    return crusherLanes.some((lane,i)=>Math.abs(x-crusherXAt(i,time,startsAt))<2.35 && Math.abs(z-worldZ(lane))<2.55);
  }
  function hillPosition(time) { return {x:Math.sin(time*0.42)*7,z:worldZ(35+Math.cos(time*0.36)*4)}; }
  return {
    activate: setActive, deactivate, update, reset, setBombPosition, factoryHit, hillPosition,
    startPosition, collectCrystal, touchCheckpoint, collectParcel, resetParcels,
    atDepot, atRedFinish, meteorHit, burst, setRaceTarget, treasureDistance, collectBoost, restoreItem, syncItems,
    collectCoin(x,z){return collectFrom(coinItems,x,z,1.8);},
    collectTreasure(x,z){return collectFrom(treasureItems,x,z,2.1);},
    touchRing, atLavaSafe, lavaHit,
  };
}
