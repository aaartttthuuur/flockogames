import * as THREE from 'three';
import { makeFlockoPet } from './chars.js';
import { makeLabel, setLabel, tileTex, stripeTex, nameTag, rnd } from './kit.js';
import * as D from './data.js';

/* Une base (« plot ») : terrain, clôture, lignes de production, capsules, quai d’expédition et statue de renaissance.
   Les mêmes éléments servent à notre base et à celle des autres joueurs. */

export const PX = 14.5, PZ = 11, SZ = -8, SX = (k) => -12.6 + (k % 8) * 3.6;
export const FLOOR2_Y = 4.55;
export const RING = 60;                                                  // rayon du cercle des bases autour de la place centrale
export const FRONT = new THREE.Vector3(-0.9, 0, 0.435).normalize();
export const FACE_YAW = Math.atan2(FRONT.x, FRONT.z);

/** Place et orientation de la base n°slot (0 à 11) : face à la place centrale. */
export function slotXf(slot) {
  const phi = (slot / 12) * Math.PI * 2;
  return { x: Math.sin(phi) * RING, z: Math.cos(phi) * RING, th: phi + Math.PI, phi };
}
export const toLocal = (xf, wx, wz) => { const dx = wx - xf.x, dz = wz - xf.z, c = Math.cos(xf.th), s = Math.sin(xf.th); return [dx * c - dz * s, dx * s + dz * c]; };
export const toWorld = (xf, lx, lz) => { const c = Math.cos(xf.th), s = Math.sin(xf.th); return [xf.x + lx * c + lz * s, xf.z - lx * s + lz * c]; };

/** Boîtes de collision de la clôture, dans le repère de la base (ouverture de 6,4 m côté place). */
export const FENCE_BOXES = [
  { x0: -PX - 0.2, x1: PX + 0.2, z0: -PZ - 0.2, z1: -PZ + 0.2 },
  { x0: -PX - 0.2, x1: -PX + 0.2, z0: -PZ, z1: PZ }, { x0: PX - 0.2, x1: PX + 0.2, z0: -PZ, z1: PZ },
  { x0: -PX, x1: -3.2, z0: PZ - 0.2, z1: PZ + 0.2 }, { x0: 3.2, x1: PX, z0: PZ - 0.2, z1: PZ + 0.2 },
];

let shared = null;
function res() {
  if (shared) return shared;
  const rail = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  shared = {
    ground: new THREE.MeshStandardMaterial({ map: tileTex('#d9d4c8', '#a39d8e', 64, 14, 11), roughness: 0.85 }),
    stripe: new THREE.MeshStandardMaterial({ color: 0xff7aa8, roughness: 0.6 }),
    rail, pole: new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.7 }),
    postGeo: new THREE.BoxGeometry(0.2, 1.3, 0.2), boxGeo: new THREE.BoxGeometry(1, 1, 1), flagGeo: new THREE.PlaneGeometry(1.7, 1.7),
    belt: stripeTex(),
    mats: {},
  };
  return shared;
}
const mat = (key, make) => { const r = res(); return r.mats[key] || (r.mats[key] = make()); };

