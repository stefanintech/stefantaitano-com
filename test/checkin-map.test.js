// Fixture tests for the check-ins city list. Every place name here is made up
// (region and country `ZZ`), and none of them stands for a real exclusion.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {describe, it} from 'node:test';
import {runInNewContext} from 'node:vm';
import Eleventy from '@11ty/eleventy';
import {createCheckinsCollection} from '../src/_config/collections.js';
import {drafts} from '../src/_config/plugins/drafts.js';
import {
  buildCheckinCities,
  buildCheckinMap,
  indexCentroids,
  isExcluded,
  loadExclusions,
  normalizeName,
  parseExclusions,
  selectFrame
} from '../src/_config/utils/checkin-map.js';
import {inExtent, projector} from '../src/_config/utils/map-projection.js';

const FIXTURE = './test/fixtures/checkin-map';

const CENTROIDS = {
  'Fakeburg|ZZ|ZZ': {lat: 12.3, lon: 45.6, tier: 'town'},
  'Draftville|ZZ|ZZ': {lat: 23.4, lon: 56.7, tier: 'town'},
  'Futureville|ZZ|ZZ': {lat: 34.5, lon: 67.8, tier: 'metro'}
};

const EXCLUDE = 'Testville|ZZ|ZZ; Saint Testville|ZZ|ZZ; Fakeburg|ZZ|ZZ|EXAMPLE  school.';

// Covers the fixture centroids. Not a real place, and not the site outline.
const OUTLINE = {
  country: 'ZZ',
  width: 400,
  height: 200,
  extent: {west: 0, east: 90, south: 0, north: 80},
  projection: {type: 'albers', parallels: [29.5, 45.5], origin: [-96, 37.5], scale: 200, translate: [200, 100]},
  states: [{postal: 'ZZ', name: 'Zedland', d: 'M0 0L10 0L10 10Z'}]
};

const quietLog = {warn: () => {}};

const build = async ({centroids = CENTROIDS, exclude = EXCLUDE, outline = OUTLINE} = {}) => {
  const exclusions = parseExclusions(exclude);
  const elev = new Eleventy(FIXTURE, `${FIXTURE}/_site`, {
    quietMode: true,
    configPath: `${FIXTURE}/eleventy.config.js`,
    config: eleventyConfig => {
      eleventyConfig.setIncludesDirectory('../../../src/_includes');
      eleventyConfig.addPlugin(drafts);
      eleventyConfig.addGlobalData('centroids', centroids);
      eleventyConfig.addGlobalData('outline', outline);
      eleventyConfig.addCollection(
        'fixtureCheckins',
        createCheckinsCollection({dir: `${FIXTURE}/checkins`, imagesDir: `${FIXTURE}/no-images`})
      );
      eleventyConfig.addFilter('checkinCities', (checkins, data) =>
        buildCheckinCities(checkins, {centroids: data, exclusions})
      );
      eleventyConfig.addFilter('checkinMap', (cities, data, outline) => buildCheckinMap(cities, {centroids: data, outline}));
    }
  });
  // Keeps the expected failures out of the build log, where they'd look real.
  elev.disableLogger();
  elev.errorHandler.logger = elev.logger;
  const pages = await elev.toJSON();
  const page = url => pages.find(entry => entry.url === url)?.content ?? '';
  return {cities: page('/cities/'), collection: page('/collection/'), map: page('/map/')};
};

// Eleventy wraps errors thrown from filters, so collect the whole cause chain.
const errorText = error => {
  const messages = [];
  for (let current = error; current; current = current.originalError ?? current.cause) {
    messages.push(String(current.message ?? current));
  }
  return messages.join('\n');
};

const item = (fileSlug, data) => ({
  fileSlug,
  inputPath: `./fixture/${fileSlug}.md`,
  data: {publishAfter: '2025-01-02T12:00:00-05:00', country: 'ZZ', region: 'ZZ', precision: 'city', ...data}
});

