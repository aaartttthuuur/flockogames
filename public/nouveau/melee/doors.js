// MÊLÉE — portes des maisons : panneaux sur gonds qui pivotent quand un corps, une main ou une arme les pousse, gardent leur élan
// (on peut claquer une porte au nez d'un adversaire) et freinent par frottement.
import * as THREE from 'three';

export class Doors {
  constructor(scene, rooms) {
    this.list = [];
    const mat = new THREE.MeshLambertMaterial({ color: 0x6b4a33 }), knob = new THREE.MeshLambertMaterial({ color: 0xb08d57 });
    for (const r of rooms) for (const d of r.doors) {
      const alongX = d.side === 'N' || d.side === 'S', w = alongX ? d.x1 - d.x0 : d.z1 - d.z0; if (w < 0.8 || w > 2) continue;
      const hx = alongX ? d.x0 + 0.03 : (d.x0 + d.x1) / 2, hz = alongX ? (d.z0 + d.z1) / 2 : d.z0 + 0.03, a0 = alongX ? 0 : Math.PI / 2;
      const g = new THREE.Group(), panel = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 2.12, 0.05), mat); panel.position.set((w - 0.06) / 2, 1.08, 0); g.add(panel);
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), knob); k.position.set(w - 0.18, 1.0, 0.04); g.add(k); g.position.set(hx, 0, hz); panel.castShadow = true;
      scene.add(g); this.list.push({ g, hx, hz, w: w - 0.06, a0, th: 0, om: 0 });
    }
  }
  // extrémité de la porte (monde)
  end(d) { const a = d.a0 + d.th; return [d.hx + Math.cos(a) * d.w, d.hz - Math.sin(a) * d.w]; }
  // pousse la porte hors d'un cercle (x, z, rayon r) ; vitesse du pousseur (vx, vz) pour l'élan
  push(d, x, z, r, vx = 0, vz = 0) {
    const [ex, ez] = this.end(d), ux = ex - d.hx, uz = ez - d.hz, L2 = ux * ux + uz * uz, t = Math.max(0.05, Math.min(1, ((x - d.hx) * ux + (z - d.hz) * uz) / L2));
    const px = d.hx + ux * t, pz = d.hz + uz * t, dx = x - px, dz = z - pz, dist = Math.hypot(dx, dz); if (dist >= r) return false;
    // sens de rotation : la porte s'écarte du corps qui la pousse (et garde un peu d'élan)
    const side = Math.sign(ux * (z - d.hz) - uz * (x - d.hx)) || 1, arm = Math.max(0.25, t * d.w);
    d.th = Math.max(-1.9, Math.min(1.9, d.th + side * (r - dist) / arm));
    const v = Math.hypot(vx, vz); if (v > 0.5) d.om = side * Math.min(6, v / arm) * 0.6;
    return true;
  }
  step(dt, circles) {
    for (const d of this.list) {
      for (const c of circles) { if (Math.abs(c.x - d.hx) > 2.5 || Math.abs(c.z - d.hz) > 2.5) continue; for (let i = 0; i < 3; i++) if (!this.push(d, c.x, c.z, c.r, c.vx, c.vz)) break; }
      d.th += d.om * dt; d.om *= Math.exp(-dt * 2.5); if (Math.abs(d.th) >= 1.9) d.om *= -0.3; d.th = Math.max(-1.9, Math.min(1.9, d.th));
      d.g.rotation.y = d.a0 + d.th;
    }
  }
}
