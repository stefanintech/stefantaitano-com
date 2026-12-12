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
