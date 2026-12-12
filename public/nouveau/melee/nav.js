// MÊLÉE — navigation au sol : grille de 0,5 m (cases praticables au rez-de-chaussée) et « champ de route » vers le joueur,
// recalculé quelques fois par seconde (parcours en largeur) : les adversaires passent par les portes et contournent les maisons.
export class Nav {
  constructor(phys, bx = 60, bz = 44, cell = 0.5) {
    this.c = cell; this.x0 = -bx; this.z0 = -bz; this.w = Math.round((2 * bx) / cell); this.h = Math.round((2 * bz) / cell);
    this.ok = new Uint8Array(this.w * this.h); this.dist = new Int32Array(this.w * this.h).fill(-1); this.t = 0;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const x = this.x0 + (i + 0.5) * cell, z = this.z0 + (j + 0.5) * cell;
      this.ok[j * this.w + i] = !phys.hit(x, 0.09, z, 0.28, 1.55) && phys.support(x, 0.09, z, 0.1, 0.3) !== null ? 1 : 0;
    }
    this.q = new Int32Array(this.w * this.h);
  }
  idx(x, z) { const i = Math.floor((x - this.x0) / this.c), j = Math.floor((z - this.z0) / this.c); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  center(k) { return [this.x0 + ((k % this.w) + 0.5) * this.c, this.z0 + (Math.floor(k / this.w) + 0.5) * this.c]; }
  // case praticable la plus proche (rayon de recherche en cases)
  near(x, z, r = 4) { const k = this.idx(x, z); if (k >= 0 && this.ok[k]) return k; let best = -1, bd = 1e9; const i0 = Math.floor((x - this.x0) / this.c), j0 = Math.floor((z - this.z0) / this.c); for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue; const q = j * this.w + i; if (this.ok[q] && di * di + dj * dj < bd) { bd = di * di + dj * dj; best = q; } } return best; }
  // parcours en largeur depuis la position du joueur
  flow(x, z) {
    const s = this.near(x, z); this.dist.fill(-1); if (s < 0) return;
    const q = this.q, W = this.w; let a = 0, b = 0; q[b++] = s; this.dist[s] = 0;
    while (a < b) {
      const k = q[a++], i = k % W, j = (k - i) / W, d = this.dist[k] + 1;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= this.h) continue; const n = nj * W + ni; if (this.ok[n] && this.dist[n] < 0) { this.dist[n] = d; q[b++] = n; } }
    }
  }
  // direction à suivre depuis (x, z) pour rejoindre le joueur (null si hors de la carte praticable)
  dir(x, z, toPlayer = true) {
    if (!toPlayer) return null;
    const k = this.near(x, z, 3); if (k < 0 || this.dist[k] < 0) return null;
    let best = k, bd = this.dist[k]; const W = this.w, i = k % W, j = (k - i) / W;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= this.h) continue; const n = nj * W + ni; const d = this.dist[n]; if (d >= 0 && d + Math.hypot(di, dj) * 0.3 < bd) { bd = d + Math.hypot(di, dj) * 0.3; best = n; } }
    if (best === k) return null;
    const [cx, cz] = this.center(best), dx = cx - x, dz = cz - z, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l];
  }
  // case libre à une distance de route entre d0 et d1 cases du joueur (apparition), ou -1
  spawnCell(d0, d1, test) { for (let n = 0; n < 60; n++) { const k = Math.floor(Math.random() * this.ok.length); const d = this.dist[k]; if (d >= d0 && d <= d1 && (!test || test(this.center(k)))) return k; } return -1; }
}
