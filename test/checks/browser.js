/* global document, getComputedStyle, location, requestAnimationFrame */
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import sharp from 'sharp';
import {tests} from '../../src/_data/meta.js';

export const origin = 'http://localhost:8080';
const slides = '/talks/rubyconf-2026/slides/';
const archive = '/now/archive/';

export function verifyTargets(urls, sitemap) {
  const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname);
  for (const route of ['/', archive, '/chess/', '/checkins/']) assert.ok(paths.includes(route), route);
  const expected = [...new Set([...paths, slides])].map(route => origin + route);
  assert.deepEqual(urls.map(item => item.url).sort(), expected.sort());
  for (const {url, runners = ['htmlcs'], runnerOverride} of urls) {
    const route = new URL(url).pathname;
    if (runnerOverride) {
      assert.ok(Array.isArray(runnerOverride) && runnerOverride.length, url + ' empty runner override');
      assert.deepEqual(runners, runnerOverride, url + ' changed runner override');
    } else {
      assert.ok(runners.includes('htmlcs'), url + ' missing htmlcs');
    }
    if (route === '/checkins/' || (!runnerOverride && tests.pa11y.axePaths.includes(route))) {
      assert.ok(runners.includes('axe'), url + ' missing axe');
    }
  }
}

// Fixed screen coordinates, independent of the link's measured position.
// The cream border at y=14 sits between dark letterbox and padding, away from glyphs.
export async function assertExitPixels(png, width) {
  const pixels = await sharp(png).removeAlpha().raw().toBuffer();
  /** @type {Array<[number, [number, number, number]]>} */
  const samples = [[0, [6, 3, 4]], [2, [174, 165, 156]], [6, [12, 5, 7]]];
  for (const [row, rgb] of samples) {
    const stride = 120 * 3;
    const strip = pixels.subarray(row * stride, (row + 1) * stride);
    assert.ok(strip.length === stride && strip.every((value, i) => Math.abs(value - rgb[i % 3]) <= 4),
      `${slides} ${width}px exit at y=${12 + row}: expected RGB ${rgb}, got ${[...strip.slice(0, 3)]}`);
  }
}

async function waitForSlideLayout(page) {
  // Reduced motion still leaves a stage transition and delayed title animations.
  await page.waitForFunction(async () => {
    const elements = ['main', 'h1', 'nav a.presentation-exit'].map(selector => document.querySelector(selector));
    const sample = () => {
      const boxes = elements.map(element => element.getBoundingClientRect());
      const moving = document.getAnimations().some(animation =>
        (animation.pending || animation.playState === 'running') &&
        Number.isFinite(animation.effect?.getComputedTiming().endTime));
      return moving ? null : JSON.stringify(boxes);
    };
    const first = sample();
    if (!first) return false;
    for (let frame = 0; frame < 2; frame++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (sample() !== first) return false;
    }
    return true;
  }, {polling: 'raf', timeout: 5000});
}

async function visibleBox(page, selector) {
  const box = await page.$eval(selector, element => {
    if (!element.checkVisibility({opacityProperty: true, visibilityProperty: true})) return null;
    return element.getBoundingClientRect().toJSON();
  });
  assert.ok(box && box.width > 0 && box.height > 0 && box.left >= -0.5 &&
    box.right <= page.viewport().width + 0.5 && box.top >= -0.5 && box.top < page.viewport().height,
  `${selector} outside viewport: ${JSON.stringify(box)}`);
  return box;
}

async function homeKeys(page) {
  assert.equal(await page.$eval('.home-wave', el => getComputedStyle(el).animationName), 'none');
  await page.keyboard.press('Tab');
  await visibleBox(page, '.skip-link:focus-visible');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.hash === '#main');
  await page.keyboard.press('Tab');
  assert.ok(await page.$('main :focus'), 'skip link must move keyboard navigation into main');
  await page.focus('#poke-around summary');
  const search = '.home-poke > a[href="/search/"]';
  const checkPlacement = async (open, wrapped = false) => {
    const toggle = await page.$eval('#poke-around summary', el => el.getBoundingClientRect().toJSON());
    const link = await page.$eval(search, el => el.getBoundingClientRect().toJSON());
    assert.ok(link.width > 0 && link.height >= 44 && link.right <= page.viewport().width);
    if (wrapped) assert.ok(link.top >= toggle.bottom);
    else assert.ok(link.left >= toggle.right && Math.abs(link.top - toggle.top) < 1);
    assert.equal(await page.$eval('.home-latest', el => el.getClientRects().length > 0), !open);
  };
  await checkPlacement(false);
  if (page.viewport().width === 390) {
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await checkPlacement(false, true);
    await page.evaluate(() => { document.documentElement.style.removeProperty('font-size'); });
  }
  await page.keyboard.press('Tab');
  assert.ok(await page.$(search + ':focus-visible'));
  await page.focus('#poke-around summary');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#poke-around[open]', {timeout: 2000});
  await checkPlacement(true);
  for (const theme of ['dark', 'light']) {
    await page.focus('#' + theme + '-theme-toggle');
    await page.keyboard.press('Space');
    await page.waitForSelector(`html[data-theme="${theme}"] #${theme}-theme-toggle[aria-pressed="true"]`, {timeout: 2000});
  }
}