describe('fixture build (collection → exclusions → city list)', () => {
  it('lists published, non-excluded cities with counts and anchors', async () => {
    const {cities} = await build();
    assert.match(cities, /<h3 class="checkins-city__name">Fakeburg, ZZ<\/h3>/);
    assert.match(cities, /id="city-fakeburg-zz-zz"/);
    assert.match(cities, /2 check-ins/);
    assert.match(cities, /<a href="#checkin-[0-9a-f]{10}">Example Pier<\/a>/);
    assert.match(cities, /<a href="#checkin-[0-9a-f]{10}">Trail<\/a>/);
  });

  it('renders a named Cities region with a heading outside the disclosure', async () => {
    const {cities: html} = await build();
    assert.equal(html.split('id="checkins-cities-title"').length - 1, 1);
    assert.match(html, /<section class="checkins-cities" aria-labelledby="checkins-cities-title">\s*<h2 id="checkins-cities-title" class="visually-hidden">Cities<\/h2>\s*<details[^>]*>\s*<summary>Cities<\/summary>/);
  });

  it('keeps city fragments reachable with or without native fragment reveal', async () => {
    const {cities: html, map} = await build();
    const directory = html.match(/<details\b([^>]*)>\s*<summary>Cities<\/summary>([\s\S]*?)<\/details>/);
    assert.ok(directory, 'expected a native Cities disclosure');
    assert.match(directory[1], /(?:^|\s)open(?:\s|$)/, 'Cities must render open without JavaScript');
    const script = directory[2].match(/^\s*<script>([\s\S]*?)<\/script>\s*<ul class="checkins-cities__list"/);
    assert.ok(script, 'expected disclosure setup before parsing the list');
    const cityIds = Array.from(directory[2].matchAll(/<li class="checkins-city" id="([^"]+)"/g), match => match[1]);
    assert.ok(cityIds.length);
    for (const id of cityIds) assert.equal(html.split(`id="${id}"`).length - 1, 1);
    assert.deepEqual(directory[1].match(/data-city-ids="([^"]+)"/)?.[1].split(' '), cityIds);
    const pinHashes = Array.from(map.matchAll(/<a class="checkins-map__spot" href="([^"]+)"/g), match => match[1]);
    assert.ok(pinHashes.length);
    for (const hash of pinHashes) assert.ok(cityIds.includes(decodeURIComponent(hash.slice(1))));

    const pinHash = pinHashes[0];
    const cityId = decodeURIComponent(pinHash.slice(1));
    const start = hash => {
      const disclosure = {open: true, dataset: {cityIds: cityIds.join(' ')}};
      const location = {hash};
      const events = new Map();
      const addEventListener = (type, handler) => events.set(type, handler);
      let scrolls = 0;
      const city = {
        matches: selector => selector === '.checkins-city',
        closest: selector => selector === 'details' ? disclosure : null,
        scrollIntoView: () => {
          assert.equal(disclosure.open, true);
          scrolls++;
        }
      };
      const document = {
        currentScript: {parentElement: disclosure},
        addEventListener,
        getElementById: () => null
      };
      runInNewContext(script[1], {document, location, addEventListener});
      // The parser reaches the city after the script runs. No native reveal is simulated.
      document.getElementById = id => id === cityId ? city : null;
      const clickPin = overrides => events.get('click')({
        button: 0,
        target: {closest: selector => selector === 'a.checkins-map__spot' ? {hash: pinHash} : null},
        ...overrides
      });
      return {disclosure, location, events, clickPin, scrolls: () => scrolls};
    };

    assert.equal(start(pinHash).disclosure.open, true);
    assert.equal(start('#%63' + cityId.slice(1)).disclosure.open, true);
    for (const hash of ['', '#checkins-cities-title', '#city-missing', '#%zz']) {
      assert.equal(start(hash).disclosure.open, false);
    }

    const visit = start('');
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey', 'defaultPrevented']) {
      visit.clickPin({[modifier]: true});
      assert.equal(visit.disclosure.open, false);
    }
    visit.clickPin({button: 1});
    assert.equal(visit.disclosure.open, false);
    visit.clickPin({detail: 0});
    assert.equal(visit.disclosure.open, true);
    assert.equal(visit.location.hash, '');

    visit.location.hash = pinHash;
    visit.events.get('hashchange')();
    assert.equal(visit.scrolls(), 0, 'an open city uses ordinary fragment navigation');
    visit.disclosure.open = false;
    visit.clickPin();
    assert.equal(visit.disclosure.open, true, 'the same pin reveals a manually closed directory');

    visit.disclosure.open = false;
    for (const hash of ['#checkins-cities-title', '#city-missing', '#%zz']) {
      visit.location.hash = hash;
      visit.events.get('hashchange')();
      assert.equal(visit.disclosure.open, false);
    }
    visit.location.hash = pinHash;
    visit.events.get('hashchange')();
    assert.equal(visit.disclosure.open, true);
    assert.equal(visit.scrolls(), 1, 'scroll after revealing a previously hidden fragment');
  });

  it('drops drafts and future publishAfter entries from the collection itself', async () => {
    const {collection, cities} = await build();
    assert.doesNotMatch(collection, /draftville|futureville/);
    assert.doesNotMatch(cities, /Draftville|Futureville/);
  });

  it('drops excluded cities, alias spellings, and excluded places', async () => {
    const {collection, cities} = await build();
    assert.match(collection, /st-testville/);
    assert.doesNotMatch(cities, /testville/i);
    assert.doesNotMatch(cities, /Example School/i);
  });

  it('puts no coordinates, dates, or "latest" in the HTML', async () => {
    const {cities} = await build();
    for (const {lat, lon} of Object.values(CENTROIDS)) {
      assert.ok(!cities.includes(String(lat)) && !cities.includes(String(lon)));
    }
    assert.doesNotMatch(cities, /\b(lat|lon|latitude|longitude)\b/i);
    assert.doesNotMatch(cities, /<time|datetime|\b(19|20)\d{2}\b/);
    assert.doesNotMatch(cities, /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/);
    assert.doesNotMatch(cities, /latest|last seen/i);
  });

  it('draws the map as links to the city list, with no coordinates or dates', async () => {
    const {map} = await build();
    assert.match(map, /aria-label="Map of cities with check-ins"/);
    assert.match(map, /href="#city-fakeburg-zz-zz"/);
    assert.match(map, /aria-label="Fakeburg, ZZ: 2 check-ins"/);
    assert.match(map, /<path class="checkins-map__state" d="M0 0L10 0L10 10Z"/);
    assert.doesNotMatch(map, /Near /);
    assert.doesNotMatch(map, /Draftville|Futureville|Testville|Example School/i);
    for (const {lat, lon} of Object.values(CENTROIDS)) {
      assert.ok(!map.includes(String(lat)) && !map.includes(String(lon)));
    }
    assert.doesNotMatch(map, /\b(lat|lon|latitude|longitude)\b/i);
    assert.doesNotMatch(map, /<time|datetime|\b(19|20)\d{2}\b/);
  });

  it('draws an inset frame without moving the main map', async () => {
    const outline = {
      width: OUTLINE.width,
      height: OUTLINE.height,
      frames: [
        {id: 'us', role: 'main', view: 'us', ...OUTLINE},
        {
          id: 'hi',
          label: 'Hawaii',
          role: 'inset',
          view: 'us',
          country: 'ZZ',
          region: 'HI',
          width: 80,
          height: 40,
          extent: {west: 0, east: 5, south: 0, north: 5},
          projection: OUTLINE.projection,
          states: [{postal: 'HI', name: 'Hawaii', d: 'M1 1L8 1L8 8Z'}]
        }
      ]
    };
    const {map} = await build({outline});
    assert.match(map, /data-frame="hi"/);
    assert.match(map, /checkins-map__inset-label">Hawaii</);
    assert.match(map, /<path class="checkins-map__state" d="M1 1L8 1L8 8Z"/);
    assert.match(map, /href="#city-fakeburg-zz-zz"/);
    const insets = map.slice(map.indexOf('checkins-map__insets'));
    assert.doesNotMatch(insets, /Fakeburg/);
    assert.doesNotMatch(map, /\b(lat|lon|latitude|longitude)\b/i);
  });

  it('fails the build on a missing centroid', async () => {
    const {['Fakeburg|ZZ|ZZ']: _removed, ...rest} = CENTROIDS;
    await assert.rejects(build({centroids: rest}), error => {
      assert.match(errorText(error), /no centroid for "Fakeburg\|ZZ\|ZZ"/);
      return true;
    });
  });

  it('fails the build when a centroid belongs to an excluded city, without naming it', async () => {
    const centroids = {...CENTROIDS, 'Testville|ZZ|ZZ': {lat: 1.1, lon: 2.2, tier: 'town'}};
    await assert.rejects(build({centroids}), error => {
      const text = errorText(error);
      assert.match(text, /matches CHECKIN_MAP_EXCLUDE/);
      assert.doesNotMatch(text, /testville/i);
      return true;
    });
  });
});

