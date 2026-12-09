(() => {
  const sequence = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
  let position = 0;
  let opened = false;
  function showSecret() {
    if (opened) return;
    opened = true;
    const modal = document.getElementById('flocko-secret');
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add('secret-open');
    modal.querySelector('[data-secret-close]')?.focus();
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && opened) {
      const modal = document.getElementById('flocko-secret');
      if (modal) modal.hidden = true;
      document.body.classList.remove('secret-open');
      opened = false;
      position = 0;
      return;
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    position = key === sequence[position] ? position + 1 : (key === sequence[0] ? 1 : 0);
    if (position === sequence.length) { position = 0; showSecret(); }
  });
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-secret-close]') || event.target.id === 'flocko-secret') {
      const modal = document.getElementById('flocko-secret');
      if (modal) modal.hidden = true;
      document.body.classList.remove('secret-open');
      opened = false;
    }
  });
})();