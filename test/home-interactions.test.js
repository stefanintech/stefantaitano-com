import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

function loadComponent(name, globals) {
  const script = new URL(`../src/assets/scripts/components/${name}.js`, import.meta.url);
  runInNewContext(readFileSync(script, 'utf8'), globals, {filename: script.pathname});
}

function eventTarget(properties = {}) {
  const listeners = new Map();
  return Object.assign(properties, {
    addEventListener: (type, listener) => listeners.set(type, listener),
    emit: (type, event = {}) => listeners.get(type)({preventDefault() {}, ...event})
  });
}

test('homepage template starts the disclosure without puzzle controls or scripts', () => {
  const template = readFileSync(new URL('../src/pages/next-2027/index.njk', import.meta.url), 'utf8');
  assert.doesNotMatch(template, /knight-button|puzzle-dialog|next-2027-puzzle|data-puzzle-/);
  assert.match(template, /<div class="home-poke">\s*<details class="home-more" id="poke-around">/);
  assert.match(template, /<a href="\/chess\/"><b>Chess<\/b>/);
  assert.match(template, /next-2027\/lichess-card\.njk/);
});

test('Books reveal ignores leaves from pointers other than its owner', () => {
  const books = {dataset: {reveal: 'books'}};
  const link = eventTarget({dataset: {door: 'books'}, matches: () => true});
  const document = eventTarget({querySelectorAll: selector => selector.includes('data-door') ? [link] : [books]});
  const desktop = eventTarget({matches: true});
  loadComponent('home-reveals', {document, window: eventTarget(), matchMedia: () => desktop});

  const mouse = {pointerType: 'mouse', pointerId: 1};
  const touch = {pointerType: 'touch', pointerId: 2};
  const pen = {pointerType: 'pen', pointerId: 3};
  const revealed = () => Object.hasOwn(books.dataset, 'revealed');
  link.emit('pointerenter', mouse);
  assert.equal(revealed(), true);
  link.emit('pointerenter', touch);
  link.emit('pointerleave', touch);
  assert.equal(revealed(), true, 'touch leave must preserve the mouse reveal');
  link.emit('pointerleave', mouse);
  assert.equal(revealed(), false);

  link.emit('pointerenter', mouse);
  link.emit('pointerenter', pen);
  link.emit('pointerleave', mouse);
  assert.equal(revealed(), true);
  link.emit('pointerleave', pen);
  assert.equal(revealed(), false);

  link.emit('focus');
  link.emit('pointerleave', mouse);
  assert.equal(revealed(), true);
  link.emit('blur');
  assert.equal(revealed(), false);
  link.emit('pointerenter', mouse);
  document.emit('keydown', {key: 'Escape'});
  assert.equal(revealed(), false);
});

test('Clay scene stays decorative when desktop artwork is disabled', () => {
  const attrs = new Map([['aria-hidden', 'true']]);
  const scene = {
    dataset: {reveal: 'places'},
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: name => attrs.delete(name)
  };
  const link = eventTarget({dataset: {door: 'places'}, matches: () => true});
  const document = eventTarget({querySelectorAll: selector => selector.includes('data-door') ? [link] : [scene]});
  const desktop = eventTarget({matches: true});
  loadComponent('home-reveals', {document, window: eventTarget(), matchMedia: () => desktop});

  link.emit('focus');
  assert.equal(Object.hasOwn(scene.dataset, 'revealed'), true);
  desktop.matches = false;
  desktop.emit('change');
  assert.equal(Object.hasOwn(scene.dataset, 'revealed'), false);
  assert.equal(attrs.get('aria-hidden'), 'true');
  link.emit('pointerenter', {pointerType: 'mouse', pointerId: 1});
  link.emit('focus');
  assert.equal(Object.hasOwn(scene.dataset, 'revealed'), false);
});

const articleTemplate = readFileSync(new URL('../src/_includes/rasa/articles.njk', import.meta.url), 'utf8');
const sticker = '/articles/how-i-built-a-sticker-machine/';

