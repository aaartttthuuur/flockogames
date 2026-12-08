(() => {
  'use strict';

  const SMARTLINK = 'https://araplhn.org/4/17e3698602b4dfabf53586226461237d';

  function addStyles() {
    const style = document.createElement('style');
    style.textContent =
      '.flocko-ad-slot{box-sizing:border-box;display:flex;max-width:min(100% - 24px,760px);min-height:84px;margin:18px auto;padding:13px 16px;align-items:center;justify-content:space-between;gap:14px;overflow:hidden;text-align:left;border:1px solid #ffffff27;border-radius:15px;background:linear-gradient(115deg,#17152fef,#262044e8);color:#e6e5f7;box-shadow:0 10px 32px #0002}' +
      '.flocko-ad-slot[hidden]{display:none!important}' +
      '.flocko-ad-label{display:block;color:#9da3c4;font:700 9px/1.3 system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase}' +
      '.flocko-ad-copy{flex:1;min-width:0;font:500 13px/1.45 system-ui,sans-serif}' +
      '.flocko-ad-copy strong{display:block;color:#fff;font-size:14px;margin-bottom:2px}' +
      '.flocko-ad-link{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;padding:10px 14px;border:1px solid #b7aaff7a;border-radius:10px;background:#7765d9;color:#fff;font:700 12px system-ui,sans-serif;text-decoration:none}' +
      '.flocko-ad-link:hover{background:#8876ea}' +
      '.flocko-ad-desktop{display:flex}.flocko-ad-mobile{display:none}' +
      '.flocko-sponsored{margin:20px auto;padding:14px 18px;max-width:720px;border:1px solid #ffffff24;border-radius:14px;background:#ffffff0b;display:flex;align-items:center;justify-content:space-between;gap:14px;color:#c6c8df;font:500 13px/1.4 system-ui,sans-serif}' +
      '.flocko-sponsored strong{display:block;color:#fff;font-size:12px}.flocko-sponsored a{color:#c4b5fd;font-weight:700;text-decoration:underline;text-underline-offset:3px}' +
      '@media(max-width:700px){.flocko-ad-desktop{display:none}.flocko-ad-mobile{display:flex}.flocko-ad-slot{flex-direction:column;align-items:stretch;text-align:left}.flocko-ad-link{width:100%}.flocko-sponsored{align-items:flex-start;flex-direction:column}}';
    document.head.appendChild(style);
  }

  function buildAdCard(slot) {
    if (slot.dataset.rendered === '1') return;
    slot.dataset.rendered = '1';
    slot.classList.add('is-active');

    const label = document.createElement('span');
    label.className = 'flocko-ad-label';
    label.textContent = 'Publicité partenaire';

    const copy = document.createElement('div');
    copy.className = 'flocko-ad-copy';

    const heading = document.createElement('strong');
    heading.textContent = 'Une offre à découvrir';
    const description = document.createElement('span');
    description.textContent = 'Découvre une offre proposée par notre partenaire publicitaire.';
    copy.append(heading, description);

    const link = document.createElement('a');
    link.className = 'flocko-ad-link';
    link.href = SMARTLINK;
    link.target = '_blank';
    link.rel = 'sponsored nofollow noopener noreferrer';
    link.textContent = 'Voir l’offre ↗';

    slot.append(label, copy, link);
  }

  function createSlot() {
    const slot = document.createElement('aside');
    slot.className = 'flocko-ad-slot';
    slot.setAttribute('aria-label', 'Publicité partenaire');
    slot.dataset.flockoGenerated = '1';
    return slot;
  }

  function addSecondPlacement() {
    const path = window.location.pathname;
    if (path === '/' || path === '/index.html' || path.startsWith('/nouveau')) return;

    if (document.querySelector('[data-flocko-generated="1"]')) return;

    const slot = createSlot();
    const main = document.querySelector('main');
    const header = document.querySelector('header');
    const footer = document.querySelector('footer');
    const firstSlot = document.querySelector('.flocko-ad-slot');

    if (header && main) {
      header.insertAdjacentElement('afterend', slot);
    } else if (firstSlot) {
      firstSlot.insertAdjacentElement('afterend', slot);
    } else if (footer) {
      footer.insertAdjacentElement('beforebegin', slot);
    } else if (main) {
      main.insertAdjacentElement('afterend', slot);
    } else {
      document.body.appendChild(slot);
    }
  }

  function init() {
    addStyles();

    document.querySelectorAll('.flocko-ad-slot').forEach((slot) => {
      if (slot.classList.contains('flocko-ad-desktop') && window.matchMedia('(max-width:700px)').matches) {
        slot.hidden = true;
        return;
      }
      if (slot.classList.contains('flocko-ad-mobile') && !window.matchMedia('(max-width:700px)').matches) {
        slot.hidden = true;
        return;
      }
      buildAdCard(slot);
    });

    addSecondPlacement();
    document.querySelectorAll('[data-flocko-generated="1"]').forEach(buildAdCard);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
