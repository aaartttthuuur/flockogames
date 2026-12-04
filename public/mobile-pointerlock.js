(() => {
  'use strict';

  // Infection Survival utilise une capture de pointeur pour ouvrir l'écran de jeu.
  // Les navigateurs mobiles ne proposent généralement pas Pointer Lock : on
  // émule son état uniquement sur appareil tactile afin que le clic d'entrée
  // déclenche le même événement que sur ordinateur.
  // Appareil sans écran tactile : rien à faire.
  const mq = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
  const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const touchDevice = phone || mq('(pointer: coarse)') || (navigator.maxTouchPoints || 0) > 0;
  if (!touchDevice) return;
  // PC à écran tactile : selon ce qui a servi au dernier appui, VRAI verrouillage de la souris (souris / pavé tactile)
  // ou verrouillage simulé (doigt). Sans ça, sur un PC tactile, la souris restait libre et la caméra buguait.
  const nativeRequest = Element.prototype.requestPointerLock;
  const nativeExit = document.exitPointerLock;
  const nativeGet = (Object.getOwnPropertyDescriptor(Document.prototype, 'pointerLockElement') || {}).get;
  let lastPointer = phone || (mq('(pointer: coarse)') && !mq('(any-pointer: fine)')) ? 'touch' : 'mouse';
  window.addEventListener('pointerdown', (e) => { if (e.isTrusted) lastPointer = e.pointerType === 'mouse' ? 'mouse' : 'touch'; }, true);
  let fake = false;
  let lockedElement = null;
  const change = () => {
    document.dispatchEvent(new Event('pointerlockchange'));
    document.dispatchEvent(new Event('mozpointerlockchange'));
    document.dispatchEvent(new Event('webkitpointerlockchange'));
  };

  for (const property of ['pointerLockElement', 'mozPointerLockElement', 'webkitPointerLockElement']) {
    try {
      Object.defineProperty(document, property, {
        configurable: true,
        get: () => (fake ? lockedElement : nativeGet ? nativeGet.call(document) : null)
      });
    } catch (_) {}
  }

  const requestLock = function (...args) {
    if (lastPointer === 'mouse' && nativeRequest) { fake = false; lockedElement = null; return nativeRequest.apply(this, args); }
    fake = true;
    lockedElement = this instanceof Element ? this : document.body;
    change();
    return Promise.resolve();
  };
  const exitLock = function () {
    if (!fake) return nativeExit ? nativeExit.call(document) : undefined;
    if (lockedElement) {
      lockedElement = null; fake = false;
      change();
    }
    return Promise.resolve();
  };

  try {
    Object.defineProperty(Element.prototype, 'requestPointerLock', {
      configurable: true,
      writable: true,
      value: requestLock
    });
  } catch (_) {}
  try {
    Object.defineProperty(document, 'exitPointerLock', {
      configurable: true,
      writable: true,
      value: exitLock
    });
  } catch (_) {}
  try {
    Object.defineProperty(document, 'mozExitPointerLock', {
      configurable: true,
      writable: true,
      value: exitLock
    });
  } catch (_) {}
})();