function articlePage(t, {connection, supported = true} = {}) {
  const script = articleTemplate.match(/<script type="module">([\s\S]*?)<\/script>/);
  assert.ok(script, 'articles index needs its scoped intent module');
  t.mock.timers.enable({apis: ['setTimeout']});
  const origin = 'https://example.org';
  const rules = [];
  const links = [sticker, '/articles/second-post/'].map(path => {
    const link = new EventTarget();
    link.attrs = {href: path};
    link.getAttribute = name => link.attrs[name] ?? null;
    link.hasAttribute = name => Object.hasOwn(link.attrs, name);
    Object.defineProperty(link, 'href', {get: () => new URL(link.attrs.href, origin).href});
    link.emit = (type, props) => link.dispatchEvent(Object.assign(new Event(type), props));
    return link;
  });
  runInNewContext(script[1], {
    HTMLScriptElement: supported ? {supports: type => type === 'speculationrules'} : {},
    location: {origin, pathname: '/articles/'},
    navigator: {connection},
    setTimeout, clearTimeout,
    document: {
      querySelectorAll(selector) {
        assert.equal(selector, '.rasa-posts a[data-public-article]');
        return links;
      },
      createElement(tag) {
        assert.equal(tag, 'script');
        return {};
      },
      head: {append(node) {
        assert.equal(node.type, 'speculationrules');
        rules.push(JSON.parse(node.textContent));
      }}
    }
  });
  return {links, rules, tick: ms => t.mock.timers.tick(ms)};
}

test('only the first articles page marks public posts and loads the module', () => {
  assert.match(articleTemplate, /{% if page.url == "\/articles\/" %}\s*<script type="module">/);
  assert.match(articleTemplate, /{% if page.url == "\/articles\/" and not item.data.draft and not item.data.private %} data-public-article/);
});

for (const [start, end] of [['pointerenter', 'pointerleave'], ['focus', 'blur']]) {
  test(`article ${start} requires continuous 120 ms intent and spends one hint per page`, t => {
    const {links: [first, second], rules, tick} = articlePage(t);
    const mouse = {pointerType: 'mouse'};
    first.emit(start, mouse);
    tick(119);
    first.emit(end, mouse);
    tick(200);
    first.emit(start, mouse);
    tick(119);
    assert.deepEqual(rules, []);
    tick(1);
    second.emit(start, mouse);
    tick(200);
    assert.deepEqual(rules, [{prefetch: [{source: 'list', urls: [sticker]}]}]);
  });
}

test('touch scrolling leaves the article hint available for sustained focus', t => {
  const {links: [first], rules, tick} = articlePage(t);
  const touch = {pointerType: 'touch', isPrimary: true, button: 0};
  first.emit('pointerenter', touch);
  first.emit('pointerdown', touch);
  first.emit('pointercancel', touch);
  tick(200);
  assert.deepEqual(rules, []);
  first.emit('focus');
  tick(120);
  assert.deepEqual(rules, [{prefetch: [{source: 'list', urls: [sticker]}]}]);
});

test('article hints reject unrelated or decorated destinations without spending the hint', t => {
  const {links: [first], rules, tick} = articlePage(t);
  const focusArticle = () => {
    first.emit('focus');
    tick(120);
    first.emit('blur');
  };
  for (const href of ['/now/', '/chess/', '/private/', '/articles/page-2/', '/articles/Upper/',
    '/articles/a/b/', '/articles/no-slash', 'https://elsewhere.test' + sticker, sticker + '?q', sticker + '#']) {
    first.attrs = {href};
    focusArticle();
  }
  for (const attrs of [{download: ''}, {target: '_blank'}]) {
    first.attrs = {href: sticker, ...attrs};
    focusArticle();
  }
  assert.deepEqual(rules, []);
  first.attrs = {href: sticker};
  focusArticle();
  assert.equal(rules.length, 1);
});

for (const options of [{supported: false}, {connection: {saveData: true}},
  {connection: {effectiveType: '2g'}}, {connection: {effectiveType: 'slow-2g'}}, {connection: {effectiveType: '3g'}}]) {
  test(`article links stay native with ${JSON.stringify(options)}`, t => {
    const {links: [first], rules, tick} = articlePage(t, options);
    first.emit('focus');
    tick(200);
    assert.deepEqual(rules, []);
  });
}