describe('normalization', () => {
  it('treats St./Saint, case, and punctuation the same', () => {
    const forms = ['St. Testville', 'Saint Testville', 'ST TESTVILLE', 'saint-testville', 'St.Testville', ' St  Testville. '];
    for (const form of forms) assert.equal(normalizeName(form), 'saint testville');
  });

  it('matches full state names, country aliases, and blank regions', () => {
    const rules = parseExclusions('Testville|VT|US');
    assert.ok(isExcluded({city: 'Testville', region: 'Vermont', country: 'USA'}, rules));
    assert.ok(isExcluded({city: 'testville', country: 'US'}, rules));
    assert.ok(!isExcluded({city: 'Testville', region: 'NH', country: 'US'}, rules));
  });

  it('lets a city-only key cover any region and a place of the same name', () => {
    const rules = parseExclusions('Fakeburg');
    assert.ok(isExcluded({city: 'Fakeburg', region: 'ZZ', country: 'ZZ'}, rules));
    assert.ok(isExcluded({city: 'Elsewhere', place: 'Fakeburg', region: 'ZZ', country: 'ZZ'}, rules));
  });

  it('accepts newlines and wildcards, and rejects malformed entries', () => {
    const rules = parseExclusions('Testville|ZZ|ZZ\n*|*|*|Example School');
    assert.equal(rules.length, 2);
    assert.ok(isExcluded({city: 'Anywhere', place: 'example school', region: 'ZZ', country: 'ZZ'}, rules));
    assert.throws(() => parseExclusions('a|b|c|d|e'), /entry 1 has more than four fields/);
    assert.throws(() => parseExclusions('Testville; *|*|*'), /entry 2 would match every check-in/);
  });
});