async function timelineKeys(page) {
  const jump = '.timeline nav a';
  assert.ok((await visibleBox(page, jump)).height >= 44);
  await page.focus(jump);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.timeline h2:focus', {timeout: 2000});
  await page.keyboard.press('Tab');
  await visibleBox(page, '.timeline-title:focus-visible');
  await page.focus('.timeline a[href="#top"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('h1#top:target', {timeout: 2000});
}

async function archiveKeys(page, width) {
  const pre = '#now-2026-10-13 ~ pre';
  await page.$eval(pre, el => el.scrollIntoView({block: 'center'}));
  const box = await visibleBox(page, pre);
  assert.ok(box.width >= Math.min(width - 44, 600));
  const mobile = width === 390;
  assert.equal(await page.$eval(pre, el => el.scrollWidth > el.clientWidth), mobile);
  assert.equal(await page.$eval(pre, el => el.getAttribute('tabindex')), mobile ? '0' : null);
  if (mobile) {
    await page.focus(pre);
    await page.keyboard.down('Shift');
    await page.keyboard.press('Tab');
    await page.keyboard.up('Shift');
    await page.keyboard.press('Tab');
    assert.ok(await page.$(pre + ':focus-visible'), 'archive code must be in the tab order');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(selector => document.querySelector(selector).scrollLeft > 0, {timeout: 2000}, pre);
  }
}

async function slideKeys(page, width) {
  const exit = await visibleBox(page, 'nav a.presentation-exit');
  assert.ok(exit.width >= 150 && exit.height >= 32, 'slide exit size');
  assert.equal(exit.top, 14);
  assert.equal(exit.right, width - 14);
  await assertExitPixels(await page.screenshot({clip: {x: width - 144, y: 12, width: 120, height: 8}}), width);
  await page.keyboard.press('Tab');
  assert.ok(await page.$('a.presentation-exit:focus-visible[href="/talks/rubyconf-2026/"]'));
  const [response] = await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')]);
  assert.equal(response.status(), 200);
  assert.equal(page.url(), origin + '/talks/rubyconf-2026/');
}

export async function openSearch(page) {
  // Subscribe before navigation so even an early idle callback is observed.
  // Once typing starts, every request (including another footer GET) still fails.
  const [, response] = await Promise.all([
    page.waitForRequest(request => request.url() === origin + '/.netlify/functions/lichess-status' &&
      request.method() === 'GET' && !request.hasPostData()),
    page.goto(origin + '/search/')
  ]);
  return response;
}

export async function visualChecks(page) {
  /** @type {Array<[string, typeof archiveKeys]>} */
  const checks = [['/', homeKeys], ['/search/', searchKeys], ['/timeline/', timelineKeys], [archive, archiveKeys], [slides, slideKeys]];
  await page.setCacheEnabled(false);
  await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}]);
  for (const width of [390, 1440]) {
    await page.setViewport({width, height: width === 390 ? 844 : 1000});
    for (const [route, check] of checks) {
      console.log(`Checking ${route} at ${width}px`);
      const response = route === '/search/' ? await openSearch(page) : await page.goto(origin + route);
      assert.equal(response.status(), 200);
      await page.evaluate(async () => { await document.fonts.ready; });
      if (route === slides) await waitForSlideLayout(page);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        'horizontal page overflow');
      const main = await visibleBox(page, 'main');
      assert.ok(Math.abs(main.width - (route === slides ? width : Math.min(width - 40, 640))) <= 1, 'main width');
      await visibleBox(page, 'h1');
      await check(page, width);
    }
    await page.evaluate(() => globalThis.localStorage.removeItem('theme-preference'));
  }
}

