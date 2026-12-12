// Carte « Vieille Ville » : données pures (sans Three.js), partagées par le rendu, la physique et les tests.
// Repère : x vers l'est, z vers le sud, y vers le haut, unités en mètres.
// La carte est symétrique par rotation de 180° autour du centre : chaque camp a exactement la même chose.

export const C = {
  ground: 0xb7a27c, spawnYard: 0xa8936c, asphalt: 0x55585e, sidewalk: 0xb3ada2, line: 0xe8e4da,
  plaza: 0xcdbb98, market: 0xbfae8e, concrete: 0xa7a59f, teamA: 0x3b82f6, teamB: 0xf97316,
  stone: 0xa39a8a, ochre: 0xd9b27c, terracotta: 0xc98663, cream: 0xe6dcc3, white: 0xe9e6df,
  bluegrey: 0x9fb1bd, warehouse: 0xa3a7aa, cafe: 0xd8a86b,
  slab: 0x8f8579, roof: 0x8a8178, trim: 0x7d7368, stair: 0x8a7a68, rail: 0x55595e,
  floorWood: 0x9a7350, floorTile: 0xb9b2a6, floorConc: 0x8e8c87,
  wood: 0x8b5e3c, woodDark: 0x6b4a33, crate: 0xa07444, metal: 0x6f7b85, dark: 0x2f3236,
  sand: 0xc8b48a, jersey: 0xbdb9b0, water: 0x5b9bc4, leaf: 0x5f8a45, leaf2: 0x6f9a4f, trunk: 0x6b4c33,
  kBlue: 0x3e6c98, kRed: 0x9e4136, kGreen: 0x4d7a49, kOrange: 0xc27a2f, canvas: 0x7b7d5a, truck: 0x5a6b47,
  car1: 0xa83a32, car2: 0x3c5d8a, burnt: 0x3a3734, glass: 0x3b4652, lamp: 0xf3e2a8,
  shutterGreen: 0x5d7d5a, shutterBlue: 0x4f6f8f, shutterRed: 0x8e4a3c,
  awning1: 0xc0504d, awning2: 0x4f81bd, awning3: 0xe0a83a, awning4: 0x6aa36a,
  hill1: 0x8d9a6a, hill2: 0x9c9a72, hill3: 0x7f8f63,
};

export const MAP_NAME = 'Vieille Ville';
export const BOUNDS = { x: 60, z: 44 };

function collector() {
  return { boxes: [], cyls: [], cones: [], decals: [], spawns: [], rooms: [] };
}

function api(t) {
  return {
    box(x0, y0, z0, x1, y1, z1, color, o = {}) {
      if (!(color >= 0)) throw new Error('couleur manquante');
      t.boxes.push({
        x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1),
        x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1),
        color, solid: o.solid !== false, render: o.render !== false, support: !!o.support, tag: o.tag || '',
      });
    },
    cyl(x, y, z, r, len, axis, color, seg = 10) { t.cyls.push({ x, y, z, r, len, axis, color, seg }); },
    cone(x, y, z, r, h, color, seg = 7, down = false) { t.cones.push({ x, y, z, r, h, color, seg, down }); },
    decal(x0, z0, x1, z1, color, layer = 0) {
      t.decals.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), color, layer });
    },
    spawn(x, z, yaw, team) { t.spawns.push({ x, z, yaw, team }); },
    room(r) { t.rooms.push(r); },
  };
}

// ---------- Bâtiments ----------
const OPENING = { door: [0, 2.2], window: [1.0, 2.2], wide: [0.9, 2.6], gate: [0, 4.6], high: [4.2, 5.4] };

function subtract(rects, h) {
  const out = [];
  for (const r of rects) {
    const [a0, b0, a1, b1] = r;
    const ix0 = Math.max(a0, h[0]), iz0 = Math.max(b0, h[1]), ix1 = Math.min(a1, h[2]), iz1 = Math.min(b1, h[3]);
    if (ix0 >= ix1 || iz0 >= iz1) { out.push(r); continue; }
    if (b0 < iz0) out.push([a0, b0, a1, iz0]);
    if (iz1 < b1) out.push([a0, iz1, a1, b1]);
    if (a0 < ix0) out.push([a0, iz0, ix0, iz1]);
    if (ix1 < a1) out.push([ix1, iz0, a1, iz1]);
  }
  return out;
}

