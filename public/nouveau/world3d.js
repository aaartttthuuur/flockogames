// Construction de la scène 3D pour un mode : même carte, deux univers.
// Conquête : ville grise sous un ciel couvert, couleurs ternes, lumière froide.
// Baston : île flottante dans un ciel bleu, couleurs vives, nuages.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildMap } from './map.js';

const LOOK = {
  conquest: { sky: 0x96a1aa, fog: [55, 190], hemi: [0xc5ced6, 0x5a554b, 1.25], sun: [0xffeedd, 1.5, [-35, 45, 30]], sat: 0.5, light: 0.86 },
  brawl: { sky: 0x86ccff, fog: [140, 420], hemi: [0xffffff, 0xb9d79a, 1.7], sun: [0xfff6e0, 2.4, [40, 70, 25]], sat: 1.45, light: 1.06 },
  explore: { sky: 0xaecbe6, fog: [90, 260], hemi: [0xe3eefa, 0x8c7b5e, 1.5], sun: [0xfff1dc, 2.2, [40, 70, 25]], sat: 1, light: 1 },
};

function tone(hex, look, seed) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  const h = Math.sin(seed * 12.9898) * 43758.5453;
  const jitter = 0.95 + (h - Math.floor(h)) * 0.1;
  c.setHSL(hsl.h, Math.min(1, hsl.s * look.sat), Math.min(0.95, hsl.l * look.light));
  return c.multiplyScalar(jitter);
}
function paint(geo, color) {
  geo.deleteAttribute('uv');
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = color.r; a[i * 3 + 1] = color.g; a[i * 3 + 2] = color.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

export function buildWorld(mode, { touch = false } = {}) {
  const look = LOOK[mode] || LOOK.explore;
  const map = buildMap(mode);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(look.sky);
  scene.fog = new THREE.Fog(look.sky, look.fog[0], look.fog[1]);

  scene.add(new THREE.HemisphereLight(look.hemi[0], look.hemi[1], look.hemi[2]));
  const sun = new THREE.DirectionalLight(look.sun[0], look.sun[1]);
  sun.position.set(...look.sun[2]);
  sun.castShadow = true;
  const sm = touch ? 2048 : 4096;
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 220 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  const geos = [];
  for (const b of map.boxes) {
    if (!b.render) continue;
    const g = new THREE.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0);
    g.translate((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    geos.push(paint(g, tone(b.color, look, b.x0 * 3.1 + b.z0 * 1.7 + b.y0)));
  }
  for (const c of map.cyls) {
    const g = new THREE.CylinderGeometry(c.r, c.r, c.len, c.seg);
    if (c.axis === 'z') g.rotateX(Math.PI / 2);
    if (c.axis === 'x') g.rotateZ(Math.PI / 2);
    g.translate(c.x, c.y, c.z);
    geos.push(paint(g, tone(c.color, look, c.x + c.z)));
  }
  for (const c of map.cones) {
    const g = new THREE.ConeGeometry(c.r, c.h, c.seg);
    if (c.down) { g.rotateX(Math.PI); g.translate(c.x, c.y - c.h / 2, c.z); }
    else g.translate(c.x, c.y + c.h / 2, c.z);
    geos.push(paint(g, tone(c.color, look, c.x * 2 + c.z)));
  }
  const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  geos.forEach((g) => g.dispose());

  const dgeos = map.decals.map((d) => {
    const g = new THREE.PlaneGeometry(d.x1 - d.x0, d.z1 - d.z0);
    g.rotateX(-Math.PI / 2);
    g.translate((d.x0 + d.x1) / 2, 0.01 + d.layer * 0.01, (d.z0 + d.z1) / 2);
    return paint(g, tone(d.color, look, 0));
  });
  const decals = new THREE.Mesh(mergeGeometries(dgeos), new THREE.MeshLambertMaterial({
    vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  decals.receiveShadow = true;
  scene.add(decals);

  if (mode === 'brawl') scene.add(clouds());
  return { scene, map, sun };
}

// Nuages en boules sous et autour de l'île
function clouds() {
  const geos = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2, r = 80 + rnd() * 150, y = -40 + rnd() * 50;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    for (let k = 0; k < 4; k++) {
      const s = 6 + rnd() * 9;
      const g = new THREE.IcosahedronGeometry(s, 1);
      g.scale(1, 0.6, 1);
      g.translate(cx + (rnd() - 0.5) * 22, y + rnd() * 4, cz + (rnd() - 0.5) * 14);
      geos.push(paint(g, new THREE.Color(0xffffff)));
    }
  }
  const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x9ab4c8, emissiveIntensity: 0.35 }));
  return m;
}

// Zone de Conquête : anneau au sol et colonne translucide, couleur selon qui la tient
export function makeZone(radius) {
  const g = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.35, radius, 64), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  g.add(ring);
  const wallMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 7, 64, 1, true), wallMat);
  wall.position.y = 3.5;
  g.add(wall);
  g.userData.set = (hex, pulse) => {
    ringMat.color.setHex(hex);
    wallMat.color.setHex(hex);
    wallMat.opacity = 0.1 + pulse * 0.1;
  };
  return g;
}