test('Pa11y renders public sitemap routes once plus slides and respects runner policy', async () => {
  const {default: nunjucks} = await import('nunjucks');
  const meta = await import('../src/_data/meta.js');
  const env = new nunjucks.Environment();
  const template = readFileSync('src/common/pa11y.njk', 'utf8').split('---').slice(2).join('---');
  const {pa11yUrls} = await import('../src/_config/filters/pa11y.js');
  env.addFilter('pa11yUrls', pa11yUrls);
  const slides = '/talks/rubyconf-2026/slides/';
  const [axe, override] = meta.tests.pa11y.axePaths;
  const page = (url, data = {}) => ({url, data});
  const pages = [
    page('/'), page('/now/archive/'), page('/articles/new/'), page('/'),
    page('/checkins/', {pa11yRunners: ['htmlcs', 'axe']}),
    page(axe), page(override, {pa11yRunners: ['htmlcs'], pa11yIgnore: ['example']}),
    page('/chess/'), page('/draft/', {draft: true}), page('/private/', {private: true}),
    page('/excluded/', {excludeFromSitemap: true}), page('/hidden/', {permalink: false}),
    ...[false, '', '//host/', 'https://host/', '/a/../b/', '/%2e%2e/', '/a?b/', '/a#b/', '/feed.xml', '/\\host/'].map(url => page(url))
  ];
  const render = showInSitemap => JSON.parse(env.renderString(template, {meta, collections: {showInSitemap}}));
  const {urls, defaults} = render(pages);
  const origin = 'http://localhost:8080';
  const routes = ['/', '/now/archive/', '/articles/new/', '/checkins/', axe, override, '/chess/'];
  assert.deepEqual(urls.map(item => item.url), [...routes, slides].map(path => origin + path));
  assert.equal(defaults.standard, 'WCAG2AA');
  assert.equal(urls[2].runners, undefined);
  assert.deepEqual(urls[3].runners, ['htmlcs', 'axe']);
  assert.deepEqual(urls[4].runners, ['htmlcs', 'axe']);
  assert.deepEqual(urls[5], {url: origin + override, runners: ['htmlcs'], runnerOverride: ['htmlcs'], ignore: ['example']});
  assert.deepEqual(render([...pages, page(slides)]).urls, urls);

  const {verifyTargets} = await import('./checks/browser.js');
  const sitemap = routes.map(route => '<loc>https://stefantaitano.com' + route + '</loc>').join('');
  verifyTargets(urls, sitemap);
  const axeOnly = render([...pages.filter(p => p.url !== override), page(override, {pa11yRunners: ['axe']})]);
  verifyTargets(axeOnly.urls, sitemap);
  urls[4].runners = ['htmlcs'];
  assert.throws(() => verifyTargets(urls, sitemap), /missing axe/);
});

test('archive code takes a tab stop only while overflowing, including after resize and font load', async () => {
  const attributes = new Map();
  const pre = {
    scrollWidth: 605, clientWidth: 348,
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: key => attributes.delete(key)
  };
  const window = eventTarget();
  const document = {
    querySelectorAll: selector => {
      assert.equal(selector, '.next-archive__notes pre');
      return [pre];
    },
    fonts: {ready: Promise.resolve()}
  };
  loadComponent('archive-code', {document, window});
  assert.equal(attributes.get('tabindex'), '0');
  pre.clientWidth = 605;
  await document.fonts.ready;
  assert.equal(attributes.has('tabindex'), false);
  pre.clientWidth = 348;
  window.emit('resize');
  assert.equal(attributes.get('tabindex'), '0');
  pre.clientWidth = 800;
  window.emit('resize');
  assert.equal(attributes.has('tabindex'), false);
  assert.match(readFileSync('src/pages/next-2027/now-archive.njk', 'utf8'), /src="\/assets\/scripts\/components\/archive-code\.js"/);
});

test('slide exit is the first link in a navigation landmark outside the scaled stage', () => {
  const deck = readFileSync('src/assets/talks/rubyconf-2026/slides/index.html', 'utf8');
  assert.match(deck, /<body>\s*<nav>\s*<a class="presentation-exit" href="\/talks\/rubyconf-2026\/"[^>]*>Exit presentation<\/a>\s*<\/nav>/);
});

