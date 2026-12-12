(() => {
  'use strict';
  const app = document.getElementById('app');
  const toNumber = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const money = (value) => '$' + Math.round(toNumber(value, 0)).toLocaleString('fr-FR');

  function enhanceSelect(select) {
    if (!select || !select.options?.length) return;
    const signature = [...select.options].map((o) => o.value + ':' + o.textContent).join('|');
    if (select.dataset.uxEnhanced === signature && select.nextElementSibling?.classList.contains('ux-range-control')) {
      select._uxSync?.();
      return;
    }
    const previous = select.nextElementSibling;
    if (previous?.classList.contains('ux-range-control')) previous.remove();
    select.dataset.uxEnhanced = signature;
    const options = [...select.options];
    const current = Math.max(0, options.findIndex((o) => o.value === select.value));
    const wrap = document.createElement('div');
    wrap.className = 'ux-range-control';
    const header = document.createElement('div');
    header.className = 'ux-range-head';
    const caption = document.createElement('span');
    caption.textContent = 'Faire glisser pour choisir';
    const output = document.createElement('output');
    output.className = 'ux-range-value';
    output.setAttribute('aria-live', 'polite');
    header.append(caption, output);
    const range = document.createElement('input');
    range.type = 'range'; range.className = 'ux-range';
    range.min = '0'; range.max = String(options.length - 1); range.step = '1';
    range.value = String(current);
    range.setAttribute('aria-label', select.labels?.[0]?.textContent?.trim() || 'Choisir une valeur');
    const ticks = document.createElement('div');
    ticks.className = 'ux-range-ticks';
    const tickIndices = [...new Set([0, Math.floor((options.length - 1) / 2), options.length - 1])];
    for (const index of tickIndices) {
      const span = document.createElement('span');
      span.textContent = options[index].textContent.trim();
      ticks.append(span);
    }
    function sync() {
      const index = Math.max(0, options.findIndex((o) => o.value === select.value));
      range.value = String(index < 0 ? 0 : index);
      range.disabled = select.disabled;
      output.textContent = options[index < 0 ? 0 : index].textContent.trim();
      const p = options.length <= 1 ? 0 : index / (options.length - 1) * 100;
      range.style.setProperty('--range-progress', p + '%');
    }
    range.addEventListener('input', () => {
      const option = options[Number(range.value)];
      if (!option) return;
      select.value = option.value;
      output.textContent = option.textContent.trim();
      const p = options.length <= 1 ? 0 : Number(range.value) / (options.length - 1) * 100;
      range.style.setProperty('--range-progress', p + '%');
    });
    range.addEventListener('change', () => select.dispatchEvent(new Event('change', { bubbles: true })));
    select.setAttribute('aria-hidden', 'true');
    select.tabIndex = -1;
    const fieldLabel = select.labels?.[0];
    if (fieldLabel && select.id) {
      range.id = select.id + '-ux-range';
      if (fieldLabel.htmlFor === select.id) fieldLabel.htmlFor = range.id;
    }
    select.classList.add('ux-native-control');
    select.insertAdjacentElement('afterend', wrap);
    wrap.append(header, range, ticks);
    select.addEventListener('change', sync);
    select._uxSync = sync;
    sync();
  }

  function enhanceNumber(input, kind) {
    if (!input || input.dataset.uxEnhanced) return;
    const wrap = document.createElement('div');
    wrap.className = 'ux-number-slider ' + (kind || '');
    const header = document.createElement('div');
    header.className = 'ux-range-head';
    const caption = document.createElement('span');
    caption.textContent = kind === 'trade-amount' ? 'Ajuster la taille de l’ordre' : 'Ajuster avec le curseur';
    const output = document.createElement('output');
    output.className = 'ux-range-value';
    header.append(caption, output);
    const range = document.createElement('input');
    range.type = 'range'; range.className = 'ux-range';
    range.min = input.min || '0'; range.max = input.max || (kind === 'trade-amount' ? '10000' : '1000000');
    range.step = kind === 'trade-amount' ? '1' : (input.id === 'setCapital' ? '5000' : '10000');
    range.setAttribute('aria-label', input.labels?.[0]?.textContent?.trim() || caption.textContent);
    function sync() {
      const min = toNumber(input.min, 0);
      let max = toNumber(input.max, kind === 'trade-amount' ? 10000 : 1000000);
      if (kind === 'trade-amount') max = 100000;
      if (max <= min) max = min + 1;
      range.min = String(min); range.max = String(max);
      range.disabled = input.disabled;
      const value = Math.min(max, Math.max(min, toNumber(input.value, min)));
      range.value = String(value);
      output.textContent = money(input.value);
      range.style.setProperty('--range-progress', ((value - min) / (max - min) * 100) + '%');
    }
    range.addEventListener('input', () => {
      input.value = range.value;
      output.textContent = money(range.value);
      range.style.setProperty('--range-progress', ((toNumber(range.value, 0) - toNumber(range.min, 0)) / Math.max(1, toNumber(range.max, 1) - toNumber(range.min, 0)) * 100) + '%');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    range.addEventListener('change', () => input.dispatchEvent(new Event('change', { bubbles: true })));
    input.addEventListener('input', sync);
    input.addEventListener('change', sync);
    input.insertAdjacentElement('afterend', wrap);
    wrap.append(header, range);
    input.dataset.uxEnhanced = kind || 'number';
    sync();
  }

  function riskSummary() {
    const amount = document.getElementById('tradeAmount');
    const leverage = document.getElementById('tradeLeverage');
    const card = document.querySelector('.order-card');
    if (!amount || !leverage || !card) return;
    let summary = document.getElementById('ux-order-summary');
    if (!summary) {
      summary = document.createElement('div');
      summary.id = 'ux-order-summary';
      summary.className = 'ux-order-summary';
      const buttons = card.querySelector('.order-buttons');
      if (buttons) buttons.insertAdjacentElement('beforebegin', summary);
      else card.append(summary);
    }
    if (!summary.querySelector('span')) {
      summary.replaceChildren();
      const label = document.createElement('span');
      label.textContent = 'Exposition simulée';
      const value = document.createElement('strong');
      summary.append(label, value);
    }
    const exposure = toNumber(amount.value, 0) * toNumber(leverage.value, 1);
    const value = summary.querySelector('strong');
    const nextValue = money(exposure);
    if (value.textContent !== nextValue) value.textContent = nextValue;
    summary.title = 'Valeur notionnelle indicative : mise × levier. Les gains et pertes évoluent avec le marché.';
  }

  function enhance() {
    if (!app) return;
    ['setDuration', 'setMaxPlayers', 'setFee', 'setLeverage', 'tradeLeverage'].forEach((id) => enhanceSelect(document.getElementById(id)));
    ['setCapital', 'setTarget'].forEach((id) => enhanceNumber(document.getElementById(id), id === 'setCapital' ? 'capital' : 'target'));
    enhanceNumber(document.getElementById('tradeAmount'), 'trade-amount');
    const amount = document.getElementById('tradeAmount');
    const leverage = document.getElementById('tradeLeverage');
    if (amount && !amount.dataset.uxRiskBound) {
      amount.dataset.uxRiskBound = '1';
      amount.addEventListener('input', riskSummary);
      amount.addEventListener('change', riskSummary);
    }
    if (leverage && !leverage.dataset.uxRiskBound) {
      leverage.dataset.uxRiskBound = '1';
      leverage.addEventListener('change', riskSummary);
    }
    riskSummary();
  }
  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; enhance(); });
  }
  enhance();
  if (app) new MutationObserver(schedule).observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'min', 'max'] });
  window.FlockoBourseUX = { refresh: schedule };
})();