// o : { name, x0, z0, x1, z1, floors, fh, t, col, floorCol, trim, shutters, roofAccess,
//       openings: [{ side:'N'|'S'|'W'|'E', floor, at, w, kind }], stairs: [{ from, to, dir, start, c0, c1, rails }] }
// `at` se mesure depuis x0 (côtés N/S) ou z0 (côtés W/E).
function building(A, o) {
  const t = o.t ?? 0.3, fh = o.fh ?? 3.4, F = o.floors ?? 1;
  const { x0, z0, x1, z1 } = o;
  const H = F * fh;
  const trim = o.trim ?? C.trim;
  const sides = {
    N: { s: x0, a0: x0, a1: x1, f0: z0, f1: z0 + t, ax: 'x', out: -1 },
    S: { s: x0, a0: x0, a1: x1, f0: z1 - t, f1: z1, ax: 'x', out: 1 },
    W: { s: z0, a0: z0 + t, a1: z1 - t, f0: x0, f1: x0 + t, ax: 'z', out: -1 },
    E: { s: z0, a0: z0 + t, a1: z1 - t, f0: x1 - t, f1: x1, ax: 'z', out: 1 },
  };
  const piece = (sd, a, b, y0, y1) => {
    if (b - a < 1e-6 || y1 - y0 < 1e-6) return;
    if (sd.ax === 'x') A.box(a, y0, sd.f0, b, y1, sd.f1, o.col);
    else A.box(sd.f0, y0, a, sd.f1, y1, b, o.col);
  };
  const outward = (sd, a, b, y0, y1, depth, color) => {
    if (sd.ax === 'x') { const z = sd.out < 0 ? sd.f0 : sd.f1; A.box(a, y0, z, b, y1, z + sd.out * depth, color); }
    else { const x = sd.out < 0 ? sd.f0 : sd.f1; A.box(x, y0, a, x + sd.out * depth, y1, b, color); }
  };
  for (const [name, sd] of Object.entries(sides)) {
    for (let f = 0; f < F; f++) {
      const base = f * fh, top = base + fh;
      const list = (o.openings || []).filter((op) => op.side === name && (op.floor ?? 0) === f).sort((a, b) => a.at - b.at);
      let cur = sd.a0;
      for (const op of list) {
        const o0 = sd.s + op.at, o1 = o0 + op.w;
        if (o0 < cur - 1e-9 || o1 > sd.a1 + 1e-9) throw new Error(`Ouverture hors du mur : ${o.name} ${name} @${op.at}`);
        const [lo, hi] = OPENING[op.kind];
        if (hi > fh) throw new Error(`Ouverture trop haute : ${o.name}`);
        piece(sd, cur, o0, base, top);
        if (lo > 0) piece(sd, o0, o1, base, base + lo);
        if (base + hi < top) piece(sd, o0, o1, base + hi, top);
        if (op.kind !== 'door' && op.kind !== 'gate') outward(sd, o0 - 0.08, o1 + 0.08, base + lo - 0.08, base + lo, 0.12, trim);
        if (o.shutters && op.kind === 'window') {
          outward(sd, o0 - 0.5, o0 - 0.05, base + lo, base + hi, 0.06, o.shutters);
          outward(sd, o1 + 0.05, o1 + 0.5, base + lo, base + hi, 0.06, o.shutters);
        }
        cur = o1;
      }
      piece(sd, cur, sd.a1, base, top);
    }
  }
  // Sol intérieur
  A.box(x0 + t, 0, z0 + t, x1 - t, 0.05, z1 - t, o.floorCol ?? C.floorTile);
  // pièce et portes du rez-de-chaussée (utilisées par le mode Mêlée pour meubler et poser des portes ; aucun effet sur la géométrie)
  const doors = (o.openings || []).filter((op) => op.kind === 'door' && !(op.floor > 0)).map((op) => {
    const sd = sides[op.side], a0 = sd.s + op.at, a1 = a0 + op.w;
    return sd.ax === 'x' ? { side: op.side, x0: a0, z0: sd.f0, x1: a1, z1: sd.f1 } : { side: op.side, x0: sd.f0, z0: a0, x1: sd.f1, z1: a1 };
  });
  A.room({ name: o.name, x0, z0, x1, z1, t, floors: F, fh, doors, stairs: (o.stairs || []).map((st) => ({ ...st })) });
  // Escaliers (marches pleines jusqu'au sol, donc rien à traverser par-dessous)
  const holes = {};
  for (const s of o.stairs || []) {
    const fromY = s.from === 0 ? 0.05 : s.from * fh;
    const topY = s.to === 'roof' ? H + 0.3 : s.to * fh;
    const n = Math.ceil((topY - fromY) / 0.21), rise = (topY - fromY) / n, run = 0.28, sg = s.dir[0] === '+' ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const a = s.start + sg * i * run, b = s.start + sg * (i + 1) * run;
      const y1 = fromY + (i + 1) * rise;
      if (s.dir[1] === 'x') A.box(a, fromY, s.c0, b, y1, s.c1, C.stair);
      else A.box(s.c0, fromY, a, s.c1, y1, b, C.stair);
    }
    const end = s.start + sg * n * run;
    const hole = s.dir[1] === 'x'
      ? [Math.min(s.start, end), s.c0, Math.max(s.start, end), s.c1]
      : [s.c0, Math.min(s.start, end), s.c1, Math.max(s.start, end)];
    (holes[s.to] ||= []).push(hole);
    for (const side of s.rails || []) {
      const [hx0, hz0, hx1, hz1] = hole, r = 0.08;
      if (side === 'N') A.box(hx0, topY, hz0 - r, hx1, topY + 1, hz0, C.rail);
      if (side === 'S') A.box(hx0, topY, hz1, hx1, topY + 1, hz1 + r, C.rail);
      if (side === 'W') A.box(hx0 - r, topY, hz0, hx0, topY + 1, hz1, C.rail);
      if (side === 'E') A.box(hx1, topY, hz0, hx1 + r, topY + 1, hz1, C.rail);
    }
  }
  // Planchers d'étage
  for (let f = 1; f < F; f++) {
    let rects = [[x0 + t, z0 + t, x1 - t, z1 - t]];
    for (const h of holes[f] || []) rects = subtract(rects, h);
    for (const r of rects) A.box(r[0], f * fh - 0.25, r[1], r[2], f * fh, r[3], C.slab);
  }
  // Toit plat et acrotère
  let rects = [[x0, z0, x1, z1]];
  for (const h of holes.roof || []) rects = subtract(rects, h);
  for (const r of rects) A.box(r[0], H, r[1], r[2], H + 0.3, r[3], C.roof);
  const p = o.roofAccess ? 1.1 : 0.4, y0 = H + 0.3, y1 = y0 + p;
  A.box(x0, y0, z0, x1, y1, z0 + t, trim);
  A.box(x0, y0, z1 - t, x1, y1, z1, trim);
  A.box(x0, y0, z0 + t, x0 + t, y1, z1 - t, trim);
  A.box(x1 - t, y0, z0 + t, x1, y1, z1 - t, trim);
}

