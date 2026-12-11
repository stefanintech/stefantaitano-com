import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {fillDoors, teaser} from '../src/_config/filters/home.js';

describe('fillDoors', () => {
  const doors = [
    {key: 'chess', label: 'chess', url: '/chess/'},
    {key: 'letter', label: 'a letter', url: 'https://example.com/letter'}
  ];

  it('links each {key} and adds rel="noopener" to links that leave the site', () => {
    assert.equal(
      fillDoors('I play {chess} and send {letter}.', doors),
      'I play <a href="/chess/" data-door="chess">chess</a> and send <a href="https://example.com/letter" data-door="letter" rel="noopener">a letter</a>.'
    );
  });

  it('escapes the copy and the door fields', () => {
    assert.equal(
      fillDoors('<b>R&D</b> {x}', [{key: 'x', label: '<i>', url: '/a"b/'}]),
      '&lt;b&gt;R&amp;D&lt;/b&gt; <a href="/a&quot;b/" data-door="x">&lt;i&gt;</a>'
    );
  });

  it('fails on a {key} with no door', () => {
    assert.throws(() => fillDoors('Hello {nope}.', doors), /\{nope\}/);
  });
});

describe('teaser', () => {
  it('keeps the first sentence as plain text', () => {
    assert.equal(teaser('<p>Field Notes #002 is out. 📓 It covers a lot.</p>'), 'Field Notes #002 is out');
    assert.equal(teaser('<p>I&#39;m <a href="/x/">here</a> &amp; there!</p>'), "I'm here & there!");
  });

  it('cuts a long sentence at a word break', () => {
    assert.equal(
      teaser('<p>Landed in Alaska for the week, and I already found two spots I would tell anyone to try.</p>', 40),
      'Landed in Alaska for the week, and I…'
    );
  });

  it('returns an empty string for empty input', () => {
    assert.equal(teaser(undefined), '');
  });
});