export function assertSearchResults(rows, term, expected, links, count, headings) {
  const normalize = text => text.toLowerCase().replace(/['’]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const query = normalize(term);
  const titleMatch = row => normalize(row.title).includes(query);
  const matches = rows.filter(row => titleMatch(row) || normalize(row.keywords).includes(query));
  // Stable title-first ordering also puts groups with title hits first.
  matches.sort((a, b) => Number(titleMatch(b)) - Number(titleMatch(a)));
  const groups = [...new Set(matches.map(row => row.group))];
  const ordered = groups.flatMap(group => matches.filter(row => row.group === group));
  assert.deepEqual(links, ordered.map(row => row.href));
  assert.deepEqual(links.filter(href => expected.includes(href)), expected);
  assert.deepEqual(headings, groups);
  if (!expected.length) assert.deepEqual(links, []);
  assert.equal(count, links.length === 0 ? 'No matches. Try another word.' :
    links.length === 1 ? '1 result' : links.length + ' results');
}

async function searchKeys(page) {
  const links = () => page.$$eval('#results a', nodes =>
    nodes.filter(node => node.getClientRects().length).map(node => node.getAttribute('href')));
  const count = () => page.$eval('#count', node => node.textContent);
  const state = () => page.evaluate(() => JSON.stringify([
    location.href, globalThis.history.length, globalThis.history.state, globalThis.localStorage, globalThis.sessionStorage
  ]));
  await page.waitForSelector('[role="search"]:not([hidden]) #query', {visible: true, timeout: 2000});
  await visibleBox(page, '#query');
  const initial = await state();
  const all = await links();
  const rows = await page.$$eval('#results li', items => items.map(item => ({
    group: item.closest('section').querySelector('h2').textContent,
    href: item.querySelector('a').getAttribute('href'),
    title: item.querySelector('a').textContent,
    keywords: item.querySelector('small').textContent + ' ' + (item.dataset.words || '')
  })));
  assert.deepEqual(all, rows.map(row => row.href));
  assert.equal(await count(), all.length + ' results');
  const requests = [];
  const record = request => requests.push(request.url());
  page.on('request', record);
  await page.focus('#query');
  const clear = async () => {
    await page.keyboard.press('Tab');
    assert.ok(await page.$('#clear:focus-visible'));
    await page.keyboard.press('Enter');
    assert.ok(await page.$('#query:focus'));
    assert.equal(await page.$eval('#query', el => el.value), '');
    assert.deepEqual(await links(), all);
    assert.equal(await count(), all.length + ' results');
  };
  let filtered;
  for (const [term, expected] of [
    [' STICKER--  machine!', ['/articles/how-i-built-a-sticker-machine/', '/projects/']],
    ['Rails', ['/articles/it-is-2026-and-im-learning-ruby-on-rails/']],
    ['Switch 2', ['/now/archive/#now-2026-11-28-switch-2']],
    ['zelda', ['/now/archive/#now-2026-11-28-switch-2']],
    ['zznomatch987', []],
    ['rUbYcOnF', ['/articles/volunteering-at-rubyconf-before-i-felt-ready/', '/talks/rubyconf-2026/']]
  ]) {
    await page.keyboard.type(term);
    await page.keyboard.press('Enter');
    filtered = await links();
    const headings = await page.$$eval('#results h2', nodes =>
      nodes.filter(el => el.getClientRects().length).map(el => el.textContent));
    assertSearchResults(rows, term, expected, filtered, await count(), headings);
    assert.equal(await state(), initial);
    if (term !== 'rUbYcOnF') await clear();
  }
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  assert.ok(await page.$('#results a:focus-visible'));
  // Observe delayed requests without depending on earlier navigations' inflight counts.
  await delay(500);
  page.off('request', record);
  assert.deepEqual(requests, []);
  await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')]);
  await page.goBack();
  assert.equal(page.url(), origin + '/search/');
  const value = await page.$eval('#query', el => el.value);
  assert.ok(value === '' || value === 'rUbYcOnF');
  assert.deepEqual(await links(), value ? filtered : all);

  await page.setJavaScriptEnabled(false);
  try {
    await page.reload();
    assert.equal(await page.$eval('[role="search"]', el => el.getClientRects().length), 0);
    assert.deepEqual(await links(), all);
  } finally {
    await page.setJavaScriptEnabled(true);
  }
}