/** Terrain, bande rose, clôture et drapeaux à ta tête. `portrait` = texture de la tête du perso. */
export function plotShell(parent, portrait) {
  const R = res(), g = new THREE.Group(); parent.add(g);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(PX * 2, PZ * 2), R.ground); ground.rotation.x = -Math.PI / 2; ground.position.y = 0.01; ground.receiveShadow = true; g.add(ground);
  for (const [w, d, x, z] of [[PX * 2, 0.5, 0, -PZ + 0.25], [PX * 2, 0.5, 0, PZ - 0.25], [0.5, PZ * 2, -PX + 0.25, 0], [0.5, PZ * 2, PX - 0.25, 0]]) { const s = new THREE.Mesh(R.boxGeo, R.stripe); s.scale.set(w, 0.04, d); s.position.set(x, 0.04, z); g.add(s); }
  const posts = new THREE.InstancedMesh(R.postGeo, R.rail, 64), m4 = new THREE.Matrix4(); let n = 0;
  const add = (x, z) => { m4.makeTranslation(x, 0.65, z); posts.setMatrixAt(n++, m4); };
  for (let x = -PX; x <= PX; x += 2) { add(x, -PZ); if (Math.abs(x) > 3.2) add(x, PZ); }
  for (let z = -PZ + 2; z < PZ; z += 2) { add(-PX, z); add(PX, z); }
  posts.count = n; posts.castShadow = true; g.add(posts);
  const rails = new THREE.InstancedMesh(R.boxGeo, R.rail, 12), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(); let k = 0;
  const r = (w, d, x, z, y) => { m4.compose(ps.set(x, y, z), q, sc.set(w, 0.1, d)); rails.setMatrixAt(k++, m4); };
  for (const y of [0.45, 0.95]) { r(PX * 2, 0.08, 0, -PZ, y); r(PX - 3.2, 0.08, -(PX + 3.2) / 2, PZ, y); r(PX - 3.2, 0.08, (PX + 3.2) / 2, PZ, y); r(0.08, PZ * 2, -PX, 0, y); r(0.08, PZ * 2, PX, 0, y); }
  rails.count = k; g.add(rails);
  // drapeaux avec la tête du perso, sur de hauts mâts le long du fond
  const flagX = [-12, -8, -4, 0, 4, 8, 12];
  const poles = new THREE.InstancedMesh(R.boxGeo, R.pole, flagX.length), flags = new THREE.InstancedMesh(R.flagGeo, mat('flag' + (portrait ? portrait.uuid : ''), () => new THREE.MeshBasicMaterial({ map: portrait || null, color: portrait ? 0xffffff : 0xff7aa8, side: THREE.DoubleSide, fog: true })), flagX.length);
  flagX.forEach((x, i) => { m4.compose(ps.set(x, 1.9, -PZ - 0.3), q, sc.set(0.09, 3.8, 0.09)); poles.setMatrixAt(i, m4); m4.compose(ps.set(x, 3.3, -PZ - 0.25), q, sc.set(1, 1, 1)); flags.setMatrixAt(i, m4); });
  g.add(poles, flags);

  // Mezzanine : un vrai deuxième niveau de production, masqué jusqu'au déblocage de la ligne 9.
  const floor2 = new THREE.Group(); floor2.name = 'Etage 2'; floor2.visible = false;
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x43566a, metalness: 0.56, roughness: 0.42 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.68, roughness: 0.26, emissive: 0x654300, emissiveIntensity: 0.18 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(28.2, 0.42, 16.2), deckMat);
  deck.position.set(0, FLOOR2_Y - 0.21, -3.0); deck.castShadow = deck.receiveShadow = true; floor2.add(deck);
  for (const x of [-12.8, 0, 12.8]) for (const z of [-9.7, -3.0, 3.7]) {
    const support = new THREE.Mesh(new THREE.BoxGeometry(0.42, FLOOR2_Y - 0.25, 0.42), deckMat);
    support.position.set(x, (FLOOR2_Y - 0.25) / 2, z); support.castShadow = true; floor2.add(support);
  }
  const rail = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), railMat); m.position.set(x,y,z); m.castShadow = true; floor2.add(m); };
  rail(28.2,0.16,0.18,0,FLOOR2_Y+0.95,-11.0); rail(0.18,0.16,16.2,-14.0,FLOOR2_Y+0.95,-3.0); rail(0.18,0.16,16.2,14.0,FLOOR2_Y+0.95,-3.0);
  rail(28.2,0.16,0.18,0,FLOOR2_Y+0.95,5.0);
  for (const x of [-14,14]) for (const z of [-11,5]) rail(0.18,1.9,0.18,x,FLOOR2_Y+0.86,z);
  // Escalier industriel décoratif reliant visuellement les deux niveaux.
  const stairs = new THREE.Group(); stairs.position.set(10.2,0,5.0); floor2.add(stairs);
  for(let i=0;i<8;i++){const step=new THREE.Mesh(new THREE.BoxGeometry(2.4,0.18,0.8),deckMat);step.position.set(0,0.28+i*0.52,-i*0.78);stairs.add(step);}
  g.add(floor2); g.userData.floor2 = floor2;
  return g;
}

