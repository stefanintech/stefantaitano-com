import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {it} from 'node:test';
import nunjucks from 'nunjucks';
import htmlmin from 'html-minifier-terser';
import {checkPublishing} from './publishing.js';
import yaml from 'js-yaml';
import {rapidMarker, renderRapid} from '../../src/_lib/rapid-render.js';

const snapshot = JSON.parse(readFileSync('src/_data/chessSnapshot.json', 'utf8'));
const study = JSON.parse(readFileSync('src/_data/study.json', 'utf8'));

const experiment = yaml.load(readFileSync('src/_data/experiment.yaml', 'utf8'));
const origin = 'https://stefantaitano.com';
const title = `I've "quoted" <code> & ♟
twice`;
const content = '<p title="hello">A &amp; B</p>' +
  `<a href='/now/'><img src='/y.png' alt='Portrait'></a>` +
  `<a href='#what-i-used'>What I used</a>`;
const post = {url: '/articles/example/', content, date: '2026-01-01T00:00:00Z', data: {title}};

function feed(format) {
  const env = new nunjucks.Environment(null, {autoescape: true});
  for (const name of ['dateToRfc3339', 'renderTransforms', 'addPathPrefixToFullUrl']) env.addFilter(name, value => value);
  for (const name of ['htmlBaseUrl', 'absoluteUrl']) env.addFilter(name, path => origin + path);
  env.addFilter('getNewestCollectionItemDate', () => post.date);
  const template = readFileSync('src/common/feed-' + format + '.njk', 'utf8').split('---')[2];
  return env.renderString(template, {
    meta: {blog: {name: title, description: title}, author: {name: title}, lang: 'en', url: origin},
    collections: {posts: [post]}, permalink: format === 'json' ? '/feed.json' : '/feed.xml'
  }).trim();
}

it('publishing fixture round-trips JSON strings and HTML', () => {
  const data = JSON.parse(feed('json'));
  for (const value of [data.title, data.description, data.authors[0].name, data.items[0].title]) assert.equal(value, title);
  assert.equal(data.items[0].content_html, content);
});

it('publishing fixture catches broken destinations, feeds and chess output', async t => {
  const root = mkdtempSync('.publishing-');
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const marker = rapidMarker(snapshot, experiment);
  const slot = name => renderRapid(name, snapshot, experiment);
  const chapter = study.studyId + '/' + study.chapterId;
  const pages = ['/', post.url, '/now/', '/chess/'];
  const files = {
    'sitemap.xml': '<urlset>' + pages.map(path => '<url><loc>' + origin + path + '</loc></url>').join('') + '</urlset>',
    '_redirects': '/old/ /articles/example/ 301',
    'index.html': '<a href="/old/#a%20b">Go</a><a href="https://example.org/">External</a>',
    'articles/example/index.html': '<p id="a b"><a href="#a%20b">Here</a></p><h2 id="what-i-used">What I used</h2>',
    'talks/rubyconf-2026/slides/index.html': '<picture><source srcset="data:image/png;base64,AAAA 3x, x.png 1x, /y.png 2x"><img src="x.png?v=1"></picture>',
    'talks/rubyconf-2026/slides/x.png': 'x', 'y.png': 'y',
    'feed.json': feed('json'),
    'feed.xml': feed('atom').replace('/now/', origin + '/now/').replace('/y.png', origin + '/y.png')
      .replace('#what-i-used', origin + post.url + '#what-i-used'),
    'now/index.html': marker + slot('now'),
    'chess/index.html': marker + slot('scoreboard') + slot('compare') + slot('current') +
      `<section class="chess-study"><iframe src="https://lichess.org/study/embed/${chapter}?bg=auto"></iframe>
      <a href="https://lichess.org/study/${chapter}">Open chapter</a></section>`
  };
  const write = (file, value) => {
    mkdirSync(dirname(join(root, file)), {recursive: true});
    writeFileSync(join(root, file), value);
  };
  files['chess/index.html'] = await htmlmin.minify(files['chess/index.html'], {collapseWhitespace: true, removeComments: true, decodeEntities: true});
  for (const [file, value] of Object.entries(files)) write(file, value);
  checkPublishing(root);
  const broken = (file, from, to, reason) => {
    const changed = files[file].replace(from, to);
    assert.notEqual(changed, files[file]);
    write(file, changed);
    assert.throws(() => checkPublishing(root), reason);
    write(file, files[file]);
  };
  broken('index.html', 'old', 'missing', /missing/);
  broken('_redirects', 'example', 'missing', /missing/);
  broken('index.html', 'a%20b', 'gone', /gone/);
  broken('articles/example/index.html', '#a%20b', '#gone', /gone/);
  broken('talks/rubyconf-2026/slides/index.html', 'x.png?', 'lost.png?', /lost.png/);
  broken('talks/rubyconf-2026/slides/index.html', '/y.png', '/lost.png', /lost.png/);
  broken('talks/rubyconf-2026/slides/index.html', 'x.png?v=1', '/', /image/);
  broken('y.png', 'y', '', /y.png/);
  broken('feed.json', "I've", 'I&#39;ve', /feed/);
  broken('feed.json', post.date, '2025-01-01T00:00:00Z', /feed/);
  broken('feed.json', post.url, '/missing/', /feed/);
  broken('feed.json', '/now/', '/elsewhere/', /disagree at entry/);
  broken('feed.json', '#what-i-used', '/#what-i-used', /disagree at entry/);
  broken('feed.json', '/y.png', '/z.png', /disagree at entry/);
  broken('feed.json', " alt='Portrait'", '', /disagree at entry/);
  broken('feed.xml', '</entry>', '', /feed.xml/);
  broken('feed.xml', post.url, '/missing/', /feed/);
  broken('feed.xml', 'A &amp;', 'Changed &amp;', /feed/);
  for (const [from, to, reason] of [
    ['#what-i-used', '#gone', /missing \/articles\/example\/#gone/],
    ['/now/', '/lost/', /missing or empty \/lost\//],
    ['/y.png', '/lost.png', /missing or empty \/lost\.png/],
    ['/y.png', '/now/', /invalid image \/now\//]
  ]) {
    for (const file of ['feed.json', 'feed.xml']) write(file, files[file].replace(from, to));
    assert.throws(() => checkPublishing(root), reason);
    for (const file of ['feed.json', 'feed.xml']) write(file, files[file]);
  }
  broken('now/index.html', marker, '', /now/);
  broken('now/index.html', /\d+W/, '999W', /now/);
  broken('chess/index.html', 'data-chess-stats="', 'data-chess-stats="0', /chess/);
  broken('chess/index.html', />(Win|Draw|Loss)</, '>Wrong<', /chess/);
  broken('chess/index.html', /chess-result--\w+/, 'chess-result--wrong', /chess/);
  broken('chess/index.html', marker, marker + marker, /chess/);
  broken('chess/index.html', 'Open chapter', '', /chess/);
  broken('chess/index.html', 'embed/', 'embed/wrong', /chess/);
  broken('chess/index.html', '<a href="https://lichess.org/study/', '<a hidden href="https://lichess.org/study/', /chess/);
});
