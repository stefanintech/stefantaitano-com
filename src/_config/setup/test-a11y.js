// npm run test:a11y — build the test-only config, then serve static output on loopback.
import assert from 'node:assert/strict';
import {execSync} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import pa11y from 'pa11y';
import puppeteer from 'puppeteer';
import send from 'send';
import {origin, verifyTargets, visualChecks} from '../../../test/checks/browser.js';

execSync('npm run pa11y:build', {
  stdio: 'inherit',
  env: {...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --import=./test/checks/offline-build.js`}
});
const {defaults, urls} = JSON.parse(readFileSync('dist/pa11y.json', 'utf8'));
verifyTargets(urls, readFileSync('dist/sitemap.xml', 'utf8'));
assert.equal(defaults.standard, 'WCAG2AA');

const server = createServer((req, res) => {
  send(req, new URL(req.url, origin).pathname, {root: 'dist'}).pipe(res);
});
server.listen(8080, '127.0.0.1');
await once(server, 'listening');

async function offlinePage(browser, check) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === origin || ['data:', 'blob:'].includes(url.protocol)) return request.continue();
      return request.abort();
    });
    await check(page);
  } finally {
    await context.close();
  }
}

let browser;
try {
  browser = await puppeteer.launch(defaults.chromeLaunchConfig);
  for (const {url, ignore, runners} of urls) {
    console.log(`Pa11y ${url} at 1280px`);
    await offlinePage(browser, async page => {
      // Navigate once, without waiting for network idle on pages with embeds.
      await page.setViewport(pa11y.defaults.viewport);
      const response = await page.goto(url, {timeout: 30000});
      assert.equal(response.status(), 200, url);
      assert.equal(page.url(), url);
      await page.evaluate(async () => { await globalThis.document.fonts.ready; });
      const {issues} = await pa11y(url, {
        ...defaults, browser, page, ignoreUrl: true, timeout: 30000,
        runners: runners ?? pa11y.defaults.runners, ignore: [...defaults.ignore, ...ignore]
      });
      assert.equal(issues.length, 0, [url, ...issues.map(i => `${i.code} ${i.selector} ${i.message}`)].join('\n'));
    });
  }
  await offlinePage(browser, visualChecks);
} finally {
  server.close();
  await browser?.close();
}
