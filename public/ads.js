(() => {
  'use strict';

  const CONSENT_KEY = 'flockogames_ad_consent_v1';
  const CONSENT_MAX_AGE = 183 * 24 * 60 * 60 * 1000;
  let adsLoaded = false;

  const banners = {
    '160x600': { key: '5bc4c68c738aef7542415ba4a5445fb1', width: 160, height: 600 },
    '160x300': { key: 'b00920b143acdfb479d1edbced45b921', width: 160, height: 300 },
    '320x50':  { key: 'a61bc5752eb6d2df319e49215ea374dc', width: 320, height: 50 },
    '728x90':  { key: 'da3108677f6c67326a70a490b0862a4d', width: 728, height: 90 },
    '468x60':  { key: 'c5928a0b485f56f0bb11aa5a5fd6bc26', width: 468, height: 60 },
    '300x250': { key: 'fb916a8a8ce4d79689d5817534af1a9b', width: 300, height: 250 }
  };

  function readConsent() {
    try {
      const saved = JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null');
      if (!saved || !saved.value || !saved.updatedAt) return null;
      if (Date.now() - saved.updatedAt > CONSENT_MAX_AGE) {
        localStorage.removeItem(CONSENT_KEY);
        return null;
      }
      return saved.value;
    } catch (_) {
      return null;
    }
  }

  function saveConsent(value) {
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({ value, updatedAt: Date.now() }));
    } catch (_) {}
  }

  function addScript(src, parent, async) {
    if (document.querySelector('script[data-flocko-src="' + src + '"]')) return;
    const script = document.createElement('script');
    script.setAttribute('data-cfasync', 'false');
    script.setAttribute('data-flocko-src', src);
    script.async = async !== false;
    script.src = src;
    parent.appendChild(script);
  }

  function activateNativeBanner(slot) {
    if (slot.dataset.loaded === '1') return;
    slot.dataset.loaded = '1';
    slot.classList.add('is-active');
    const label = document.createElement('span');
    label.className = 'flocko-ad-label';
    label.textContent = 'Publicité';
    const container = document.createElement('div');
    container.id = 'container-770a8cb20598e0bcc6e155dda26e9b7f';
    slot.append(label, container);
    addScript('https://bauval.org/21/770a8cb20598e0bcc6e155dda26e9b7f', slot, true);
  }

  function activateBanner(slot) {
    if (slot.dataset.loaded === '1') return;
    const config = banners[slot.dataset.flockoBanner];
    if (!config) return;
    slot.dataset.loaded = '1';
    slot.classList.add('is-active');

    const label = document.createElement('span');
    label.className = 'flocko-ad-label';
    label.textContent = 'Publicité';

    const frame = document.createElement('div');
    frame.className = 'flocko-ad-frame';
    frame.style.width = config.width + 'px';
    frame.style.height = config.height + 'px';
    frame.style.maxWidth = '100%';
    slot.append(label, frame);

    window.atOptions = {
      key: config.key,
      format: 'iframe',
      height: config.height,
      width: config.width,
      params: {}
    };
    addScript('https://bauval.org/22/' + config.key, frame, false);
  }

  function loadAds() {
    if (adsLoaded) return;
    adsLoaded = true;
    addScript('https://abscloud.org/1/c541913febfcbda7ec2afe28a82da190', document.head, true);
    addScript('https://bauval.org/14/3fa388b0b922c710e6ff946c2832feae', document.body, true);

    document.querySelectorAll('[data-flocko-ad="native"]').forEach(activateNativeBanner);
    const isMobile = window.matchMedia('(max-width:700px)').matches;
    document.querySelectorAll('[data-flocko-banner]').forEach((slot) => {
      if (slot.classList.contains('flocko-ad-desktop') && isMobile) return;
      if (slot.classList.contains('flocko-ad-mobile') && !isMobile) return;
      activateBanner(slot);
    });
  }

  function addStyles() {
    const style = document.createElement('style');
    style.textContent =
      '.flocko-ad-slot{display:none;box-sizing:border-box;max-width:100%;margin:18px auto;padding:8px;align-items:center;justify-content:center;flex-direction:column;gap:6px;overflow:hidden;text-align:center}' +
      '.flocko-ad-slot.is-active{display:flex}' +
      '.flocko-ad-label{display:block;color:#9da3c4;font:600 10px/1.3 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase}' +
      '.flocko-ad-frame{display:flex;align-items:center;justify-content:center;overflow:hidden}' +
      '.flocko-sponsored{margin:20px auto;padding:14px 18px;max-width:720px;border:1px solid #ffffff24;border-radius:14px;background:#ffffff0b;display:flex;align-items:center;justify-content:space-between;gap:14px;color:#c6c8df;font:500 13px/1.4 system-ui,sans-serif}' +
      '.flocko-sponsored strong{display:block;color:#fff;font-size:12px}.flocko-sponsored a{color:#c4b5fd;font-weight:700;text-decoration:underline;text-underline-offset:3px}' +
      '#flocko-ad-consent{position:fixed;z-index:2147483000;left:16px;right:16px;bottom:16px;max-width:760px;margin:0 auto;padding:16px;border:1px solid #ffffff30;border-radius:16px;background:#111426;color:#f5f5ff;box-shadow:0 12px 50px #0009;font:14px/1.45 system-ui,sans-serif}' +
      '#flocko-ad-consent p{margin:0 0 12px;color:#d4d5e6}#flocko-ad-consent .flocko-consent-actions{display:flex;flex-wrap:wrap;gap:8px}' +
      '#flocko-ad-consent button,#flocko-ad-settings{border:1px solid #ffffff35;border-radius:9px;padding:9px 13px;background:#252943;color:#fff;font:700 12px system-ui,sans-serif;cursor:pointer}' +
      '#flocko-ad-consent button.primary{background:#7563d7;border-color:#9384f0}#flocko-ad-settings{position:fixed;z-index:2147482999;right:12px;bottom:12px;padding:7px 10px;opacity:.88}' +
      '@media(max-width:700px){.flocko-sponsored{align-items:flex-start;flex-direction:column}#flocko-ad-consent{left:8px;right:8px;bottom:8px;padding:13px}#flocko-ad-settings{right:8px;bottom:8px}}';
    document.head.appendChild(style);
  }

  function showConsentPanel() {
    let panel = document.getElementById('flocko-ad-consent');
    if (panel) {
      panel.hidden = false;
      return;
    }
    panel = document.createElement('section');
    panel.id = 'flocko-ad-consent';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Choix des publicités');
    panel.innerHTML =
      '<p><strong>Publicités FlockoGames</strong><br>' +
      'Avec ton accord, FlockoGames charge les publicités Adsterra. Certains formats peuvent utiliser des traceurs pour diffuser et mesurer les annonces. Tu peux accepter ou refuser ; les jeux restent accessibles dans les deux cas. ' +
      '<a href="https://www.cnil.fr/fr/cookies-et-autres-traceurs/que-dit-la-loi" target="_blank" rel="noopener noreferrer" style="color:#c4b5fd">En savoir plus</a>.</p>' +
      '<div class="flocko-consent-actions">' +
      '<button type="button" class="primary" data-consent="accept">Accepter les publicités</button>' +
      '<button type="button" data-consent="reject">Tout refuser</button>' +
      '<button type="button" data-consent="close">Fermer</button></div>';
    panel.addEventListener('click', (event) => {
      const choice = event.target && event.target.dataset && event.target.dataset.consent;
      if (choice === 'accept') {
        saveConsent('granted');
        panel.remove();
        loadAds();
      } else if (choice === 'reject') {
        saveConsent('denied');
        panel.remove();
      } else if (choice === 'close') {
        panel.remove();
      }
    });
    document.body.appendChild(panel);
  }

  function init() {
    addStyles();
    const settings = document.createElement('button');
    settings.id = 'flocko-ad-settings';
    settings.type = 'button';
    settings.textContent = 'Réglages publicités';
    settings.addEventListener('click', showConsentPanel);
    document.body.appendChild(settings);

    const consent = readConsent();
    if (consent === 'granted') loadAds();
    else if (consent !== 'denied') showConsentPanel();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