describe('CHECKIN_MAP_EXCLUDE loading', () => {
  it('fails production builds when the var is missing or blank', () => {
    assert.throws(() => loadExclusions({CONTEXT: 'production'}, quietLog), /CHECKIN_MAP_EXCLUDE is not set/);
    assert.throws(() => loadExclusions({CONTEXT: 'production', CHECKIN_MAP_EXCLUDE: '  '}, quietLog));
  });

  it('warns and leaves the list out in previews and local builds', () => {
    const warnings = [];
    const log = {warn: message => warnings.push(message)};
    assert.equal(loadExclusions({CONTEXT: 'deploy-preview'}, log), null);
    assert.equal(loadExclusions({}, log), null);
    assert.equal(warnings.length, 2);
    assert.deepEqual(buildCheckinCities([item('2025-01-01-fakeburg', {city: 'Fakeburg'})], {centroids: CENTROIDS, exclusions: null}), []);
  });

  it('never echoes the value in its messages', () => {
    const warnings = [];
    loadExclusions({CONTEXT: 'branch-deploy'}, {warn: message => warnings.push(message)});
    const rules = loadExclusions({CONTEXT: 'production', CHECKIN_MAP_EXCLUDE: 'Testville|ZZ|ZZ'}, quietLog);
    assert.equal(rules.length, 1);
    assert.doesNotMatch(warnings.join(' '), /testville/i);
  });
});

describe('centroid lookup', () => {
  const exclusions = parseExclusions('Testville|ZZ|ZZ');

  it('fails on an ambiguous city with no region', () => {
    const centroids = {'Fakeburg|ZZ|ZZ': {lat: 1.1, lon: 1.1, tier: 'town'}, 'Fakeburg|YY|ZZ': {lat: 2.2, lon: 2.2, tier: 'town'}};
    const items = [item('2025-01-01-fakeburg', {city: 'Fakeburg', region: undefined})];
    assert.throws(() => buildCheckinCities(items, {centroids, exclusions}), /ambiguous centroid/);
  });

  it('fails on two keys for the same city', () => {
    const centroids = {'St. Fakeburg|ZZ|ZZ': {lat: 1.1, lon: 1.1, tier: 'town'}, 'Saint Fakeburg|ZZ|ZZ': {lat: 1.1, lon: 1.1, tier: 'town'}};
    assert.throws(() => indexCentroids(centroids), /same city \(ambiguous\)/);
  });

  it('rejects unrounded coordinates, unknown tiers, and extra keys', () => {
    assert.throws(() => indexCentroids({'Fakeburg|ZZ|ZZ': {lat: 12.34, lon: 1.1, tier: 'town'}}), /lat must be a number rounded to 0.1/);
    assert.throws(() => indexCentroids({'Fakeburg|ZZ|ZZ': {lat: 1.1, lon: 1.1, tier: 'village'}}), /tier must be metro or town/);
    assert.throws(() => indexCentroids({'Fakeburg|ZZ|ZZ': {lat: 1.1, lon: 1.1, tier: 'town', name: 'x'}}), /unknown key "name"/);
  });

  it('resolves spelling variants to one city and drops drafts and future entries on its own', () => {
    const centroids = {'Saint Fakeburg|ZZ|ZZ': {lat: 1.1, lon: 1.1, tier: 'town'}};
    const items = [
      item('2025-01-01-a', {city: 'St. Fakeburg'}),
      item('2025-01-02-b', {city: 'SAINT FAKEBURG'}),
      item('2025-01-03-c', {city: 'St. Fakeburg', draft: true}),
      item('2099-01-01-d', {city: 'St. Fakeburg', publishAfter: '2099-01-02T12:00:00-05:00'})
    ];
    const [city, ...others] = buildCheckinCities(items, {centroids, exclusions});
    assert.equal(others.length, 0);
    assert.equal(city.count, 2);
    assert.equal(city.label, 'Saint Fakeburg, ZZ');
    assert.ok(!('lat' in city) && !('lon' in city));
  });

  it('keeps src/_data/cityCentroids.json valid', () => {
    const centroids = JSON.parse(fs.readFileSync('./src/_data/cityCentroids.json', 'utf8'));
    assert.ok(indexCentroids(centroids).size > 0);
  });
});

