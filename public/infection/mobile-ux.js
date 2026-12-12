(() => {
  'use strict';
  if (!/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return;

  const style = document.createElement('style');
  style.textContent = `
    html.mobile-fps, html.mobile-fps body { width:100%;height:100%;height:100dvh;overflow:hidden;overscroll-behavior:none; }
    html.mobile-fps body { margin:0; }
    #flocko-mobile-tools { position:fixed;z-index:2147483000;top:max(10px,env(safe-area-inset-top));right:max(10px,env(safe-area-inset-right));display:flex;gap:6px;align-items:center;font:550 12px/1.2 var(--fg-font,system-ui,sans-serif);color:#f4f4f6; }
    #flocko-mobile-tools button,#flocko-mobile-tools summary { height:34px;display:flex;align-items:center;border:1px solid rgba(255,255,255,.16);border-radius:10px;background:rgba(11,11,15,.78);color:#f4f4f6;padding:0 12px;font:inherit;list-style:none;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px); }
    #flocko-mobile-tools summary::-webkit-details-marker { display:none; }
    #flocko-mobile-tools details { position:relative; }
    #flocko-mobile-tools details[open] .mobile-sens-panel { display:grid; }
    #flocko-mobile-tools .mobile-sens-panel { display:none;position:absolute;right:0;top:calc(100% + 8px);width:min(230px,75vw);gap:10px;padding:14px;border:1px solid rgba(255,255,255,.13);border-radius:12px;background:#1a1a21;box-shadow:0 24px 60px -20px rgba(0,0,0,.85); }
    #flocko-mobile-tools label { display:flex;justify-content:space-between;color:#a5a5b0; }
    #flocko-mobile-tools small { color:#6e6e7a;font-weight:400; }
    #flocko-mobile-tools input { width:100%;accent-color:#8b7cff; }
    #flocko-mobile-tools output { color:#f4f4f6;font-variant-numeric:tabular-nums; }
    /* menu : l'en-tête FlockoGames reste cliquable (outils sous l'en-tête en portrait, à côté du lien retour en paysage) */
    body:has(#screen-menu:not(.hidden)) #flocko-mobile-tools { top:calc(64px + env(safe-area-inset-top,0px)); }
    @media (orientation:landscape) {
      #flocko-mobile-tools { top:max(6px,env(safe-area-inset-top));right:max(6px,env(safe-area-inset-right)); }
      body:has(#screen-menu:not(.hidden)) #flocko-mobile-tools { top:calc(15px + env(safe-area-inset-top,0px)); right:152px; }
      body:has(#screen-menu:not(.hidden)) .fg-status { display:none; }
    }
  `;
  document.documentElement.classList.add('mobile-fps');
  document.head.append(style);

  const tools = document.createElement('div');
  tools.id = 'flocko-mobile-tools';
  tools.innerHTML = '<button type="button" id="flocko-fs" aria-label="Activer le plein écran">Plein écran</button><details><summary>Sensibilité</summary><div class="mobile-sens-panel"><label for="flocko-sens">Caméra <output id="flocko-sens-value">2,0×</output></label><input id="flocko-sens" type="range" min="1" max="4" step="0.1" value="2"><small>Glisse pour régler la vitesse de visée</small></div></details>';
  document.body.append(tools);

  const fsButton = document.getElementById('flocko-fs');
  const updateFs = () => {
    const active = !!document.fullscreenElement;
    fsButton.textContent = active ? 'Quitter plein écran' : 'Plein écran';
    fsButton.setAttribute('aria-label', active ? 'Quitter le plein écran' : 'Activer le plein écran');
  };
  fsButton.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        else throw new Error('Fullscreen API indisponible');
      } else await document.exitFullscreen?.();
    } catch {
      fsButton.textContent = 'Plein écran non pris en charge';
    }
    updateFs();
  });
  document.addEventListener('fullscreenchange', updateFs);

  const slider = document.getElementById('flocko-sens');
  const output = document.getElementById('flocko-sens-value');
  let sensitivity = 2;
  slider.addEventListener('input', () => {
    sensitivity = Number(slider.value);
    output.value = sensitivity.toFixed(1).replace('.', ',') + '×';
    output.textContent = output.value;
  });

  // La moitié droite de l'écran est réservée à la visée : on amplifie le delta
  // réel du doigt (movementX/Y sont souvent toujours à zéro sur mobile).
  const previous = new Map();
  let replaying = false;
  window.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') previous.set(event.pointerId, {x:event.clientX,y:event.clientY});
  }, true);
  window.addEventListener('pointerup', (event) => previous.delete(event.pointerId), true);
  window.addEventListener('pointercancel', (event) => previous.delete(event.pointerId), true);
  window.addEventListener('pointermove', (event) => {
    if (replaying || event.pointerType !== 'touch' || sensitivity === 1) return;
    const last = previous.get(event.pointerId);
    previous.set(event.pointerId, {x:event.clientX,y:event.clientY});
    if (!last || last.x < window.innerWidth * 0.48) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    if (!dx && !dy) return;
    const target = event.target;
    event.stopImmediatePropagation();
    event.preventDefault();
    try {
      const amplified = new PointerEvent('pointermove', {
        bubbles:true,cancelable:true,composed:true,pointerId:event.pointerId,
        pointerType:'touch',isPrimary:event.isPrimary,clientX:event.clientX,
        clientY:event.clientY,screenX:event.screenX,screenY:event.screenY,
        movementX:dx*sensitivity,movementY:dy*sensitivity,
        buttons:event.buttons,pressure:event.pressure
      });
      replaying = true;
      target.dispatchEvent(amplified);
    } finally { replaying = false; }
  }, {capture:true,passive:false});

  document.addEventListener('touchmove', (event) => {
    if (event.target.closest('#flocko-mobile-tools')) return;
    if (event.touches?.length > 1) event.preventDefault();
  }, {passive:false});
})();
