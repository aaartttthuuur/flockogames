'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const socket = io();
  let state = null, myId = null, selected = new Set(), joined = false, lastRound = null;
  const entry = $('entry'), game = $('game');
  const notify = message => { const el=$('toast'); el.textContent=message; el.classList.add('show'); clearTimeout(notify.timer); notify.timer=setTimeout(()=>el.classList.remove('show'),2400); };
  const emit = (event,payload) => socket.emit(event,payload);
  const name = () => ($('playerName').value.trim().replace(/[<>]/g,'').slice(0,16) || 'Joueur');
  function showError(message) { $('entryError').textContent=message || ''; }
  function enter(payload) {
    myId=payload.id; joined=true; entry.classList.add('hidden'); $('publicLobby').classList.add('hidden'); game.classList.remove('hidden');
    $('codeLabel').textContent=payload.code; selected.clear();
  }
  $('createBtn').addEventListener('click',()=>{ showError(''); emit('presidentCreate',{name:name(),isPublic:$('publicRoom').checked}); });
  $('refreshRooms').addEventListener('click',()=>emit('presidentListRooms'));
  $('publicRoomList').addEventListener('click',e=>{
    const button=e.target.closest('[data-room-code]');
    if(!button)return;
    $('roomCode').value=button.dataset.roomCode;
    emit('presidentJoin',{name:name(),code:button.dataset.roomCode});
  });
  $('joinBtn').addEventListener('click',()=>{ showError(''); emit('presidentJoin',{name:name(),code:$('roomCode').value.trim().toUpperCase()}); });
  $('roomCode').addEventListener('input',e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);});
  $('startBtn').addEventListener('click',()=>emit('presidentStart'));
  $('playBtn').addEventListener('click',()=>{ if(selected.size && state?.phase==='playing') { emit('presidentPlay',[...selected]); selected.clear(); render(); } });
  $('cutBtn').addEventListener('click',()=>{ if(selected.size && state?.phase==='playing') { emit('presidentCutSquare',[...selected]); selected.clear(); render(); } });
  $('passBtn').addEventListener('click',()=>emit('presidentPass'));
  $('nextBtn').addEventListener('click',()=>emit('presidentNext'));
  $('leaveBtn').addEventListener('click',()=>{ emit('presidentLeave'); });
  $('copyCode').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(state.code);notify('Code copié.');}catch{notify('Code : '+state.code);}});
  socket.on('presidentJoined',enter);
  socket.on('connect',()=>emit('presidentListRooms'));
  socket.on('publicRooms',()=>{});
  socket.on('presidentPublicRooms',rooms=>{
    const list=$('publicRoomList');
    if(!Array.isArray(rooms)||!rooms.length){list.innerHTML='<p class="empty-rooms">Aucun salon public disponible. Crée la première table.</p>';return;}
    list.innerHTML=rooms.map(room=>'<article class="public-room"><div class="public-room-info"><div class="public-room-title">'+escapeHtml(room.title)+'</div><div class="public-room-meta">'+escapeHtml(room.host)+' · '+room.players+'/'+room.maxPlayers+' joueurs</div><div class="public-room-code">'+escapeHtml(room.code)+'</div></div><button class="secondary" data-room-code="'+escapeHtml(room.code)+'">Rejoindre</button></article>').join('');
  });
  socket.on('presidentError',message=>{ if(!joined) showError(message); else notify(message); });
  socket.on('presidentState',next=>{
    if (lastRound !== null && next.round !== lastRound) selected.clear();
    if (next.phase !== 'playing') selected.clear();
    lastRound=next.round;
    state=next;
    render();
  });
  socket.on('presidentLeft',()=>{joined=false;state=null;myId=null;selected.clear();lastRound=null;game.classList.add('hidden');entry.classList.remove('hidden');$('publicLobby').classList.remove('hidden');emit('presidentListRooms');showError('Tu as quitté le salon.');});
  socket.on('connect',()=>{});
  function render(){
    if(!state)return;
    $('roundLabel').textContent=state.phase==='lobby'?'EN ATTENTE':state.phase==='finished'?'MANCHE TERMINÉE':'MANCHE '+state.round;
    $('statusText').textContent=(state.revolution?'🔄 RÉVOLUTION (ordre inversé, le 3 est la plus forte) · ':'')+(state.orNothing?'⚠️ '+state.orNothing+' ou rien · ':'')+state.message;
    const me=state.players.find(p=>p.id===myId);
    $('players').innerHTML='';
    const count=state.players.length;
    state.players.forEach((p,i)=>{
      const angle=(Math.PI*2*i/count)-Math.PI/2, rx=innerWidth<700?39:39, ry=innerWidth<700?38:36;
      const x=50+Math.cos(angle)*rx, y=50+Math.sin(angle)*ry;
      const seat=document.createElement('div'); seat.className='player-seat'+(p.id===myId?' me':'')+(state.turn===p.id?' active':'');
      seat.style.left=x+'%';seat.style.top=y+'%';seat.style.transform='translate(-50%,-50%)';
      const role=p.role?'<div class="seat-role">'+p.role+'</div>':'';
      seat.innerHTML='<div class="avatar">'+escapeHtml(p.name.slice(0,1).toUpperCase())+'</div><div><div class="seat-name">'+escapeHtml(p.name)+(p.id===myId?' (toi)':'')+'</div><div class="seat-meta">'+(p.finished?'Terminé · '+(p.place+1)+'e':p.cardCount+' cartes')+'</div>'+role+'</div>';
      $('players').append(seat);
    });
    $('trick').innerHTML='';
    if(state.trick)state.trick.cards.forEach(c=>{const el=document.createElement('div');el.className='mini-card'+('♥♦'.includes(c.suit)?' red':'');el.textContent=c.rank+c.suit;$('trick').append(el);});
    const lobby=state.phase==='lobby', playing=state.phase==='playing', finished=state.phase==='finished';
    $('lobbyControls').classList.toggle('hidden',!lobby);
    $('playControls').classList.toggle('hidden',!playing);
    $('results').classList.toggle('hidden',!finished);
    $('startBtn').disabled=state.hostId!==myId || state.players.length<2;
    $('startBtn').textContent=state.players.length<2?'En attente d’un joueur…':'Lancer la partie';
    if(playing){
      const hand=me?.hand||[]; const handIds=new Set(hand.map(c=>c.id)); selected=new Set([...selected].filter(id=>handIds.has(id))); $('handCount').textContent=hand.length+' carte'+(hand.length>1?'s':'');
      $('hand').innerHTML='';
      hand.forEach((c,index)=>{
        const button=document.createElement('button');button.type='button';button.className='playing-card'+('♥♦'.includes(c.suit)?' red':'')+(selected.has(c.id)?' selected':'');
        const spread=hand.length>1?Math.min(11,Math.max(-11,(index-(hand.length-1)/2)*2.1)):0;
        button.style.setProperty('--fan-angle',spread+'deg');
        button.setAttribute('aria-pressed',String(selected.has(c.id)));button.setAttribute('aria-label',c.rank+' '+c.suit);
        button.innerHTML='<span class="rank">'+c.rank+'</span><span class="suit">'+c.suit+'</span><span class="rank">'+c.rank+'</span>';
        button.addEventListener('click',()=>{if(selected.has(c.id))selected.delete(c.id);else if(selected.size<4)selected.add(c.id);render();});
        $('hand').append(button);
      });
      const isTurn=state.turn===myId;
      $('playBtn').disabled=!isTurn||selected.size===0;
      $('passBtn').disabled=!isTurn||!state.trick||state.trick.playerId===myId;
      const canCut=(state.canCutSquare||[]).includes(myId), cutNeeded=state.trick?4-state.trick.cards.length:0;
      $('cutBtn').classList.toggle('hidden',!canCut);
      $('cutBtn').disabled=!canCut||selected.size!==cutNeeded;
      $('handHint').textContent=(state.canCutSquare||[]).includes(myId)?'Tu peux couper le tour : sélectionne les cartes pour compléter le carré.':isTurn?'À toi : sélectionne 1 à 4 cartes de même valeur.':'En attente du tour…';
    }
    if(finished){
      $('ranking').innerHTML=state.results.map(r=>'<li>'+escapeHtml(r.name)+' — '+escapeHtml(r.role)+'</li>').join('');
      $('nextBtn').classList.toggle('hidden',state.hostId!==myId);
    }
  }
  function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  window.addEventListener('beforeunload',()=>{if(joined)socket.emit('presidentLeave');});
})();