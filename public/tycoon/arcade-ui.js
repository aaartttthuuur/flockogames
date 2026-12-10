import * as THREE from 'three';
import * as D from './data.js';
import { buildArcade, ARENA_R } from './arcade.js';

/* Les jeux de la place : roue de la chance, memory Flocko, attrape-colis (arène 3D), succès et récompenses.
   Tout ce qui touche à l'état du jeu passe par `H` (fourni par main.js) : ce module ne garde aucune copie de S. */
export function createArcadeUi(H, scene) {
  const { $, sfx, tone, toast } = H;
  const arcade = buildArcade(scene);
  const fmtTime = (ms) => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const status = () => {
    const S = H.S(), now = Date.now();
    return {
      wheel: { ready: D.wheelReady(S), text: fmtTime(D.wheelIn(S)) },
      catch: { ready: D.catchReady(S), text: fmtTime(Math.max(0, S.mg.catchAt - now)) },
      memory: { ready: D.memReady(S), text: fmtTime(Math.max(0, S.mg.memAt - now)) },
    };
  };

  /** Donne une récompense (argent, capsules offertes, surcadence) et renvoie les Flockos tirés ; la révélation est montrée par l'appelant. */
  function giveReward(rw) {
    const S = H.S(), out = [];
    if (rw.cash) H.addCash(rw.cash);
    for (const id of rw.packs) { const pack = D.PACKS.find((p) => p.id === id), r = D.openPack(S, pack, { free: true }); r.placed = D.equip(S, r.v); out.push(r); }
    if (rw.boost) D.extendBoost(S, rw.boost);
    if (out.length) H.questEvent('open', out.length);
    H.mark(); H.refreshAll(); H.renderColl(); H.renderPacks(); H.buildPlayer(); H.sendPlot(true); return out;
  }
  const revealPacks = (out) => { if (out.length) H.showReveal('🎁', out, null); };

  let resThen = null;
  function showResult({ stars, title, text, reward }, then) {
    const n = Math.max(0, stars | 0);
    $('resStars').textContent = '⭐'.repeat(n) + '☆'.repeat(3 - n); $('resTitle').textContent = title; $('resText').textContent = text; $('resReward').textContent = reward ? '🎁 ' + D.rewardText(reward) : '';
    $('resModal').hidden = false; resThen = then || null; if (n >= 2) { sfx.fanfare(); H.confetti(n === 3 ? 70 : 30); } else sfx.buy();
  }
  $('resOk').addEventListener('click', () => { $('resModal').hidden = true; const f = resThen; resThen = null; if (f) f(); });

  function openGame(id) {
    if (H.blocked() || arcade.game.active) return;
    if (H.busy()) { toast('Termine d’abord ton défi ou ton parcours en cours.'); sfx.nope(); return; }
    const st = status()[id];
    if (!st.ready) { sfx.nope(); toast(`⏳ Ce jeu est de nouveau dispo dans ${st.text}`); return; }
    H.setDrawer(false);
    if (id === 'wheel') openWheel(); else if (id === 'memory') openMemory(); else startCatch();
  }

  /* ---- roue de la chance ---- */
  let wheelRot = 0, wheelBusy = false, wheelDrawn = false, wheelTxt = '';
  function drawWheel() {
    if (wheelDrawn) return; wheelDrawn = true;
    const cv = $('wheelCv'), g = cv.getContext('2d'), n = D.WHEEL.length, cx = 280, r = 270;
    D.WHEEL.forEach((w, i) => {
      const a0 = -Math.PI / 2 + (i / n) * Math.PI * 2, a1 = a0 + (Math.PI * 2) / n;
      g.fillStyle = w.color; g.beginPath(); g.moveTo(cx, cx); g.arc(cx, cx, r, a0, a1); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 5; g.stroke();
      g.save(); g.translate(cx, cx); g.rotate((a0 + a1) / 2); g.textAlign = 'right'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 5;
      g.font = '800 28px Outfit, system-ui, sans-serif'; g.fillText(w.name, r - 88, 9, 128); g.font = '44px system-ui, sans-serif'; g.fillText(w.ico, r - 30, 16); g.restore();
    });
    g.fillStyle = '#2b1a10'; g.beginPath(); g.arc(cx, cx, 34, 0, 7); g.fill(); g.strokeStyle = '#ffd54a'; g.lineWidth = 8; g.stroke();
  }
  function wheelUi() {
    const S = H.S(), ready = D.wheelReady(S); $('wheelSpin').disabled = wheelBusy || !ready;
    if (!wheelBusy) $('wheelMsg').textContent = wheelTxt || (ready ? 'La roue est prête : tente ta chance !' : `Prochaine rotation dans ${fmtTime(D.wheelIn(S))}.`);
    $('wheelSpin').textContent = ready ? 'Tourner !' : '⏳ ' + fmtTime(D.wheelIn(S));
  }
  function openWheel() { wheelTxt = ''; drawWheel(); $('wheelModal').hidden = false; wheelUi(); }
  $('wheelClose').addEventListener('click', () => { $('wheelModal').hidden = true; });
  $('wheelSpin').addEventListener('click', () => {
    H.ac(); const S = H.S(); if (wheelBusy || !D.wheelReady(S)) { sfx.nope(); return; }
    const res = D.spinWheel(S), n = D.WHEEL.length, fast = reduced();
    S.mg.wheelAt = Date.now() + D.WHEEL_EVERY; S.stats.wheel++; S.stats.games++;
    const off = (Math.random() - 0.5) * (360 / n) * 0.7, center = (res.idx + 0.5) * (360 / n);
    wheelRot = Math.floor(wheelRot / 360) * 360 + 360 * 5 + (((360 - center + off) % 360) + 360) % 360;
    wheelBusy = true; wheelTxt = ''; $('wheelSpin').disabled = true; $('wheelMsg').textContent = '…'; $('wheelCv').style.transform = `rotate(${wheelRot}deg)`;
    const out = giveReward(res.reward); H.save();               // récompense créditée tout de suite : fermer la page ne fait rien perdre
    for (let i = 0; i < 18; i++) tone({ f: 500 + (i % 3) * 120, t: 0.04, type: 'square', v: 0.04, delay: i * 0.22 * (1 + i / 18) });
    setTimeout(() => {
      wheelBusy = false; const txt = `${res.seg.ico} ${res.seg.name} : ${D.rewardText(res.reward)}`; wheelTxt = txt; wheelUi();
      if (res.seg.id === 'jackpot' || res.seg.id === 'boost3' || res.seg.id === 'or') { sfx.fanfare(); H.confetti(res.seg.id === 'jackpot' ? 100 : 40); } else sfx.cash();
      toast('🎡 ' + txt);
      if (out.length) { $('wheelModal').hidden = true; revealPacks(out); }
    }, fast ? 300 : 4600);
  });

  /* ---- memory Flocko ---- */
  const mem = { active: false, cards: [], open: [], lock: false, found: 0, t0: 0, timer: 0 };
  function memReset() { clearInterval(mem.timer); mem.active = false; mem.open = []; mem.lock = false; mem.found = 0; $('memGrid').innerHTML = ''; $('memBar').style.transform = 'scaleX(1)'; }
  function openMemory() {
    memReset(); $('memModal').hidden = false; $('memStart').hidden = false; $('memStart').textContent = 'Commencer';
    $('memInfo').textContent = `Retrouve les ${D.MEM_PAIRS} paires en ${D.MEM_TIME} secondes : plus tu es rapide, meilleure est la récompense.`;
    const g = $('memGrid'); for (let i = 0; i < D.MEM_PAIRS * 2; i++) { const b = document.createElement('button'); b.type = 'button'; b.textContent = '?'; b.disabled = true; g.appendChild(b); }
  }
  $('memClose').addEventListener('click', () => { memReset(); $('memModal').hidden = true; });
  $('memStart').addEventListener('click', () => {
    H.ac(); if (!D.memReady(H.S())) { sfx.nope(); return; }
    memReset(); $('memStart').hidden = true;
    const pool = D.VARIANTS.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, D.MEM_PAIRS);
    mem.cards = [...pool, ...pool].sort(() => Math.random() - 0.5); mem.active = true; mem.t0 = performance.now();
    const g = $('memGrid'); g.innerHTML = '';
    mem.cards.forEach((v, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = '?'; b.setAttribute('aria-label', 'Carte ' + (i + 1)); b.addEventListener('click', () => memFlip(i, b)); g.appendChild(b); });
    mem.timer = setInterval(memTick, 120); memTick(); sfx.pop();
  });
  const memLeft = () => Math.max(0, D.MEM_TIME - (performance.now() - mem.t0) / 1000);
  function memTick() {
    const left = memLeft(); $('memBar').style.transform = `scaleX(${left / D.MEM_TIME})`;
    $('memInfo').textContent = `${mem.found}/${D.MEM_PAIRS} paires · ${Math.ceil(left)} s`;
    if (left <= 0) memEnd(false);
  }
  function memFace(b, v, cls) {
    const shot = H.shots()[v]; b.className = cls; b.textContent = '';
    if (shot) { const im = document.createElement('img'); im.src = shot; im.alt = D.VARIANTS[v].name; b.appendChild(im); } else b.textContent = D.VARIANTS[v].icon;
  }
  function memFlip(i, b) {
    if (!mem.active || mem.lock || mem.open.some((o) => o.i === i) || b.classList.contains('ok')) return;
    memFace(b, mem.cards[i], 'up'); sfx.pop(); mem.open.push({ i, b });
    if (mem.open.length < 2) return;
    const [x, y] = mem.open; mem.open = [];
    if (mem.cards[x.i] === mem.cards[y.i]) { mem.found++; x.b.className = y.b.className = 'ok'; sfx.coin(); if (mem.found >= D.MEM_PAIRS) memEnd(true); return; }
    mem.lock = true; setTimeout(() => { for (const o of [x, y]) { o.b.className = ''; o.b.textContent = '?'; } mem.lock = false; sfx.nope(); }, 650);
  }
  function memEnd(win) {
    if (!mem.active) return; const S = H.S(), left = win ? Math.ceil(memLeft()) : 0, found = mem.found; memReset();
    $('memModal').hidden = true;
    S.mg.memAt = Date.now() + D.MEM_EVERY; S.stats.games++; if (win) S.mg.bestMem = Math.max(S.mg.bestMem, left);
    const r = D.memReward(S, left, found), out = giveReward(r.reward); H.save();
    showResult({ stars: r.stars, title: win ? 'Bien joué !' : 'Temps écoulé !', text: win ? `Toutes les paires en ${D.MEM_TIME - left} s.` : `${found}/${D.MEM_PAIRS} paires trouvées.`, reward: r.reward }, () => revealPacks(out));
  }

  /* ---- attrape-colis : arène 3D sur la place ---- */
  const catchUi = { score: -1, time: -1 }; let camBefore = null;
  function startCatch() {
    if (arcade.game.active) return;
    const player = H.player, cam = H.cam, k = arcade.kiosks.find((x) => x.id === 'catch'), c = arcade.arenaCenter();
    [player.x, player.z] = [c.x, c.z]; cam.tx = player.x; cam.tz = player.z;
    camBefore = { pitch: cam.pitch, dist: cam.dist }; cam.pitch = 1.0; cam.dist = 16; cam.yaw = Math.atan2(-k.x, -k.z);
    arcade.startCatch(D.CATCH_TIME); $('mgHud').hidden = false; catchUi.score = catchUi.time = -1;
    toast('🎯 Attrape les colis ! Évite les rouges · dorés = +5');
  }
  function catchHud() {
    const g = arcade.game, t = Math.max(0, Math.ceil(g.time)); if (g.score === catchUi.score && t === catchUi.time) return; catchUi.score = g.score; catchUi.time = t;
    $('catchInfo').textContent = `🎯 ${g.score} pt${g.score > 1 ? 's' : ''} · ⏱ ${t} s`;
  }
  function endCatch(quit) {
    const S = H.S(), cam = H.cam, score = arcade.game.score; arcade.stopCatch(); $('mgHud').hidden = true;
    if (camBefore) { cam.pitch = camBefore.pitch; cam.dist = camBefore.dist; camBefore = null; }
    if (quit) return;
    S.mg.catchAt = Date.now() + D.CATCH_EVERY; S.stats.games++; S.mg.bestCatch = Math.max(S.mg.bestCatch, score);
    const r = D.catchReward(S, score), out = giveReward(r.reward); H.save();
    showResult({ stars: r.stars, title: r.stars ? 'Beau filet !' : 'Pas mal…', text: `${score} point${score > 1 ? 's' : ''} · record ${S.mg.bestCatch}.`, reward: r.reward }, () => revealPacks(out));
  }
  $('catchQuit').addEventListener('click', () => endCatch(true));
  function stepCatch(dt) {
    const g = arcade.game; if (!g.active) return;
    const player = H.player;
    if (H.busy()) { endCatch(true); return; }
    const c = arcade.arenaCenter(), dx = player.x - c.x, dz = player.z - c.z, d = Math.hypot(dx, dz), m = ARENA_R - 0.5;
    if (d > m) { player.x = c.x + (dx / d) * m; player.z = c.z + (dz / d) * m; }
    for (const e of arcade.updateCatch(dt, player.x, player.z)) {
      H.popAt(new THREE.Vector3(e.x, 1.8, e.z), e.pts > 0 ? '+' + e.pts + (e.kind === 'gold' ? ' ✨' : '') : '💥 ' + e.pts, e.kind === 'gold' ? 'big' : e.pts > 0 ? 'coin' : 'bad');
      if (e.kind === 'gold') sfx.fanfare(); else if (e.pts > 0) sfx.coin(); else sfx.nope();
    }
    catchHud(); if (g.time <= 0) endCatch(false);
  }

  /* ---- onglets Jeux de la place et Succès ---- */
  function renderGames() {
    const ul = $('gameList'); if (!ul) return; ul.innerHTML = '';
    const mk = (id, ico, name, onClick) => {
      const li = document.createElement('li'); li.className = 'gm'; const b = document.createElement('button'); b.type = 'button'; b.dataset.id = id;
      b.innerHTML = '<span class="ico"></span><span class="nm"></span><span class="pr"></span><span class="ds"></span>'; b.querySelector('.ico').textContent = ico; b.querySelector('.nm').textContent = name; b.addEventListener('click', onClick); li.appendChild(b); ul.appendChild(li);
    };
    mk('wheel', '🎡', 'Roue de la chance', () => openGame('wheel'));
    mk('catch', '🎯', 'Attrape-colis', () => openGame('catch'));
    mk('memory', '🃏', 'Memory Flocko', () => openGame('memory'));
    refreshGames();
  }
  function refreshGames() {
    const q = (id) => document.querySelector(`#gameList button[data-id="${id}"]`); if (!q('wheel')) return; const st = status(), S = H.S();
    const set = (id, pr, ds) => { const b = q(id), p = b.querySelector('.pr'), d = b.querySelector('.ds'); if (p.textContent !== pr) p.textContent = pr; if (d.textContent !== ds) d.textContent = ds; };
    set('wheel', st.wheel.ready ? 'TOURNER' : st.wheel.text, 'Gagne de l’argent, des capsules ou la surcadence. Une rotation toutes les 5 min.');
    set('catch', st.catch.ready ? 'JOUER' : st.catch.text, `30 s d’arène 3D sur la place : attrape les colis, esquive les rouges. Record : ${S.mg.bestCatch} pts.`);
    set('memory', st.memory.ready ? 'JOUER' : st.memory.text, `Retrouve ${D.MEM_PAIRS} paires en ${D.MEM_TIME} s. Meilleur temps restant : ${S.mg.bestMem} s.`);
  }
  function renderAch() {
    const ul = $('achList'); if (!ul) return; ul.innerHTML = ''; const S = H.S();
    const claimed = D.ACHIEVEMENTS.filter((a) => D.achClaimed(S, a)).length;
    $('achInfo').textContent = `Succès ${claimed}/${D.ACHIEVEMENTS.length}`;
    const order = [...D.ACHIEVEMENTS].sort((a, b) => (D.achClaimed(S, a) - D.achClaimed(S, b)) || (D.achDone(S, b) - D.achDone(S, a)) || (D.achProgress(S, b) / b.goal - D.achProgress(S, a) / a.goal));
    for (const a of order) {
      const done = D.achDone(S, a), got = D.achClaimed(S, a), li = document.createElement('li'), b = document.createElement('button'); li.className = 'ac' + (got ? ' got' : done ? ' done' : ''); b.type = 'button'; b.disabled = !done || got;
      b.innerHTML = '<span class="ico"></span><span class="nm"></span><span class="pr"></span><span class="ds"></span><div class="bar"><i></i></div>';
      b.querySelector('.ico').textContent = a.ico; b.querySelector('.nm').textContent = a.name; b.querySelector('.pr').textContent = got ? '✓' : done ? 'RÉCUPÉRER' : `${D.fmt(D.achProgress(S, a))}/${D.fmt(a.goal)}`;
      b.querySelector('.ds').textContent = a.desc + ' · ' + D.rewardText(D.makeReward(S, a.rw)); b.querySelector('i').style.width = (D.achProgress(S, a) / a.goal) * 100 + '%';
      b.addEventListener('click', () => { if (H.activeTrade()) { toast('Termine ou annule ton échange avant de récupérer une récompense.'); return; } const rw = D.claimAch(S, a.id); if (!rw) return; const out = giveReward(rw); H.save(); sfx.fanfare(); toast(`🏅 ${a.name} : ${D.rewardText(rw)}`); renderAch(); revealPacks(out); });
      li.appendChild(b); ul.appendChild(li);
    }
  }
  /** pastilles sur les boutons + notification quand un succès se débloque */
  const achSeen = new Set(); let armed = false;
  function updateDots() {
    const S = H.S(), cl = D.achClaimable(S);
    for (const a of cl) if (!achSeen.has(a.id)) { achSeen.add(a.id); if (armed) toast(`🏅 Succès débloqué : ${a.name}`); }
    armed = true;
    const st = status();
    $('achDot').hidden = !cl.length; $('gamesDot').hidden = !(st.wheel.ready || st.catch.ready || st.memory.ready);
    $('moreDot').hidden = $('achDot').hidden && $('gamesDot').hidden;
  }
  /** Quand on change de compte ou qu'on renaît : les succès déjà prêts ne doivent pas re-notifier. */
  const resetSeen = () => { achSeen.clear(); armed = false; };

  /** Surcadence restante (badge sous l'argent). */
  const bc = { txt: null };
  function updateBoost() {
    const S = H.S(), left = D.boostLeft(S), on = left > 0, txt = on ? `⚡ Surcadence ×2 · ${fmtTime(left)}` : '';
    if (bc.txt !== txt) { bc.txt = txt; const b = $('boostTxt'); b.textContent = txt; b.hidden = !on; }
  }

  let nearKiosk = null;
  return {
    arcade, renderGames, refreshGames, renderAch, updateDots, updateBoost, resetSeen, giveReward, status,
    get catching() { return arcade.game.active; },
    get nearKiosk() { return nearKiosk; },
    /** Appelé à chaque image après le déplacement du joueur. */
    update(dt, t, px, pz) {
      stepCatch(dt);
      arcade.update(dt, t, px, pz, status());
      nearKiosk = null;
      for (const k of arcade.kiosks) {
        const inside = k.dist < 2.3;
        if (inside && !k.inside && !arcade.game.active && !H.blocked() && !H.busy()) { const st = status()[k.id]; if (st.ready) openGame(k.id); else toast(`⏳ ${k.name} : de retour dans ${st.text}`); }
        k.inside = inside; if (k.dist < 5 && !nearKiosk) nearKiosk = k;
      }
    },
  };
}
