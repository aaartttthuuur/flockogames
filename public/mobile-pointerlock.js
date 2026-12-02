(() => {
  'use strict';

  // Infection Survival utilise une capture de pointeur pour ouvrir l'écran de jeu.
  // Les navigateurs mobiles ne proposent généralement pas Pointer Lock : on
  // émule son état uniquement sur appareil tactile afin que le clic d'entrée
  // déclenche le même événement que sur ordinateur.
  const touchDevice = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    || (navigator.maxTouchPoints || 0) > 0;
  if (!touchDevice) return;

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
        get: () => lockedElement
      });
    } catch (_) {}
  }

  const requestLock = function () {
    lockedElement = this instanceof Element ? this : document.body;
    change();
    return Promise.resolve();
  };
  const exitLock = function () {
    if (lockedElement) {
      lockedElement = null;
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
