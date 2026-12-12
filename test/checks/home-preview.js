// Opt in with HOME_PREVIEW_URL set to the local site or Netlify deploy preview.
/* global document, getComputedStyle, location, window */
import assert from 'node:assert/strict';
import {it} from 'node:test';

const preview = process.env.HOME_PREVIEW_URL;

it('verifies homepage B and puzzle behavior in the browser', {skip: !preview}, async () => {
  const {default: puppeteer} = await import('puppeteer');
  const browser = await puppeteer.launch({headless: 'shell'});
  try {
    const page = await browser.newPage();
    await page.setViewport({width: 1440, height: 900});
    await page.goto(preview);
    const door = key => `.home-para [data-door="${key}"]`;
    const visibleArt = () => page.$$eval('.home-reveal', nodes =>
      nodes.filter(node => getComputedStyle(node).display !== 'none').map(node => node.dataset.reveal)
    );

    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await page.$eval(':focus', el => el.dataset.door), 'chess');
    assert.deepEqual(await visibleArt(), ['chess']);
    await page.hover(door('books'));
    assert.deepEqual(await visibleArt(), ['books']);
    await page.keyboard.press('Escape');
    assert.deepEqual(await visibleArt(), []);
    assert.equal(await page.$eval(':focus', el => el.dataset.door), 'chess');
    await page.mouse.move(1, 1);
    await page.hover(door('books'));
    assert.deepEqual(await visibleArt(), ['books']);
    await page.keyboard.press('Tab');
    assert.equal(await page.$eval(':focus', el => el.dataset.door), 'books');
    await page.keyboard.press('Tab');
    assert.deepEqual(await visibleArt(), ['places']);
    assert.equal(await page.$eval('[data-reveal="places"]', el => el.getAttribute('aria-hidden')), 'true');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.deepEqual(await visibleArt(), []);

    await page.click('[data-puzzle-open]');
    const dialog = '[data-puzzle-dialog]';
    const move = await page.$eval(dialog, el => ({...el.dataset}));
    const from = `[data-square="${move.from}"]`;
    const to = `[data-square="${move.to}"]`;
    const square = selector => page.$eval(selector, el => ({
      label: el.getAttribute('aria-label'),
      piece: el.dataset.piece,
      color: el.dataset.color,
      svgCount: el.querySelectorAll('svg').length
    }));
    const originalFrom = await square(from);
    const originalTo = await square(to);
    const assertSolved = async () => {
      assert.deepEqual(await square(from), {
        label: `${move.from}, empty`, piece: undefined, color: undefined, svgCount: 0
      });
      assert.deepEqual(await square(to), {
        ...originalFrom, label: `${move.to}${originalFrom.label.slice(move.from.length)}`
      });
      assert.equal(await page.$eval('[data-puzzle-right]', el => el.hidden), false);
    };
    await page.focus(from);
    await page.keyboard.press('Enter');
    await page.focus(to);
    await page.keyboard.press('Enter');
    await assertSolved();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement.matches('[data-puzzle-open]'));
    await page.click('[data-puzzle-open]');
    assert.deepEqual(await square(from), originalFrom);
    assert.deepEqual(await square(to), originalTo);
    await page.type('#next-puzzle-move', 'invalid');
    await page.keyboard.press('Enter');
    assert.equal(await page.$eval('[data-puzzle-wrong]', el => el.hidden), false);
    await page.type('#next-puzzle-move', move.accept.split(/\s+/)[0]);
    await page.keyboard.press('Enter');
    await assertSolved();
    await page.keyboard.press('Escape');

    await page.hover(door('sticker'));
    assert.deepEqual(await visibleArt(), ['sticker']);
    await page.setViewport({width: 390, height: 844});
    await page.waitForFunction(() => !document.querySelector('[data-reveal="places"]').hasAttribute('aria-hidden'));
    assert.deepEqual(await visibleArt(), ['places']);
    assert.equal(await page.evaluate(() => document.querySelector('[data-revealed]') === null), true);
    await page.evaluate(() => { location.hash = 'poke-around'; });
    await page.waitForFunction(() => document.querySelector('#poke-around').open);

    await page.setJavaScriptEnabled(false);
    await page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: 'dark'}]);
    await page.setViewport({width: 320, height: 750, isMobile: true, hasTouch: true});
    await page.goto(preview);
    assert.deepEqual(await visibleArt(), ['places']);
    const scene = await page.$eval('[data-reveal="places"]', el => ({
      width: el.getBoundingClientRect().width,
      variants: [...el.querySelectorAll('img')]
        .filter(img => getComputedStyle(img).display !== 'none').map(img => img.dataset.variant),
      overflow: document.documentElement.scrollWidth > window.innerWidth
    }));
    assert.deepEqual(scene, {width: 158, variants: ['night'], overflow: false});
    await page.setJavaScriptEnabled(true);
    await page.goto(preview);
    const destination = await page.$eval(door('chess'), el => el.href);
    await Promise.all([page.waitForNavigation(), page.tap(door('chess'))]);
    assert.equal(new URL(page.url()).pathname, new URL(destination).pathname);
  } finally {
    await browser.close();
  }
});
