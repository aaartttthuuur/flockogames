(() => {
  'use strict';
  if (window.__infectionKnifeMounted) return;
  window.__infectionKnifeMounted = true;

  const style = document.createElement('style');
  style.textContent = [
    '#infection-held-knife{position:fixed;z-index:9998;right:max(2vw,18px);bottom:-3vh;width:clamp(190px,25vw,390px);height:clamp(250px,37vw,470px);pointer-events:none;transform-origin:78% 88%;filter:drop-shadow(0 18px 15px rgba(0,0,0,.42));animation:infectionKnifeIdle 3.2s ease-in-out infinite;will-change:transform}',
    '#infection-held-knife svg{width:100%;height:100%;overflow:visible}',
    '#infection-held-knife .knife-blade{fill:url(#knifeSteel);stroke:#aab7c2;stroke-width:1.5}',
    '#infection-held-knife .knife-edge{fill:#e8eef2;opacity:.9}',
    '#infection-held-knife .knife-handle{fill:#292d31;stroke:#111518;stroke-width:2}',
    '#infection-held-knife .knife-grip{fill:none;stroke:#687078;stroke-width:3;stroke-linecap:round;opacity:.8}',
    '#infection-held-knife .knife-guard{fill:#171b1e;stroke:#596168;stroke-width:2}',
    '#infection-held-knife .knife-hand{fill:url(#handTone);stroke:#815d4b;stroke-width:2}',
    '#infection-held-knife.is-slashing{animation:infectionKnifeSlash .34s cubic-bezier(.2,.8,.25,1) both}',
    '@keyframes infectionKnifeIdle{0%,100%{transform:translate3d(0,0,0) rotate(-2deg)}50%{transform:translate3d(-4px,-7px,0) rotate(0)}}',
    '@keyframes infectionKnifeSlash{0%{transform:translate(0,0) rotate(0) scale(1)}35%{transform:translate(-42px,38px) rotate(-27deg) scale(1.06)}100%{transform:translate(16px,-20px) rotate(13deg) scale(.98)}}',
    '@media(max-width:650px){#infection-held-knife{right:-12px;bottom:-6vh;width:210px;height:270px}}',
    '@media(prefers-reduced-motion:reduce){#infection-held-knife{animation:none}}'
  ].join('\n');
  document.head.appendChild(style);

  const weapon = document.createElement('div');
  weapon.id = 'infection-held-knife';
  weapon.setAttribute('aria-hidden', 'true');
  weapon.innerHTML = '<svg viewBox="0 0 300 390" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="knifeSteel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f5f7"/><stop offset=".38" stop-color="#9daab4"/><stop offset=".72" stop-color="#dce3e8"/><stop offset="1" stop-color="#66737e"/></linearGradient><linearGradient id="handTone" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d6a98d"/><stop offset="1" stop-color="#986b56"/></linearGradient></defs><g transform="translate(22 4) rotate(12 150 190)"><path class="knife-blade" d="M142 22Q151 8 164 0L181 154L155 181L135 154Z"/><path class="knife-edge" d="M164 4L181 154L155 181L160 150Z"/><path d="M142 22L155 181" fill="none" stroke="#f8fbfd" stroke-width="2" opacity=".8"/><path class="knife-guard" d="M111 169Q151 156 190 169L195 184Q151 176 106 187Z"/><path class="knife-handle" d="M132 181L171 181L180 295Q153 315 123 295Z"/><path class="knife-grip" d="M128 205L174 211M126 226L176 232M126 248L178 254M128 270L178 276"/><path d="M139 187L164 187" stroke="#aab1b7" stroke-width="3"/><path class="knife-hand" d="M112 278Q126 266 140 278L157 294Q170 300 178 316L192 346Q198 362 184 370Q172 376 160 363L135 338Q122 333 112 320L99 302Q94 290 112 278Z"/><path class="knife-hand" d="M105 292Q92 284 84 295Q79 306 91 318L116 341Q127 350 138 339L130 322Z"/><path d="M145 315Q158 329 171 343" fill="none" stroke="#805743" stroke-width="3" stroke-linecap="round" opacity=".65"/></g></svg>';
  document.body.appendChild(weapon);

  let reset;
  const slash = () => {
    weapon.classList.remove('is-slashing');
    void weapon.offsetWidth;
    weapon.classList.add('is-slashing');
    clearTimeout(reset);
    reset = setTimeout(() => weapon.classList.remove('is-slashing'), 380);
  };
  window.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (event.target.closest && event.target.closest('button,input,textarea,select,a,[role="button"]')) return;
    slash();
  }, { passive: true });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyF' && !event.repeat) slash();
  });
})();