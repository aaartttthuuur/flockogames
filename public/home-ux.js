(() => {
  'use strict';
  const search = document.getElementById('gameSearch');
  const cards = [...document.querySelectorAll('.games .card')];
  const filters = [...document.querySelectorAll('[data-home-filter]')];
  const output = document.getElementById('homeResults');
  let category = 'all';
  function apply() {
    const query = (search?.value || '').trim().toLocaleLowerCase('fr');
    let shown = 0;
    cards.forEach((card) => {
      const matchCategory = category === 'all' || card.dataset.category === category;
      const matchText = !query || card.textContent.toLocaleLowerCase('fr').includes(query) || card.getAttribute('aria-label')?.toLocaleLowerCase('fr').includes(query);
      const visible = matchCategory && matchText;
      card.hidden = !visible;
      if (visible) shown++;
    });
    if (output) output.textContent = shown === 0 ? 'Aucun jeu' : shown + ' jeu' + (shown > 1 ? 'x' : '') + ' disponible' + (shown > 1 ? 's' : '');
    const empty = document.getElementById('homeEmpty');
    if (empty) empty.hidden = shown !== 0;
  }
  filters.forEach((button) => button.addEventListener('click', () => {
    category = button.dataset.homeFilter;
    filters.forEach((item) => {
      const active = item === button;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    apply();
  }));
  search?.addEventListener('input', apply);
  search?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { search.value = ''; apply(); search.blur(); }
  });
  apply();
})();