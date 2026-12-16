import assert from 'node:assert/strict';
import {slugifyString} from '../../src/_config/filters/slugify.js';

export function assertSearchLinks(links, paths, posts) {
  // The sitemap can include unpublished posts. Derive expected links from source instead.
  const articles = [];
  for (const post of posts) {
    if (post.draft || post.private || post.published === false || post.permalink === false ||
        post.excludeFromSearch || post.excludeFromSitemap || post.eleventyExcludeFromCollections) continue;
    const date = new Date(post.date);
    assert.ok(Number.isFinite(date.getTime()), post.title);
    if (date > Date.now()) continue;
    const route = post.permalink?.replace(/index\.html$/, '') ?? '/articles/' + slugifyString(post.title) + '/';
    assert.match(route, /^\/articles\/(?!page-\d+\/)[a-z0-9]+(?:-[a-z0-9]+)*\/$/);
    assert.ok(paths.includes(route), route + ' missing from sitemap');
    articles.push(route);
  }
  const expected = [...articles, '/talks/rubyconf-2026/', '/projects/', '/now/archive/#now-2026-11-28-switch-2'];
  assert.equal(links.length, expected.length);
  assert.equal(new Set(links).size, links.length);
  assert.deepEqual([...links].sort(), expected.sort());
}
