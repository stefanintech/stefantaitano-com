import {nowAnchor} from '../collections.js';
import {formatDate} from './dates.js';

export function publicItem({data, date}) {
  return !data.draft && !data.private && data.published !== false &&
    !data.eleventyExcludeFromCollections && !data.excludeFromSitemap && !data.excludeFromSearch &&
    (!date || date <= Date.now());
}

export function publicArticle(post) {
  return publicItem(post) && post.date instanceof Date &&
    post.data.permalink !== false && typeof post.url === 'string' &&
    /^\/articles\/(?!page-\d+\/)[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(post.url);
}

function requirePage(pages, url) {
  const matches = pages.filter(page => page.url === url && publicItem(page) && page.data.permalink !== false);
  if (matches.length !== 1) throw new Error('Missing or duplicate Search destination ' + url);
  return url;
}

export function searchGroups(posts, talks, pages, entries) {
  const articles = posts.filter(publicArticle).map(({url, data, date}) => ({url, title: data.title, note: formatDate(date, 'MMM D, YYYY')}));
  if (new Set(articles.map(item => item.url)).size !== articles.length) {
    throw new Error('Duplicate Search article');
  }

  const talk = requirePage(talks, '/talks/rubyconf-2026/');
  const projects = requirePage(pages, '/projects/');
  const archive = requirePage(pages, '/now/archive/');
  const anchor = 'now-2026-11-28-switch-2';
  // Now entries have permalink: false. The archive supplies their public URLs.
  const notes = entries.filter(entry => nowAnchor(entry) === anchor);
  if (notes.length !== 1 || !publicItem(notes[0])) throw new Error('Missing or duplicate Search entry ' + anchor);

  return [
    {title: 'Posts', items: articles},
    {title: 'Talks', items: [{
      title: 'Volunteering at RubyConf Before Becoming a Ruby Developer',
      note: 'RubyConf 2026 · Lightning talk', url: talk
    }]},
    {title: 'Projects', items: [{title: 'Projects', note: 'Sticker machine and Asteroids', url: projects}]},
    {title: 'Now', items: [{
      title: 'Nintendo Switch 2', note: 'November 28, 2026',
      words: 'The Legend of Zelda Ocarina of Time', url: archive + '#' + anchor
    }]}
  ];
}
