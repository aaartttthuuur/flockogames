// Modèles 3D réalistes de Conquête, repris d'Infection : soldat animé et armes (pack CC0 « Guns & Explosives »).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { WEAPONS } from './rules.js';

const BASE = '/infection/models/';
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

export const Assets = { soldier: null, guns: {}, ready: false };

// Met toutes les pièces de l'arme dans son repère, la détente à l'origine (la main), le canon vers -Z.
function prepareGun(scene, def) {
  scene.updateMatrixWorld(true);
  const group = new THREE.Group();
  const all = new THREE.Box3(), trig = new THREE.Box3();
  const parts = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    let hide = false, isTrig = false;
    for (let a = o; a; a = a.parent) {
      if (def.file === 'luger' && /^clip/i.test(a.name || '')) hide = true;
      if (/trigger/i.test(a.name || '')) isTrig = true;
    }
    if (hide) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    if (def.flip) geo.rotateY(Math.PI);
    geo.computeBoundingBox();
    all.union(geo.boundingBox);
    if (isTrig) trig.union(geo.boundingBox);
    parts.push({ geo, mat: o.material });
  });
  const anchor = trig.isEmpty()
    ? new THREE.Vector3((all.min.x + all.max.x) / 2, all.min.y + (all.max.y - all.min.y) * 0.45, all.max.z - (all.max.z - all.min.z) * 0.4)
    : trig.getCenter(new THREE.Vector3());
  anchor.x = (all.min.x + all.max.x) / 2;
  const box = new THREE.Box3();
  for (const p of parts) {
    p.geo.translate(-anchor.x, -anchor.y + 0.035, -anchor.z - 0.035);
    p.geo.computeBoundingBox();
    box.union(p.geo.boundingBox);
    const m = new THREE.Mesh(p.geo, p.mat);
    group.add(m);
  }
  return { group, box, muzzle: new THREE.Vector3(0, 0.02, box.min.z) };
}

let loading = null;
export function loadAssets() {
  if (loading) return loading;
  loading = Promise.all([
    loader.loadAsync(BASE + 'soldier.glb').then((g) => {
      g.scene.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(g.scene);
      Assets.soldier = { scene: g.scene, clips: g.animations, h: b.max.y - b.min.y, minY: b.min.y };
    }),
    ...Object.entries(WEAPONS).map(([id, w]) => loader.loadAsync(BASE + 'weapons/w_' + w.file + '.glb').then((g) => {
      Assets.guns[id] = prepareGun(g.scene, w);
    })),
  ]).then(() => { Assets.ready = true; return Assets; });
  return loading;
}

export function gunMesh(id, scale) {
  const t = Assets.guns[id];
  if (!t) return null;
  const g = t.group.clone(true);
  g.scale.setScalar(scale);
  g.userData.muzzle = t.muzzle.clone().multiplyScalar(scale);
  g.userData.box = t.box;
  return g;
}

// Soldier indépendant (squelette compris), à la bonne taille, teinté aux couleurs de l'équipe
export function soldierInstance(tint) {
  const s = Assets.soldier;
  if (!s) return null;
  const root = cloneSkinned(s.scene);
  const scale = 1.8 / s.h;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.castShadow = true;
    const m = o.material.clone();
    if (m.color) m.color.multiply(new THREE.Color(...tint));
    o.material = m;
  });
  root.scale.setScalar(scale);
  root.position.y = -s.minY * scale;
  const holder = new THREE.Group();
  holder.add(root);
  root.rotation.y = Math.PI; // le modèle regarde vers +Z, le jeu vers -Z
  return { holder, root, clips: s.clips };
}
