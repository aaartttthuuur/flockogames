// Déplacement du joueur contre des boîtes alignées sur les axes (AABB), sans dépendance.
export const PLAYER = {
  radius: 0.35, height: 1.75, crouchHeight: 1.15, step: 0.55,
  gravity: 22, jump: 7.4, walk: 5.2, sprint: 7.6, crouch: 2.6, fly: 16,
};

const E = 1e-4;
const CELL = 4;

export class World {
  constructor(boxes) {
    this.b = boxes.filter((b) => b.solid).map((b) => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1]);
    this.grid = new Map();
    this.stamp = new Uint32Array(this.b.length);
    this.tick = 0;
    this.b.forEach((b, i) => {
      if (b[3] - b[0] > 100) return; // le sol géant est traité à part
      for (let gx = Math.floor(b[0] / CELL); gx <= Math.floor(b[3] / CELL); gx++) {
        for (let gz = Math.floor(b[2] / CELL); gz <= Math.floor(b[5] / CELL); gz++) {
          const k = gx * 1000 + gz;
          if (!this.grid.has(k)) this.grid.set(k, []);
          this.grid.get(k).push(i);
        }
      }
    });
    this.big = this.b.map((b, i) => (b[3] - b[0] > 100 ? i : -1)).filter((i) => i >= 0);
  }

  query(x0, z0, x1, z1) {
    const out = this.big.slice();
    this.tick++;
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) {
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const list = this.grid.get(gx * 1000 + gz);
        if (!list) continue;
        for (const i of list) if (this.stamp[i] !== this.tick) { this.stamp[i] = this.tick; out.push(i); }
      }
    }
    return out;
  }

  hit(x, y, z, r, h) {
    for (const i of this.query(x - r, z - r, x + r, z + r)) {
      const b = this.b[i];
      if (x - r < b[3] - E && x + r > b[0] + E && z - r < b[5] - E && z + r > b[2] + E && y < b[4] - E && y + h > b[1] + E) return b;
    }
    return null;
  }

  // Distance du premier obstacle sur le rayon o + d·t (d normalisé), ou Infinity.
  raycast(o, d, maxDist = 500) {
    let best = maxDist;
    const inv = [1 / d[0], 1 / d[1], 1 / d[2]];
    for (const b of this.b) {
      let t0 = 0, t1 = best;
      for (let a = 0; a < 3; a++) {
        let ta = (b[a] - o[a]) * inv[a], tb = (b[a + 3] - o[a]) * inv[a];
        if (ta > tb) { const t = ta; ta = tb; tb = t; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) break;
      }
      if (t0 <= t1 && t0 < best) best = t0;
    }
    return best < maxDist ? best : Infinity;
  }

  // Plus haut dessus de boîte sous les pieds, entre y - depth et y.
  support(x, y, z, r, depth) {
    let best = null;
    for (const i of this.query(x - r, z - r, x + r, z + r)) {
      const b = this.b[i];
      if (x - r < b[3] - E && x + r > b[0] + E && z - r < b[5] - E && z + r > b[2] + E && b[4] <= y + E && b[4] >= y - depth) {
        if (best === null || b[4] > best) best = b[4];
      }
    }
    return best;
  }
}

export class Player {
  constructor(world, x, y, z) {
    this.w = world;
    this.p = { x, y, z };
    this.v = { x: 0, y: 0, z: 0 };
    this.h = PLAYER.height;
    this.grounded = false;
    this.crouching = false;
    this.fly = false;
    this.stun = 0;      // secondes pendant lesquelles on contrôle mal (coup reçu)
    this.ko = 0;        // secondes de KO (aucun contrôle)
    this.onFall = null; // appelé quand on tombe dans le vide
    this.fallY = -20;
  }

  // Coup reçu : vitesse imposée, contrôle réduit pendant `stun` secondes
  impulse(vx, vy, vz, stun = 0.4, ko = 0) {
    this.v.x = vx; this.v.y = vy; this.v.z = vz;
    this.grounded = false;
    this.stun = Math.max(this.stun, stun);
    this.ko = Math.max(this.ko, ko);
  }

  teleport(x, y, z) {
    Object.assign(this.p, { x, y, z });
    Object.assign(this.v, { x: 0, y: 0, z: 0 });
    this.grounded = false;
  }

