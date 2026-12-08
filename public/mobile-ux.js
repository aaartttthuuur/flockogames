(() => {
  'use strict';
  const path = location.pathname;
  const isInfection = /^\/infection\/?(?:index\.html)?$/.test(path);
  const isFoot = /^\/infection\/foot\/?(?:index\.html)?$/.test(path);
  // commandes tactiles seulement sur téléphone / tablette : un PC à écran tactile (avec souris ou pavé tactile) joue à la souris
  const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const touchOnly = matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches;
  const mobile = phone || touchOnly || (navigator.maxTouchPoints > 0 && innerWidth < 800 && !matchMedia('(any-pointer:fine)').matches);
  if (!isInfection || !mobile) return;   // Ragdoll Foot (/infection/foot/) gère lui-même le tactile

  document.documentElement.classList.add('flocko-touch');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'mobile-controls-toggle';
  toggle.textContent = 'Masquer les commandes';
  toggle.setAttribute('aria-expanded', 'true');
  document.body.appendChild(toggle);

  const ui = document.createElement('div');
  ui.className = 'mobile-touch-ui';
  document.body.appendChild(ui);
  // Les commandes ne s'affichent qu'en pleine partie : dans les menus (accueil, salon, pause, casier, paramètres,
  // écran de fin) elles recouvraient les boutons et bloquaient les clics.
  if (isInfection) {
    const MENUS = ['screen-menu', 'screen-create', 'screen-join', 'screen-lobby', 'pause', 'screen-settings', 'locker', 'end'];
    let wasMenu = null;
    const sync = () => {
      const menu = MENUS.some(id => { const el = document.getElementById(id); return el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none'; });
      if (menu === wasMenu) return; wasMenu = menu;
      ui.style.display = menu ? 'none' : ''; toggle.style.display = menu ? 'none' : '';
      if (menu) for (const code of [...pressed]) key(code, false);
    };
    setInterval(sync, 250); setTimeout(sync, 0);
  }

  const pressed = new Set();
  function key(code, down) {
    if (down && pressed.has(code)) return;
    if (!down && !pressed.has(code)) return;
    if (down) pressed.add(code); else pressed.delete(code);
    const keyName = ({KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',Space:' ',ShiftLeft:'Shift',KeyR:'r',KeyE:'e',ArrowUp:'ArrowUp',ArrowDown:'ArrowDown',ArrowLeft:'ArrowLeft',ArrowRight:'ArrowRight'})[code] || code;
    const event = new KeyboardEvent(down ? 'keydown' : 'keyup', {key:keyName,code,bubbles:true,cancelable:true});
    document.dispatchEvent(event);
  }
  function bindHold(element, code) {
    element.addEventListener('pointerdown', e => {e.preventDefault();element.setPointerCapture?.(e.pointerId);key(code,true)});
    const release = e => {e.preventDefault();key(code,false)};
    element.addEventListener('pointerup',release);
    element.addEventListener('pointercancel',release);
    element.addEventListener('lostpointercapture',()=>key(code,false));
    element.addEventListener('contextmenu',e=>e.preventDefault());
  }

  if (isFoot) {
    const dpad=document.createElement('div');dpad.className='mobile-dpad';
    [['up','↑','ArrowUp'],['left','←','ArrowLeft'],['down','↓','ArrowDown'],['right','→','ArrowRight']].forEach(([dir,label,code])=>{
      const b=document.createElement('button');b.type='button';b.dataset.dir=dir;b.textContent=label;dpad.appendChild(b);bindHold(b,code);
    });
    const action=document.createElement('button');action.type='button';action.className='mobile-action primary mobile-foot-action';action.textContent='TIRER';
    bindHold(action,'Space');
    ui.append(dpad,action);
  } else {
    const stick=document.createElement('div');stick.className='mobile-stick';
    const knob=document.createElement('div');knob.className='mobile-stick-knob';stick.appendChild(knob);
    ui.appendChild(stick);
    const actions=document.createElement('div');actions.className='mobile-actions';
    const fire=document.createElement('button');fire.type='button';fire.className='mobile-action primary';fire.textContent='TIRER';
    const jump=document.createElement('button');jump.type='button';jump.className='mobile-action';jump.textContent='SAUT';
    const sprint=document.createElement('button');sprint.type='button';sprint.className='mobile-action';sprint.textContent='SPRINT';
    const reload=document.createElement('button');reload.type='button';reload.className='mobile-action';reload.textContent='RELOAD';
    actions.append(fire,jump,sprint,reload);ui.appendChild(actions);
    bindHold(jump,'Space');bindHold(sprint,'ShiftLeft');bindHold(reload,'KeyR');
    const canvas=()=>document.querySelector('canvas');
    fire.addEventListener('pointerdown',e=>{e.preventDefault();const c=canvas();if(c){c.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,button:0,buttons:1}));c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',button:0,buttons:1}));}});
    const releaseFire=()=>{const c=canvas();if(c){c.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:0,buttons:0}));c.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',button:0,buttons:0}));}};
    fire.addEventListener('pointerup',releaseFire);fire.addEventListener('pointercancel',releaseFire);
    let activeStick=null;
    const axes={x:0,y:0};
    function updateStick(e){
      const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
      const dx=e.clientX-cx,dy=e.clientY-cy,max=r.width*.34,len=Math.hypot(dx,dy),scale=len>max?max/len:1;
      const x=dx*scale,y=dy*scale;knob.style.transform='translate(calc(-50% + '+x+'px),calc(-50% + '+y+'px))';
      const nx=x/max,ny=y/max;
      const next={x:Math.abs(nx)>.28?(nx>0?1:-1):0,y:Math.abs(ny)>.28?(ny>0?1:-1):0};
      if(next.y!==axes.y){key('KeyW',next.y<0);key('KeyS',next.y>0);axes.y=next.y}
      if(next.x!==axes.x){key('KeyA',next.x<0);key('KeyD',next.x>0);axes.x=next.x}
    }
    function clearStick(){activeStick=null;knob.style.transform='translate(-50%,-50%)';key('KeyW',false);key('KeyA',false);key('KeyS',false);key('KeyD',false);axes.x=0;axes.y=0}
    stick.addEventListener('pointerdown',e=>{e.preventDefault();activeStick=e.pointerId;stick.setPointerCapture(e.pointerId);updateStick(e)});
    stick.addEventListener('pointermove',e=>{if(activeStick===e.pointerId)updateStick(e)});
    stick.addEventListener('pointerup',clearStick);stick.addEventListener('pointercancel',clearStick);

    let lookPointer=null,lastX=0,lastY=0;
    document.addEventListener('pointerdown',e=>{
      if(e.pointerType!=='touch'||lookPointer!==null||e.clientX<innerWidth*.48||e.target.closest('.mobile-touch-ui,.mobile-controls-toggle,button,a,input,select,textarea'))return;
      lookPointer=e.pointerId;lastX=e.clientX;lastY=e.clientY;
    },{passive:false});
    document.addEventListener('pointermove',e=>{
      if(e.pointerId!==lookPointer)return;
      e.preventDefault();
      const dx=e.clientX-lastX,dy=e.clientY-lastY;lastX=e.clientX;lastY=e.clientY;
      const target=canvas()||document;
      const move=new MouseEvent('mousemove',{bubbles:true,cancelable:true,clientX:e.clientX,clientY:e.clientY});
      Object.defineProperty(move,'movementX',{value:dx});Object.defineProperty(move,'movementY',{value:dy});
      target.dispatchEvent(move);
    },{passive:false});
    const stopLook=e=>{if(e.pointerId===lookPointer)lookPointer=null};
    document.addEventListener('pointerup',stopLook);document.addEventListener('pointercancel',stopLook);
    const hint=document.createElement('div');hint.className='mobile-look-hint';hint.textContent='GLISSER POUR REGARDER';ui.appendChild(hint);
  }

  toggle.addEventListener('click',()=>{
    const hidden=!ui.hidden;ui.hidden=hidden;
    toggle.textContent=hidden?'Afficher les commandes':'Masquer les commandes';
    toggle.setAttribute('aria-expanded',String(!hidden));
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){for(const code of [...pressed])key(code,false)}});
  window.addEventListener('blur',()=>{for(const code of [...pressed])key(code,false)});
})();