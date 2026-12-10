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

/* Treize mini-jeux 3D partagent une arène, avec effets, bonus et difficulté progressive. */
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
  const crystalFloor = box(groups['crystal-rush'], [34, 0.18, 34], [0, -0.18, 34], mats.floor, false);
  const crystalStripe = box(groups['crystal-rush'], [2, 0.04, 30], [0, -0.07, 34], mats.edge, false);

  // CHECKPOINT RACE — cinq arches visibles à travers l'arène.
  const checkpointItems = CHECKPOINT_POS.map(([x, z], i) => makeArch(groups['checkpoint-race'], x, z, i === 4 ? mats.gold : mats.blue, true));
  box(groups['checkpoint-race'], [33, 0.16, 33], [0, -0.18, 34], mats.floor, false);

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

  // RED LIGHT / GREEN LIGHT — piste rectiligne et feu lisible.
  const redGroup = groups['red-light'];
  box(redGroup, [8, 0.18, 33], [0, -0.18, 34], mats.floor, false);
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
  box(meteorGroup, [30, 0.22, 30], [0, -0.2, 35], mats.floor, false);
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
  box(coinGroup, [32,0.18,34], [0,-0.18,35], mats.floor, false);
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
  box(treasureGroup,[32,0.18,34],[0,-0.18,35],mats.floor,false);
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
  box(ringGroup,[34,0.18,34],[0,-0.18,35],mats.floor,false);
  const sprintRings=RING_POS.map(([x,z],i)=>{
    const g=makeArch(ringGroup,x,z,i===5?mats.gold:mats.pink,true);
    g.rotation.y = Math.PI/2;
    return g;
  });

  // LAVA ESCAPE — couloirs de lave et bunker vert à atteindre après le compte à rebours.
  const lavaGroup=groups['lava-escape'];
  box(lavaGroup,[34,0.2,36],[0,-0.2,36],mats.floor,false);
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
  box(bombGroup,[34,0.2,34],[0,-0.2,35],mats.floor,false);
  for(let i=0;i<5;i++){const rail=box(bombGroup,[0.18,0.08,30],[(-14+i*7),-0.06,35],i%2?mats.blue:mats.edge,false);rail.material=rail.material.clone();rail.material.transparent=true;rail.material.opacity=0.42;}
  const bombMarker=new THREE.Group(); bombGroup.add(bombMarker);
  const bombBody=new THREE.Mesh(new THREE.SphereGeometry(0.58,20,16),mats.red); bombBody.castShadow=true; bombMarker.add(bombBody);
  const bombBand=new THREE.Mesh(new THREE.TorusGeometry(0.68,0.1,10,28),mats.gold); bombBand.rotation.x=Math.PI/2; bombMarker.add(bombBand);
  const fuse=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.14,0.38,10),mats.white); fuse.position.y=0.62; bombMarker.add(fuse);
  const fuseLight=new THREE.Mesh(new THREE.SphereGeometry(0.16,12,10),mats.gold); fuseLight.position.y=0.88; bombMarker.add(fuseLight); bombMarker.visible=false;

  // FACTORY SURVIVAL — quatre presses mécaniques glissent latéralement sur des rails.
  const factoryGroup=groups['factory-survival'];
  box(factoryGroup,[34,0.2,35],[0,-0.2,36],mats.floor,false);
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
  box(hillGroup,[34,0.2,35],[0,-0.2,36],mats.floor,false);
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
    atDepot, atRedFinish, meteorHit, burst, setRaceTarget, treasureDistance, collectBoost,
    collectCoin(x,z){return collectFrom(coinItems,x,z,1.8);},
    collectTreasure(x,z){return collectFrom(treasureItems,x,z,2.1);},
    touchRing, atLavaSafe, lavaHit,
  };
}