  // input : { fwd, right, yaw, pitch, jump, sprint, crouch, up, down }
  update(dt, input) {
    const sin = Math.sin(input.yaw), cos = Math.cos(input.yaw);
    let wx = -sin * input.fwd + cos * input.right, wz = -cos * input.fwd - sin * input.right;
    const len = Math.hypot(wx, wz);
    if (len > 1) { wx /= len; wz /= len; }

    if (this.fly) {
      const cp = Math.cos(input.pitch || 0), sp = Math.sin(input.pitch || 0);
      const s = PLAYER.fly * (input.sprint ? 2 : 1);
      this.p.x += (-sin * cp * input.fwd + cos * input.right) * s * dt;
      this.p.z += (-cos * cp * input.fwd - sin * input.right) * s * dt;
      this.p.y += (sp * input.fwd + (input.up ? 1 : 0) - (input.down ? 1 : 0)) * s * dt;
      return;
    }

    // Accroupi : on ne se relève que s'il y a la place
    if (input.crouch) { this.crouching = true; this.h = PLAYER.crouchHeight; }
    else if (this.crouching && !this.w.hit(this.p.x, this.p.y, this.p.z, PLAYER.radius, PLAYER.height)) {
      this.crouching = false; this.h = PLAYER.height;
    }

    this.stun = Math.max(0, this.stun - dt);
    this.ko = Math.max(0, this.ko - dt);
    if (this.ko > 0) { wx = 0; wz = 0; }
    const speed = this.crouching ? PLAYER.crouch : input.sprint && input.fwd > 0 ? PLAYER.sprint : PLAYER.walk;
    const k = 1 - Math.exp(-(this.stun > 0 || this.ko > 0 ? (this.grounded ? 3 : 0.3) : this.grounded ? 14 : 2.5) * dt);
    this.v.x += (wx * speed - this.v.x) * k;
    this.v.z += (wz * speed - this.v.z) * k;

    let jumped = false;
    if (input.jump && this.grounded && this.ko <= 0) { this.v.y = PLAYER.jump; this.grounded = false; jumped = true; }
    this.v.y -= PLAYER.gravity * dt;

    const dx = this.v.x * dt, dy = this.v.y * dt, dz = this.v.z * dt;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / 0.12));
    for (let i = 0; i < n; i++) {
      const wasGrounded = this.grounded;
      this.moveY(dy / n);
      this.moveH('x', dx / n);
      this.moveH('z', dz / n);
      if (wasGrounded && !jumped && this.v.y <= 0 && !this.grounded && this.stun <= 0) {
        const top = this.w.support(this.p.x, this.p.y, this.p.z, PLAYER.radius, PLAYER.step + 0.05);
        if (top !== null) { this.p.y = top; this.v.y = 0; this.grounded = true; }
      }
    }
    if (this.p.y < this.fallY) {
      if (this.onFall) this.onFall();
      else this.teleport(this.p.x, 5, this.p.z);
    }
  }

  moveY(dy) {
    this.p.y += dy;
    this.grounded = false;
    for (let it = 0; it < 6; it++) {
      const b = this.w.hit(this.p.x, this.p.y, this.p.z, PLAYER.radius, this.h);
      if (!b) break;
      if (dy <= 0) { this.p.y = b[4]; this.grounded = true; }
      else this.p.y = b[1] - this.h;
      this.v.y = 0;
    }
  }

  moveH(axis, d) {
    if (!d) return;
    this.p[axis] += d;
    const r = PLAYER.radius;
    for (let it = 0; it < 6; it++) {
      const b = this.w.hit(this.p.x, this.p.y, this.p.z, r, this.h);
      if (!b) break;
      const rise = b[4] - this.p.y;
      if (this.grounded && rise > 0 && rise <= PLAYER.step && !this.w.hit(this.p.x, b[4], this.p.z, r, this.h)) {
        this.p.y = b[4];
        continue;
      }
      if (axis === 'x') this.p.x = d > 0 ? b[0] - r : b[3] + r;
      else this.p.z = d > 0 ? b[2] - r : b[5] + r;
      this.v[axis] = 0;
    }
  }
}