// ---------- Objets ----------
function crate(A, x0, z0, s = 1.1, y0 = 0, color = C.crate) { A.box(x0, y0, z0, x0 + s, y0 + s, z0 + s, color); }

function barrel(A, x, z, color = C.kRed) {
  A.cyl(x, 0.475, z, 0.32, 0.95, 'y', color, 10);
  A.box(x - 0.3, 0, z - 0.3, x + 0.3, 0.95, z + 0.3, color, { render: false });
}

function tree(A, x, z, y0 = 0) {
  A.cyl(x, y0 + 1.1, z, 0.18, 2.2, 'y', C.trunk, 7);
  A.box(x - 0.18, y0, z - 0.18, x + 0.18, y0 + 2.2, z + 0.18, C.trunk, { render: false });
  A.cone(x, y0 + 1.7, z, 1.7, 2.6, C.leaf);
  A.cone(x, y0 + 3.0, z, 1.2, 2.0, C.leaf2);
}

function car(A, cx, cz, alongX, color) {
  const L = 2.1, W = 0.9;
  const bx = alongX ? L : W, bz = alongX ? W : L;
  A.box(cx - bx, 0.3, cz - bz, cx + bx, 1.0, cz + bz, color, { support: true });
  if (alongX) {
    A.box(cx - 1.1, 1.0, cz - 0.8, cx + 0.9, 1.5, cz + 0.8, C.glass);
    A.box(cx - 1.1, 1.5, cz - 0.8, cx + 0.9, 1.58, cz + 0.8, color);
  } else {
    A.box(cx - 0.8, 1.0, cz - 1.1, cx + 0.8, 1.5, cz + 0.9, C.glass);
    A.box(cx - 0.8, 1.5, cz - 1.1, cx + 0.8, 1.58, cz + 0.9, color);
  }
  for (const a of [-1.3, 1.3]) for (const b of [-0.8, 0.8]) {
    if (alongX) A.cyl(cx + a, 0.33, cz + b, 0.33, 0.24, 'z', C.dark, 10);
    else A.cyl(cx + b, 0.33, cz + a, 0.33, 0.24, 'x', C.dark, 10);
  }
}

function container(A, x0, z0, alongX, y0, color) {
  const L = 6, W = 2.4, H = 2.6;
  const x1 = x0 + (alongX ? L : W), z1 = z0 + (alongX ? W : L);
  A.box(x0, y0, z0, x1, y0 + H, z1, color);
  for (let k = 1; k < 10; k++) {
    const a = (alongX ? x0 : z0) + k * 0.6 - 0.05;
    if (alongX) {
      A.box(a, y0 + 0.1, z0 - 0.05, a + 0.1, y0 + 2.5, z0, color, { solid: false });
      A.box(a, y0 + 0.1, z1, a + 0.1, y0 + 2.5, z1 + 0.05, color, { solid: false });
    } else {
      A.box(x0 - 0.05, y0 + 0.1, a, x0, y0 + 2.5, a + 0.1, color, { solid: false });
      A.box(x1, y0 + 0.1, a, x1 + 0.05, y0 + 2.5, a + 0.1, color, { solid: false });
    }
  }
}

