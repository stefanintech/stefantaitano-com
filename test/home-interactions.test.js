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

test('puzzle success locks selection and grading until reopen', () => {
  class Square {
    constructor(square, piece) {
      this.dataset = {square, ...(piece && {piece: 'n', color: 'black'})};
      this.label = `${square}, ${piece ? 'black knight' : 'empty'}`;
      this.piece = piece;
    }
    closest() { return this; }
    focus() { document.activeElement = this; }
    querySelector() { return this.piece; }
    append(piece) {
      from.piece = undefined;
      this.piece = piece;
    }
    getAttribute() { return this.label; }
    setAttribute(_name, value) { this.label = value; }
  }

  let from;
  let to;
  let below;
  let squares;
  const board = eventTarget({
    dataset: {side: 'black'},
    get innerHTML() { return 'initial board'; },
    set innerHTML(_value) {
      from = new Square('f6', {});
      to = new Square('h5');
      below = new Square('h4');
      squares = Array.from({length: 24}, () => new Square('empty'));
      squares[5] = from;
      squares[15] = to;
      squares[23] = below;
    },
    querySelectorAll: () => squares,
    querySelector: selector => ({
      '[data-square="f6"]': from, '[data-square="h5"]': to, '[tabindex="0"]': from
    })[selector]
  });
  board.innerHTML = 'initial board';

  const input = {value: ''};
  const wrong = {};
  const right = {};
  const opener = eventTarget();
  const parts = {
    board, wrong, right, feedback: {}, more: {}, close: eventTarget(),
    form: eventTarget({querySelector: () => input})
  };
  const dialog = eventTarget({
    dataset: {accept: 'nh5', from: 'f6', to: 'h5'},
    contains: () => false,
    querySelector: selector => parts[selector.slice(13, -1)],
    showModal() { this.open = true; },
    close() {
      this.open = false;
      this.emit('close');
    }
  });
  const document = eventTarget({querySelector: () => dialog, querySelectorAll: () => [opener]});
  loadComponent('next-2027-puzzle', {document, Element: Square, HTMLElement: Square, setTimeout});

  const key = (target, key) => board.emit('keydown', {target, key});
  const click = target => board.emit('click', {target, detail: 1});
  const guess = value => {
    input.value = value;
    parts.form.emit('submit');
  };

  opener.emit('click');
  key(from, 'Enter');
  key(to, 'Enter');
  assert.equal(to.label, 'h5, black knight');
  assert.equal(from.label, 'f6, empty');

  key(to, 'Enter');
  const selectionAfterSuccess = to.dataset.selected;
  key(to, 'ArrowDown');
  assert.equal(document.activeElement, below);
  key(below, 'Enter');
  assert.equal(wrong.hidden, true, 'keyboard moves must leave success visible');
  assert.equal(selectionAfterSuccess, undefined);
  click(to);
  assert.equal(to.dataset.selected, undefined);
  guess('nf4');
  assert.equal(wrong.hidden, true, 'typed guesses must leave success visible');
  assert.equal(right.hidden, false);

  dialog.emit('keydown', {key: 'Escape'});
  opener.emit('click');
  assert.equal(document.activeElement, from);
  assert.equal(from.label, 'f6, black knight');
  assert.equal(right.hidden, true);
  guess('nf4');
  assert.equal(wrong.hidden, false);
  guess('Nh5+');
  assert.equal(right.hidden, false);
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
