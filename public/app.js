(() => {
  'use strict';

  const socket = io();
  const $ = (id) => document.getElementById(id);

  const NAME_KEY = 'flockojack:name';
  const SESSION_KEY = 'flockojack:session';

  const storage = (area) => ({
    get(key) {
      try { return window[area].getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { window[area].setItem(key, value); } catch { /* stockage indisponible */ }
    },
    del(key) {
      try { window[area].removeItem(key); } catch { /* stockage indisponible */ }
    },
  });
  const local = storage('localStorage'); // le pseudo survit entre les visites
  const session = storage('sessionStorage'); // la place à table est propre à l'onglet

  const LABELS = {
    result: { blackjack: 'Blackjack !', win: 'Gagné', push: 'Égalité', lose: 'Perdu', bust: 'Brûlé' },
    status: {
      waiting: 'Prochaine manche',
      out: 'Éliminé',
      ready: 'Prêt',
      active: 'À jouer',
      stood: 'Reste',
      busted: 'Brûlé',
      blackjack: 'Blackjack',
    },
  };

  let state = null;
  let me = null; // { code, id, token }
  let turnEndsAt = null; // horloge locale (évite les écarts d'horloge avec le serveur)
  const rendered = new Map(); // nombre de cartes déjà affichées, pour n'animer que les nouvelles

  // ---------- utilitaires DOM ----------

  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === false || value == null) continue;
      if (key === 'class') el.className = value;
      else if (key === 'text') el.textContent = value;
      else el.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      el.append(child.nodeType ? child : document.createTextNode(child));
    }
    return el;
  }

  let toastTimer;
  function toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function pseudo() {
    const value = $('name').value.trim();
    if (value) local.set(NAME_KEY, value);
    return value || 'Joueur';
  }

  async function copy(text, okMessage) {
    try {
      await navigator.clipboard.writeText(text);
      toast(okMessage);
    } catch {
      toast('Copie impossible, sélectionne le texte à la main.');
    }
  }

  // ---------- cartes ----------

  function cardEl(card, animate) {
    if (!card) {
      return h('div', { class: 'playing-card back' + (animate ? ' new' : ''), 'aria-label': 'Carte cachée' }, h('span', { text: '?' }));
    }
    const red = card.s === '♥' || card.s === '♦';
    return h(
      'div',
      {
        class: 'playing-card' + (red ? ' red' : '') + (animate ? ' new' : ''),
        'aria-label': `${card.r} de ${card.s}`,
      },
      h('span', { text: card.r }),
      h('span', { class: 'suit', text: card.s }),
    );
  }

  function renderHand(container, key, cards) {
    const before = rendered.get(key) || 0;
    container.replaceChildren(...cards.map((c, i) => cardEl(c, i >= before)));
    rendered.set(key, cards.length);
  }

  // ---------- rendu ----------

  function seatEl(p, s) {
    const isMe = me && p.id === me.id;
    const isTurn = s.turn === p.id;
    const classes = ['seat'];
    if (isTurn) classes.push('active');
    if (isMe) classes.push('me');
    if (!p.connected) classes.push('offline');
    if (p.result) classes.push('res-' + p.result);
    if (p.status === 'out') classes.push('is-out');

    const hands = Array.isArray(p.hands) && p.hands.length
      ? p.hands
      : [{ cards: p.hand, bet: p.bet, status: p.status, result: p.result, delta: p.delta }];
    const hand = h('div', { class: 'player-hands' + (hands.length > 1 ? ' split-hands' : '') });
    hands.forEach((entry, index) => {
      const current = s.turn === p.id && s.activeHandIndex === index;
      const handBox = h('div', { class: 'player-hand' + (current ? ' current-hand' : '') });
      const cards = h('div', { class: 'hand' });
      renderHand(cards, p.id + ':' + index, entry.cards || p.hand);
      if (hands.length > 1) {
        handBox.append(h('small', { class: 'hand-label', text: 'MAIN ' + (index + 1) + ' · MISE ' + entry.bet }));
      }
      handBox.append(cards);
      if (entry.result) {
        const outcome = (LABELS.result[entry.result] || entry.result) + ' ' +
          (entry.delta > 0 ? '+' : '') + entry.delta;
        handBox.append(h('small', { class: 'hand-result ' + (entry.delta > 0 ? 'positive' : entry.delta < 0 ? 'negative' : 'neutral'), text: outcome }));
      }
      hand.append(handBox);
    });

    let info;
    if (p.result) {
      const sign = p.delta > 0 ? '+' : '';
      info = `${p.total} pts · ${LABELS.result[p.result]} (${sign}${p.delta})`;
    } else if (p.total != null) {
      info = `${p.total} pts · ${isTurn ? 'à jouer' : LABELS.status[p.status] || ''}`;
    } else {
      info = LABELS.status[p.status] || '';
    }

    return h(
      'div',
      { class: classes.join(' ') },
      h('strong', {}, s.hostId === p.id ? '♛ ' : '', p.name, isMe ? h('em', { text: ' (toi)' }) : null),
      h('div', { class: 'chip-wallet' }, h('span', { class: 'chip-pile', text: '◉' }), h('strong', { text: p.chips.toLocaleString('fr-FR') + ' jetons' }), h('small', { text: 'MISE ' + p.bet })),
      hand,
      h('small', { class: 'seat-info', text: info + (p.connected ? '' : ' · hors ligne') }),
    );
  }

  function render(s) {
    state = s;
    $('gate').classList.add('hidden');
    $('hero').classList.add('hidden');
    $('table').classList.remove('hidden');
    $('roomcode').textContent = s.code;
    $('message').textContent = s.message;

    renderHand($('dealerhand'), 'dealer', s.dealer);
    $('dealervalue').textContent = s.dealerTotal != null ? `Total : ${s.dealerTotal}` : '';

    $('playerseats').replaceChildren(...s.players.map((p) => seatEl(p, s)));

    const mine = s.players.find((p) => me && p.id === me.id);
    const host = !!me && s.hostId === me.id;
    const myTurn = !!me && s.turn === me.id;

    $('betbox').classList.toggle('hidden', s.phase !== 'lobby');
    if (mine && document.activeElement !== $('bet')) $('bet').value = mine.bet;
    $('bet').max = Math.min(s.limits.max, mine ? mine.chips : s.limits.max);

    $('turnbox').classList.toggle('hidden', !myTurn);
    $('double').disabled = !(mine && mine.canDouble);
    $('split').disabled = !(mine && mine.canSplit);

    const ready = s.players.filter((p) => p.connected && p.chips > 0).length;
    $('start').classList.toggle('hidden', !(s.phase === 'lobby' && host));
    $('start').textContent = `Lancer la manche (${ready} joueur${ready > 1 ? 's' : ''})`;
    $('restart').classList.toggle('hidden', !(s.phase === 'finished' && host));
    $('waithost').classList.toggle('hidden', host || s.phase === 'playing');

    turnEndsAt = s.turnLeftMs != null ? performance.now() + s.turnLeftMs : null;
    updateTimer();
  }

  function updateTimer() {
    const box = $('timer');
    if (!state || turnEndsAt == null) {
      box.classList.add('hidden');
      return;
    }
    const left = Math.max(0, turnEndsAt - performance.now());
    box.classList.remove('hidden');
    $('timerfill').style.width = `${(left / state.turnMs) * 100}%`;
    $('timertext').textContent = `${Math.ceil(left / 1000)} s`;
    box.classList.toggle('urgent', left < 8000);
  }
  setInterval(updateTimer, 250);

  function showGate() {
    state = null;
    me = null;
    rendered.clear();
    session.del(SESSION_KEY);
    $('table').classList.add('hidden');
    $('gate').classList.remove('hidden');
    $('hero').classList.remove('hidden');
  }

  // ---------- événements UI ----------

  $('create').onclick = () => socket.emit('create', { name: pseudo() });
  $('join').onclick = () => socket.emit('join', { name: pseudo(), code: $('code').value });
  $('code').addEventListener('input', (e) => {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('join').click(); });
  $('name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') ($('code').value ? $('join') : $('create')).click();
  });

  $('copy').onclick = () => state && copy(state.code, 'Code copié');
  $('copylink').onclick = () =>
    state && copy(`${location.origin}/?room=${state.code}`, 'Lien copié');
  $('leave').onclick = () => {
    if (confirm('Quitter la table ?')) socket.emit('leave');
  };

  $('bet').addEventListener('change', () => socket.emit('bet', Number($('bet').value)));
  document.querySelectorAll('[data-bet]').forEach((btn) => {
    btn.onclick = () => {
      const amount = Number(btn.dataset.bet);
      $('bet').value = amount;
      socket.emit('bet', amount);
    };
  });

  $('start').onclick = () => socket.emit('start');
  $('hit').onclick = () => socket.emit('hit');
  $('stand').onclick = () => socket.emit('stand');
  $('double').onclick = () => socket.emit('double');
  $('split').onclick = () => socket.emit('split');
  $('restart').onclick = () => socket.emit('restart');

  // Raccourcis clavier : H = tirer, S = rester, D = doubler
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
    if ($('turnbox').classList.contains('hidden')) return;
    const key = e.key.toLowerCase();
    if (key === 'h') $('hit').click();
    else if (key === 's') $('stand').click();
    else if (key === 'd' && !$('double').disabled) $('double').click();
    else if (key === 'p' && !$('split').disabled) $('split').click();
  });

  // ---------- socket ----------

  socket.on('connect', () => {
    $('conn').classList.add('hidden');
    const saved = session.get(SESSION_KEY);
    if (saved) {
      try { socket.emit('resume', JSON.parse(saved)); } catch { session.del(SESSION_KEY); }
    }
  });
  socket.on('disconnect', () => $('conn').classList.remove('hidden'));

  socket.on('joined', (info) => {
    me = info;
    session.set(SESSION_KEY, JSON.stringify({ code: info.code, token: info.token }));
  });
  socket.on('resumeFailed', () => { if (me || session.get(SESSION_KEY)) showGate(); });
  socket.on('left', showGate);
  socket.on('state', render);
  socket.on('errorMsg', toast);

  // ---------- initialisation ----------

  $('name').value = local.get(NAME_KEY) || '';
  const roomParam = new URLSearchParams(location.search).get('room');
  if (roomParam) {
    $('code').value = roomParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    $('name').focus();
  }
})();
