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
      piece: el.getAttribute('data-piece'),
      color: el.getAttribute('data-color'),
      svgCount: el.querySelectorAll('svg').length
    }));
    const originalFrom = await square(from);
    const originalTo = await square(to);
    const assertSolved = async () => {
      assert.deepEqual(await square(from), {
        label: `${move.from}, empty`, piece: null, color: null, svgCount: 0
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

it('keeps home controls operable with touch, keyboard, and native details without JavaScript', {skip: !preview}, async () => {
  const {default: puppeteer} = await import('puppeteer');
  const browser = await puppeteer.launch({headless: 'shell'});
  try {
    const page = await browser.newPage();
    const puzzle = '[data-puzzle-open]';
    const summary = '#poke-around > summary';
    const latestVisible = () => page.$eval('.home-latest a', el => el.getClientRects().length > 0);
    const disclosureOpen = () => page.$eval('#poke-around', el => el.open);
    const puzzleOpen = () => page.$eval('[data-puzzle-dialog]', el => el.open);
    const measure = () => page.evaluate((puzzle, summary) => {
      const button = document.querySelector(puzzle).getBoundingClientRect();
      const toggle = document.querySelector(summary).getBoundingClientRect();
      const left = Math.max(button.left, toggle.left);
      const right = Math.min(button.right, toggle.right);
      const top = Math.max(button.top, toggle.top);
      const bottom = Math.min(button.bottom, toggle.bottom);
      return {
        button: button.toJSON(),
        toggle: toggle.toJSON(),
        overlap: right > left && bottom > top ? {
          width: right - left, height: bottom - top, x: (left + right) / 2, y: (top + bottom) / 2
        } : null,
        viewport: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth
      };
    }, puzzle, summary);
    const hit = (selector, x, y) => page.evaluate((selector, x, y) =>
      Boolean(document.elementFromPoint(x, y)?.closest(selector)), selector, x, y
    );
    const focused = selector => page.$eval(':focus', (el, selector) => el.matches(selector), selector);
    const closePuzzle = async () => {
      await page.keyboard.press('Escape');
      await page.waitForFunction(selector => document.activeElement.matches(selector), {}, puzzle);
      assert.equal(await puzzleOpen(), false);
    };
    const assertDisclosure = async open => {
      assert.equal(await disclosureOpen(), open);
      assert.equal(await latestVisible(), !open);
    };
    const failures = [];

    await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}]);
    for (const width of [320, 390]) {
      for (const fontScale of [1, 2]) {
        const size = `${width}px at ${fontScale}×`;
        await page.setViewport({width, height: 750, isMobile: true, hasTouch: true});
        await page.goto(preview);
        await page.evaluate(async scale => {
          const root = document.documentElement;
          root.style.fontSize = `${parseFloat(getComputedStyle(root).fontSize) * scale}px`;
          await document.fonts.ready;
          document.querySelector('.home-poke').scrollIntoView({block: 'center'});
        }, fontScale);

        const closed = await measure();
        if (closed.overlap) {
          const {x, y} = closed.overlap;
          const hitsPuzzle = await hit(puzzle, x, y);
          await page.touchscreen.tap(x, y);
          failures.push({size, overlap: closed.overlap, hitsPuzzle,
            puzzleOpen: await puzzleOpen(), disclosureOpen: await disclosureOpen()});
          continue;
        }
        assert.equal(closed.viewport, width, size);
        assert.equal(closed.scrollWidth, width, size);
        await assertDisclosure(false);

        for (const edge of ['left', 'right']) {
          for (const [selector, rect] of [[puzzle, 'button'], [summary, 'toggle']]) {
            await page.$eval(selector, el => el.scrollIntoView({block: 'center'}));
            const bounds = (await measure())[rect];
            const x = bounds[edge] + (edge === 'left' ? 6 : -6);
            const y = bounds.top + bounds.height / 2;
            assert.ok(await hit(selector, x, y), `${size}: ${selector} ${edge} edge`);
            await page.touchscreen.tap(x, y);
            assert.equal(await puzzleOpen(), selector === puzzle);
            await assertDisclosure(selector === summary);
            if (selector === puzzle) {
              await closePuzzle();
            } else {
              const opened = await measure();
              assert.equal(opened.overlap, null, size);
              assert.equal(opened.scrollWidth, width, size);
              await page.tap(summary);
              await assertDisclosure(false);
            }
          }
        }

        await page.focus('.home-para a:last-of-type');
        await page.keyboard.press('Tab');
        assert.ok(await focused(puzzle), size);
        await page.keyboard.press('Enter');
        assert.equal(await puzzleOpen(), true);
        await closePuzzle();
        await page.keyboard.press('Tab');
        assert.ok(await focused(summary), size);
        await page.keyboard.press('Space');
        await assertDisclosure(true);
        await page.keyboard.press('Enter');
        await assertDisclosure(false);
      }
    }
    assert.deepEqual(failures, [], 'home controls overlap at the measured intersection');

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
      assert.equal(await page.$eval(summary, el =>
        Number(getComputedStyle(el).fontWeight) > Number(getComputedStyle(document.querySelector('.rasa-footer')).fontWeight)
      ), true);
      await assertDisclosure(false);
      await page.click(summary);
      await assertDisclosure(true);
      await page.click(summary);
      await assertDisclosure(false);
    }
  } finally {
    await browser.close();
  }
});
