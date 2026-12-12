// Opt in with HOME_PREVIEW_URL set to the local site or Netlify deploy preview.
/* global document, getComputedStyle, location, window */
import assert from 'node:assert/strict';
import {it} from 'node:test';

const preview = process.env.HOME_PREVIEW_URL;

it('verifies desktop artwork and the named puzzle in the browser', {skip: !preview}, async () => {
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

    assert.deepEqual(await visibleArt(), []);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await page.$eval(':focus', el => el.dataset.door), 'sticker');
    assert.deepEqual(await visibleArt(), ['sticker']);
    await page.keyboard.press('Tab');
    assert.deepEqual(await visibleArt(), ['places']);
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
    await page.hover(door('places'));
    assert.deepEqual(await visibleArt(), ['places']);
    assert.equal(await page.$eval('[data-reveal="places"]', el => el.getAttribute('aria-hidden')), 'true');
    assert.equal(await page.$eval('[data-reveal="places"]', el => el.getBoundingClientRect().left > el.parentElement.getBoundingClientRect().right), true);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.deepEqual(await visibleArt(), []);

    const opener = await page.$('::-p-aria([name="Try a puzzle"][role="button"])');
    assert.ok(opener, 'the puzzle button must be named Try a puzzle');
    assert.equal(await opener.evaluate(el => el.innerText.trim()), 'Try a puzzle');
    await opener.click();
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
    await page.waitForFunction(() => !document.querySelector('[data-revealed]'));
    assert.deepEqual(await visibleArt(), []);
    await page.evaluate(() => { location.hash = 'poke-around'; });
    await page.waitForFunction(() => document.querySelector('#poke-around').open);

    assert.equal(await page.$eval('.home-latest', el => el.getClientRects().length), 0);

    await page.setViewport({width: 1200, height: 800, hasTouch: true});
    await page.goto(preview);
    await page.hover(door('places'));
    assert.deepEqual(await visibleArt(), []);
    await page.setViewport({width: 320, height: 750, isMobile: true, hasTouch: true});
    await page.goto(preview);
    const destination = await page.$eval(door('chess'), el => el.href);
    await Promise.all([page.waitForNavigation(), page.tap(door('chess'))]);
    assert.equal(new URL(page.url()).pathname, new URL(destination).pathname);
  } finally {
    await browser.close();
  }
});

it('keeps art out of the resting layout and toggles the latest article with native details without JavaScript', {skip: !preview}, async () => {
  const {default: puppeteer} = await import('puppeteer');
  const browser = await puppeteer.launch({headless: 'shell'});
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: 'dark'}]);
    for (const viewport of [
      {width: 320, height: 750, isMobile: true, hasTouch: true},
      {width: 1200, height: 800, hasTouch: true},
      {width: 1440, height: 900, hasTouch: false}
    ]) {
      await page.setViewport(viewport);
      await page.goto(preview);
      assert.deepEqual(await page.$$eval('.home-reveal', nodes =>
        nodes.filter(node => node.getClientRects().length).map(node => node.dataset.reveal)
      ), []);
      assert.equal(await page.$eval('.home-hello', el =>
        el.getBoundingClientRect().bottom - el.querySelector('.home-para').getBoundingClientRect().bottom
      ), 0, 'art must not leave space beneath the paragraph');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
      const summary = '#poke-around > summary';
      assert.equal(await page.$eval(summary, el =>
        Number(getComputedStyle(el).fontWeight) > Number(getComputedStyle(document.querySelector('.rasa-footer')).fontWeight)
      ), true);
      const visible = () => page.$eval('.home-latest a', el => el.getClientRects().length > 0);
      assert.equal(await page.$eval('#poke-around', el => el.open), false);
      assert.equal(await visible(), true);
      await page.click(summary);
      assert.equal(await page.$eval('#poke-around', el => el.open), true);
      assert.equal(await visible(), false);
      await page.click(summary);
      assert.equal(await visible(), true);
    }
  } finally {
    await browser.close();
  }
});