function lamp(A, x, z) {
  A.box(x - 0.07, 0, z - 0.07, x + 0.07, 4.2, z + 0.07, C.dark);
  A.box(x - 0.2, 4.2, z - 0.2, x + 0.2, 4.45, z + 0.2, C.lamp, { solid: false });
}

function bench(A, cx, cz, alongX) {
  const a = alongX ? 1 : 0.25, b = alongX ? 0.25 : 1;
  A.box(cx - a, 0.4, cz - b, cx + a, 0.5, cz + b, C.wood);
  for (const s of [-1, 1]) {
    if (alongX) A.box(cx + s * 0.85 - 0.05, 0, cz - 0.2, cx + s * 0.85 + 0.05, 0.4, cz + 0.2, C.dark);
    else A.box(cx - 0.2, 0, cz + s * 0.85 - 0.05, cx + 0.2, 0.4, cz + s * 0.85 + 0.05, C.dark);
  }
}

function stall(A, cx, cz, color) {
  A.box(cx - 1.2, 0, cz - 0.6, cx + 1.2, 0.9, cz + 0.6, C.wood);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const px = sx < 0 ? cx - 1.3 : cx + 1.2, pz = sz < 0 ? cz - 0.7 : cz + 0.6;
    A.box(px, 0, pz, px + 0.1, 2.4, pz + 0.1, C.woodDark);
  }
  A.box(cx - 1.5, 2.4, cz - 0.9, cx + 1.5, 2.52, cz + 0.9, color);
  A.box(cx - 1.0, 0.9, cz - 0.4, cx - 0.2, 1.1, cz + 0.4, C.awning3);
  A.box(cx + 0.2, 0.9, cz - 0.4, cx + 1.0, 1.1, cz + 0.4, C.awning4);
}

function jersey(A, cx, cz, alongX, len = 3.4) {
  const h = len / 2;
  if (alongX) {
    A.box(cx - h, 0, cz - 0.3, cx + h, 0.5, cz + 0.3, C.jersey);
    A.box(cx - h, 0.5, cz - 0.15, cx + h, 0.85, cz + 0.15, C.jersey);
  } else {
    A.box(cx - 0.3, 0, cz - h, cx + 0.3, 0.5, cz + h, C.jersey);
    A.box(cx - 0.15, 0.5, cz - h, cx + 0.15, 0.85, cz + h, C.jersey);
  }
}

