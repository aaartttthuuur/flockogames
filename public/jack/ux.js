(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const number = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

  function segment(select, className = '') {
    if (!select || select.dataset.uxEnhanced) return;
    const host = document.createElement('div');
    host.className = 'ux-segment ' + className;
    host.setAttribute('role', 'group');
    host.setAttribute('aria-label', select.getAttribute('aria-label') || select.labels?.[0]?.textContent?.trim() || 'Choix');
    const sync = () => {
      [...host.children].forEach((button) => {
        const active = button.dataset.value === select.value;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
        button.disabled = select.disabled;
      });
    };
    [...select.options].forEach((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ux-segment-option';
      button.textContent = option.textContent.trim();
      button.dataset.value = option.value;
      button.addEventListener('click', () => {
        select.value = option.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        sync();
      });
      host.append(button);
    });
    const fieldLabel = select.labels?.[0];
    if (fieldLabel) {
      if (!fieldLabel.id) fieldLabel.id = 'ux-label-' + select.id;
      host.setAttribute('aria-labelledby', fieldLabel.id);
      fieldLabel.removeAttribute('for');
    }
    select.setAttribute('aria-hidden', 'true');
    select.tabIndex = -1;
    select.classList.add('ux-source');
    select.insertAdjacentElement('afterend', host);
    select.dataset.uxEnhanced = 'segment';
    select.addEventListener('change', sync);
    sync();
  }

  function rangeInput(input, kind) {
    if (!input || input.dataset.uxEnhanced) return;
    const wrap = document.createElement('div');
    wrap.className = 'ux-range-control ' + (kind || '');
    const head = document.createElement('div');
    head.className = 'ux-range-head';
    const title = document.createElement('span');
    title.textContent = kind === 'bet' ? 'Régler la mise' : 'Ajuster la relance';
    const output = document.createElement('output');
    output.className = 'ux-range-value';
    head.append(title, output);
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 'ux-range';
    range.min = input.min || '1';
    range.max = input.max || (kind === 'bet' ? '500' : '1000');
    range.step = input.step || '1';
    range.setAttribute('aria-label', title.textContent);
    range.addEventListener('input', () => {
      input.value = range.value;
      update();
    });
    range.addEventListener('change', () => input.dispatchEvent(new Event('change', { bubbles: true })));
    input.addEventListener('input', () => {
      range.value = input.value;
      update();
    });
    input.addEventListener('change', () => {
      range.value = input.value;
      update();
    });
    function update() {
      const min = number(input.min, 1);
      const max = Math.max(min + 1, number(input.max, number(range.max, 500)));
      range.min = String(min);
      range.max = String(max);
      range.disabled = input.disabled;
      range.value = String(Math.min(max, Math.max(min, number(input.value, min))));
      output.textContent = kind === 'bet' ? Math.round(number(input.value, 0)).toLocaleString('fr-FR') + ' jetons' : Math.round(number(input.value, 0)).toLocaleString('fr-FR') + ' jetons';
      const percent = (number(range.value, min) - min) / (max - min) * 100;
      range.style.setProperty('--range-progress', percent + '%');
    }
    wrap.append(head, range);
    input.insertAdjacentElement('afterend', wrap);
    input.dataset.uxEnhanced = kind || 'range';
    input.addEventListener('change', update);
    update();
    return update;
  }

  function buildGameHint() {
    const field = $('gameChoice')?.closest('.field');
    if (!field || $('ux-game-hint')) return;
    const hint = document.createElement('p');
    hint.id = 'ux-game-hint';
    hint.className = 'ux-context-hint';
    field.insertAdjacentElement('afterend', hint);
    const update = () => {
      hint.textContent = $('gameChoice').value === 'poker'
        ? 'Texas Hold’em · 2 à 8 joueurs · Bluff, relances et cartes communes.'
        : 'Blackjack · vise 21 sans dépasser · le croupier joue après les joueurs.';
    };
    $('gameChoice').addEventListener('change', update);
    update();
  }

  function sync() {
    const bet = $('bet');
    const raise = $('pokerRaise');
    if (bet && bet.dataset.uxEnhanced) {
      const range = bet.nextElementSibling?.querySelector('input[type="range"]');
      if (range) {
        const min = number(bet.min, 1), max = number(bet.max, 500);
        range.min = String(min); range.max = String(Math.max(min + 1, max));
        range.disabled = bet.disabled;
        range.value = String(Math.min(max, Math.max(min, number(bet.value, min))));
        range.style.setProperty('--range-progress', ((number(range.value, min) - min) / Math.max(1, max - min) * 100) + '%');
        const output = range.parentElement.querySelector('output');
        { const t = Math.round(number(bet.value, 0)).toLocaleString('fr-FR') + ' jetons'; if (output && output.textContent !== t) output.textContent = t; }
      }
    }
    if (raise && raise.dataset.uxEnhanced) {
      const range = raise.nextElementSibling?.querySelector('input[type="range"]');
      if (range) {
        const min = number(raise.min, 1), max = Math.max(min + 1, number(raise.max, min + 1000));
        range.min = String(min); range.max = String(max);
        range.disabled = raise.disabled || max <= min;
        range.value = String(Math.min(max, Math.max(min, number(raise.value, min))));
        range.style.setProperty('--range-progress', ((number(range.value, min) - min) / (max - min) * 100) + '%');
        const output = range.parentElement.querySelector('output');
        { const t = Math.round(number(raise.value, 0)).toLocaleString('fr-FR') + ' jetons'; if (output && output.textContent !== t) output.textContent = t; }
      }
    }
    const game = $('gameChoice');
    if (game) {
      const group = game.nextElementSibling;
      if (group?.classList.contains('ux-segment')) {
        [...group.children].forEach((button) => {
          button.classList.toggle('is-active', button.dataset.value === game.value);
          button.setAttribute('aria-pressed', String(button.dataset.value === game.value));
        });
      }
    }
  }

  function enhance() {
    const game = $('gameChoice');
    if (game) {
      segment(game, 'ux-game-choice');
      const visibility = $('isPublic');
      if (visibility && !visibility.dataset.uxEnhanced) {
        const label = visibility.closest('label');
        const group = document.createElement('div');
        group.className = 'ux-segment ux-visibility';
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', 'Visibilité du salon');
        for (const [value, text] of [['public', 'Public'], ['private', 'Privé']]) {
          const button = document.createElement('button');
          button.type = 'button'; button.className = 'ux-segment-option'; button.textContent = text; button.dataset.value = value;
          button.addEventListener('click', () => {
            visibility.checked = value === 'public';
            syncVisibility();
          });
          group.append(button);
        }
        label?.classList.add('ux-source-label');
        label?.insertAdjacentElement('afterend', group);
        visibility.dataset.uxEnhanced = 'segment';
        function syncVisibility() {
          [...group.children].forEach((button) => {
            const active = button.dataset.value === (visibility.checked ? 'public' : 'private');
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-pressed', String(active));
          });
        }
        visibility.addEventListener('change', syncVisibility);
        syncVisibility();
      }
      buildGameHint();
    }
    rangeInput($('bet'), 'bet');
    rangeInput($('pokerRaise'), 'raise');
    sync();
  }

  enhance();
  // ignore les mutations causées par nos propres contrôles (sinon sync() se redéclenche à l'infini et fige la page)
  let queued = false;
  const own = (n) => !!(n && n.nodeType === 1 ? n : n && n.parentElement)?.closest?.('.ux-range-control, .ux-segment, .ux-context-hint');
  const observer = new MutationObserver((records) => {
    if (queued || records.every((r) => own(r.target) && !r.addedNodes.length)) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; enhance(); });
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['min', 'max', 'disabled'] });
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-bet]')) queueMicrotask(sync);
    if (event.target.closest('[data-raise-preset]')) queueMicrotask(sync);
  });
  window.FlockoJackUX = { sync };
})();