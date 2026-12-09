(() => {
  const sequence = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','KeyB','KeyA'];
  let position = 0;
  let opened = false;

  function closeSecret() {
    const modal = document.getElementById('flocko-secret');
    if (modal) modal.hidden = true;
    document.body.classList.remove('secret-open');
    opened = false;
  }

  function showSecret() {
    const modal = document.getElementById('flocko-secret');
    if (!modal) {
      console.error('[Flocko secret] Modal introuvable');
      return;
    }
    opened = true;
    modal.hidden = false;
    document.body.classList.add('secret-open');
    modal.querySelector('[data-secret-close]')?.focus();
  }

  // Capture les touches avant les gestionnaires de la page et utilise event.code
  // pour que la combinaison fonctionne même avec un clavier AZERTY.
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && opened) {
      closeSecret();
      position = 0;
      return;
    }
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;

    const key = event.code;
    if (key === sequence[position]) {
      position += 1;
    } else {
      position = key === sequence[0] ? 1 : 0;
    }

    if (position === sequence.length) {
      position = 0;
      showSecret();
    }
  }, true);

  document.addEventListener('click', (event) => {
    if (event.target instanceof Element &&
        (event.target.closest('[data-secret-close]') || event.target.id === 'flocko-secret')) {
      closeSecret();
    }
  });
})();