describe('clay map', () => {
  const exclusions = parseExclusions('Nopeville|ZZ|ZZ');
  const centroids = {
    'Metroburg|ZZ|ZZ': {lat: 40.0, lon: 10.0, tier: 'metro'},
    'Otherburg|ZZ|ZZ': {lat: 48.0, lon: 30.0, tier: 'metro'},
    'Tinyton|ZZ|ZZ': {lat: 40.4, lon: 10.2, tier: 'town'},
    'Twinburg|ZZ|ZZ': {lat: 42.0, lon: 12.0, tier: 'town'},
    'Farville|ZZ|ZZ': {lat: 10.0, lon: 10.0, tier: 'metro'}
  };
  const outline = {
    country: 'ZZ',
    width: 960,
    height: 600,
    extent: {west: 0, east: 40, south: 30, north: 50},
    projection: OUTLINE.projection,
    states: OUTLINE.states
  };
  const citiesFor = () =>
    buildCheckinCities(
      [
        item('metro', {city: 'Metroburg', kind: 'cafe'}),
        item('tiny', {city: 'Tinyton', kind: 'park'}),
        item('twin-a', {city: 'Twinburg', kind: 'trail'}),
        item('twin-b', {city: 'Twinburg', kind: 'cafe'}),
        item('far', {city: 'Farville', kind: 'park'}),
        item('nope', {city: 'Nopeville', kind: 'park'})
      ],
      {centroids, exclusions}
    );

  it('snaps a single-check-in town onto the nearest metro and leaves the town named in the list', () => {
    const cities = citiesFor();
    assert.ok(cities.some(city => city.label === 'Tinyton, ZZ'));
    assert.ok(!cities.some(city => city.label.startsWith('Nopeville')));

    const map = buildCheckinMap(cities, {centroids, outline});
    const near = map.spots.find(spot => spot.href === '#city-metroburg-zz-zz');
    const twin = map.spots.find(spot => spot.label.startsWith('Twinburg'));
    assert.equal(near.label, 'Near Metroburg, ZZ: 2 check-ins in Metroburg, ZZ and Tinyton, ZZ');
    assert.equal(near.name, 'near Metroburg');
    assert.equal(near.count, 2);
    assert.equal(twin.label, 'Twinburg, ZZ: 2 check-ins');
    assert.ok(!map.spots.some(spot => /Farville|Nopeville|Tinyton/.test(spot.href)));
    assert.ok(map.spots.every(spot => !('lat' in spot) && !('lon' in spot) && Number.isInteger(spot.x) && Number.isInteger(spot.y)));
    assert.ok(map.spots.every(spot => spot.target >= 22));
  });

  it('draws nothing when no city falls inside the outline', () => {
    const cities = buildCheckinCities([item('far', {city: 'Farville'})], {centroids, exclusions});
    assert.equal(cities.length, 1);
    assert.equal(buildCheckinMap(cities, {centroids, outline}), null);
  });

  it('projects the published cities onto the committed outline', () => {
    const liveCentroids = JSON.parse(fs.readFileSync('./src/_data/cityCentroids.json', 'utf8'));
    const liveOutline = JSON.parse(fs.readFileSync('./src/_data/checkinMapOutline.json', 'utf8'));
    const main = liveOutline.frames.find(frame => frame.id === 'us');
    const ak = liveOutline.frames.find(frame => frame.id === 'ak');
    const hi = liveOutline.frames.find(frame => frame.id === 'hi');
    assert.equal(liveOutline.source.sha256, '8e048ee20587e124e74de5c6bfeea8132ab2313a8f7f4f97e043617f8f37f7f6');
    assert.equal(liveOutline.width, 960);
    assert.equal(liveOutline.height, 609);
    assert.equal(main.role, 'main');
    assert.equal(main.states.length, 49);
    assert.equal(main.width, 960);
    assert.equal(main.height, 609);
    assert.deepEqual(main.extent, {west: -125.2, east: -66.5, south: 24.6, north: 49.9});
    assert.equal(main.projection.scale, 1284.6713);
    assert.ok(main.states.every(state => state.postal !== 'AK' && state.postal !== 'HI' && !/[.-]\d/.test(state.d)));
    assert.deepEqual(
      ak.states.map(state => state.postal),
      ['AK']
    );
    assert.deepEqual(
      hi.states.map(state => state.postal),
      ['HI']
    );
    for (const frame of [ak, hi]) {
      assert.equal(frame.role, 'inset');
      assert.equal(frame.view, 'us');
      assert.equal(frame.country, 'US');
      assert.ok(frame.states.every(state => !/[.-]\d/.test(state.d)));
    }

    const project = projector(main.projection);
    const projectAk = projector(ak.projection);
    const entries = Object.entries(liveCentroids);
    const inside = entries.filter(([, centroid]) => inExtent(main.extent, centroid.lon, centroid.lat));
    const insideKeys = inside.map(([key]) => key);
    assert.ok(insideKeys.includes('Minneapolis|MN|US'));
    assert.ok(insideKeys.includes('San Francisco|CA|US'));
    assert.equal(liveCentroids['Anchorage|AK|US'].tier, 'metro');
    assert.equal(liveCentroids['Girdwood|AK|US'].tier, 'town');
    assert.equal(liveCentroids['Juneau|AK|US'].tier, 'metro');
    assert.ok(!inExtent(main.extent, liveCentroids['Anchorage|AK|US'].lon, liveCentroids['Anchorage|AK|US'].lat));
    assert.ok(!inExtent(main.extent, liveCentroids['Girdwood|AK|US'].lon, liveCentroids['Girdwood|AK|US'].lat));
    assert.ok(!inExtent(main.extent, liveCentroids['Juneau|AK|US'].lon, liveCentroids['Juneau|AK|US'].lat));
    assert.ok(inExtent(ak.extent, liveCentroids['Juneau|AK|US'].lon, liveCentroids['Juneau|AK|US'].lat));

    const cities = entries.map(([key]) => ({
      key,
      slug: 'city-example',
      label: key.split('|')[0],
      count: 1,
      checkins: []
    }));
    const map = buildCheckinMap(cities, {centroids: liveCentroids, outline: liveOutline});
    assert.equal(map.width, 960);
    assert.equal(map.height, 609);
    const indexed = [...indexCentroids(liveCentroids).values()];
    const counts = new Map(cities.map(city => [city.key, city.count]));
    const radians = Math.PI / 180;
    // The haversine term orders candidates by great-circle distance.
    const distance = (a, b) =>
      Math.sin(((a.lat - b.lat) * radians) / 2) ** 2 +
      Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(((a.lon - b.lon) * radians) / 2) ** 2;
    for (const frame of [main, ak, hi]) {
      const spots = frame === main ? map.spots : map.insets.find(inset => inset.id === frame.id).spots;
      const members = indexed.filter(
        centroid => selectFrame([main, ak, hi], centroid) === frame && inExtent(frame.extent, centroid.lon, centroid.lat)
      );
      const metros = members.filter(centroid => centroid.tier === 'metro');
      const merged = members.filter(centroid => centroid.tier === 'town' && counts.get(centroid.key) === 1 && metros.length > 0);
      assert.equal(spots.length, members.length - merged.length);
      const projectFrame = projector(frame.projection);
      for (const centroid of members) {
        const spot = spots.find(entry => entry.place === `${centroid.city}, ${centroid.region}`);
        if (merged.includes(centroid)) {
          assert.equal(spot, undefined);
          const nearest = metros.reduce((best, metro) => (distance(centroid, metro) < distance(centroid, best) ? metro : best));
          const metroSpot = spots.find(entry => entry.place === `${nearest.city}, ${nearest.region}`);
          assert.ok(metroSpot?.label.includes(centroid.city));
          assert.deepEqual([metroSpot.x, metroSpot.y], projectFrame(nearest.lon, nearest.lat));
        } else {
          const [x, y] = projectFrame(centroid.lon, centroid.lat);
          assert.ok(spot, `missing spot for ${centroid.key}`);
          assert.deepEqual([spot.x, spot.y], [x, y]);
          assert.ok(x > 0 && x < frame.width && y > 0 && y < frame.height);
          assert.equal(spot.frame, frame.id);
        }
      }
      for (const spot of spots) {
        assert.ok(!('lat' in spot) && !('lon' in spot));
        const rendered = JSON.stringify(spot);
        for (const {lat, lon} of members) {
          assert.ok(!rendered.includes(lat.toFixed(1)));
          assert.ok(!rendered.includes(lon.toFixed(1)));
        }
      }
    }
    assert.deepEqual(project(liveCentroids['Minneapolis|MN|US'].lon, liveCentroids['Minneapolis|MN|US'].lat), [533, 161]);
    assert.deepEqual(project(liveCentroids['San Francisco|CA|US'].lon, liveCentroids['San Francisco|CA|US'].lat), [33, 260]);

    // Girdwood is a one-check-in town, so it shares Anchorage's bead.
    // Juneau is its own metro, so it keeps a separate bead in the same inset.
    const akFrame = map.insets.find(frame => frame.id === 'ak');
    const anchorageSpot = akFrame.spots.find(spot => spot.name === 'Anchorage');
    const juneauSpot = akFrame.spots.find(spot => spot.name === 'Juneau');
    assert.deepEqual(
      akFrame.spots.map(spot => spot.name),
      ['Anchorage', 'Juneau']
    );
    assert.equal(anchorageSpot.frame, 'ak');
    assert.equal(juneauSpot.frame, 'ak');
    assert.equal(anchorageSpot.labelAnchor, 'above-end');
    assert.equal(juneauSpot.labelAnchor, 'above');
    assert.equal(anchorageSpot.count, 2);
    assert.equal(juneauSpot.count, 1);
    assert.ok(anchorageSpot.label.startsWith('Near Anchorage, AK: 2 check-ins in '));
    assert.ok(anchorageSpot.label.includes('Anchorage'));
    assert.ok(anchorageSpot.label.includes('Girdwood'));
    assert.ok(!anchorageSpot.label.includes('Juneau'));
    assert.equal(juneauSpot.label, 'Juneau, AK: 1 check-in');
    const [ax, ay] = projectAk(liveCentroids['Anchorage|AK|US'].lon, liveCentroids['Anchorage|AK|US'].lat);
    const [jx, jy] = projectAk(liveCentroids['Juneau|AK|US'].lon, liveCentroids['Juneau|AK|US'].lat);
    assert.deepEqual([anchorageSpot.x, anchorageSpot.y], [ax, ay]);
    assert.deepEqual([juneauSpot.x, juneauSpot.y], [jx, jy]);
    assert.notDeepEqual([jx, jy], [ax, ay]);
    assert.ok(ax > 0 && ax < ak.width && ay > 0 && ay < ak.height);
    assert.ok(jx > 0 && jx < ak.width && jy > 0 && jy < ak.height);
    const [gx, gy] = projectAk(liveCentroids['Girdwood|AK|US'].lon, liveCentroids['Girdwood|AK|US'].lat);
    assert.ok(gx > 0 && gx < ak.width && gy > 0 && gy < ak.height);
    assert.ok(!map.spots.some(spot => /Anchorage|Girdwood|Juneau/.test(`${spot.label} ${spot.name}`)));
    assert.equal(map.insets.find(frame => frame.id === 'hi').spots.length, 0);
    for (const spot of akFrame.spots) {
      assert.ok(spot.target >= 22);
    }

    const separate = buildCheckinMap(
      cities.map(city => (city.key === 'Girdwood|AK|US' ? {...city, count: 2} : city)),
      {centroids: liveCentroids, outline: liveOutline}
    );
    const ownBeads = separate.insets.find(frame => frame.id === 'ak').spots;
    const ownAnchorage = ownBeads.find(spot => spot.name === 'Anchorage');
    const ownGirdwood = ownBeads.find(spot => spot.name === 'Girdwood');
    const ownJuneau = ownBeads.find(spot => spot.name === 'Juneau');
    assert.deepEqual(
      ownBeads.map(spot => spot.name),
      ['Anchorage', 'Girdwood', 'Juneau']
    );
    assert.equal(ownAnchorage.label, 'Anchorage, AK: 1 check-in');
    assert.equal(ownGirdwood.label, 'Girdwood, AK: 2 check-ins');
    assert.equal(ownJuneau.label, 'Juneau, AK: 1 check-in');
    assert.equal(ownAnchorage.count, 1);
    assert.equal(ownGirdwood.count, 2);
    assert.equal(ownJuneau.count, 1);
    assert.equal(ownAnchorage.labelAnchor, 'above-end');
    assert.equal(ownGirdwood.labelAnchor, 'above-end');
    assert.equal(ownJuneau.labelAnchor, 'above');
    assert.deepEqual([ownAnchorage.x, ownAnchorage.y], [ax, ay]);
    assert.deepEqual([ownGirdwood.x, ownGirdwood.y], [gx, gy]);
    assert.deepEqual([ownJuneau.x, ownJuneau.y], [jx, jy]);
    assert.ok(ownBeads.every(spot => spot.frame === 'ak' && spot.x > 0 && spot.x < ak.width && spot.y > 0 && spot.y < ak.height));
    assert.ok(!separate.spots.some(spot => /Anchorage|Girdwood|Juneau/.test(`${spot.label} ${spot.name}`)));
  });

  it('puts a Hawaii centroid in the Hawaii inset and skips other countries', () => {
    const liveCentroids = JSON.parse(fs.readFileSync('./src/_data/cityCentroids.json', 'utf8'));
    const liveOutline = JSON.parse(fs.readFileSync('./src/_data/checkinMapOutline.json', 'utf8'));
    const hi = liveOutline.frames.find(frame => frame.id === 'hi');
    const centroids = {
      ...liveCentroids,
      'Honolulu|HI|US': {lat: 21.3, lon: -157.8, tier: 'metro'},
      'Hilo|HI|US': {lat: 19.7, lon: -155.1, tier: 'town'},
      'Chiang Mai|CM|TH': {lat: 18.8, lon: 99.0, tier: 'metro'},
      'Overlap|MN|TH': {lat: 45.0, lon: -93.3, tier: 'metro'}
    };
    const cities = Object.keys(centroids).map(key => ({
      key,
      slug: 'city-example',
      label: key.split('|')[0],
      count: 1,
      checkins: []
    }));
    const withWorld = {
      ...liveOutline,
      frames: [
        ...liveOutline.frames,
        {
          id: 'th',
          label: 'Thailand',
          role: 'inset',
          view: 'world',
          country: 'TH',
          width: 100,
          height: 80,
          extent: {west: 90, east: 110, south: 5, north: 21},
          projection: hi.projection,
          states: [{postal: 'TH', name: 'Thailand', d: 'M0 0L10 0L10 10Z'}]
        }
      ]
    };
    const map = buildCheckinMap(cities, {centroids, outline: withWorld});
    const hiFrame = map.insets.find(frame => frame.id === 'hi');
    const hiSpot = hiFrame.spots.find(spot => spot.label.includes('Honolulu') && spot.label.includes('Hilo'));
    const [hx, hy] = projector(hi.projection)(-157.8, 21.3);
    assert.ok(hiSpot);
    assert.equal(hiSpot.frame, 'hi');
    assert.deepEqual([hiSpot.x, hiSpot.y], [hx, hy]);
    assert.ok(hx > 0 && hx < hi.width && hy > 0 && hy < hi.height);
    assert.equal(hiFrame.spots.length, 1);
    assert.ok(!map.spots.some(spot => /Honolulu|Hilo|Chiang Mai|Overlap/.test(spot.label)));
    assert.ok(!map.insets.some(frame => frame.id === 'th' || frame.label === 'Thailand'));
    const rendered = JSON.stringify(map);
    assert.ok(!rendered.includes('18.8') && !rendered.includes('99.0') && !rendered.includes('-157.8') && !rendered.includes('21.3'));
  });
});

