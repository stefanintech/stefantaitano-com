import assert from 'node:assert/strict';
import test from 'node:test';
import {timelineYears} from '../src/_config/filters/timeline.js';

const post = (slug, date = new Date(2025, 11, 31, 23, 59)) => ({
  url: '/articles/' + slug + '/', date, data: {title: slug, description: 'never expose'}
});
const ruby = post('volunteering-at-rubyconf-before-i-felt-ready');
const talk = {url: '/talks/rubyconf-2026/', data: {title: 'Published title'}};
const archive = {url: '/now/archive/', data: {}};
const entry = {fileSlug: 'switch-2', date: new Date('2026-11-28'), data: {permalink: false}};
const hidden = [
  {draft: true}, {private: true}, {published: false}, {withdrawn: true}, {hidden: true},
  {eleventyExcludeFromCollections: true}, {excludeFromSearch: true}, {excludeFromSitemap: true}
];
const hide = (record, flags) => ({...record, data: {...record.data, ...flags}});

test('Timeline groups by displayed day, breaks ties by URL and keeps one public row per URL', () => {
  const posts = [post('z'), post('a'), post('z'), post('new', new Date(2026, 0, 1))];
  const years = timelineYears(posts, [], [archive], [entry, {...entry, fileSlug: 'other'}]);
  assert.deepEqual(years, [
    {year: '2026', items: [
      {day: '2026-11-28', label: 'Nov 28', type: 'Now', title: 'Nintendo Switch 2', url: '/now/archive/#now-2026-11-28-switch-2'},
      {day: '2026-01-01', label: 'Jan 1', type: 'Post', title: 'new', url: '/articles/new/'}
    ]},
    {year: '2025', items: ['a', 'z'].map(title => ({
      day: '2025-12-31', label: 'Dec 31', type: 'Post', title, url: '/articles/' + title + '/'
    }))}
  ]);
  assert.deepEqual(timelineYears(posts.reverse(), [], [archive], [entry]), years);
});

test('Timeline includes the publication instant but nothing later', t => {
  const now = new Date('2026-11-28T00:00:00Z');
  t.mock.timers.enable({apis: ['Date'], now});
  const posts = [post('live', now), post('later', new Date(+now + 1))];
  assert.deepEqual(timelineYears(posts, [], [], [])[0].items.map(row => row.title), ['live']);
  assert.deepEqual(timelineYears([], [], [archive], [entry])[0].items.map(row => row.day), ['2026-11-28']);
});

test('Timeline drops invalid and unavailable posts without empty years', () => {
  const invalid = [null, {}, post('page-2'), post('bad', new Date(NaN)), post('future', new Date(Date.now() + 86400000)),
    post('string', '2025-01-01'), {...ruby, url: '//external/'}, hide(ruby, {title: ' '}),
    hide(ruby, {permalink: false}), ...hidden.map(flags => hide(ruby, flags))];
  assert.deepEqual(timelineYears(invalid, [], [], []), []);
});

test('Timeline requires both public archive and exact public note, and nests only an eligible talk', () => {
  const rows = (talks, pages, entries) => timelineYears([ruby], talks, pages, entries)[0].items;
  assert.deepEqual(rows([talk], [], [entry])[0].related, {url: talk.url, title: talk.data.title});
  assert.deepEqual(timelineYears([], [talk], [archive], []), []);
  assert.deepEqual(timelineYears([], [], [archive], [entry, entry]), []);
  for (const flags of hidden) {
    assert.deepEqual(timelineYears([], [], [hide(archive, flags)], [entry]), []);
    assert.deepEqual(timelineYears([], [], [archive], [hide(entry, flags)]), []);
  }
  for (const bad of [...hidden.map(flags => hide(talk, flags)), hide(talk, {permalink: false}),
    {...talk, date: new Date('2099-01-01')}, hide(talk, {title: ''})]) {
    assert.equal(rows([bad], [], [])[0].related, undefined);
  }
});
