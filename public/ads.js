(() => {
  'use strict';

  // Un seul encart partenaire par page, placé sous le contenu principal.
  // Styles : /ui/flocko.css (ajouté ici si la page ne le charge pas déjà).
  const SMARTLINK = 'https://araplhn.org/4/17e3698602b4dfabf53586226461237d';

  function ensureStyles() {
    if (document.querySelector('link[href^="/ui/flocko.css"]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/ui/flocko.css?v=1';
    document.head.appendChild(link);
  }

  function buildAdCard(slot) {
    if (slot.dataset.rendered === '1') return;
    slot.dataset.rendered = '1';
    slot.setAttribute('aria-label', 'Publicité partenaire');

    const label = document.createElement('span');
    label.className = 'flocko-ad-label';
    label.textContent = 'Pub';

    const copy = document.createElement('div');
    copy.className = 'flocko-ad-copy';
    const heading = document.createElement('strong');
    heading.textContent = 'Offre partenaire';
    const description = document.createElement('span');
    description.textContent = 'Une offre proposée par notre partenaire publicitaire.';
    copy.append(heading, description);

    const link = document.createElement('a');
    link.className = 'flocko-ad-link';
    link.href = SMARTLINK;
    link.target = '_blank';
    link.rel = 'sponsored nofollow noopener noreferrer';
    link.textContent = 'Voir l’offre';

    slot.append(label, copy, link);
  }

  function init() {
    ensureStyles();
    const slots = [...document.querySelectorAll('.flocko-ad-slot')];
    let slot = slots[0];
    slots.slice(1).forEach((extra) => extra.remove());
    if (!slot) {
      if (location.pathname.startsWith('/nouveau')) return;
      slot = document.createElement('aside');
      slot.className = 'flocko-ad-slot';
      const footer = document.querySelector('body > footer, main + footer');
      if (footer) footer.insertAdjacentElement('beforebegin', slot);
      else document.body.appendChild(slot);
    }
    // Une page peut réserver l'emplacement (ex. sous le menu des jeux 3D, au-dessus du décor).
    const host = document.querySelector('[data-flocko-ad-host]');
    if (host && slot.parentElement !== host) host.appendChild(slot);
    buildAdCard(slot);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
