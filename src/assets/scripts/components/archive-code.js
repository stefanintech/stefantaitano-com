const blocks = document.querySelectorAll('.next-archive__notes pre');

function updateFocus() {
  for (const block of blocks) {
    if (block.scrollWidth > block.clientWidth) block.setAttribute('tabindex', '0');
    else block.removeAttribute('tabindex');
  }
}

updateFocus();
window.addEventListener('resize', updateFocus);
document.fonts?.ready.then(updateFocus);