/* ---------- ligne de production : un compagnon Flocko pilote une vraie chaîne industrielle ---------- */
const ghostMat = () => new THREE.MeshStandardMaterial({ color: 0x9aa8b8, transparent: true, opacity: 0.16, depthWrite: false, metalness: 0.2 });
export class Station {
  constructor(A, parent, k, { shadow = true } = {}) {
    this.A = A; this.k = k; this.shadow = shadow; this.v = -3; this.worker = null; this.progress = 0;
    this.g = new THREE.Group(); this.level = k >= 8 ? 1 : 0; this.g.position.set(SX(k), this.level ? FLOOR2_Y : 0, SZ); parent.add(this.g);
    const metal = new THREE.MeshStandardMaterial({ color: 0x35485d, metalness: 0.72, roughness: 0.32 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x182634, metalness: 0.48, roughness: 0.4 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x273b4d, roughness: 0.78 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.78, roughness: 0.25, emissive: 0x6d4200, emissiveIntensity: 0.25 });
    const box = (geo, mat, pos, scale, parentGroup = this.g) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(pos[0],pos[1],pos[2]); m.scale.set(scale[0],scale[1],scale[2]);
      m.castShadow = shadow; m.receiveShadow = true; parentGroup.add(m); return m;
    };
    box(new THREE.BoxGeometry(3.1,0.82,2.25), metal, [0,0.42,0], [1,1,1]);
    box(new THREE.BoxGeometry(2.5,0.18,0.88), beltMat, [0.16,0.94,0.24], [1,1,1]);
    this.rollers = [];
    for (let i=0;i<5;i++) {
      const roller = box(new THREE.CylinderGeometry(0.12,0.12,0.96,16), dark, [-0.82+i*0.49,0.95,0.24], [1,1,1]);
      roller.rotation.x = Math.PI/2; this.rollers.push(roller);
    }
    box(new THREE.BoxGeometry(0.16,0.72,1.3), dark, [-1.25,1.3,0], [1,1,1]);
    box(new THREE.BoxGeometry(0.16,0.72,1.3), dark, [1.25,1.3,0], [1,1,1]);
    box(new THREE.BoxGeometry(0.72,0.48,0.08), dark, [0.48,1.46,-0.73], [1,1,1]);
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13,14,10), new THREE.MeshStandardMaterial({ color:0x9aa8b8, emissive:0x152330, emissiveIntensity:0.3 }));
    this.lamp.position.set(1.18,1.7,-0.69); this.g.add(this.lamp);
    this.displayPad = new THREE.Mesh(new THREE.CylinderGeometry(0.72,0.8,0.16,24), new THREE.MeshStandardMaterial({ color:0xffc83a, metalness:0.72, roughness:0.28, emissive:0x5d3b00, emissiveIntensity:0.28 }));
    this.displayPad.position.set(-0.66,1.04,0.72); this.displayPad.castShadow = true; this.g.add(this.displayPad);
    this.displayRing = new THREE.Mesh(new THREE.TorusGeometry(0.68,0.045,8,32), new THREE.MeshStandardMaterial({ color:0xffffff, metalness:0.65, roughness:0.2, emissive:0xffffff, emissiveIntensity:0.2 }));
    this.displayRing.rotation.x = Math.PI/2; this.displayRing.position.set(-0.66,1.14,0.72); this.g.add(this.displayRing);
    this.crate = new THREE.Group(); this.crate.position.set(1.35,1.02,-0.28); this.g.add(this.crate);
    const crateMat = new THREE.MeshStandardMaterial({ color:0xc58a4d, roughness:0.75 });
    box(new THREE.BoxGeometry(0.66,0.52,0.62), crateMat, [0,0,0], [1,1,1], this.crate);
    box(new THREE.BoxGeometry(0.7,0.08,0.66), gold, [0,0.3,0], [1,1,1], this.crate);
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(0.9,0.62,0.9), ghostMat());
    this.ghost.position.set(-0.66,1.28,0.72); this.ghost.castShadow = false; this.g.add(this.ghost);
    this.label = makeLabel(2.4,1.05); this.label.position.set(0,2.7,-0.3); this.g.add(this.label);
    this.g.userData.rollers = this.rollers;
  }
  setVariant(v) {
    if (v === this.v) return;
    this.v = v;
    if (this.worker) { this.g.remove(this.worker.group); this.worker = null; }
    const active = v >= 0 && v < D.NV;
    this.ghost.visible = !active;
    this.lamp.material.color.set(active ? D.RARITIES[D.VARIANTS[v].rar].color : 0x9aa8b8);
    this.lamp.material.emissive.set(active ? D.RARITIES[D.VARIANTS[v].rar].color : 0x152330);
    this.displayPad.material.color.set(active ? D.RARITIES[D.VARIANTS[v].rar].color : 0x62758a);
    this.displayPad.material.emissive.set(active ? D.RARITIES[D.VARIANTS[v].rar].color : 0x182634);
    this.displayRing.material.color.set(active ? D.RARITIES[D.VARIANTS[v].rar].color : 0x9aa8b8);
    if (active) {
      this.worker = makeFlockoPet(this.A,v,{scale:0.78,shadow:this.shadow});
      this.worker.group.position.set(-0.66,1.06,0.72); this.worker.group.rotation.y = -0.25; this.g.add(this.worker.group);
      setLabel(this.label, D.VARIANTS[v].name, 'Ligne ' + (this.k+1), D.RARITIES[D.VARIANTS[v].rar].color);
    } else {
      setLabel(this.label, 'Ligne ' + (this.k+1), 'À équiper', '#c5d0dc');
    }
  }
  update(dt,t,progress=0) {
    this.progress = Math.max(0,Math.min(1,progress));
    for (const r of this.rollers) r.rotation.x += dt * (2 + this.progress * 10);
    this.crate.position.y = 1.02 + Math.sin(t*3 + this.k)*0.035 + this.progress*0.18;
    this.displayRing.rotation.z += dt * (0.25 + this.progress * 1.2);
    this.crate.rotation.y = Math.sin(t*2 + this.k)*0.08;
    this.lamp.material.emissiveIntensity = 0.22 + this.progress*1.25;
    if (this.worker) this.worker.update(dt,t,{move:0.08 + this.progress*0.3,wiggle:0.25 + this.progress*0.4});
  }
  setShadow(on) {
    this.shadow = on;
    this.g.traverse((o)=>{ if(o.isMesh && o !== this.ghost) o.castShadow = on; });
  }
}