// ---------- Moitié ouest (dupliquée par symétrie centrale pour l'est) ----------
function buildHalf(A, mode) {
  // Mur d'enceinte (Conquête). En Baston, la ville flotte : les bords sont ouverts et on peut y être éjecté.
  if (mode !== 'brawl') {
    A.box(-61, 0, -45, -60, 5, 45, C.stone);
    A.box(-60, 0, -45, 0, 5, -44, C.stone);
    A.box(-60, 0, 44, 0, 5, 45, C.stone);
  }

  // Sols
  A.decal(-60, -12, -46, 12, C.spawnYard);
  A.decal(-60, -30, -12, -22, C.asphalt);
  A.decal(-60, -32, -10, -30, C.sidewalk);
  A.decal(-60, -22, -12, -20, C.sidewalk);
  A.decal(-12, -30, 12, -16, C.asphalt);
  A.decal(-44, -10, -14, 10, C.market);
  A.decal(-60, 12, -14, 44, C.concrete);
  for (let x = -58; x < -12; x += 4) A.decal(x, -26.08, x + 2, -25.92, C.line, 1);
  // Zone d'apparition A : contour au sol
  A.decal(-58, -8, -52, -7.75, C.teamA, 1);
  A.decal(-58, 7.75, -52, 8, C.teamA, 1);
  A.decal(-58, -7.75, -57.75, 7.75, C.teamA, 1);
  A.decal(-52.25, -7.75, -52, 7.75, C.teamA, 1);

  // --- Zone d'apparition A ---
  A.box(-49, 0, -7, -48.2, 1.1, -2, C.sand);
  A.box(-49, 0, 2, -48.2, 1.1, 7, C.sand);
  A.box(-58.56, 0, -0.06, -58.44, 6, 0.06, C.metal);
  A.box(-58.44, 4.6, -0.02, -56.94, 5.6, 0.02, C.teamA, { solid: false });
  barrel(A, -58.6, 9.2, C.kBlue);
  barrel(A, -57.8, 9.6, C.kBlue);
  crate(A, -59, -11, 1.1);
  for (const [x, z] of [[-56, -6], [-56, 0], [-56, 6], [-53.5, -3], [-53.5, 3], [-57.5, -3], [-57.5, 3], [-53.5, 0]]) {
    A.spawn(x, z, -Math.PI / 2, 'A');
  }

  // --- Passage nord vers la rue : camion ---
  A.box(-57, 0.55, -19.9, -51, 1.0, -17.9, C.dark, { support: true });
  A.box(-53, 1.0, -19.9, -51, 2.6, -17.9, C.truck);
  A.box(-57, 1.0, -19.9, -53.2, 2.9, -17.9, C.canvas);
  for (const x of [-56, -54.6, -52]) for (const z of [-19.85, -17.95]) A.cyl(x, 0.55, z, 0.55, 0.3, 'z', C.dark, 12);
  tree(A, -58.8, -15.5);
  lamp(A, -46, -21);

  // --- Rangée nord : B1, B2, B3 ---
  building(A, {
    name: 'B1', x0: -60, z0: -44, x1: -48, z1: -32, floors: 2, fh: 3.4, col: C.ochre, shutters: C.shutterGreen, floorCol: C.floorWood,
    openings: [
      { side: 'S', at: 1.2, w: 1.2, kind: 'window' }, { side: 'S', at: 5.4, w: 1.2, kind: 'door' }, { side: 'S', at: 9, w: 1.2, kind: 'window' },
      { side: 'S', floor: 1, at: 1.2, w: 1.2, kind: 'window' }, { side: 'S', floor: 1, at: 5.4, w: 1.2, kind: 'window' }, { side: 'S', floor: 1, at: 9, w: 1.2, kind: 'window' },
    ],
    stairs: [{ from: 0, to: 1, dir: '+x', start: -58.7, c0: -43.7, c1: -42.5, rails: ['S', 'W'] }],
  });
  A.box(-54, 0.05, -38, -52.5, 0.8, -37, C.wood);
  A.box(-51, 3.4, -43.7, -49, 3.9, -41.7, C.woodDark);

  building(A, {
    name: 'B2', x0: -48, z0: -44, x1: -38, z1: -32, floors: 1, fh: 3.8, col: C.terracotta,
    openings: [
      { side: 'S', at: 1.0, w: 1.4, kind: 'door' }, { side: 'S', at: 3.6, w: 4.2, kind: 'wide' }, { side: 'S', at: 8, w: 1.2, kind: 'window' },
    ],
  });
  A.box(-46, 0.05, -37, -41, 1.05, -36.4, C.wood);
  A.box(-47.5, 0.05, -43.7, -39, 2.2, -43.2, C.woodDark);

  building(A, {
    name: 'B3', x0: -38, z0: -44, x1: -25, z1: -32, floors: 2, fh: 3.4, col: C.cream, shutters: C.shutterBlue, floorCol: C.floorWood,
    openings: [
      { side: 'S', at: 1.0, w: 1.2, kind: 'door' }, { side: 'S', at: 4, w: 1.4, kind: 'window' }, { side: 'S', at: 7.5, w: 1.4, kind: 'window' }, { side: 'S', at: 10.8, w: 1.2, kind: 'door' },
      { side: 'S', floor: 1, at: 1.0, w: 1.2, kind: 'window' }, { side: 'S', floor: 1, at: 4, w: 1.4, kind: 'window' },
      { side: 'S', floor: 1, at: 7.5, w: 1.4, kind: 'window' }, { side: 'S', floor: 1, at: 10.8, w: 1.2, kind: 'window' },
      { side: 'E', at: 4, w: 1.2, kind: 'window' }, { side: 'E', at: 8.5, w: 1.2, kind: 'door' },
      { side: 'E', floor: 1, at: 4, w: 1.2, kind: 'window' }, { side: 'E', floor: 1, at: 8.5, w: 1.2, kind: 'window' },
    ],
    stairs: [{ from: 0, to: 1, dir: '+x', start: -36.7, c0: -43.7, c1: -42.5, rails: ['S', 'W'] }],
  });
  A.box(-31, 0.05, -36, -28.5, 0.8, -35.2, C.shutterRed);
  A.box(-30, 3.4, -38, -28.6, 4.15, -37, C.wood);

  // Cour entre B3 et la mairie
  tree(A, -18, -41);
  A.box(-23, 0, -36.5, -19, 1.0, -36, C.stone);
  crate(A, -24.6, -43.6, 1.1);
  car(A, -14, -38, false, C.burnt);

  // Rue : voitures et lampadaires
  car(A, -40, -29, true, C.car1);
  car(A, -20, -23, true, C.car2);
  lamp(A, -44, -31);
  lamp(A, -30, -31);
  lamp(A, -16, -21);

  // --- Mairie (au nord du centre), toit accessible ---
  building(A, {
    name: 'Mairie', x0: -10, z0: -44, x1: 6, z1: -30, floors: 2, fh: 3.6, col: C.white, roofAccess: true, floorCol: C.floorTile,
    openings: [
      { side: 'S', at: 1.5, w: 1.2, kind: 'window' }, { side: 'S', at: 4, w: 1.2, kind: 'window' }, { side: 'S', at: 7.2, w: 1.6, kind: 'door' },
      { side: 'S', at: 10.6, w: 1.2, kind: 'window' }, { side: 'S', at: 13.2, w: 1.2, kind: 'window' },
      { side: 'S', floor: 1, at: 1.5, w: 1.2, kind: 'window' }, { side: 'S', floor: 1, at: 4, w: 1.2, kind: 'window' }, { side: 'S', floor: 1, at: 6.6, w: 1.2, kind: 'window' },
      { side: 'S', floor: 1, at: 9.2, w: 1.2, kind: 'window' }, { side: 'S', floor: 1, at: 11.8, w: 1.2, kind: 'window' }, { side: 'S', floor: 1, at: 14, w: 1.2, kind: 'window' },
      { side: 'W', at: 9, w: 1.2, kind: 'door' }, { side: 'W', floor: 1, at: 4, w: 1.2, kind: 'window' }, { side: 'W', floor: 1, at: 9, w: 1.2, kind: 'window' },
      { side: 'E', at: 9, w: 1.2, kind: 'door' }, { side: 'E', floor: 1, at: 4, w: 1.2, kind: 'window' }, { side: 'E', floor: 1, at: 9, w: 1.2, kind: 'window' },
    ],
    stairs: [
      { from: 0, to: 1, dir: '+x', start: -8.7, c0: -43.7, c1: -42.4, rails: ['S', 'W'] },
      { from: 1, to: 'roof', dir: '-x', start: 4.7, c0: -43.7, c1: -42.4, rails: ['S', 'E'] },
    ],
  });
  A.box(-6, 0.05, -36, -3.5, 0.8, -35.2, C.woodDark);
  A.box(1, 0.05, -36, 3.5, 0.8, -35.2, C.woodDark);
  crate(A, -2, -38, 1.0, 3.6);

  // Carrefour nord
  car(A, -3, -23, true, C.burnt);
  jersey(A, -8, -17, true);
  jersey(A, 6, -24, true);
  A.box(-9, 0, -29.6, -8.9, 2.4, -29.5, C.metal);
  A.box(-5.1, 0, -29.6, -5, 2.4, -29.5, C.metal);
  A.box(-9, 0, -28.3, -8.9, 2.4, -28.2, C.metal);
  A.box(-5.1, 0, -28.3, -5, 2.4, -28.2, C.metal);
  A.box(-8.9, 0, -29.6, -5.1, 2.4, -29.5, C.glass);
  A.box(-9, 2.4, -29.6, -5, 2.55, -28.2, C.metal);
  A.box(-8.6, 0, -29.4, -5.4, 0.45, -29.0, C.wood);
  // Arrière-cour est de la mairie
  crate(A, 7, -43.5, 1.1);
  crate(A, 8.2, -43.5, 1.1);
  crate(A, 7.5, -43.5, 1.1, 1.1);
  barrel(A, 10.5, -38);
  barrel(A, 11, -37.2);
  tree(A, 9, -33);

  // --- Place centrale : mobilier ---
  bench(A, -6, -7.5, true);
  bench(A, -7.5, 6, false);
  A.box(-12, 0, -12, -10, 0.6, -10, C.stone);
  tree(A, -11, -11, 0.6);
  A.box(-12, 0, 10, -10, 0.6, 12, C.stone);
  tree(A, -11, 11, 0.6);
  A.box(-9, 0, 9, -6.5, 2.6, 11.5, C.awning2);
  A.box(-9.3, 2.6, 8.7, -6.2, 2.8, 11.8, C.trim);
  lamp(A, -13, -6);

  // --- Marché ---
  stall(A, -38, -5, C.awning1);
  stall(A, -38, 5, C.awning2);
  stall(A, -31, -5, C.awning3);
  stall(A, -31, 5, C.awning4);
  A.box(-23, 0, -8, -22.4, 1.0, -3, C.stone);
  A.box(-23, 0, 3, -22.4, 1.0, 8, C.stone);
  barrel(A, -26, -0.6);
  barrel(A, -26.7, 0.1, C.kBlue);
  crate(A, -34.6, -0.5, 1.0);
  tree(A, -44.5, -11.5);

  // Café (sépare la rue du marché)
  building(A, {
    name: 'Café', x0: -42, z0: -20, x1: -28, z1: -12, floors: 1, fh: 3.6, col: C.cafe, shutters: C.shutterRed, floorCol: C.floorTile,
    openings: [
      { side: 'N', at: 2, w: 1.4, kind: 'window' }, { side: 'N', at: 6.4, w: 1.2, kind: 'door' }, { side: 'N', at: 10.5, w: 1.4, kind: 'window' },
      { side: 'S', at: 2, w: 1.2, kind: 'door' }, { side: 'S', at: 5, w: 4, kind: 'wide' }, { side: 'S', at: 10.8, w: 1.2, kind: 'door' },
      { side: 'W', at: 3.4, w: 1.2, kind: 'window' }, { side: 'E', at: 3.4, w: 1.2, kind: 'window' },
    ],
  });
  A.box(-41, 0.05, -19.7, -37, 1.05, -19.1, C.wood);
  A.box(-33.4, 0.05, -16.4, -32.6, 0.8, -15.6, C.woodDark);
  A.box(-30.4, 0.05, -16.4, -29.6, 0.8, -15.6, C.woodDark);

  // Atelier (sépare le marché de la zone industrielle)
  building(A, {
    name: 'Atelier', x0: -40, z0: 12, x1: -26, z1: 20, floors: 1, fh: 3.6, col: C.bluegrey, floorCol: C.floorConc,
    openings: [
      { side: 'N', at: 2, w: 1.2, kind: 'window' }, { side: 'N', at: 6.4, w: 1.4, kind: 'door' }, { side: 'N', at: 10.8, w: 1.2, kind: 'window' },
      { side: 'S', at: 3, w: 1.2, kind: 'door' }, { side: 'S', at: 9, w: 1.4, kind: 'window' },
      { side: 'W', at: 3.4, w: 1.2, kind: 'window' }, { side: 'E', at: 3.4, w: 1.2, kind: 'door' },
    ],
  });
  A.box(-33, 0.05, 18.9, -29, 0.95, 19.7, C.metal);
  crate(A, -28, 13, 1.1, 0.05);

  // --- Zone industrielle sud-ouest ---
  building(A, {
    name: 'Entrepôt', x0: -46, z0: 24, x1: -24, z1: 40, floors: 1, fh: 6.5, t: 0.35, col: C.warehouse, floorCol: C.floorConc,
    openings: [
      { side: 'N', at: 2, w: 2, kind: 'high' }, { side: 'N', at: 8.5, w: 5, kind: 'gate' }, { side: 'N', at: 16, w: 2, kind: 'high' }, { side: 'N', at: 19, w: 2, kind: 'high' },
      { side: 'S', at: 4, w: 2, kind: 'high' }, { side: 'S', at: 10, w: 2, kind: 'high' }, { side: 'S', at: 16, w: 2, kind: 'high' },
      { side: 'W', at: 7, w: 1.4, kind: 'door' },
      { side: 'E', at: 5, w: 1.4, kind: 'door' }, { side: 'E', at: 9, w: 3.5, kind: 'gate' },
    ],
  });
  A.box(-42, 0.05, 28, -41.4, 2.6, 36, C.metal);
  A.box(-30, 0.05, 28, -29.4, 2.6, 36, C.metal);
  crate(A, -37, 33, 1.2, 0.05);
  crate(A, -37, 33, 1.2, 1.25);
  crate(A, -35.6, 33, 1.2, 0.05);
  crate(A, -34, 28.5, 1.2, 0.05);

  // Conteneurs (K1 et K4 accessibles par des caisses)
  container(A, -57, 18, true, 0, C.kBlue);
  A.box(-51, 0, 18.2, -50, 1, 19.2, C.crate);
  A.box(-51, 1, 18.2, -50, 2, 19.2, C.crate);
  A.box(-50, 0, 18.2, -49, 1, 19.2, C.crate);
  container(A, -58.4, 27, false, 0, C.kRed);
  container(A, -58.4, 27, false, 2.6, C.kGreen);
  container(A, -20, 27, false, 0, C.kOrange);
  A.box(-19.3, 0, 33, -18.3, 1, 34, C.crate);
  A.box(-19.3, 1, 33, -18.3, 2, 34, C.crate);
  A.box(-19.3, 0, 34, -18.3, 1, 35, C.crate);
  container(A, -22, 21, true, 0, C.kBlue);
  A.box(-36, 0, 21.6, -33, 1.0, 22.4, C.sand);
  barrel(A, -22, 37.5, C.kOrange);
  barrel(A, -21.3, 38.3, C.kOrange);

  if (mode === 'brawl') return;
  // Collines hors carte (horizon)
  A.cone(-115, 0, -30, 40, 22, C.hill1, 9);
  A.cone(-105, 0, 48, 35, 18, C.hill2, 9);
  A.cone(-40, 0, -112, 45, 25, C.hill3, 9);
  A.cone(-135, 0, 90, 50, 30, C.hill1, 9);
  if (mode === 'conquest') conquestCover(A);
}

