'use strict';

// Une partie de Flocko Ops (Conquête ou Baston).
// Le client calcule son propre déplacement et l'envoie ; le serveur décide de tout le reste :
// dégâts (avec vérification de portée et de ligne de vue), points de zone, KO, éjections, réapparitions, fin de partie.

const MAX_NAME = 16;

function cleanName(v) {
  const s = String(typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();
  return s || 'Joueur';
}
const num = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const vec = (a, lim = 300) => (Array.isArray(a) && a.length === 3 && a.every((x) => num(x, -lim, lim) !== null) ? a : null);

class OpsRoom {
  // deps : { rules, world, spawns, zones, now, send(target, event, data) } ; target = id de socket ou '*'
  constructor(code, mode, isPublic, deps) {
    this.code = code;
    this.mode = mode;
    this.isPublic = isPublic;
    this.R = deps.rules;
    this.cfg = this.R.MODES[mode];
    this.world = deps.world;
    this.spawns = deps.spawns;
    this.zones = deps.zones || [];
    this.now = deps.now || Date.now;
    this.send = deps.send;
    this.rand = deps.rand || Math.random;
    this.players = new Map(); // id de socket -> joueur
    this.nextId = 1;
    this.emptySince = this.now();
    this.newMatch();
  }

  get size() { return this.players.size; }
  get full() { return this.players.size >= this.cfg.maxPlayers; }

  newMatch() {
    this.phase = 'playing';
    this.endsAt = this.now() + this.cfg.duration * 1000;
    this.teamScore = [0, 0];
    this.zoneAcc = [0, 0];
    this.zi = 0;
    this.zoneEnds = this.now() + (this.cfg.zoneMove || 0) * 1000;
    this.zoneState = 'neutral';
    this.results = null;
    for (const p of this.players.values()) {
      Object.assign(p, { score: 0, kills: 0, deaths: 0, kos: 0, ejections: 0, dizzy: 0, lastHitBy: null });
      this.respawn(p, 0);
    }
  }

  // ---------- Joueurs ----------
  join(sid, name, opts = {}) {
    if (this.full) return { ok: false, error: 'Salon plein' };
    let team = 0;
    if (this.cfg.teams) {
      const n = [0, 0];
      for (const p of this.players.values()) n[p.team]++;
      team = n[0] <= n[1] ? 0 : 1;
    }
    const p = {
      sid, id: this.nextId++, name: cleanName(name), team,
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0, f: 0, w: 'pistol',
      primary: this.R.PRIMARIES.includes(opts.weapon) ? opts.weapon : 'm4',
      hp: 100, alive: false, respawnAt: 0, lastDamage: 0, lastFire: {}, lastPunch: 0, koUntil: 0,
      score: 0, kills: 0, deaths: 0, kos: 0, ejections: 0, dizzy: 0, lastHitBy: null, lastHitAt: 0, tier: 0,
    };
    this.players.set(sid, p);
    this.emptySince = null;
    p.respawnAt = this.now(); // apparition au prochain tick, après le message d'accueil
    this.send('*', 'roster', this.roster());
    return { ok: true, player: p, welcome: this.welcome(p) };
  }

  leave(sid) {
    const p = this.players.get(sid);
    if (!p) return;
    this.players.delete(sid);
    if (!this.players.size) this.emptySince = this.now();
    this.send('*', 'roster', this.roster());
  }

  roster() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, team: p.team, tier: p.tier }));
  }

  welcome(p) {
    return {
      code: this.code, mode: this.mode, isPublic: this.isPublic, you: p.id, team: p.team, primary: p.primary,
      roster: this.roster(), hud: this.hud(),
    };
  }

  setLoadout(sid, weapon) {
    const p = this.players.get(sid);
    if (p && this.R.PRIMARIES.includes(weapon)) p.primary = weapon;
  }

  pickSpawn(p) {
    let list = this.spawns;
    if (this.cfg.teams) list = list.filter((s) => s.team === (p.team === 0 ? 'A' : 'B'));
    let best = list[0], bestD = -1;
    for (const s of list) {
      let d = Infinity;
      for (const o of this.players.values()) {
        if (o === p || !o.alive) continue;
        if (this.cfg.teams && o.team === p.team) continue;
        d = Math.min(d, Math.hypot(o.x - s.x, o.z - s.z));
      }
      d += this.rand() * 4; // évite de toujours réapparaître au même endroit
      if (d > bestD) { bestD = d; best = s; }
    }
    return best;
  }

  respawn(p, delay) {
    p.alive = false;
    p.respawnAt = this.now() + delay * 1000;
    if (delay === 0) this.doRespawn(p);
  }

  doRespawn(p) {
    const s = this.pickSpawn(p);
    Object.assign(p, { alive: true, hp: this.cfg.hp || 100, x: s.x, y: 0.05, z: s.z, yaw: s.yaw, koUntil: 0, dizzy: 0, w: this.cfg.teams ? p.primary : 'fists', lastHitBy: null });
    this.send(p.sid, 'spawn', { x: s.x, y: 0.05, z: s.z, yaw: s.yaw, hp: p.hp, primary: p.primary });
  }

  // ---------- Entrées ----------
  state(sid, st) {
    const p = this.players.get(sid);
    if (!p || !p.alive || !st) return;
    const x = num(st.x, -200, 200), y = num(st.y, -80, 80), z = num(st.z, -200, 200);
    if (x === null || y === null || z === null) return;
    p.x = x; p.y = y; p.z = z;
    p.yaw = num(st.yaw, -1e4, 1e4) ?? p.yaw;
    p.pitch = num(st.pitch, -2, 2) ?? p.pitch;
    p.f = (st.f | 0) & 0xff;
    if (this.cfg.teams && (st.w === 'pistol' || st.w === p.primary)) p.w = st.w;
  }

  fire(sid, data) {
    const p = this.players.get(sid);
    if (!p || !p.alive || this.phase !== 'playing' || !this.cfg.teams || !data) return;
    const w = this.R.WEAPONS[data.w];
    if (!w || (data.w !== 'pistol' && data.w !== p.primary)) return;
    const o = vec(data.o), d = vec(data.d, 2);
    if (!o || !d) return;
    const t = this.now(), last = p.lastFire[data.w] || 0;
    if (t - last < (60000 / w.rpm) * 0.7) return;
    p.lastFire[data.w] = t;
    if (Math.hypot(o[0] - p.x, o[1] - (p.y + 1.5), o[2] - p.z) > 4) return;
    const len = num(data.e, 0, 500) ?? 100;
    this.send('*', 'fx', { id: p.id, o, d, e: len, w: data.w });
    const hits = Array.isArray(data.hits) ? data.hits.slice(0, w.pellets || 1) : [];
    for (const h of hits) this.applyShot(p, w, data.w, o, h);
  }

  applyShot(p, w, wid, o, h) {
    if (!h) return;
    const target = [...this.players.values()].find((q) => q.id === h.id);
    const hp = vec(h.p);
    if (!target || !target.alive || target.team === p.team || !hp) return;
    // le point touché doit être sur la cible (marge pour la latence)
    if (Math.hypot(hp[0] - target.x, hp[2] - target.z) > 2.2 || hp[1] < target.y - 0.6 || hp[1] > target.y + 2.3) return;
    const dx = hp[0] - o[0], dy = hp[1] - o[1], dz = hp[2] - o[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist > w.range || dist < 0.01) return;
    const dir = [dx / dist, dy / dist, dz / dist];
    if (this.world && this.world.raycast(o, dir, dist) < dist - 0.35) return; // un mur entre les deux
    const part = h.part === 'head' ? 'head' : 'body';
    this.damage(target, this.R.damageAt(w, dist, part), p, wid, part === 'head');
  }

  damage(target, dmg, by, wid, head) {
    target.hp -= dmg;
    target.lastDamage = this.now();
    this.send(target.sid, 'hurt', { by: by.id, dmg, from: [by.x, by.z], hp: Math.max(0, target.hp) });
    const kill = target.hp <= 0;
    this.send(by.sid, 'hitmark', { head, kill });
    if (!kill) return;
    by.kills++;
    by.score += this.cfg.killPoints;
    this.teamScore[by.team] += this.cfg.killPoints;
    target.deaths++;
    this.respawn(target, this.cfg.respawn);
    this.send('*', 'feed', { k: by.name, kt: by.team, v: target.name, vt: target.team, w: wid, head });
    this.send(target.sid, 'dead', { by: by.name, respawn: this.cfg.respawn });
    this.checkWin();
  }

  punch(sid, data) {
    const p = this.players.get(sid);
    if (!p || !p.alive || this.phase !== 'playing' || this.cfg.teams || !data) return;
    const t = this.now();
    const P = this.R.PUNCH;
    if (t < p.koUntil || t - p.lastPunch < P.cooldown * 1000 * 0.8) return;
    p.lastPunch = t;
    this.send('*', 'swing', { id: p.id });
    const target = [...this.players.values()].find((q) => q.id === data.id);
    if (!target || target === p || !target.alive) return;
    const dx = target.x - p.x, dz = target.z - p.z, dist = Math.hypot(dx, dz);
    if (dist > P.range + 1.4 || Math.abs(target.y - p.y) > 2.2) return;
    const glove = this.R.gloveFor(p.score);
    const ux = dist > 0.01 ? dx / dist : Math.sin(-p.yaw), uz = dist > 0.01 ? dz / dist : -Math.cos(p.yaw);
    const alreadyKo = t < target.koUntil;
    target.dizzy += P.dizzy * glove.power;
    let mag = P.knock * glove.power * (1 + target.dizzy / 120), lift = P.lift, ko = 0;
    if (!alreadyKo && target.dizzy >= 100) {
      ko = this.cfg.koTime;
      target.koUntil = t + ko * 1000;
      target.dizzy = 0;
      mag *= 1.6; lift *= 1.5;
      p.kos++;
      this.addScore(p, this.cfg.koPoints);
      this.send('*', 'feed', { k: p.name, v: target.name, ko: true });
    }
    target.lastHitBy = p.id;
    target.lastHitAt = t;
    this.send(target.sid, 'knock', { v: [ux * mag, lift, uz * mag], stun: P.stun + (ko ? 0.6 : 0), ko, by: p.id });
    this.send('*', 'bonk', { a: p.id, t: target.id, ko: !!ko, m: mag });
  }

  addScore(p, pts) {
    p.score += pts;
    const tier = this.R.GLOVES.indexOf(this.R.gloveFor(p.score));
    if (tier !== p.tier) {
      p.tier = tier;
      this.send('*', 'roster', this.roster());
      this.send(p.sid, 'glove', { tier });
    }
  }

  fell(sid) {
    const p = this.players.get(sid);
    if (!p || !p.alive) return;
    const t = this.now();
    if (!this.cfg.teams && this.phase === 'playing' && p.lastHitBy && t - p.lastHitAt < this.cfg.ejectCredit * 1000) {
      const by = [...this.players.values()].find((q) => q.id === p.lastHitBy);
      if (by) {
        by.ejections++;
        this.addScore(by, this.cfg.ejectPoints);
        this.send('*', 'feed', { k: by.name, v: p.name, eject: true });
      }
    }
    p.deaths++;
    this.respawn(p, this.cfg.respawn);
    this.send(p.sid, 'dead', { fell: true, respawn: this.cfg.respawn });
  }

  // ---------- Boucle (appelée ~20 fois par seconde) ----------
  tick(dt) {
    const t = this.now();
    if (this.phase === 'ended') {
      if (t >= this.restartAt) {
        this.newMatch();
        this.send('*', 'start', this.hud());
      }
      return;
    }
    for (const p of this.players.values()) {
      if (!p.alive && t >= p.respawnAt) this.doRespawn(p);
      if (p.alive && this.cfg.teams && p.hp < 100 && t - p.lastDamage > this.cfg.regenDelay * 1000) {
        p.hp = Math.min(100, p.hp + this.cfg.regenRate * dt);
      }
      if (!this.cfg.teams) p.dizzy = Math.max(0, p.dizzy - this.R.PUNCH.dizzyDecay * dt);
    }
    if (this.cfg.teams) this.tickZone(dt, t);
    if (t >= this.endsAt) this.end();
  }

  tickZone(dt, t) {
    if (t >= this.zoneEnds) {
      let n = this.zi;
      if (this.zones.length > 1) while (n === this.zi) n = Math.floor(this.rand() * this.zones.length);
      this.zi = n;
      this.zoneEnds = t + this.cfg.zoneMove * 1000;
      this.zoneAcc = [0, 0];
      this.send('*', 'zone', { i: this.zi, ends: this.cfg.zoneMove });
    }
    const z = this.zones[this.zi];
    if (!z) return;
    const inside = [[], []];
    for (const p of this.players.values()) {
      if (p.alive && Math.hypot(p.x - z.x, p.z - z.z) <= this.cfg.zoneRadius && p.y < 4) inside[p.team].push(p);
    }
    const a = inside[0].length, b = inside[1].length;
    this.zoneState = a && b ? 'contested' : a ? 'A' : b ? 'B' : 'neutral';
    for (const team of [0, 1]) {
      if (!inside[team].length || inside[1 - team].length) { this.zoneAcc[team] = 0; continue; }
      this.zoneAcc[team] += dt;
      while (this.zoneAcc[team] >= 1) {
        this.zoneAcc[team] -= 1;
        this.teamScore[team] += this.cfg.zonePoints;
        for (const p of inside[team]) p.score += this.cfg.zonePoints;
      }
    }
    this.checkWin();
  }

  checkWin() {
    if (this.cfg.teams && this.phase === 'playing' && Math.max(...this.teamScore) >= this.cfg.scoreToWin) this.end();
  }

  end() {
    if (this.phase !== 'playing') return;
    this.phase = 'ended';
    this.restartAt = this.now() + this.R.END_PAUSE * 1000;
    const players = [...this.players.values()]
      .map((p) => ({ id: p.id, name: p.name, team: p.team, score: p.score, kills: p.kills, deaths: p.deaths, kos: p.kos, ejections: p.ejections }))
      .sort((a, b) => b.score - a.score || b.kills - a.kills);
    let winner;
    if (this.cfg.teams) winner = this.teamScore[0] === this.teamScore[1] ? -1 : this.teamScore[0] > this.teamScore[1] ? 0 : 1;
    else winner = players[0] ? players[0].id : null;
    this.results = { winner, teamScore: this.teamScore.slice(), players, next: this.R.END_PAUSE };
    this.send('*', 'end', this.results);
  }

  hud() {
    const t = this.now();
    return {
      phase: this.phase, left: Math.max(0, Math.round((this.endsAt - t) / 1000)), teamScore: this.teamScore,
      zone: this.cfg.teams ? { i: this.zi, left: Math.max(0, Math.round((this.zoneEnds - t) / 1000)), state: this.zoneState } : null,
      board: [...this.players.values()].map((p) => [p.id, p.score, p.kills, p.deaths, p.kos, p.ejections]),
    };
  }

  // Positions de tout le monde, compactées
  snapshot() {
    const now = this.now();
    const list = [];
    for (const p of this.players.values()) {
      const f = (p.f & ~0x0c) | (p.alive ? 0 : 4) | (now < p.koUntil ? 8 : 0);
      list.push([p.id, Math.round(p.x * 100), Math.round(p.y * 100), Math.round(p.z * 100), Math.round(p.yaw * 1000), Math.round(p.pitch * 1000), f, p.w]);
    }
    return list;
  }
}

module.exports = { OpsRoom, cleanName };