/* ---------- distributeurs de packs (un par pack) ---------- */
export function machineVisual(parent, i) {
  const R = res(), pk = D.PACKS[i], z = 0.2 + i * 3.4, x = -12.6, g = new THREE.Group(); g.position.set(x, 0, z); parent.add(g);
  const body = new THREE.Mesh(R.boxGeo, mat('mb' + i, () => new THREE.MeshStandardMaterial({ color: pk.color, roughness: 0.45 }))); body.scale.set(2.6, 1.7, 2.4); body.position.y = 0.85; body.castShadow = body.receiveShadow = true; g.add(body);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.15, 20, 14), mat('dome', () => new THREE.MeshStandardMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false }))); dome.position.y = 2.35; g.add(dome);
  const gift = new THREE.Group(); gift.position.y = 2.2; g.add(gift);
  const box = new THREE.Mesh(R.boxGeo, new THREE.MeshStandardMaterial({ color: pk.color, roughness: 0.4, emissive: pk.color, emissiveIntensity: 0.25 })); box.scale.setScalar(0.75); gift.add(box);
  const rib1 = new THREE.Mesh(R.boxGeo, mat('rib', () => new THREE.MeshStandardMaterial({ color: 0xff4f86, roughness: 0.4 }))); rib1.scale.set(0.8, 0.8, 0.16); gift.add(rib1);
  const rib2 = new THREE.Mesh(R.boxGeo, rib1.material); rib2.scale.set(0.16, 0.8, 0.8); gift.add(rib2);
  const slot = new THREE.Mesh(R.boxGeo, mat('slot', () => new THREE.MeshStandardMaterial({ color: 0x151515 }))); slot.scale.set(1.3, 0.28, 0.1); slot.position.set(1.0, 1.0, 0); slot.rotation.y = Math.PI / 2; slot.position.set(1.32, 1.0, 0); g.add(slot);
  const label = makeLabel(2.6, 1.3); label.position.set(0, 4.3, 0); g.add(label);
  return { g, z, gift, dome, label, box: { x0: x - 1.4, x1: x + 1.4, z0: z - 1.3, z1: z + 1.3 } };
}
export function setMachineLabel(m, pack, can) {
  setLabel(m.label, `${pack.icon} ${pack.name}`, '$' + D.fmt(pack.cost), can ? '#b6ffb0' : '#ffb0b0');
}