describe('map theme and polish', () => {
  const css = fs.readFileSync('./src/assets/css/rasa/checkins.css', 'utf8');
  const site = fs.readFileSync('./src/assets/css/rasa/site.css', 'utf8');
  const palette = block =>
    Object.fromEntries([...block.matchAll(/--(bg|text|rule|accent|card|muted):\s*(#[0-9a-f]{6})/gi)].map(([, name, hex]) => [name, hex]));
  const light = palette(site.match(/:root \{[^}]*\}/)[0]);
  const dark = palette(site.match(/:root\[data-theme='dark'\] \{[^}]*\}/)[0]);
  const lin = channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = hex => {
    const number = parseInt(hex.slice(1), 16);
    return 0.2126 * lin(number >> 16) + 0.7152 * lin((number >> 8) & 255) + 0.0722 * lin(number & 255);
  };
  const contrast = (a, b) => {
    const [lighter, darker] = [luminance(a), luminance(b)].sort((left, right) => right - left);
    return (lighter + 0.05) / (darker + 0.05);
  };

  it('keeps label text and bead rims at WCAG AA in both themes', () => {
    // Labels use --text on --bg. Beads use --accent (amber light, gold dark) on --rule land.
    assert.ok(contrast(light.text, light.bg) >= 4.5);
    assert.ok(contrast(dark.text, dark.bg) >= 4.5);
    assert.ok(contrast(light.accent, light.rule) >= 3);
    assert.ok(contrast(dark.accent, dark.rule) >= 3);
    assert.match(css, /--map-bead-edge: var\(--accent\)/);
    assert.match(css, /--map-land: var\(--rule\)/);
    assert.match(css, /--map-label: var\(--text\)/);
    assert.match(css, /--map-label-bg: var\(--bg\)/);
  });

  it('follows the theme, shows focus, stays 44px, and adds no motion unless asked', () => {
    assert.match(css, /prefers-color-scheme: dark/);
    assert.match(css, /data-theme='dark'/);
    assert.match(css, /data-theme='light'/);
    assert.match(css, /focus-visible/);
    assert.match(css, /max\(2\.75rem, 44px\)/);
    assert.match(css, /prefers-reduced-motion: no-preference/);
    assert.match(css, /checkins-map__inset/);
    assert.match(css, /@container checkins-map \(min-width: 58rem\)/);
    assert.match(css, /data-anchor='above'/);
    assert.match(css, /data-anchor='above-end'/);
    assert.doesNotMatch(css, /@keyframes|animation:/);
    assert.doesNotMatch(css, /#[0-9a-f]{3,8}/i);
  });
});
