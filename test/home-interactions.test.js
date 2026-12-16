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

const touch = {pointerType: 'touch', isPrimary: true, button: 0};
test('only unmodified primary touch down prepares an article immediately', t => {
  const {links: [first], rules, tick} = articlePage(t);
  first.emit('pointerenter', touch);
  for (const override of [{button: 1}, {isPrimary: false}, {pointerType: 'mouse'},
    {shiftKey: true}, {altKey: true}, {ctrlKey: true}, {metaKey: true}]) {
    first.emit('pointerdown', {...touch, ...override});
  }
  tick(200);
  assert.deepEqual(rules, []);
  first.emit('pointerdown', touch);
  assert.deepEqual(rules, [{prefetch: [{source: 'list', urls: [sticker]}]}]);
});

test('article hints reject unrelated or decorated destinations without spending the hint', t => {
  const {links: [first], rules} = articlePage(t);
  for (const href of ['/now/', '/chess/', '/private/', '/articles/page-2/', '/articles/Upper/',
    '/articles/a/b/', '/articles/no-slash', 'https://elsewhere.test' + sticker, sticker + '?q', sticker + '#']) {
    first.attrs = {href};
    first.emit('pointerdown', touch);
  }
  for (const attrs of [{download: ''}, {target: '_blank'}]) {
    first.attrs = {href: sticker, ...attrs};
    first.emit('pointerdown', touch);
  }
  assert.deepEqual(rules, []);
  first.attrs = {href: sticker};
  first.emit('pointerdown', touch);
  assert.equal(rules.length, 1);
});

for (const options of [{supported: false}, {connection: {saveData: true}},
  {connection: {effectiveType: '2g'}}, {connection: {effectiveType: 'slow-2g'}}, {connection: {effectiveType: '3g'}}]) {
  test(`article links stay native with ${JSON.stringify(options)}`, t => {
    const {links: [first], rules, tick} = articlePage(t, options);
    first.emit('focus');
    first.emit('pointerdown', touch);
    tick(200);
    assert.deepEqual(rules, []);
  });
}
