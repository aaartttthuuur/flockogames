// MÊLÉE — rendu : maillages des membres (reconstruits après chaque coupe), armes, bras du joueur à la première personne.
import * as THREE from 'three';
import { partArrays } from './slice.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { J } from './body.js';

export const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
export function palette(skin, shirt, pants, shoes = 0x222222) { return [rgb(skin), rgb(shirt), rgb(pants), rgb(shoes)]; }

const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
function buildGeo(part, pal) {
  const { P, N, C } = partArrays(part, pal);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.computeBoundingSphere(); return g;
}
const eyeGeo = new THREE.BoxGeometry(0.025, 0.035, 0.01), eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
const woundGeo = new THREE.PlaneGeometry(1, 1), woundMat = new THREE.MeshBasicMaterial({ color: 0x6b0a0c, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
const bruiseMat = new THREE.MeshBasicMaterial({ color: 0x4a2f55, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

// met à jour (et crée au besoin) les maillages des os d'un corps
export function drawBody(scene, body, shadows) {
  let ref = null;
  if (!body.debris && body.live[J.LSH] && body.live[J.RSH]) { const l = body.get(J.LSH), r = body.get(J.RSH); ref = [r[0] - l[0], r[1] - l[1], r[2] - l[2]]; }
  else if (!body.debris && body.live[J.LHIP] && body.live[J.RHIP]) { const l = body.get(J.LHIP), r = body.get(J.RHIP); ref = [r[0] - l[0], r[1] - l[1], r[2] - l[2]]; }
  for (const b of body.bones) {
    if (b.gone) continue;
    if (!b.mesh || b.dirty) {
      const geo = buildGeo(b.parts, body.pal);
      if (!b.mesh) { b.mesh = new THREE.Mesh(geo, MAT); b.mesh.matrixAutoUpdate = false; b.mesh.castShadow = shadows; scene.add(b.mesh); if (b.kind === 'head') addFace(b); }
      else { b.mesh.geometry.dispose(); b.mesh.geometry = geo; }
      if (!b.mesh.parent) scene.add(b.mesh);
      b.dirty = false;
    }
    const F = body.frame(b, ref);
    X.set(F.x[0], F.x[1], F.x[2]); Y.set(F.y[0], F.y[1], F.y[2]); Z.set(F.z[0], F.z[1], F.z[2]);
    M.makeBasis(X, Y, Z); M.setPosition(F.o[0], F.o[1], F.o[2]); b.mesh.matrix.copy(M); b.mesh.matrixWorldNeedsUpdate = true;
  }
}
function addFace(b) {
  for (const s of [-1, 1]) { const e = new THREE.Mesh(eyeGeo, eyeMat); e.position.set(s * 0.04, b.len + 0.01, -0.108); b.mesh.add(e); }
}
// blessure visible sur un membre (point local) : plaie (perforation) ou contusion (coup contondant), collée à la surface
export function addWound(b, local, size, normal, kind) {
  if (!b.mesh || b.mesh.children.length > 12) return;
  const w = new THREE.Mesh(woundGeo, kind === 'bruise' ? bruiseMat : woundMat); w.position.set(local[0], local[1], local[2]); w.scale.set(size, size * 0.6, 1);
  w.lookAt(new THREE.Vector3(local[0] + normal[0], local[1] + normal[1], local[2] + normal[2])); b.mesh.add(w);
}
export function removeBody(body) { for (const b of body.bones) if (b.mesh) { b.mesh.parent?.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh = null; } }

// ---------- armes ----------
const C = { steel: 0xc9ced6, dark: 0x2b2b2e, wood: 0x8a5a34, woodL: 0xb98a5a, leather: 0x4a2f22, red: 0x9b2a24, glass: 0x3f8f5f, iron: 0x6e7378, brass: 0xb08d57 };
const lam = {}; const mat = (c, o = {}) => (lam[c + JSON.stringify(o)] ||= new THREE.MeshLambertMaterial({ color: c, ...o }));
function box(g, w, h, d, y, c, x = 0, z = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); g.add(m); return m; }
function cyl(g, r0, r1, h, y, c, seg = 8, x = 0, z = 0) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, seg), mat(c)); m.position.set(x, y, z); g.add(m); return m; }
// repère d'une arme : origine = point de prise (la main), y vers le bout, x = côté du tranchant, z = épaisseur
export function itemMesh(kind) {
  const g = new THREE.Group();
  switch (kind) {
    case 'sword': cyl(g, 0.017, 0.017, 0.2, 0.0, C.leather); cyl(g, 0.026, 0.026, 0.03, -0.11, C.brass); box(g, 0.17, 0.025, 0.035, 0.11, C.brass); box(g, 0.05, 0.74, 0.008, 0.49, C.steel); box(g, 0.025, 0.06, 0.008, 0.89, C.steel); break;
    case 'machete': cyl(g, 0.018, 0.018, 0.16, 0, C.dark); box(g, 0.065, 0.45, 0.006, 0.31, C.steel, 0.008); box(g, 0.04, 0.04, 0.006, 0.55, C.steel, 0.02); break;
    case 'knife': cyl(g, 0.016, 0.014, 0.12, 0, C.dark); box(g, 0.03, 0.18, 0.004, 0.15, C.steel, 0.005); break;
    case 'cleaver': cyl(g, 0.016, 0.016, 0.13, 0, C.wood); box(g, 0.1, 0.18, 0.006, 0.16, C.steel, 0.03); break;
    case 'axe': cyl(g, 0.02, 0.022, 0.86, 0.3, C.woodL); box(g, 0.16, 0.1, 0.03, 0.7, C.iron, 0.05); box(g, 0.03, 0.15, 0.012, 0.7, C.steel, 0.14); break;
    case 'staff': cyl(g, 0.022, 0.022, 1.6, 0.0, C.wood); break;
    case 'club': cyl(g, 0.022, 0.06, 0.8, 0.28, C.wood); for (const a of [0, 1.6, 3.2, 4.7]) box(g, 0.02, 0.03, 0.02, 0.55 + a * 0.03, C.iron, Math.cos(a) * 0.055, Math.sin(a) * 0.055); break;
    case 'bat': cyl(g, 0.018, 0.035, 0.84, 0.32, C.woodL); cyl(g, 0.024, 0.024, 0.02, -0.1, C.woodL); break;
    case 'pipe': cyl(g, 0.022, 0.022, 0.95, 0.35, C.iron, 10); break;
    case 'pan': cyl(g, 0.014, 0.014, 0.22, 0.02, C.dark); { const m = cyl(g, 0.12, 0.11, 0.035, 0.27, C.dark, 14); m.rotation.x = Math.PI / 2; m.position.set(0, 0.26, 0); m.scale.set(1, 1, 1); } break;
    case 'bottle': cyl(g, 0.018, 0.018, 0.1, 0.02, C.glass); cyl(g, 0.04, 0.018, 0.06, 0.1, C.glass); cyl(g, 0.04, 0.04, 0.16, 0.2, C.glass); break;
    case 'broken': cyl(g, 0.018, 0.018, 0.1, 0.02, C.glass); cyl(g, 0.04, 0.018, 0.06, 0.1, C.glass); for (const a of [0, 2.1, 4.2]) { const m = box(g, 0.012, 0.08, 0.006, 0.16, C.glass, Math.cos(a) * 0.03, Math.sin(a) * 0.03); m.rotation.y = a; } break;
    case 'chair': { box(g, 0.42, 0.04, 0.4, 0.43, C.wood, 0, 0); box(g, 0.42, 0.45, 0.04, 0.68, C.wood, 0, 0.18); for (const [x, z] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) box(g, 0.035, 0.43, 0.035, 0.2, C.woodL, x, z); g.children.forEach((m) => { m.position.y = 0.85 - m.position.y; }); } break;
    case 'stool': { cyl(g, 0.17, 0.17, 0.04, 0.58, C.wood, 12); for (const a of [0, 2.1, 4.2]) box(g, 0.03, 0.56, 0.03, 0.29, C.woodL, Math.cos(a) * 0.12, Math.sin(a) * 0.12); } break;
    case 'plank': box(g, 0.16, 1.2, 0.025, 0.5, C.woodL); break;
  }
  const geos = [];
  g.updateMatrixWorld(true);
  g.traverse((m) => {
    if (!m.isMesh) return; const geo = m.geometry.clone().applyMatrix4(m.matrixWorld); geo.deleteAttribute('uv');
    const c = m.material.color, n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); geos.push(geo.index ? geo.toNonIndexed() : geo);
  });
  const mesh = new THREE.Mesh(geos.length ? mergeGeometries(geos) : new THREE.BufferGeometry(), MAT); mesh.castShadow = true; return mesh;
}
const XI = new THREE.Vector3(), YI = new THREE.Vector3(), ZI = new THREE.Vector3();
// sang sur l'arme : une pellicule sur la partie qui a entamé la chair (lame, tête de l'arme), qui sèche et fonce avec le temps
const BLOODW = { sword: [0.054, 0.011], machete: [0.068, 0.009], knife: [0.033, 0.007], cleaver: [0.104, 0.009], axe: [0.17, 0.034], broken: [0.085, 0.085], club: [0.125, 0.125], bat: [0.074, 0.074], pipe: [0.048, 0.048], pan: [0.245, 0.045], staff: [0.048, 0.048], plank: [0.165, 0.03], bottle: [0.084, 0.084] };
const bloodGeo = new THREE.BoxGeometry(1, 1, 1);
function bloodFilm(it) {
  const w = BLOODW[it.kind]; if (!w || !it.mesh) return;
  if (!it.bloodMesh) {
    const d = it.def, y0 = Math.max(d.grip, d.blade * d.L), m = new THREE.Mesh(bloodGeo, new THREE.MeshBasicMaterial({ color: 0x7a0a0c, transparent: true, opacity: 0, depthWrite: false }));
    m.scale.set(w[0], d.L - y0 + 0.01, w[1]); m.position.set(it.kind === 'axe' ? 0.06 : it.kind === 'cleaver' ? 0.03 : 0, (y0 + d.L) / 2, 0); it.mesh.add(m); it.bloodMesh = m; it.bloodAge = 0;
  }
  const m = it.bloodMesh; it.bloodAge = (it.bloodAge || 0) + 1 / 60; m.material.opacity = Math.min(0.75, it.blood * 0.75); m.material.color.setHex(it.bloodAge > 20 ? 0x3d0506 : 0x7a0a0c);
}
export function placeItem(it) {
  if (it.blood > 0) bloodFilm(it);
  const y = it.axis(), x = it.side(), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  XI.set(...x); YI.set(...y); ZI.set(...z); M.makeBasis(XI, YI, ZI); M.setPosition(it.p[0], it.p[1], it.p[2]);
  it.mesh.matrixAutoUpdate = false; it.mesh.matrix.copy(M); it.mesh.matrixWorldNeedsUpdate = true;
}

