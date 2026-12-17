import {nowAnchor} from '../collections.js';
import {formatDate, formatDateUtc} from './dates.js';
import {publicArticle, publicItem} from './search.js';

const eligible = item => item?.data && !item.data.hidden && !item.data.withdrawn &&
  (item.date === undefined || item.date instanceof Date) && publicItem(item);
const titled = item => typeof item.data.title === 'string' && item.data.title.trim();

function destination(records, url) {
  const matches = records.filter(item => item?.url === url);
  const [item] = matches;
  return matches.length === 1 && eligible(item) && item.data.permalink !== false ? item : null;
}

export function timelineYears(posts, talks, pages, entries) {
  const talk = destination(talks, '/talks/rubyconf-2026/');
  const rows = [];
  for (const post of posts) {
    if (!eligible(post) || !publicArticle(post) || !titled(post)) continue;
    const {url, date, data} = post;
    const row = {url, title: data.title, type: 'Post', day: formatDate(date, 'YYYY-MM-DD'), label: formatDate(date, 'MMM D')};
    if (url === '/articles/volunteering-at-rubyconf-before-i-felt-ready/' && talk && titled(talk)) {
      row.related = {url: talk.url, title: talk.data.title};
    }
    rows.push(row);
  }

  // Filename dates in the archive are UTC, unlike the local dates on Posts.
  const archive = destination(pages, '/now/archive/');
  const anchor = 'now-2026-11-28-switch-2';
  const notes = entries.filter(entry => entry?.date instanceof Date && nowAnchor(entry) === anchor);
  if (archive && notes.length === 1 && eligible(notes[0])) {
    const {date} = notes[0];
    rows.push({url: archive.url + '#' + anchor, title: 'Nintendo Switch 2', type: 'Now',
      day: formatDateUtc(date, 'YYYY-MM-DD'), label: formatDateUtc(date, 'MMM D')});
  }

  rows.sort((a, b) => b.day.localeCompare(a.day) || a.url.localeCompare(b.url) || a.title.localeCompare(b.title));
  const seen = new Set();
  const years = [];
  for (const row of rows) {
    if (seen.has(row.url)) continue;
    seen.add(row.url);
    const year = row.day.slice(0, 4);
    if (years.at(-1)?.year !== year) years.push({year, items: []});
    years.at(-1).items.push(row);
  }
  return years;
}