// Conquête : couverts en plus pour casser les longues lignes de tir vers les zones.
function tWall(A, x0, z0, x1, z1, h = 3) { A.box(x0, 0, z0, x1, h, z1, C.jersey); }
function conquestCover(A) {
  // Place : murs en T autour de la fontaine
  tWall(A, -13, -5.5, -12.4, -2);
  tWall(A, -13, 2, -12.4, 5.5);
  tWall(A, -6, -13, -2, -12.4);
  tWall(A, 2, -13, 6, -12.4);
  // Marché : écran face à la base et face à la place
  tWall(A, -45.5, -3, -44.9, 3, 2.8);
  tWall(A, -20.5, -2, -19.9, 2);
  A.box(-36, 0, 1.2, -33.4, 1.1, 2.0, C.sand);
  // Carrefour : barricade au bout de la rue, bus en travers, sacs de sable
  tWall(A, -13, -28.5, -12.4, -24.5);
  A.box(3.5, 0.45, -20.4, 11.5, 3.0, -18, C.awning3, { support: true });
  A.box(3.9, 1.6, -20.45, 11.1, 2.6, -20.4, C.glass, { solid: false });
  for (const x of [5, 10]) A.cyl(x, 0.45, -20.6, 0.45, 0.3, 'z', C.dark, 12);
  A.box(-3, 0, -18.5, 1, 1.1, -17.7, C.sand);
  // Cour de la mairie : sacs de sable à l'entrée
  A.box(-24, 0, -32.6, -20, 1.1, -31.8, C.sand);
  A.box(-14, 0, -32.6, -11, 1.1, -31.8, C.sand);
}