test('browser gate rejects missing, duplicate or nonlocal Pa11y targets and lost axe coverage', async () => {
  const {verifyTargets} = await import('./checks/browser.js');
  const routes = ['/', '/now/archive/', '/chess/', '/checkins/', '/articles/future/'];
  const sitemap = routes.map(route => '<loc>https://stefantaitano.com' + route + '</loc>').join('');
  const urls = [...routes, '/talks/rubyconf-2026/slides/'].map(route => ({
    url: 'http://localhost:8080' + route, runners: ['htmlcs', 'axe']
  }));
  verifyTargets(urls, sitemap);
  assert.throws(() => verifyTargets(urls.slice(0, -1), sitemap), /slides/);
  assert.throws(() => verifyTargets(urls.filter(item => !item.url.includes('future')), sitemap), /future/);
  assert.throws(() => verifyTargets([...urls, urls[0]], sitemap));
  assert.throws(() => verifyTargets([{url: 'https://example.org/'}, ...urls.slice(1)], sitemap));
  urls[3].runners = ['htmlcs'];
  assert.throws(() => verifyTargets(urls, sitemap), /axe/);
});

test('slide exit pixel signature rejects a seeded 4px shift at both widths', async () => {
  const {assertExitPixels} = await import('./checks/browser.js');
  const {default: sharp} = await import('sharp');
  for (const width of [390, 1440]) {
    const crop = top => sharp({create: {width: 120, height: 8, channels: 3, background: '#0c0507'}})
      .composite([{input: {create: {width: 120, height: 2, channels: 3, background: '#060304'}}, top: 0, left: 0},
        {input: {create: {width: 120, height: 1, channels: 3, background: '#aea59c'}}, top, left: 0}])
      .png().toBuffer();
    await assertExitPixels(await crop(2), width);
    await assert.rejects(assertExitPixels(await crop(6), width), new RegExp('slides/.*' + width));
  }
});

