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
      waiting: 'Main suivante',
      out: 'Éliminé',
      ready: 'Prêt',
      active: 'À jouer',
      stood: 'Reste',
      busted: 'Brûlé',
      blackjack: 'Blackjack',
      allin: 'Tapis',
      folded: 'Couché',
      lost: 'Perdu',
    },
  };

  let state = null;
  let me = null; // { code, id, token }
  let turnEndsAt = null; // horloge locale (évite les écarts d'horloge avec le serveur)
  const rendered = new Map(); // nombre de cartes déjà affichées, pour n'animer que les nouvelles
  const oddsCache = { key: null, value: null };
  let publicRooms = [];
  let publicFilter = 'all';
  const revealedCards = new Set();
  let pokerRoundSeen = null;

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

  function pokerCardEl(card, key, animate = false, canToggle = true) {
    const shown = !!card && (!canToggle || revealedCards.has(key));
    const red = shown && (card.s === '♥' || card.s === '♦');
    const button = h('button', {
      class: 'playing-card poker-hole-card' + (shown ? (red ? ' red' : '') : ' back') + (animate ? ' new' : ''),
      type: 'button',
      'aria-pressed': String(shown),
      'aria-label': shown ? (card.r + ' de ' + card.s) : (card ? 'Carte privée — touche R ou clique pour révéler' : 'Carte adverse masquée'),
      title: shown ? 'Carte visible' : (card ? 'Cliquer ou appuyer sur R pour révéler' : 'Carte adverse masquée')
    });
    if (shown) {
      button.append(h('span', { text: card.r }), h('span', { class: 'suit', text: card.s }));
    } else {
      button.append(h('span', { class: 'card-back-mark', text: 'F' }));
    }
    if (card && canToggle) button.addEventListener('click', () => {
      if (revealedCards.has(key)) revealedCards.delete(key);
      else revealedCards.add(key);
      button.replaceWith(pokerCardEl(card, key, false, canToggle));
    });
    else if (!card) button.disabled = true;
    return button;
  }

  function pokerSeatEl(p, s, seatIndex, seatCount) {
    const isMe = me && p.id === me.id;
    const isTurn = s.turn === p.id;
    const classes = ['seat', 'poker-seat'];
    if (isMe) classes.push('me');
    if (isTurn) classes.push('active');
    if (!p.connected) classes.push('offline');
    if (p.status === 'folded') classes.push('is-folded');
    if (p.status === 'out') classes.push('is-out');
    if (p.lastResult === 'win' || p.lastResult === 'split-pot') classes.push('res-win');

    const cards = h('div', { class: 'poker-hole-cards' });
    for (let i=0;i<2;i++) {
      const card = p.holeCards && p.holeCards[i] ? p.holeCards[i] : null;
      const key = [s.code, s.round, p.id, i].join(':');
      cards.append(pokerCardEl(card, key, false, p.id === me?.id));
    }

    const status = p.lastWin > 0
      ? 'Gagné +' + p.lastWin
      : (LABELS.status[p.status] || p.status || '');
    const angle = seatCount > 1 ? (90 - 360 * (seatCount - 1) / seatCount + seatIndex * 360 / seatCount) : 90;
    const left = 50 + 43 * Math.cos(angle * Math.PI / 180);
    const top = 50 + 36 * Math.sin(angle * Math.PI / 180);
    return h('div', { class: classes.join(' '), style: 'left:' + left.toFixed(2) + '%;top:' + top.toFixed(2) + '%' },
      h('strong', {}, p.isDealer ? 'D ' : '', p.name, isMe ? h('em', { text: ' (toi)' }) : null),
      h('div', { class: 'chip-wallet' },
        h('span', { class: 'chip-pile', text: '◉' }),
        h('strong', { text: p.chips.toLocaleString('fr-FR') + ' jetons' }),
        h('small', { text: 'DANS LE POT ' + (p.contribution || 0) })
      ),
      cards,
      h('small', { class: 'seat-info', text: status + (p.streetBet ? ' · Mise ' + p.streetBet : '') + (p.connected ? '' : ' · hors ligne') })
    );
  }

  // ---------- rendu ----------

  const ODDS_RANK = { A:14, K:13, Q:12, J:11, '10':10, '9':9, '8':8, '7':7, '6':6, '5':5, '4':4, '3':3, '2':2 };
  const ODDS_SUITS = ['♠','♥','♦','♣'];
  const ODDS_RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];

  function comparePokerRanks(a, b) {
    for (let i=0; i<Math.max(a.length,b.length); i++) {
      const diff = (a[i] || 0) - (b[i] || 0);
      if (diff) return diff;
    }
    return 0;
  }

  function scoreFive(cards) {
    const values = cards.map(c => ODDS_RANK[c.r]).sort((a,b) => b-a);
    const counts = new Map();
    for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
    const groups = [...counts.entries()].sort((a,b) => b[1]-a[1] || b[0]-a[0]);
    const flush = cards.every(c => c.s === cards[0].s);
    const unique = [...new Set(values)].sort((a,b) => b-a);
    let straight = 0;
    for (let i=0; i<=unique.length-5; i++) {
      if (unique[i] - unique[i+4] === 4) { straight = unique[i]; break; }
    }
    if (unique.includes(14) && [5,4,3,2].every(v => unique.includes(v))) straight = Math.max(straight,5);
    if (flush && straight) return [8,straight];
    if (groups[0][1] === 4) return [7,groups[0][0],groups[1][0]];
    if (groups[0][1] === 3 && groups[1][1] === 2) return [6,groups[0][0],groups[1][0]];
    if (flush) return [5,...values];
    if (straight) return [4,straight];
    if (groups[0][1] === 3) return [3,groups[0][0],...groups.slice(1).map(g=>g[0]).sort((a,b)=>b-a)];
    if (groups[0][1] === 2 && groups[1][1] === 2) {
      const pairs = [groups[0][0],groups[1][0]].sort((a,b)=>b-a);
      return [2,...pairs,groups[2][0]];
    }
    if (groups[0][1] === 2) return [1,groups[0][0],...groups.slice(1).map(g=>g[0]).sort((a,b)=>b-a)];
    return [0,...values];
  }

  function bestSeven(cards) {
    let best = null;
    for (let a=0;a<cards.length-4;a++)
      for (let b=a+1;b<cards.length-3;b++)
        for (let c=b+1;c<cards.length-2;c++)
          for (let d=c+1;d<cards.length-1;d++)
            for (let e=d+1;e<cards.length;e++) {
              const score = scoreFive([cards[a],cards[b],cards[c],cards[d],cards[e]]);
              if (!best || comparePokerRanks(score,best)>0) best=score;
            }
    return best;
  }

  function estimatePokerOdds(hole, board, opponentCount, iterations = 240) {
    if (!hole || hole.length !== 2 || opponentCount < 1) return { win:100, equity:100, tie:0 };
    const known = new Set([...hole,...board].map(c => c.r + c.s));
    const baseDeck = [];
    for (const suit of ODDS_SUITS) for (const rank of ODDS_RANKS) {
      const card = { r:rank, s:suit };
      if (!known.has(rank + suit)) baseDeck.push(card);
    }
    const drawCount = opponentCount * 2 + (5 - board.length);
    if (baseDeck.length < drawCount) return null;
    let outrightWins = 0, splitPots = 0, equity = 0;
    const ownHole = hole.slice();
    for (let trial=0; trial<iterations; trial++) {
      const deck = baseDeck.slice();
      for (let i=0;i<drawCount;i++) {
        const j = i + Math.floor(Math.random() * (deck.length-i));
        [deck[i],deck[j]] = [deck[j],deck[i]];
      }
      let cursor = 0;
      const rivals = [];
      for (let i=0;i<opponentCount;i++) rivals.push([deck[cursor++],deck[cursor++]]);
      const finalBoard = board.concat(deck.slice(cursor,cursor + (5-board.length)));
      const ownRank = bestSeven(ownHole.concat(finalBoard));
      const rivalRanks = rivals.map(hand => bestSeven(hand.concat(finalBoard)));
      const bestRival = rivalRanks.reduce((best,rank) => comparePokerRanks(rank,best)>0 ? rank : best, rivalRanks[0]);
      const comparison = comparePokerRanks(ownRank,bestRival);
      if (comparison > 0) {
        outrightWins++;
        equity++;
      } else if (comparison === 0) {
        splitPots++;
        const tiedWinners = 1 + rivalRanks.filter(rank => comparePokerRanks(rank,ownRank) === 0).length;
        equity += 1 / tiedWinners;
      }
    }
    return {
      win: outrightWins / iterations * 100,
      equity: equity / iterations * 100,
      tie: splitPots / iterations * 100
    };
  }

  function pokerOddsFor(s, mine) {
    const panel = $('pokerOdds');
    if (!panel) return;
    if (!mine || !mine.holeCards || mine.holeCards.length !== 2 || s.phase !== 'playing') {
      panel.classList.add('hidden');
      return;
    }
    const rivals = s.players.filter(p => p.id !== mine.id && p.cardCount === 2 &&
      !['folded','out','waiting'].includes(p.status));
    if (!rivals.length) {
      panel.classList.remove('hidden');
      panel.textContent = 'Probabilité de victoire : 100 % · Aucun adversaire encore en jeu';
      return;
    }
    const board = s.board || [];
    const key = [s.round, mine.holeCards.map(c=>c.r+c.s).join(','), board.map(c=>c.r+c.s).join(','), rivals.length].join('|');
    if (oddsCache.key !== key) {
      oddsCache.key = key;
      // Les simulations synchrones sont limitées sur tactile pour éviter
      // de bloquer le thread d'interface des téléphones.
      const touchDevice = (navigator.maxTouchPoints || 0) > 0 ||
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      oddsCache.value = estimatePokerOdds(mine.holeCards, board, rivals.length, touchDevice ? 70 : 240);
    }
    const odds = oddsCache.value;
    panel.classList.remove('hidden');
    if (!odds) {
      panel.textContent = 'Probabilités indisponibles pour cette configuration.';
      return;
    }
    const phaseLabel = board.length < 3 ? 'préflop' : board.length === 3 ? 'après le flop' : board.length === 4 ? 'après le turn' : 'après la river';
    panel.replaceChildren(
      h('span', { class:'odds-label', text:'CHANCE ESTIMÉE DE GAGNER' }),
      h('strong', { class:'odds-value', text:odds.win.toFixed(1).replace('.',',') + ' %' }),
      h('span', { class:'odds-detail', text:'Équité du pot ' + odds.equity.toFixed(1).replace('.',',') + ' % · Partage ' + odds.tie.toFixed(1).replace('.',',') + ' % · ' + phaseLabel })
    );
  }

  function seatEl(p, s) {
    if (s.gameType === 'poker') return pokerSeatEl(p, s);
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
    const isPoker = s.gameType === 'poker';
    if (isPoker && pokerRoundSeen !== s.round) {
      revealedCards.clear();
      pokerRoundSeen = s.round;
    }
    $('table').classList.toggle('poker-mode', isPoker);
    $('gameEyebrow').textContent = isPoker ? 'TEXAS HOLD’EM · TABLE PUBLIQUE OU PRIVÉE' : 'BLACKJACK · TABLE PUBLIQUE OU PRIVÉE';
    $('gameTitle').textContent = isPoker ? 'Poker' : 'Blackjack';
    $('dealer').classList.toggle('hidden', isPoker);
    $('communityBoard').classList.toggle('hidden', !isPoker);
    $('tableFoot').textContent = isPoker
      ? 'TEXAS HOLD’EM · 2 CARTES PRIVÉES · BLINDES 10 / 20 · LES CARTES SONT MASQUÉES JUSQU’AU CLIC'
      : 'BLACKJACK CLUB · 21 · AS = 1 OU 11 · BLACKJACK PAIE 3:2';

    if (isPoker) {
      renderHand($('boardhand'), 'community:' + s.round, s.board || []);
      $('potValue').textContent = Number(s.pot || 0).toLocaleString('fr-FR');
      $('pokerStage').textContent = ({ preflop:'PRÉFLOP', flop:'FLOP', turn:'TURN', river:'RIVER', showdown:'ABATTAGE' })[s.stage] || 'EN ATTENTE';
    } else {
      renderHand($('dealerhand'), 'dealer', s.dealer);
      $('dealervalue').textContent = s.dealerTotal != null ? `Total : ${s.dealerTotal}` : '';
    }

    if (isPoker) {
      const ordered = s.players.filter(p => p.id !== me?.id);
      const mineAtSeat = s.players.find(p => me && p.id === me.id);
      if (mineAtSeat) ordered.push(mineAtSeat);
      $('playerseats').replaceChildren(...ordered.map((p,i) => pokerSeatEl(p,s,i,ordered.length)));
      pokerOddsFor(s,mineAtSeat);
    } else {
      $('playerseats').replaceChildren(...s.players.map((p) => seatEl(p, s)));
      $('pokerOdds').classList.add('hidden');
    }

    const mine = s.players.find((p) => me && p.id === me.id);
    const host = !!me && s.hostId === me.id;
    const myTurn = !!me && s.turn === me.id;

    $('betbox').classList.toggle('hidden', isPoker || s.phase !== 'lobby');
    if (!isPoker && mine && document.activeElement !== $('bet')) $('bet').value = mine.bet;
    $('bet').max = Math.min(s.limits.max, mine ? mine.chips : s.limits.max);

    $('turnbox').classList.toggle('hidden', isPoker || !myTurn);
    $('pokerTurnbox').classList.toggle('hidden', !isPoker || !myTurn);
    $('double').disabled = !(mine && mine.canDouble);
    $('split').disabled = !(mine && mine.canSplit);

    if (isPoker && myTurn) {
      $('pokerCheckCall').textContent = s.toCall > 0 ? 'Suivre ' + s.toCall : 'Check';
      $('pokerRaise').min = s.minRaiseTo || 1;
      $('pokerRaise').max = s.maxRaiseTo || 0;
      if (document.activeElement !== $('pokerRaise') && s.maxRaiseTo) {
        $('pokerRaise').value = Math.min(s.maxRaiseTo, s.minRaiseTo || s.maxRaiseTo);
      }
      $('pokerRaiseBtn').disabled = !s.maxRaiseTo || s.maxRaiseTo <= s.currentBet;
    }

    const ready = s.players.filter((p) => p.connected && p.chips > 0).length;
    $('start').classList.toggle('hidden', !(s.phase === 'lobby' && host));
    $('start').disabled = isPoker && ready < 2;
    $('start').textContent = isPoker ? 'Distribuer les cartes (' + ready + '/2 min.)' : `Lancer la manche (${ready} joueur${ready > 1 ? 's' : ''})`;
    $('restart').classList.toggle('hidden', !(s.phase === 'finished' && host));
    $('restart').textContent = isPoker ? 'Main suivante' : 'Nouvelle manche';
    $('waithost').classList.toggle('hidden', host || s.phase === 'playing');
    window.FlockoJackUX?.sync();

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

  function toggleMyHoleCards() {
    if (!state || state.gameType !== 'poker' || !me) return;
    const mine = state.players.find(p => p.id === me.id);
    if (!mine || !mine.holeCards || mine.holeCards.length !== 2) return;
    const keys = [0,1].map(i => [state.code,state.round,mine.id,i].join(':'));
    const fullyVisible = keys.every(key => revealedCards.has(key));
    keys.forEach(key => fullyVisible ? revealedCards.delete(key) : revealedCards.add(key));
    render(state);
  }

  function renderPublicRooms() {
    const container = $('publicRooms');
    if (!container) return;
    const visible = publicRooms.filter(room => publicFilter === 'all' || room.gameType === publicFilter);
    container.replaceChildren();
    if (!visible.length) {
      container.append(h('p', { class: 'empty-rooms', text: publicRooms.length
        ? 'Aucun salon ouvert pour ce jeu.'
        : 'Aucun salon public pour le moment. Crée la première table.' }));
      return;
    }
    for (const room of visible) {
      const isPoker = room.gameType === 'poker';
      const full = room.players >= room.maxPlayers;
      const status = room.phase === 'playing' ? (isPoker ? 'EN COURS · ' + (room.stage || '').toUpperCase() : 'MANCHE EN COURS') : 'EN ATTENTE';
      const card = h('div', { class: 'public-room-card' + (full ? ' room-full' : '') },
        h('div', { class: 'room-game-icon', text: isPoker ? '♠' : '21' }),
        h('div', { class: 'room-details' },
          h('strong', { text: room.title }),
          h('small', { text: 'Salon ' + room.code + ' · Hôte : ' + room.host }),
          h('small', { class: 'room-status', text: status })
        ),
        h('div', { class: 'room-count', text: room.players + '/' + room.maxPlayers }),
        h('button', { class: 'room-join', type: 'button', disabled: full, text: full ? 'Complet' : 'Rejoindre' })
      );
      card.querySelector('.room-join').addEventListener('click', () => {
        $('code').value = room.code;
        socket.emit('join', { name: pseudo(), code: room.code });
      });
      container.append(card);
    }
  }

  function showGate() {
    state = null;
    me = null;
    rendered.clear();
    revealedCards.clear();
    session.del(SESSION_KEY);
    $('table').classList.add('hidden');
    $('gate').classList.remove('hidden');
    $('hero').classList.remove('hidden');
  }

  // ---------- événements UI ----------

  $('create').onclick = () => socket.emit('create', { name: pseudo(), gameType: $('gameChoice').value, isPublic: $('isPublic').checked });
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
    state && copy(`${location.origin}/jack/?room=${state.code}`, 'Lien copié');
  $('leave').onclick = () => {
    if (confirm('Quitter la table ?')) socket.emit('leave');
  };

  $('bet').addEventListener('change', () => socket.emit('bet', Number($('bet').value)));
  document.querySelectorAll('[data-bet]').forEach((btn) => {
    btn.onclick = () => {
      const amount = Number(btn.dataset.bet);
      $('bet').value = amount;
      socket.emit('bet', amount);
      window.FlockoJackUX?.sync();
    };
  });

  $('start').onclick = () => socket.emit('start');
  $('hit').onclick = () => socket.emit('hit');
  $('stand').onclick = () => socket.emit('stand');
  $('double').onclick = () => socket.emit('double');
  $('split').onclick = () => socket.emit('split');
  $('restart').onclick = () => socket.emit('restart');
  $('pokerFold').onclick = () => socket.emit('pokerAction', { action:'fold' });
  $('pokerCheckCall').onclick = () => socket.emit('pokerAction', { action:'checkcall' });
  $('pokerRaiseBtn').onclick = () => socket.emit('pokerAction', { action:'raise', amount:Number($('pokerRaise').value) });
  document.querySelectorAll('[data-raise-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!state || state.gameType !== 'poker') return;
      const min = Number(state.minRaiseTo || (state.currentBet + state.minRaise || 20));
      const max = Number(state.maxRaiseTo || 0);
      const bb = Number(state.bigBlind || 20);
      const pot = Number(state.pot || 0);
      let target = min;
      switch (btn.dataset.raisePreset) {
        case '2bb': target = Math.max(min, 2 * bb); break;
        case '3bb': target = Math.max(min, 3 * bb); break;
        case 'pot': target = Math.max(min, Number(state.currentBet || 0) + pot + 2 * Number(state.toCall || 0)); break;
        case 'allin': target = max; break;
      }
      $('pokerRaise').value = Math.min(max || target, Math.max(min, target));
    });
  });

  document.querySelectorAll('[data-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      publicFilter = btn.dataset.filter;
      document.querySelectorAll('[data-filter]').forEach(item => item.classList.toggle('selected', item === btn));
      renderPublicRooms();
    });
  });
  $('refreshRooms').onclick = () => socket.emit('listRooms');

  // Raccourcis clavier : H = tirer, S = rester, D = doubler
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
    const key = e.key.toLowerCase();
    const pokerRevealShortcut = key === 'r' && state && state.gameType === 'poker';
    if ($('turnbox').classList.contains('hidden') && !pokerRevealShortcut) return;
    if (pokerRevealShortcut) toggleMyHoleCards();
    else if (key === 'h') $('hit').click();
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
    socket.emit('listRooms');
  });
  socket.on('disconnect', () => $('conn').classList.remove('hidden'));

  socket.on('joined', (info) => {
    me = info;
    session.set(SESSION_KEY, JSON.stringify({ code: info.code, token: info.token }));
  });
  socket.on('resumeFailed', () => { if (me || session.get(SESSION_KEY)) showGate(); });
  socket.on('left', showGate);
  socket.on('state', render);
  socket.on('publicRooms', (rooms) => { publicRooms = Array.isArray(rooms) ? rooms : []; renderPublicRooms(); });
  socket.on('errorMsg', toast);

  // ---------- initialisation ----------

  $('name').value = local.get(NAME_KEY) || '';
  const roomParam = new URLSearchParams(location.search).get('room');
  if (roomParam) {
    $('code').value = roomParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    $('name').focus();
  }
})();
