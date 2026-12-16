const controls = document.querySelector('[role="search"]');
const query = document.querySelector('#query');
const clear = document.querySelector('#clear');
const count = document.querySelector('#count');
const results = document.querySelector('#results');

function normalize(text) {
  return text.toLowerCase().replace(/['’]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Keep the original order for equal ranks and for clearing the field.
const groups = Array.from(results.children, section => {
  const list = section.querySelector('ul');
  const items = Array.from(list.children, row => {
    const title = normalize(row.querySelector('a').textContent);
    const keywords = normalize(row.querySelector('small').textContent + ' ' + (row.dataset.words || ''));
    return {row, title, keywords};
  });
  return {section, list, items};
});

// Leave focused links attached when returning to an already filtered page.
function reorder(parent, children) {
  if (children.some((child, index) => parent.children[index] !== child)) {
    parent.replaceChildren(...children);
  }
}

function filter() {
  const term = normalize(query.value);
  let total = 0;
  const primary = [];
  const secondary = [];
  for (const {section, list, items} of groups) {
    const titles = [];
    const others = [];
    for (const {row, title, keywords} of items) {
      const match = title.includes(term);
      row.hidden = !match && !keywords.includes(term);
      if (!row.hidden) total++;
      (match ? titles : others).push(row);
    }
    section.hidden = items.every(item => item.row.hidden);
    reorder(list, [...titles, ...others]);
    (titles.length ? primary : secondary).push(section);
  }
  reorder(results, [...primary, ...secondary]);
  clear.disabled = !query.value;
  count.textContent = total ? total + (total === 1 ? ' result' : ' results') : 'No matches. Try another word.';
}

query.addEventListener('input', filter);
clear.addEventListener('click', () => {
  query.value = '';
  filter();
  query.focus();
});
window.addEventListener('pageshow', filter);
filter();
controls.hidden = false;