// Zones de Conquête (la zone active change toutes les minutes)
export const ZONES = [
  { name: 'Fontaine', x: 0, z: 0 },
  { name: 'Marché ouest', x: -31, z: 0 },
  { name: 'Marché est', x: 31, z: 0 },
  { name: 'Carrefour nord', x: 0, z: -22 },
  { name: 'Carrefour sud', x: 0, z: 22 },
  { name: 'Cour nord-ouest', x: -17, z: -38 },
  { name: 'Cour sud-est', x: 17, z: 38 },
];

// ---------- Centre (déjà symétrique) ----------
function buildCenter(A, mode) {
  if (mode === 'brawl') {
    // Île flottante : dalle épaisse et roche en dessous
    A.box(-61, -3, -45, 61, 0, 45, C.ground);
    A.cone(0, -3, 0, 44, 34, C.trunk, 10, true);
    A.cone(-32, -3, 0, 26, 22, C.woodDark, 8, true);
    A.cone(32, -3, 0, 26, 22, C.woodDark, 8, true);
  } else {
    A.box(-150, -1, -150, 150, 0, 150, C.ground);
  }
  if (mode === 'conquest') {
    // Bâche au-dessus de la fontaine : on ne tire plus dans la zone depuis le toit de la mairie
    for (const [x, z] of [[-4.9, -4.9], [4.7, -4.9], [-4.9, 4.7], [4.7, 4.7]]) A.box(x, 0, z, x + 0.2, 3.4, z + 0.2, C.woodDark);
    A.box(-5.2, 3.4, -5.2, 5.2, 3.55, 5.2, C.canvas);
  }
  A.decal(-14, -14, 14, 14, C.plaza);
  // Fontaine carrée
  A.box(-3.2, 0, -3.2, 3.2, 0.7, -2.8, C.stone);
  A.box(-3.2, 0, 2.8, 3.2, 0.7, 3.2, C.stone);
  A.box(-3.2, 0, -2.8, -2.8, 0.7, 2.8, C.stone);
  A.box(2.8, 0, -2.8, 3.2, 0.7, 2.8, C.stone);
  A.box(-2.8, 0, -2.8, 2.8, 0.35, 2.8, C.water);
  A.box(-0.5, 0.35, -0.5, 0.5, 2.4, 0.5, C.stone);
  A.box(-1.1, 2.4, -1.1, 1.1, 2.7, 1.1, C.stone);
}