/* ---------- caisse et statue de renaissance ---------- */
export const REG = { x: 11.5, z: 7.5 }, REB = { x: 11.5, z: -0.8 };
export function registerVisual(parent) {
  const g = new THREE.Group(); g.position.set(REG.x, 0, REG.z); parent.add(g);
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 1.4), new THREE.MeshStandardMaterial({ color: 0x3a8dde, roughness: 0.4 })); body.position.y = 0.65; body.castShadow = body.receiveShadow = true; g.add(body);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 0.2), new THREE.MeshStandardMaterial({ color: 0x1b2a3a, emissive: 0x1d6f3a, emissiveIntensity: 0.9 })); top.position.set(0, 1.6, -0.3); top.rotation.x = -0.3; g.add(top);
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 20), new THREE.MeshStandardMaterial({ color: 0xffd54a, metalness: 0.9, roughness: 0.25 })); coin.rotation.x = Math.PI / 2; coin.position.set(0, 2.5, 0); g.add(coin);
  const label = makeLabel(2.4, 1.2); label.position.set(0, 3.5, 0); g.add(label);
  return { g, coin, label, box: { x0: REG.x - 1.2, x1: REG.x + 1.2, z0: REG.z - 0.8, z1: REG.z + 0.8 } };
}
export function rebirthVisual(parent) {
  const g = new THREE.Group(); g.position.set(REB.x, 0, REB.z); parent.add(g);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.5, 20), new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.6 })); base.position.y = 0.25; g.add(base);
  const trophy = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.3, 12), new THREE.MeshStandardMaterial({ color: 0xffd54a, metalness: 1, roughness: 0.2 })); trophy.position.y = 1.2; trophy.rotation.x = Math.PI; g.add(trophy);
  return { g, trophy };
}

/* ---------- la base d'un autre joueur : même décor, avec ses lignes et ses compagnons ---------- */
export class RemotePlot {
  constructor(A, scene, slot, portrait, { shadow = true } = {}) {
    this.A = A; this.slot = slot; this.xf = slotXf(slot); this.base = new THREE.Group(); this.base.position.set(this.xf.x, 0, this.xf.z); this.base.rotation.y = this.xf.th; scene.add(this.base);
    this.scene = scene; plotShell(this.base, portrait);
    this.stations = Array.from({ length: D.NS }, (_, k) => new Station(A, this.base, k, { shadow }));
    this.machines = D.PACKS.map((_, i) => machineVisual(this.base, i));
    this.reg = registerVisual(this.base); this.reb = rebirthVisual(this.base);
    this.sign = makeLabel(7, 3.5); this.sign.position.set(0, 6.4, -PZ - 0.6); this.base.add(this.sign);
    this.center = new THREE.Vector3(this.xf.x, 3, this.xf.z); this.near = false; this.name = ''; this.data = null; this.ph = rnd(0, 6);
    this.hit = null;
  }
  apply(name, p) {
    this.name = name; this.data = p;
    const floor2Unlocked = Array.isArray(p.st) && p.st.slice(8).some(v => v !== -2);
    this.stations.forEach((st, k) => { st.setVariant(p.st[k] >= 0 && p.st[k] < D.NV ? p.st[k] : -1); st.g.visible = k < 8 || floor2Unlocked; });
    if (this.base.userData.floor2) this.base.userData.floor2.visible = floor2Unlocked;
    D.PACKS.forEach((pk, i) => setMachineLabel(this.machines[i], pk, true));
    setLabel(this.reg.label, 'Quai', 'Expédition', '#ffd54a');
    setLabel(this.sign, `${name}${p.r ? ' ⭐' + p.r : ''}`, `${p.c || 0}/${D.NV} pets · $${D.fmt(p.e)}`, '#b6ffb0');
  }
  setShadow(on) { for (const s of this.stations) s.setShadow(on); }
  update(dt, t, animate) {
    for (const m of this.machines) m.gift.rotation.y += dt * 1.2;
    this.reb.trophy.rotation.y += dt;
    this.reg.coin.rotation.z += dt * 2;
    if (!animate) return;
    this.stations.forEach((st, k) => {
      const cycle = st.v >= 0 ? D.productionCycle({ up: { toiletSpeed: 0 } }, st.v) : 8;
      const ph = ((t + this.ph + k * 0.7) % cycle) / cycle;
      st.update(dt,t,st.v >= 0 ? ph : 0);
    });
  }
  dispose() { this.scene.remove(this.base); }
}

export { nameTag };
