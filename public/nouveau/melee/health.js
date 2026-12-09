// MÊLÉE — santé par zones. Un seul compteur de PV ne distingue pas une entaille au bras d'un coup mortel : ici chaque zone du
// corps a son état (0 = intacte, 100 = détruite / hors d'usage), chaque plaie saigne à son propre débit et coagule avec le temps,
// et le sang perdu est compté à part. Conséquences :
//  - blessures NON CRITIQUES : bras ou jambe entaillés, contusions, membre tranché (grave mais pas mortel sur le coup) → le membre
//    perd sa fonction (l'arme tombe, il boite, il tient moins bien debout) et la plaie saigne ;
//  - blessures CRITIQUES : tête sonnée (KO), torse profondément touché, hémorragie importante ;
//  - ÉLIMINATION : décapitation ou gorge tranchée, crâne ou torse détruits, sang épuisé.
// L'état est un objet simple, sérialisable (toJSON / fromJSON) pour la synchronisation en ligne.

export const ZONES = ['head', 'neck', 'torso', 'armL', 'armR', 'legL', 'legR'];
export const ZONE_NAME = { head: 'tête', neck: 'cou', torso: 'torse', armL: 'bras gauche', armR: 'bras droit', legL: 'jambe gauche', legR: 'jambe droite' };
// τ : temps de coagulation (s) par type de plaie ; une plaie de membre tranché coagule lentement, la gorge jamais
const CLOT = { cut: 14, stab: 18, sever: 26, blunt: 6 };
export const SEV = { none: 0, minor: 1, serious: 2, critical: 3, fatal: 4 };

export class Health {
  constructor(o = {}) {
    this.blood = 100;                                                   // volume de sang (%)
    this.z = Object.fromEntries(ZONES.map((k) => [k, 0]));               // dégâts par zone (0..100)
    this.sev = new Set();                                               // zones tranchées
    this.wounds = [];                                                   // plaies ouvertes : { zone, rate (%/s), tau }
    this.ko = 0; this.dead = false; this.cause = null; this.regen = !!o.regen; this.calm = 0;
  }
  // vitalité affichée : la plus basse entre le sang, la tête et le torse
  get hp() { return this.dead ? 0 : Math.max(0, Math.min(this.blood, 100 - this.z.head, 100 - this.z.torso)); }
  get bleed() { let r = 0; for (const w of this.wounds) r += w.rate; return r; }
  // capacité d'une zone (0..1) : 0 si tranchée
  fn(zone) { return this.sev.has(zone) ? 0 : Math.max(0, 1 - this.z[zone] / 100); }
  canHold(side) { return this.fn(side ? 'armR' : 'armL') > 0.35; }
  legs() { return Math.min(this.fn('legL'), this.fn('legR')); }
  // une blessure : { zone, dmg (dégâts à la zone), bleed (%/s), kind: 'cut'|'stab'|'blunt'|'sever'|'impact', depth (0..1) }
  // renvoie { sev: 'minor'|'serious'|'critical'|'fatal', zone, cause? } : ce que la blessure a réellement fait
  wound(w) {
    if (this.dead) return { sev: 'none', zone: w.zone };
    const zone = ZONES.includes(w.zone) ? w.zone : 'torso', kind = w.kind || 'blunt', before = this.fn(zone);
    this.z[zone] = Math.min(100, this.z[zone] + Math.max(0, w.dmg || 0)); this.calm = 0;
    if (w.bleed > 0) this.wounds.push({ zone, rate: w.bleed, tau: zone === 'neck' ? 1e9 : CLOT[kind] || 12 });
    if (kind === 'sever') this.sev.add(zone);
    // conséquences
    let sev = 'minor', cause = null;
    if (zone === 'neck' && (kind === 'sever' || (w.depth || 0) > 0.45 || this.z.neck >= 70)) { sev = 'fatal'; cause = kind === 'sever' ? 'décapité' : 'gorge tranchée'; }
    else if (this.z.head >= 100) { sev = 'fatal'; cause = 'crâne fracassé'; }
    else if (this.z.torso >= 100) { sev = 'fatal'; cause = 'blessure mortelle au torse'; }
    else if (zone === 'head' && (w.dmg >= 28 || this.z.head >= 60)) { sev = 'critical'; this.ko = Math.max(this.ko, 1.5 + w.dmg * 0.05); }
    else if (zone === 'torso' && (this.z.torso >= 60 || (w.depth || 0) > 0.5)) sev = 'critical';
    else if (kind === 'sever' || (before > 0.35 && this.fn(zone) <= 0.35)) sev = 'serious';      // membre perdu ou hors d'usage
    else if (this.bleed > 2.5) sev = 'serious';
    if (sev === 'fatal') this.die(cause);
    return { sev, zone, cause, lost: before > 0.35 && this.fn(zone) <= 0.35 };
  }
  die(cause) { if (this.dead) return; this.dead = true; this.cause = cause || this.cause || 'blessures'; }
  // un pas : saignement (chaque plaie coagule à son rythme), KO qui passe, récupération (joueur seulement)
  step(dt) {
    if (this.dead) return null;
    let loss = 0;
    for (const w of this.wounds) { loss += w.rate * dt; w.rate *= Math.exp(-dt / w.tau); }
    this.wounds = this.wounds.filter((w) => w.rate > 0.02);
    this.blood -= loss; this.ko = Math.max(0, this.ko - dt); this.calm += dt;
    if (this.regen && this.calm > 6) {                                  // joueur : il récupère s'il ne prend plus de coups
      if (!this.wounds.length) this.blood = Math.min(100, this.blood + dt * 4);
      for (const k of ZONES) if (!this.sev.has(k)) this.z[k] = Math.max(0, this.z[k] - dt * 3);
    }
    if (this.blood <= 0) { this.blood = 0; this.die('hémorragie'); return 'fatal'; }
    return null;
  }
  // pansement de réapparition
  reset() { Object.assign(this, new Health({ regen: this.regen })); }
  toJSON() { return { b: Math.round(this.blood * 10) / 10, z: ZONES.map((k) => Math.round(this.z[k])), s: [...this.sev], w: this.wounds.map((w) => [w.zone, Math.round(w.rate * 100) / 100, w.tau]), ko: Math.round(this.ko * 10) / 10, d: this.dead ? 1 : 0, c: this.cause }; }
  static fromJSON(j, o) { const h = new Health(o); h.blood = j.b; ZONES.forEach((k, i) => { h.z[k] = j.z[i] || 0; }); h.sev = new Set(j.s || []); h.wounds = (j.w || []).map(([zone, rate, tau]) => ({ zone, rate, tau })); h.ko = j.ko || 0; h.dead = !!j.d; h.cause = j.c || null; return h; }
}
