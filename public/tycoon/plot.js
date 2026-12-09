import * as THREE from 'three';
import { Perso, Car, makeToilet } from './chars.js';
import { makeLabel, setLabel, tileTex, stripeTex, nameTag, rnd } from './kit.js';
import * as D from './data.js';

/* Une base (« plot ») : terrain, clôture, 8 toilettes avec leur Flocko, 3 distributeurs de packs, caisse et statue de renaissance.
   Les mêmes éléments servent à notre base (avec la logique, dans main.js) et à celle des autres joueurs (RemotePlot, décor seul). */

export const PX = 14.5, PZ = 11, SZ = -8, SX = (k) => -12.6 + k * 3.6;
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
  return g;
}

/* ---------- le mangeur d'une toilette : toujours Flocko (le perso), dans la variante tirée dans les packs ---------- */
export function makeEater(A, v, shadow = true) {
  const L = D.VARIANTS[v].look, ss = D.stationScale(v), inner = (L.scale || 1) / ss;
  let obj, upd;
  if (L.car) { obj = new Car(A, { shadow, gold: L.gold, rainbow: L.rainbow, tint: L.tint || 0, scale: inner }); upd = (dt, tm, m) => obj.update(dt, tm, { move: 0, eat: m.eat, chewing: m.chewing, wiggle: m.wiggle }); }
  else {
    obj = new Perso(A, { gold: L.gold, rainbow: L.rainbow, tint: L.tint || 0, glow: L.glow || 0, scale: inner, shadow });
    upd = (dt, tm, m) => obj.update(dt, tm, { move: 0, eat: m.eat, chewing: m.chewing, belly: m.belly, wiggle: m.wiggle, squash: m.squash });
  }
  const [px, pz] = L.car ? [1.72, -0.18] : [0.92, 0.1];
  obj.group.position.set(px, 0, pz); obj.group.rotation.y = FACE_YAW;
  return { obj, group: obj.group, upd };
}

const ghostMat = () => mat('ghost', () => new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }));
export class Station {
  constructor(A, parent, k, { shadow = true } = {}) {
    this.A = A; this.k = k; this.shadow = shadow; this.v = -3; this.eater = null; this.toilet = null; this.goldToilet = null;
    this.g = new THREE.Group(); this.g.position.set(SX(k), 0, SZ); parent.add(this.g);
    this.tube = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xb9c4cf, metalness: 0.4, roughness: 0.4, side: THREE.DoubleSide }));
    this.tube.position.set(0, 3.0, 0.08); this.g.add(this.tube);
    this.ghost = makeToilet(false); this.ghost.traverse((o) => { if (o.isMesh) { o.material = ghostMat(); o.castShadow = false; o.receiveShadow = false; } }); this.g.add(this.ghost);
  }
  /** v : -2 = toilette verrouillée, -1 = débloquée mais vide, >= 0 = variante de Flocko placée. Ne reconstruit que si ça change. */
  setVariant(v) {
    if (v === this.v) return;
    const prev = this.v; this.v = v;
    if (this.eater) { this.g.remove(this.eater.group); this.eater = null; }
    const owned = v >= -1;
    this.ghost.visible = !owned; this.tube.visible = owned;
    const gold = v >= 0 && D.VARIANTS[v].rar >= 3, prevGold = prev >= 0 && D.VARIANTS[prev].rar >= 3;
    if (!owned || gold !== prevGold || (owned && !this.toilet)) { if (this.toilet) { this.g.remove(this.toilet); this.toilet = null; } if (owned) { this.toilet = makeToilet(gold); this.toilet.traverse((o) => { if (o.isMesh) o.castShadow = this.shadow; }); this.g.add(this.toilet); } }
    this.g.scale.setScalar(v >= 0 ? D.stationScale(v) : 1);
    if (v >= 0) { this.eater = makeEater(this.A, v, this.shadow); this.g.add(this.eater.group); }
  }
  setShadow(on) { this.shadow = on; this.g.traverse((o) => { if (o.isMesh && o !== this.tube && !this.ghost.children.includes(o)) o.castShadow = on; }); }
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
export const REG = { x: 11.5, z: 6.2 }, REB = { x: 11.5, z: 0.5 };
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

/* ---------- la base d'un autre joueur : même décor, sans la logique (on y voit ses toilettes, ses mangeurs et ses usines) ---------- */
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
    this.stations.forEach((st, k) => st.setVariant(p.st[k] >= 0 && p.st[k] < D.NV ? p.st[k] : -1));
    D.PACKS.forEach((pk, i) => setMachineLabel(this.machines[i], pk, true));
    setLabel(this.reg.label, 'Caisse', '$$$', '#ffd54a');
    setLabel(this.sign, `${name}${p.r ? ' ⭐' + p.r : ''}`, `${p.c || 0}/${D.NV} Flockos · $${D.fmt(p.e)}`, '#b6ffb0');
  }
  setShadow(on) { for (const s of this.stations) s.setShadow(on); }
  update(dt, t, animate) {
    for (const m of this.machines) m.gift.rotation.y += dt * 1.2;
    this.reb.trophy.rotation.y += dt;
    this.reg.coin.rotation.z += dt * 2;
    if (!animate) return;
    this.stations.forEach((st, k) => {
      if (!st.eater) return;
      const cycle = Math.max(2.2, D.stationCycle({ up: { toiletSpeed: 0 } }, st.v)), ph = ((t + this.ph + k * 0.7) % cycle) / cycle;
      const eating = ph > 0.55 ? Math.sin(((ph - 0.55) / 0.45) * Math.PI) : 0;
      st.eater.upd(dt, t, { eat: Math.min(1, eating * 1.6), chewing: eating > 0.3, belly: 0.1, wiggle: 0 });
    });
  }
  dispose() { this.scene.remove(this.base); }
}

export { nameTag };
