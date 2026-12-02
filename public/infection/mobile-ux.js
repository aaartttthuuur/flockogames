(() => {
  'use strict';
  if (!/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return;

  const style = document.createElement('style');
  style.textContent = `
    html.mobile-fps, html.mobile-fps body { width:100%;height:100%;height:100dvh;overflow:hidden;overscroll-behavior:none; }
    html.mobile-fps body { margin:0; }
    #flocko-mobile-tools { position:fixed;z-index:2147483000;top:max(10px,env(safe-area-inset-top));right:max(10px,env(safe-area-inset-right));display:flex;gap:8px;align-items:center;font:600 12px/1.2 system-ui,sans-serif;color:#fff; }
    #flocko-mobile-tools button,#flocko-mobile-tools summary { border:1px solid #ffffff50;border-radius:12px;background:#101827ef;color:#fff;padding:10px 12px;box-shadow:0 4px 18px #0008;backdrop-filter:blur(10px); }
    #flocko-mobile-tools details { position:relative; }
    #flocko-mobile-tools details[open] .mobile-sens-panel { display:grid; }
    #flocko-mobile-tools .mobile-sens-panel { display:none;position:absolute;right:0;top:calc(100% + 8px);width:min(230px,75vw);gap:10px;padding:13px;border:1px solid #ffffff35;border-radius:14px;background:#101827f5;box-shadow:0 8px 28px #0009; }
    #flocko-mobile-tools input { width:100%;accent-color:#72f7df; }
    #flocko-mobile-tools output { color:#72f7df;font-variant-numeric:tabular-nums; }
    @media (orientation:landscape) { #flocko-mobile-tools { top:max(6px,env(safe-area-inset-top));right:max(6px,env(safe-area-inset-right)); } }
  `;
  document.documentElement.classList.add('mobile-fps');
  document.head.append(style);

  const tools = document.createElement('div');
  tools.id = 'flocko-mobile-tools';
  tools.innerHTML = '<button type="button" id="flocko-fs" aria-label="Activer le plein écran">⛶ Plein écran</button><details><summary>Sensibilité</summary><div class="mobile-sens-panel"><label for="flocko-sens">Caméra <output id="flocko-sens-value">2,0×</output></label><input id="flocko-sens" type="range" min="1" max="4" step="0.1" value="2"><small>Glisse pour régler la vitesse de visée</small></div></details>';
  document.body.append(tools);

  const fsButton = document.getElementById('flocko-fs');
  const updateFs = () => {
    const active = !!document.fullscreenElement;
    fsButton.textContent = active ? 'Quitter plein écran' : '⛶ Plein écran';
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