// ---------- bras du joueur (1re personne) ----------
export class FirstPersonArms {
  constructor(scene, skin = 0xe8b894, sleeve = 0x34495e) {
    this.g = new THREE.Group(); scene.add(this.g);
    const sk = new THREE.MeshLambertMaterial({ color: skin }), sl = new THREE.MeshLambertMaterial({ color: sleeve });
    this.parts = [0, 1].map(() => {
      const ua = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 1, 8).translate(0, 0.5, 0), sl), fa = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 1, 8).translate(0, 0.5, 0), sl);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.05, 8).translate(0, 0.025, 0), sk);
      const hand = new THREE.Group(), palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.035), sk); hand.add(palm);
      const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.03), sk); fingers.position.set(0, 0.06, 0.02); hand.add(fingers);
      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.055, 0.025), sk); thumb.position.set(0.05, 0.01, 0.02); thumb.rotation.z = -0.5; hand.add(thumb);
      for (const m of [ua, fa, cuff, palm, fingers, thumb]) m.castShadow = false;
      this.g.add(ua, fa, cuff, hand);
      return { ua, fa, cuff, hand, fingers, thumb };
    });
  }
  // S : épaule, E : coude, W : poignet (monde), dir : direction de la main (vers le bout de l'arme), side : -1 gauche, 1 droite, grip : 0..1 (main fermée)
  set(i, S, E, W, dir, up, grip, visible = true) {
    const p = this.parts[i]; for (const k of ['ua', 'fa', 'cuff', 'hand']) p[k].visible = visible; if (!visible) return;
    seg(p.ua, S, E); seg(p.fa, E, W); seg(p.cuff, W, [W[0] + (W[0] - E[0]) * 0.2, W[1] + (W[1] - E[1]) * 0.2, W[2] + (W[2] - E[2]) * 0.2]); p.cuff.scale.y = 1;
    // main : paume orientée vers l'arme, doigts refermés quand elle tient quelque chose
    const y = new THREE.Vector3(...dir).normalize(), u = new THREE.Vector3(...up); const x = new THREE.Vector3().crossVectors(y, u).normalize(), z = new THREE.Vector3().crossVectors(x, y);
    M.makeBasis(x, y, z); p.hand.matrixAutoUpdate = false; p.hand.matrix.copy(M); p.hand.matrix.setPosition(W[0] + y.x * 0.03, W[1] + y.y * 0.03, W[2] + y.z * 0.03); p.hand.matrixWorldNeedsUpdate = true;
    p.fingers.rotation.x = -1.1 * grip; p.fingers.position.set(0, 0.06 - grip * 0.03, 0.02 + grip * 0.03);
  }
}
const UP = new THREE.Vector3(0, 1, 0), V1 = new THREE.Vector3(), Q = new THREE.Quaternion();
function seg(m, A, B) {
  V1.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); const L = V1.length() || 1e-4; V1.multiplyScalar(1 / L);
  Q.setFromUnitVectors(UP, V1); m.quaternion.copy(Q); m.position.set(A[0], A[1], A[2]); m.scale.set(1, L, 1);
}
