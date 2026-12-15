// Fixture tests for the /checkins/ tile grid and the /now ordering helpers.
// Every place name here is made up
// (region and country `ZZ`).
import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import Eleventy from '@11ty/eleventy';
import {compareNowEntries, createCheckinsCollection, nowAnchor} from '../src/_config/collections.js';
import {formatDateUtc} from '../src/_config/filters/dates.js';
import {firstBlock, nbsp} from '../src/_config/filters/feed-text.js';
import {drafts} from '../src/_config/plugins/drafts.js';
import {checkinAnchor} from '../src/_config/utils/checkin-map.js';

const FIXTURE = './test/fixtures/checkin-tiles';

const render = async ({url = '/tiles/'} = {}) => {
  const elev = new Eleventy(FIXTURE, `${FIXTURE}/_site`, {
    quietMode: true,
    configPath: `${FIXTURE}/eleventy.config.js`,
    config: eleventyConfig => {
      eleventyConfig.setIncludesDirectory('../../../src/_includes');
      eleventyConfig.addPlugin(drafts);
      eleventyConfig.addFilter('formatDateUtc', formatDateUtc);
      eleventyConfig.addFilter('nowAnchor', nowAnchor);
      eleventyConfig.addFilter('checkinAnchor', checkinAnchor);
      eleventyConfig.addFilter('firstBlock', firstBlock);
      eleventyConfig.addFilter('nbsp', nbsp);
      eleventyConfig.addCollection(
        'fixtureCheckins',
        createCheckinsCollection({dir: `${FIXTURE}/checkins`, imagesDir: `${FIXTURE}/no-images`})
      );
    }
  });
  elev.disableLogger();
  const pages = await elev.toJSON();
  return pages.find(entry => entry.url === url)?.content ?? '';
};

const buildTiles = () => render();
const tiles = html => html.match(/<li class="rasa-tile[\s\S]*?<\/li>/g) ?? [];
const tileLabel = tile => tile.match(/rasa-tile__label"><a href="([^"]+)">([^<]*)<\/a>/);


describe('/checkins/ tile grid fixture build', () => {
  it('shows every published check-in newest first, and no future or draft one', async () => {
    const html = await buildTiles();
    const days = tiles(html).map(tile => tile.match(/<time datetime="([^"]+)"/)[1]);
    assert.deepEqual(days, ['2025-05-04', '2025-05-02']);
    for (const hidden of ['Draftville', 'Hidden Draft Cafe', 'Futureville', 'Future Overlook', '2099']) {
      assert.ok(!html.includes(hidden), `${hidden} reached the grid`);
    }
  });

  it('labels a city-only tile with the city and no place name', async () => {
    const tile = tiles(await buildTiles()).find(entry => entry.includes('Short walk'));
    const [, href, text] = tileLabel(tile);
    assert.equal(text, 'Fakeburg');
    assert.ok(!tile.includes('·'), 'city-only tile has a place separator');
    assert.ok(!tile.includes('ZZ'), 'city-only tile shows a region or country');
    assert.ok(!tile.includes('Park'), 'city-only tile shows the kind as a place');
    assert.match(tile, new RegExp(`id="${href.slice(1)}"`));
  });

  it('labels a place tile with the place and the city', async () => {
    const tile = tiles(await buildTiles()).find(entry => entry.includes('Example Pier'));
    assert.equal(tileLabel(tile)[2].replaceAll('&nbsp;', '\u00a0'), 'Example Pier\u00a0· Fakeburg');
    assert.match(tile, /Windy at the end of the pier\./);
    assert.ok(!tile.includes('ZZ'), 'place tile shows a region or country');
  });

  it('keeps the checkin-<hash> ids and makes a text tile when there is no image', async () => {
    for (const tile of tiles(await buildTiles())) {
      assert.match(tile, /^<li class="rasa-tile rasa-tile--text" id="checkin-[0-9a-f]{10}">/);
      assert.ok(!tile.includes('<img'), 'text tile invented a picture');
    }
  });

  it('puts no coordinates in the grid', async () => {
    const html = await buildTiles();
    assert.doesNotMatch(html, /\b(lat|lon|lng|latitude|longitude|coords?)\b/i);
    assert.doesNotMatch(html, /-?\d{1,3}\.\d{2,}/, 'found a coordinate-looking number');
  });
});

describe('compareNowEntries', () => {
  const entry = (inputPath, day) => ({inputPath, date: new Date(`${day}T00:00:00.000Z`)});

  it('puts a later day before an earlier one', () => {
    const newer = entry('./src/now-entries/2026-10-20.md', '2026-10-20');
    const older = entry('./src/now-entries/2026-10-16.md', '2026-10-16');
    assert.ok(compareNowEntries(newer, older) < 0);
    assert.ok(compareNowEntries(older, newer) > 0);
  });

  it('puts a same-day date-plus-slug file above the plain date file', () => {
    const plain = entry('./src/now-entries/2026-10-20.md', '2026-10-20');
    const slug = entry('./src/now-entries/2026-10-20-photo-frame.md', '2026-10-20');
    assert.deepEqual([plain, slug].sort(compareNowEntries).map(item => item.inputPath), [
      './src/now-entries/2026-10-20-photo-frame.md',
      './src/now-entries/2026-10-20.md'
    ]);
  });
});

describe('nowAnchor', () => {
  const dated = day => ({date: new Date(`${day}T00:00:00.000Z`), fileSlug: day});

  it('keeps a date-only filename on now-YYYY-MM-DD', () => {
    assert.equal(nowAnchor(dated('2026-10-20')), 'now-2026-10-20');
  });

  it('adds the slug when two notes share a day', () => {
    assert.equal(
      nowAnchor({date: new Date('2026-10-20T00:00:00.000Z'), fileSlug: 'photo-frame'}),
      'now-2026-10-20-photo-frame'
    );
  });
});
