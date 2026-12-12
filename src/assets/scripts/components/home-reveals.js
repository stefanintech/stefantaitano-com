const desktop = matchMedia('(min-width: 68rem) and (hover: hover) and (pointer: fine)');
const art = new Map([...document.querySelectorAll('.home-hello [data-reveal]')].map(el => [el.dataset.reveal, el]));
const scene = art.get('places');
let active;
let input;

function clear() {
  if (active) delete active.dataset.revealed;
  active = undefined;
  input = undefined;
}

function reveal(key, source) {
  if (!desktop.matches) return;
  const next = art.get(key);
  if (next !== active) {
    clear();
    active = next;
    if (active) active.dataset.revealed = '';
  }
  input = source;
}

for (const link of document.querySelectorAll('.home-para [data-door]')) {
  link.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'touch') reveal(link.dataset.door, event.pointerId);
  });
  link.addEventListener('pointerleave', event => {
    if (input === event.pointerId && active === art.get(link.dataset.door)) clear();
  });
  link.addEventListener('focus', () => {
    if (link.matches(':focus-visible')) reveal(link.dataset.door, 'keyboard');
  });
  link.addEventListener('blur', () => {
    if (input === 'keyboard' && active === art.get(link.dataset.door)) clear();
  });
}

// Reveals start only on entry or focus, so Escape can dismiss them while either stays put.
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') clear();
});
window.addEventListener('blur', clear);

function syncMode() {
  clear();
  if (desktop.matches) scene?.setAttribute('aria-hidden', 'true');
  else scene?.removeAttribute('aria-hidden');
}

desktop.addEventListener('change', syncMode);
syncMode();