test('Home keeps Search outside the native disclosure and hides only the latest link on open', () => {
  const home = readFileSync('src/pages/next-2027/index.njk', 'utf8');
  const css = readFileSync('src/assets/css/rasa/home.css', 'utf8');
  assert.match(home, /<\/details>\s*<a href="\/search\/" data-search>\s*<svg aria-hidden="true"[^>]*>[\s\S]*?<\/svg>\s*Search\s*<\/a>/);
  assert.doesNotMatch(home, /searchGroups|rasa-search|<script[^>]*search/);
  assert.match(css, /\.home-more\[open\] ~ \.home-latest\s*\{\s*display: none/);
});

test('Search allows only public canonical Posts fields and the three reviewed destinations', async () => {
  const {searchGroups} = await import('../src/_config/filters/search.js');
  const post = {date: new Date(2026, 0, 1), url: sticker, data: {title: 'Sticker & ink', description: 'hidden'}, rawInput: 'hidden'};
  const excluded = [
    {draft: true}, {private: true}, {published: false}, {permalink: false}, {excludeFromSitemap: true},
    {eleventyExcludeFromCollections: true}, {excludeFromSearch: true}
  ].map((flags, i) => ({...post, url: '/articles/hidden-' + i + '/', data: {title: 'hidden', ...flags}}));
  const posts = [post, ...excluded, {...post, date: new Date('2999-01-01')},
    ...['/articles/page-2/', '/articles/../', '/articles/a/?q', '/articles/a/#hash', '/bookshelf/', '//host/', false]
      .map(url => ({...post, url}))];
  const talks = [{url: '/talks/rubyconf-2026/', data: {}}, {url: '/talks/other/', data: {}}];
  const pages = [{url: '/projects/', data: {}}, {url: '/now/archive/', data: {}}];
  const entry = {date: new Date('2026-11-28'), fileSlug: 'switch-2', data: {permalink: false}};
  const entries = [entry, {...entry, fileSlug: 'other'}];
  const groups = searchGroups(posts, talks, pages, entries);
  assert.deepEqual(groups.map(group => group.title), ['Posts', 'Talks', 'Projects', 'Now']);
  assert.deepEqual(groups[0].items, [{url: sticker, title: 'Sticker & ink', note: 'Jan 1, 2026'}]);
  assert.deepEqual(groups.slice(1).flatMap(group => group.items.map(item => item.url)),
    ['/talks/rubyconf-2026/', '/projects/', '/now/archive/#now-2026-11-28-switch-2']);
  assert.throws(() => searchGroups([post, post], talks, pages, entries), /duplicate/i);
  assert.throws(() => searchGroups(posts, [], pages, entries), /rubyconf/);
  assert.throws(() => searchGroups(posts, talks, pages.slice(1), entries), /projects/);
  assert.throws(() => searchGroups(posts, talks, pages, entries.slice(1)), /switch-2/);
  assert.throws(() => searchGroups(posts, talks, pages, [entry, entry]), /switch-2/);
});

test('Search renders ordinary links without JS and is eligible for the sitemap', async () => {
  const {default: nunjucks} = await import('nunjucks');
  const {default: yaml} = await import('js-yaml');
  const {showInSitemap} = await import('../src/_config/collections.js');
  const inputPath = './src/pages/search.njk';
  const [, front, body] = readFileSync(inputPath, 'utf8').split('---');
  const data = yaml.load(front);
  assert.equal(data.layout, 'base');
  assert.equal(data.permalink, '/search/index.html');
  assert.ok(!data.eleventyExcludeFromCollections && !data.excludeFromSitemap);
  const page = {inputPath, url: '/search/', data};
  assert.deepEqual(showInSitemap({getFilteredByGlob: () => [page]}), [page]);
  const env = new nunjucks.Environment({autoescape: false});
  env.addFilter('searchGroups', () => [{title: 'Posts', items: [{url: sticker, title: 'A & B', note: 'Jan 1, 2026'}]}]);
  const html = env.renderString(body.split('{% css')[0], {collections: {}});
  assert.match(html, /<h1>Search<\/h1>/);
  assert.match(html, /<h2>Posts<\/h2>/);
  assert.ok(html.includes('<a href="' + sticker + '">A &amp; B</a>'));
  const controls = html.match(/<div role="search" hidden>[\s\S]*?<\/button>\s*<\/div>\s*<\/div>/)?.[0];
  assert.ok(controls, 'Search controls must start hidden');
  assert.doesNotMatch(body.replace(controls, ''), /<script|<input|<button|<form|data-mode/);
  assert.doesNotMatch(controls, /<script|<form|data-mode| name=/);
  assert.match(controls, /<label for="query">Posts, talks, projects and Now<\/label>/);
  assert.match(controls, /<input type="search" id="query" autocomplete="off" spellcheck="false" autocapitalize="off" aria-controls="results">/);
  assert.match(controls, /<button type="button" id="clear">Clear<\/button>/);
  assert.match(html, /<p id="count" role="status" aria-live="polite" aria-atomic="true"><\/p>/);
  assert.match(body, /{% js "defer" %}.*scripts\/search.js/);
});

test('Search ranks titles before keywords, restores order and resyncs on Back', () => {
  const row = (title, words) => ({
    dataset: {words}, querySelector: selector => ({textContent: selector === 'a' ? title : ''})
  });
  const keyword = row('Projects', 'Sticker machine');
  const title = row('Sticker Machine', '');
  const other = row('Other', '');
  const list = {
    children: [keyword, other, title],
    replaceChildren(...rows) { this.children = rows; }
  };
  const group = {querySelector: () => list};
  const results = {children: [group], replaceChildren() {}};
  const query = eventTarget({value: '', focus() { this.focused = true; }});
  const clear = eventTarget();
  const count = {};
  const controls = {hidden: true};
  const window = eventTarget();
  const elements = {'#query': query, '#clear': clear, '#count': count, '#results': results, '[role="search"]': controls};
  const document = {querySelector: selector => elements[selector]};
  runInNewContext(readFileSync('src/assets/scripts/bundle/search.js', 'utf8'), {document, window});
  assert.equal(controls.hidden, false);
  assert.equal(count.textContent, '3 results');
  assert.equal(clear.disabled, true);
  query.value = ' STICKER--  Machine! ';
  query.emit('input');
  assert.deepEqual(list.children.filter(item => !item.hidden), [title, keyword]);
  assert.equal(count.textContent, '2 results');
  query.value = 'missing';
  query.emit('input');
  assert.equal(group.hidden, true);
  assert.equal(count.textContent, 'No matches. Try another word.');
  query.value = 'other';
  window.emit('pageshow');
  assert.equal(count.textContent, '1 result');
  assert.equal(group.hidden, false);
  clear.emit('click');
  assert.equal(query.value, '');
  assert.ok(query.focused);
  assert.deepEqual(list.children.filter(item => !item.hidden), [keyword, other, title]);
});

test('Search browser gate accepts additional matches and rejects unrelated rows or stale totals', async () => {
  const {assertSearchResults} = await import('./checks/browser.js');
  const rows = [
    {group: 'Posts', href: '/new/', title: 'RubyConf', keywords: ''},
    {group: 'Posts', href: '/post/', title: 'RubyConf', keywords: ''},
    {group: 'Posts', href: '/rubyconf/', title: 'Rails', keywords: ''},
    {group: 'Talks', href: '/talk/', title: 'Talk', keywords: 'RubyConf'}
  ];
  const check = (links, count = '3 results', headings = ['Posts', 'Talks']) =>
    assertSearchResults(rows, 'rubyconf', ['/post/', '/talk/'], links, count, headings);
  const matches = ['/new/', '/post/', '/talk/'];
  check(matches);
  assert.throws(() => check(['/rubyconf/', '/post/', '/talk/']));
  assert.throws(() => check(['/new/', '/talk/'], '2 results'));
  assert.throws(() => check(matches, '2 results'));
  assert.throws(() => check(matches, '3 results', ['Posts']));
});

test('Search checks publication independently of sitemap membership', async () => {
  const {assertSearchLinks} = await import('./checks/search.js');
  const {searchGroups} = await import('../src/_config/filters/search.js');
  const posts = [
    {title: 'One'}, {title: 'Two', permalink: '/articles/custom/index.html'},
    {title: 'Future', date: new Date('2999-01-01')}, {title: 'Private', private: true},
    {title: 'Excluded', excludeFromSearch: true}, {title: 'Draft', draft: true},
    {title: 'Unpublished', published: false}, {title: 'Hidden', excludeFromSitemap: true},
    {title: 'Skipped', eleventyExcludeFromCollections: true}, {title: 'Disabled', permalink: false}
  ].map(data => ({date: new Date('2020-01-01'), ...data}));
  const paths = ['one', 'custom', 'future', 'private', 'excluded', 'draft', 'unpublished', 'hidden', 'skipped', 'disabled']
    .map(slug => '/articles/' + slug + '/');
  const groups = searchGroups(posts.map((data, i) => ({data, date: data.date, url: paths[i]})),
    [{url: '/talks/rubyconf-2026/', data: {}}], [{url: '/projects/', data: {}}, {url: '/now/archive/', data: {}}],
    [{date: new Date('2026-11-28'), fileSlug: 'switch-2', data: {permalink: false}}]);
  const links = groups.flatMap(group => group.items.map(item => item.url));
  assert.deepEqual(links, [...paths.slice(0, 2), '/talks/rubyconf-2026/', '/projects/', '/now/archive/#now-2026-11-28-switch-2']);
  assertSearchLinks(links, paths, posts);
  assert.throws(() => assertSearchLinks(links.slice(1), paths, posts));
  assert.throws(() => assertSearchLinks(links.slice(1), paths.slice(1), posts));
  assert.throws(() => assertSearchLinks(links, paths.slice(1), posts));
  assert.throws(() => assertSearchLinks([...links, links[0]], paths, posts));
  for (const path of paths.slice(2)) assert.throws(() => assertSearchLinks([...links, path], paths, posts));
});

test('Search waits for the exact footer GET before starting the network check', async () => {
  const {openSearch, origin} = await import('./checks/browser.js');
  const url = origin + '/.netlify/functions/lichess-status';
  const footer = {url: () => url, method: () => 'GET', hasPostData: () => false};
  let match;
  let seen;
  const page = {
    waitForRequest(predicate) {
      match = predicate;
      return new Promise(resolve => { seen = resolve; });
    },
    async goto(target) {
      assert.equal(target, origin + '/search/');
      return 'response';
    }
  };
  let ready = false;
  const opening = openSearch(page).then(response => { ready = true; return response; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ready, false);
  for (const other of [url + '?q=Rails', url + '#Rails', url + '/', origin + '/other', url.replace('localhost', 'example.org')]) {
    assert.equal(match({...footer, url: () => other}), false);
  }
  assert.equal(match({...footer, method: () => 'POST'}), false);
  assert.equal(match({...footer, hasPostData: () => true}), false);
  assert.equal(match(footer), true);
  seen(footer);
  assert.equal(await opening, 'response');
});