function mirrorInto(src, out) {
  for (const b of src.boxes) out.boxes.push({ ...b, x0: -b.x1, x1: -b.x0, z0: -b.z1, z1: -b.z0 });
  for (const c of src.cyls) out.cyls.push({ ...c, x: -c.x, z: -c.z });
  for (const c of src.cones) out.cones.push({ ...c, x: -c.x, z: -c.z });
  for (const d of src.decals) {
    const color = d.color === C.teamA ? C.teamB : d.color;
    out.decals.push({ ...d, color, x0: -d.x1, x1: -d.x0, z0: -d.z1, z1: -d.z0 });
  }
  for (const s of src.spawns) out.spawns.push({ x: -s.x, z: -s.z, yaw: s.yaw + Math.PI, team: s.team === 'A' ? 'B' : 'A' });
  const flip = { N: 'S', S: 'N', W: 'E', E: 'W' };
  for (const r of src.rooms) out.rooms.push({ ...r, name: r.name + ' (est)', x0: -r.x1, x1: -r.x0, z0: -r.z1, z1: -r.z0, doors: r.doors.map((d) => ({ side: flip[d.side], x0: -d.x1, x1: -d.x0, z0: -d.z1, z1: -d.z0 })), mirrored: true });
}

// mode : 'conquest' (murs, couverts en plus), 'brawl' (île flottante sans murs) ou 'explore'
export function buildMap(mode = 'explore') {
  const out = collector(), half = collector();
  out.mode = mode;
  buildCenter(api(out), mode);
  buildHalf(api(half), mode);
  for (const k of Object.keys(half)) out[k].push(...half[k]);
  mirrorInto(half, out);
  // Le drapeau du camp B prend sa couleur
  for (const b of out.boxes) if (b.color === C.teamA && b.x0 > 0) b.color = C.teamB;
  return out;
}
