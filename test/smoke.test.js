// Reads the Eleventy build in dist/ (this repo's output directory). No network.
// Run `npm run build` first. `npm run check` does that before this file.
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync, statSync} from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {assertSearchLinks} from './checks/search.js';
import {assertAltText} from './checks/alt-text.js';
import {futureCheckinLeaks, readCheckinEntries} from './checks/checkin-privacy.js';
import yaml from 'js-yaml';
import {parse, parseFragment} from 'parse5';
// The crew data and vendor checks need no build, but run with npm run smoke.
import './crew.test.js';
import './checks/home-preview.js';
import './checks/publishing.test.js';
import {checkBuild} from './checks/publishing.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const SITE_HOSTS = new Set(['stefantaitano.com']);

const KEY_PAGES = ['/', '/now/', '/chess/', '/checkins/', '/ai/', '/projects/', '/bookshelf/'];

const SECRET_ENVS = ['CHECKIN_REBUILD_HOOK_URL', 'CHECKIN_MAP_EXCLUDE'];

const walk = (dir, files = []) => {
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
};

const htmlFiles = () => walk(DIST).filter(file => file.endsWith('.html'));

const urlForFile = file => {
  const rel = path.relative(DIST, file).split(path.sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return `/${rel.slice(0, -'index.html'.length)}`;
  if (rel.endsWith('.html')) return `/${rel.slice(0, -'.html'.length)}`;
  return `/${rel}`;
};

const insideDist = file => {
  const resolved = path.resolve(file);
  return resolved === DIST || resolved.startsWith(`${DIST}${path.sep}`);
};

const isFile = file => {
  if (!insideDist(file)) return false;
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

const fileForRoute = route => {
  if (route === '/') return path.join(DIST, 'index.html');
  return path.join(DIST, route.replace(/^\/+|\/+$/g, ''), 'index.html');
};

/** A site path is built when it maps to a file Eleventy wrote. */
const builtFile = pathname => {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  rel = rel.replace(/^\/+/, '');
  if (rel === '' || rel === '/') return isFile(path.join(DIST, 'index.html'));

  const trimmed = rel.replace(/\/+$/, '');
  return (
    isFile(path.join(DIST, rel)) ||
    isFile(path.join(DIST, trimmed)) ||
    isFile(path.join(DIST, trimmed, 'index.html')) ||
    isFile(path.join(DIST, `${trimmed}.html`))
  );
};

const loadRedirects = () => {
  const file = path.join(DIST, '_redirects');
  if (!isFile(file)) return [];
  const rules = [];
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 2) continue;
    rules.push(parts[0]);
  }
  return rules;
};

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const redirectMatches = (rule, pathname) => {
  const candidates = pathname.endsWith('/') ? [pathname, pathname.slice(0, -1)] : [pathname, `${pathname}/`];
  if (!rule.includes('*') && !rule.includes(':')) return candidates.includes(rule);

  const body = rule
    .split('*')
    .map(part => escapeRegex(part))
    .join('(.*)')
    .replace(/:([A-Za-z0-9_]+)/g, '([^/]+)');
  const re = new RegExp(`^${body}$`);
  return candidates.some(candidate => re.test(candidate));
};

const hrefsIn = html => {
  const found = [];
  const re = /<[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
  for (const match of html.matchAll(re)) found.push(match[1] ?? match[2] ?? match[3] ?? '');
  return found;
};

const sameSitePath = href => {
  try {
    const url = new URL(href);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!SITE_HOSTS.has(url.hostname.replace(/^www\./, ''))) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
};

/** Root-relative or page-relative href, or a same-site absolute URL. External links are skipped. */
const internalPath = (href, pageUrl) => {
  if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:') || href.startsWith('data:')) {
    return null;
  }
  if (href.startsWith('//')) return null;

  const absolute = sameSitePath(href);
  if (absolute) return absolute.split('#')[0];
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return null;

  const base = new URL(pageUrl, 'https://stefantaitano.com');
  const url = new URL(href, base);
  return `${url.pathname}${url.search}`.split('#')[0];
};

const urlsInSrcset = value =>
  value
    .split(',')
    .map(part => part.trim().split(/\s+/)[0])
    .filter(Boolean);

const checkinImageUrls = html => {
  const urls = new Set();
  const take = block => {
    const attr = /(?:src|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    for (const match of block.matchAll(attr)) {
      const raw = match[1] ?? match[2] ?? '';
      const name = match[0].trimStart().toLowerCase();
      const values = name.startsWith('srcset') ? urlsInSrcset(raw) : [raw];
      for (const value of values) {
        const pathOnly = value.split('?')[0].split('#')[0];
        if (pathOnly.startsWith('/')) urls.add(pathOnly);
      }
    }
  };

  for (const match of html.matchAll(/<picture\b[^>]*>[\s\S]*?<\/picture>/gi)) {
    const block = match[0];
    if (/checkin-figure__img|data-variant=|\/assets\/images\/checkins\//.test(block)) take(block);
  }
  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    if (/checkin-figure__img|data-variant=|\/assets\/images\/checkins\//.test(tag)) take(tag);
  }
  for (const match of html.matchAll(/\/assets\/images\/checkins\/[^\s"'<>)]+/g)) {
    urls.add(match[0].split('?')[0]);
  }
  return [...urls];
};

/**
 * Drop styles, scripts, and SVG geometry before the broad decimal checks.
 * Inlined CSS contains values such as 1.0625. Wording and centroid pairs are
 * checked on the raw HTML, so a coordinate inside a script or a path stays visible.
 */
const markupForDecimals = html =>
  html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/\sstyle\s*=\s*"[^"]*"/gi, '')
    .replace(/\sstyle\s*=\s*'[^']*'/gi, '')
    .replace(/\sd\s*=\s*"[^"]*"/gi, '')
    .replace(/\sd\s*=\s*'[^']*'/gi, '')
    .replace(/\spoints\s*=\s*"[^"]*"/gi, '')
    .replace(/\spoints\s*=\s*'[^']*'/gi, '');

const centroidNeedles = () => {
  const file = path.join(ROOT, 'src/_data/cityCentroids.json');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const needles = [];
  for (const value of Object.values(data)) {
    if (!value || typeof value.lat !== 'number' || typeof value.lon !== 'number') continue;
    needles.push([String(value.lat), String(value.lon)]);
  }
  return needles;
};

/** A lat, lon pair in decimal degrees. Chart geometry is stripped before this runs. */
const hasCoordinatePair = html => {
  const re = /(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/g;
  for (const match of html.matchAll(re)) {
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return true;
  }
  return false;
};

const numberPresent = (html, raw) => {
  const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A percentage such as 45.0% is a bar width, not a coordinate.
  const re = new RegExp(`(?<![\\w.])${escaped}(?!%)(?![\\w.])`, 'g');
  return re.test(html);
};

const hasCoordinateWording = html => /\b(latitude|longitude|coords?)\b/i.test(html) || /\b(lat|lon|lng)\b/.test(html);

/** Wording and centroid pairs use the raw HTML. Broad decimals use the stripped copy. */
const coordinateHits = html => {
  const hits = [];
  if (hasCoordinateWording(html)) hits.push('coordinate wording');
  for (const [lat, lon] of centroidNeedles()) {
    if (numberPresent(html, lat) && numberPresent(html, lon)) {
      hits.push('city centroid pair');
      break;
    }
  }

  const decimals = markupForDecimals(html);
  if (hasCoordinatePair(decimals)) hits.push('coordinate pair');
  if (/-?\d{1,3}\.\d{4,}/.test(decimals)) hits.push('precise decimal');
  return hits;
};

const gzipBudgets = {
  '/': 10500,
  '/chess/': 14000,
  '/now/': 6500,
  '/projects/': 8500,
  '/checkins/': 26000,
  '/articles/': 7000,
  '/bookshelf/': 9000,
  '/talks/': 8000,
  '/resume/': 10500,
  '/articles/how-i-built-a-sticker-machine/': 8000
};

function* descendants(node) {
  for (const child of node.childNodes ?? []) {
    yield child;
    yield* descendants(child);
  }
}

const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
const isVisible = node => {
  for (let current = node; current; current = current.parentNode) {
    if (attr(current, 'hidden') !== undefined) return false;
  }
  return true;
};
const readableText = node => {
  if (['script', 'style', 'noscript'].includes(node.tagName) || attr(node, 'hidden') !== undefined) return '';
  return node.value ?? (node.childNodes ?? []).map(readableText).join('');
};

const assertRouteBudget = (route, html, limit) => {
  const bytes = gzipSync(html, {level: 6}).length;
  assert.ok(bytes <= limit, `${route} gzip HTML ${bytes} bytes exceeds ${limit}`);

  const rapid = route === '/now/' || route === '/chess/';
  const nodes = [...descendants(parse(html, {sourceCodeLocationInfo: rapid}))];
  let preloads = 0;
  let stylesheets = 0;
  for (const node of nodes) {
    if (node.tagName !== 'link') continue;
    const rel = (attr(node, 'rel') ?? '').toLowerCase().split(/\s+/);
    if (rel.includes('preload') || rel.includes('modulepreload')) preloads++;
    if (rel.includes('stylesheet')) stylesheets++;
  }
  assert.ok(preloads <= 2, `${route} has ${preloads} preloads, maximum 2`);
  assert.equal(stylesheets, 0, `${route} has ${stylesheets} external stylesheets, maximum 0`);

  if (!rapid) return;
  const markers = nodes.filter(node => node.nodeName === '#comment' && node.data.startsWith('!rapid-base:'));
  assert.equal(markers.length, 1, `${route} expected a unique rapid-base marker`);
  const main = nodes.find(node => node.tagName === 'main' && isVisible(node));
  const before = markers[0].sourceCodeLocation.startOffset;
  const opening = main ? [...descendants(main)].filter(node => node.sourceCodeLocation?.endOffset <= before && isVisible(node)) : [];
  const heading = opening.find(node => node.tagName === 'h1');
  const lead = route === '/now/' ? 'next-now__lead' : 'page-intro__lede';
  const intro = opening.find(node => node.tagName === 'p' && attr(node, 'class')?.split(/\s+/).includes(lead));
  assert.ok(
    heading && intro && heading.sourceCodeLocation.endOffset <= intro.sourceCodeLocation.startOffset &&
      readableText(heading).trim() && readableText(intro).trim(),
    `${route} expected a readable main h1 and paragraph in the opening before rapid-base`
  );
};

describe('built navigation budgets', () => {
  for (const [route, limit] of Object.entries(gzipBudgets)) {
    it(`checks ${route} HTML and critical requests`, () => {
      const file = fileForRoute(route);
      assert.ok(isFile(file), `${route} missing ${path.relative(ROOT, file)}. Run npm run build before smoke.`);
      assertRouteBudget(route, readFileSync(file, 'utf8'), limit);
    });
  }
});

describe('navigation budget controls', () => {
  const marker = '<!--!rapid-base:fixture-->';
  const opening = '<main><h1>Now</h1><p class="next-now__lead">Opening <em>text</em>.</p>';
  const hints = '<link rel="preload" href="/a"><link rel="preload" href="/b">';

  it('accepts a readable opening and two preloads', () => {
    assertRouteBudget('/now/', hints + opening + marker + '</main>', 500);
    assertRouteBudget('/chess/', '<main><p>Kicker</p><h1>Chess</h1><p class="page-intro__lede">Text</p>' + marker, 500);
  });

  it('rejects oversized gzip HTML', () => {
    const html = Array.from({length: 1000}, (_, i) => `<p>${i}</p>`).join('');
    assert.throws(() => assertRouteBudget('/', html, 500), /\/.*gzip.*exceeds 500/);
  });

  it('rejects extra preloads and linked stylesheets', () => {
    for (const rel of ['preload', 'modulepreload']) {
      assert.throws(() => assertRouteBudget('/', hints + `<link href="/c" rel="${rel}">`, 500), /3 preloads/);
    }
    assert.throws(() => assertRouteBudget('/', '<link href="/c" rel="StyleSheet">', 500), /1 external stylesheet/);
  });

  const heading = '<h1>Now</h1>';
  const lead = '<p class="next-now__lead">Text</p>';
  for (const [part, html] of [
    ['main', '<div hidden>' + opening + marker + '</main></div>'],
    ['heading', '<main><div hidden>' + heading + '</div>' + lead + marker + '</main>'],
    ['intro', '<main>' + heading + '<div hidden>' + lead + '</div>' + marker + '</main>']
  ]) {
    it(`rejects a hidden ancestor of the ${part}`, () => {
      assert.throws(() => assertRouteBudget('/now/', html, 500), /opening before rapid-base/);
    });
  }

  it('requires one Rapid marker after a readable main heading and intro', () => {
    for (const suffix of ['', marker + marker]) {
      assert.throws(() => assertRouteBudget('/now/', opening + suffix, 500), /unique rapid-base/);
    }
    const intro = '<p class="page-intro__lede">Text</p>';
    for (const prefix of ['<h1>Chess</h1><main>' + intro, '<main><h1>Chess</h1>' + intro.replace('Text', ' '), '<main><h1>Chess</h1>']) {
      assert.throws(() => assertRouteBudget('/chess/', prefix + marker + intro, 500), /opening before rapid-base/);
    }
  });
});

describe('built site', () => {
  it('checks public links, images, feeds and Rapid results', () => checkBuild(DIST));

  it('keeps Pa11y config out of production and covers the public sitemap plus slides', async () => {
    assert.equal(existsSync(path.join(DIST, 'pa11y.json')), false);
    const {pa11yUrls} = await import('../src/_config/filters/pa11y.js');
    const xml = readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
    const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname);
    assert.ok(paths.includes('/now/archive/'));
    assert.ok(paths.includes('/search/'));
    assert.ok(paths.includes('/timeline/'));
    assert.ok(paths.filter(route => /^\/articles\/[^/]+\/$/.test(route)).length >= 7);
    const targets = pa11yUrls(paths.map(url => ({url})), {});
    const expected = new Set([...paths, '/talks/rubyconf-2026/slides/']);
    assert.ok(expected.size >= 24);
    assert.deepEqual(targets.map(item => item.url), [...expected].map(route => 'http://localhost:8080' + route));
  });

  it('has a dist/ build to read', () => {
    assert.ok(
      isFile(path.join(DIST, 'index.html')),
      'dist/index.html is missing. Run npm run build before npm run smoke.'
    );
  });

  it('renders key pages and every built check-in page with a title and an h1', () => {
    const checkinPages = htmlFiles()
      .filter(file => {
        const rel = path.relative(DIST, file).split(path.sep).join('/');
        return rel === 'checkins/index.html' || rel.startsWith('checkins/');
      })
      .map(urlForFile);
    const routes = [...new Set([...KEY_PAGES, ...checkinPages])];

    const missing = [];
    for (const route of routes) {
      const pathname = route.split('?')[0].split('#')[0];
      if (!builtFile(pathname)) {
        missing.push(`${route}: no built file`);
        continue;
      }
      const file =
        pathname === '/'
          ? path.join(DIST, 'index.html')
          : [path.join(DIST, pathname.replace(/^\/+/, '').replace(/\/+$/, ''), 'index.html'), path.join(DIST, `${pathname.replace(/^\/+|\/+$/g, '')}.html`)].find(isFile);
      const html = readFileSync(file, 'utf8');
      const title = html.match(/<title>([\s\S]*?)<\/title>/i);
      if (!title || !title[1].replace(/\s+/g, ' ').trim()) missing.push(`${route}: no title`);
      if (!/<h1\b[^>]*>[\s\S]*?\S[\s\S]*?<\/h1>/i.test(html)) missing.push(`${route}: no h1`);
    }

    assert.deepEqual(missing, []);
    assert.ok(routes.length >= KEY_PAGES.length);
  });

  it('resolves internal links to a built file or a _redirects rule', () => {
    assert.ok(isFile(path.join(DIST, '_redirects')), 'dist/_redirects was not built');
    const rules = loadRedirects();
    const broken = [];

    for (const file of htmlFiles()) {
      // The RubyConf deck is a vendored slide bundle. Its links are not site routes.
      const rel = path.relative(DIST, file).split(path.sep).join('/');
      if (rel.startsWith('talks/') && rel.includes('/slides/')) continue;

      const pageUrl = urlForFile(file);
      for (const href of hrefsIn(readFileSync(file, 'utf8'))) {
        const target = internalPath(href, pageUrl);
        if (!target) continue;
        const pathname = target.split('?')[0];
        if (builtFile(pathname)) continue;
        if (rules.some(rule => redirectMatches(rule, pathname))) continue;
        broken.push(`${pageUrl} -> ${href}`);
      }
    }

    assert.deepEqual(broken, []);
  });

  it('serves every check-in image the HTML references', () => {
    const missing = [];
    const seen = new Set();

    for (const file of htmlFiles()) {
      for (const urlPath of checkinImageUrls(readFileSync(file, 'utf8'))) {
        seen.add(urlPath);
        if (!builtFile(urlPath.split('?')[0])) missing.push(`${urlForFile(file)} -> ${urlPath}`);
      }
    }

    assert.deepEqual(missing, []);
    assert.ok(seen.size > 0, 'built HTML references no check-in images');
  });

  it('renders check-in cities on the map', () => {
    const html = readFileSync(path.join(DIST, 'checkins', 'index.html'), 'utf8').replace(
      /<style\b[^>]*>[\s\S]*?<\/style>/gi,
      ''
    );
    assert.match(html, /<figure[^>]*class="checkins-map"/, 'check-ins page has no map');
    assert.match(html, /<circle[^>]*class="checkins-map__bead"/, 'check-ins map rendered no city beads');
    assert.match(html, /<li[^>]*class="checkins-city"/, 'check-ins page rendered no cities');
  });

  it('prioritizes the lazy Check-ins feature over the gallery in both themes', () => {
    const html = readFileSync(fileForRoute('/checkins/'), 'utf8');
    const feature = html.match(/<div class="rasa-checkins__feature">([\s\S]*?)<\/div>/)?.[1];
    const gallery = html.match(/<section\b[^>]*class="rasa-tiles"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    for (const [section, priority] of [[feature, 'high'], [gallery, 'low']]) {
      assert.ok(section);
      const images = section.match(/<img\b[^>]*>/g) ?? [];
      for (const variant of ['day', 'night']) {
        assert.ok(images.some(img => img.includes(`data-variant="${variant}"`)));
      }
      for (const img of images) {
        assert.match(img, /\bloading="lazy"/);
        assert.ok(img.includes(`fetchpriority="${priority}"`), `expected ${priority} priority`);
      }
    }
  });

  it('leads with the glacier before the browsing controls and keeps its gallery tile', () => {
    const html = readFileSync(path.join(DIST, 'checkins', 'index.html'), 'utf8');
    const lead = html.match(/<p class="rasa-checkins__intro">[^<]*<\/p>\s*<div class="rasa-checkins__feature">\s*(<figure\b[\s\S]*?<\/figure>)\s*<\/div>/);
    assert.ok(lead, 'expected a featured scene immediately after the Check-ins intro');

    const glacierId = 'checkin-7f48143fad';
    assert.equal(html.split(`id="${glacierId}"`).length - 1, 1);
    const tile = html.match(new RegExp(`<li\\b[^>]*id="${glacierId}"[^>]*>([\\s\\S]*?)</li>`));
    assert.ok(tile, 'expected the original glacier tile');
    for (const variant of ['day', 'night']) {
      const img = new RegExp(`<img\\b[^>]*data-variant="${variant}"[^>]*>`);
      const featured = lead[1].match(img)?.[0];
      const gallery = tile[1].match(img)?.[0];
      assert.ok(featured && gallery, `expected both copies of the ${variant} glacier image`);
      assert.equal(featured.match(/\bsrc="([^"]+)"/)?.[1], gallery.match(/\bsrc="([^"]+)"/)?.[1]);
      assert.match(featured, /\bwidth="[1-9]\d*"/);
      assert.match(featured, /\bheight="[1-9]\d*"/);
      assert.match(gallery, /\bloading="lazy"/);
    }

    const afterLead = html.slice(lead.index + lead[0].length);
    assert.match(afterLead, /^\s*<details class="checkins-disclosure">\s*<summary>Map of cities with check-ins<\/summary>/);
    assert.match(
      afterLead,
      /<\/details>\s*<section\b(?=[^>]*\sclass="checkins-cities")(?=[^>]*\saria-labelledby="checkins-cities-title")[^>]*>\s*<h2\b(?=[^>]*\sid="checkins-cities-title")(?=[^>]*\sclass="visually-hidden")[^>]*>\s*Cities\s*<\/h2>\s*<details\b(?=[^>]*\sclass="checkins-disclosure")(?=[^>]*\sopen(?=\s|>))[^>]*>\s*<summary>\s*Cities\s*<\/summary>[\s\S]*?<\/details>\s*<\/section>\s*<section\b(?=[^>]*\sclass="rasa-tiles")[^>]*>/
    );
  });

  it('gives every image an alt, or marks an empty alt as decorative', () => {
    const pages = htmlFiles().map(file => ({page: urlForFile(file), html: readFileSync(file, 'utf8')}));
    assert.ok(pages.length > 0, 'dist/ has no HTML pages');
    assertAltText(pages);
  });

  it('leaves check-ins with a future publishAfter out of the build', () => {
    const entries = readCheckinEntries(path.join(ROOT, 'src/checkins'));
    assert.ok(entries.length > 0, 'no check-ins were read');
    const files = walk(DIST)
      .filter(file => /\.(html|xml|json|txt|svg|md)$/i.test(file))
      .map(file => ({file: urlForFile(file), text: readFileSync(file, 'utf8')}));
    assert.deepEqual(futureCheckinLeaks({entries, files}), []);
  });

  it('keeps check-in coordinates and secret env values out of the HTML', () => {
    const hits = [];

    for (const file of htmlFiles()) {
      const where = urlForFile(file);
      for (const hit of coordinateHits(readFileSync(file, 'utf8'))) hits.push(`${where}: ${hit}`);
    }

    assert.deepEqual(hits, []);

    for (const name of SECRET_ENVS) {
      const value = process.env[name];
      if (typeof value !== 'string' || value.trim() === '') continue;
      for (const file of htmlFiles()) {
        const html = readFileSync(file, 'utf8');
        assert.ok(!html.includes(value), `${urlForFile(file)} contains the ${name} value`);
      }
    }
  });
});

describe('crew section', () => {
  const crew = /** @type {any} */ (yaml.load(readFileSync(path.join(ROOT, 'src/_data/crew.yaml'), 'utf8')));
  const aiHtml = () => readFileSync(path.join(DIST, 'ai', 'index.html'), 'utf8');
  const section = () => {
    const match = aiHtml().match(/<section\b[^>]*\bid="crew"[^>]*>([\s\S]*?)<\/section>/);
    assert.ok(match, '/ai/ has no section with id="crew"');
    return match[1];
  };
  const textOf = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  it('renders the heading, the sample note, and one card per crew.yaml member', () => {
    const html = section();
    assert.match(html, /<h2\b[^>]*>\s*My setup in November 2026\s*<\/h2>/);
    assert.match(html, /Here(?:'|&#39;)s how I split up the work back then\. The statuses are examples\./);

    const cards = [...html.matchAll(/<li\b[^>]*class="crew-card"[^>]*>([\s\S]*?)<\/li>/g)].map(match => match[1]);
    assert.equal(cards.length, 5);
    assert.equal(cards.length, crew.members.length);

    crew.members.forEach((member, index) => {
      const card = cards[index];
      const name = card.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/);
      assert.equal(name && textOf(name[1]), member.name);
      assert.ok(textOf(card).includes(member.job), `${member.slug}: job line missing`);
      const pill = card.match(/<span\b([^>]*\bclass="crew-pill"[^>]*)>([\s\S]*?)<\/span>/);
      assert.ok(pill, `${member.slug}: no state pill`);
      assert.match(pill[1], new RegExp(`\\bdata-state="${member.state}"`));
      assert.equal(textOf(pill[2]), member.state);
      assert.match(card, /data-crew-avatar="/, `${member.slug}: no avatar host`);
    });
  });

  it('sits after the workflows and before What I\'m learning', () => {
    const html = aiHtml();
    const crewAt = html.indexOf('id="crew"');
    const lastWorkflow = html.lastIndexOf('class="ai-workflow');
    const learning = html.indexOf('id="ai-learning"');
    assert.ok(lastWorkflow > -1 && lastWorkflow < crewAt, 'crew is not after the workflows');
    assert.ok(learning > crewAt, 'crew is not before What I\'m learning');
  });

  it('loads the avatar scripts deferred, from self, on /ai only', () => {
    const scriptTags = html => [...html.matchAll(/<script\b[^>]*>/gi)].map(match => match[0]);
    const vendor = /src="\/assets\/scripts\/vendor\/open-bot-avatar\.js"/;
    const page = /src="\/assets\/scripts\/components\/crew-v2\.js"/;
    const avatarPages = ['/ai/'];

    for (const route of avatarPages) {
      const tags = scriptTags(readFileSync(fileForRoute(route), 'utf8'));
      for (const re of [vendor, page]) {
        const tag = tags.find(tagHtml => re.test(tagHtml));
        assert.ok(tag, `${route} does not load ${re}`);
        assert.match(tag, /\sdefer\b/, `${tag} is not deferred`);
      }
      assert.ok(
        tags.findIndex(tag => vendor.test(tag)) < tags.findIndex(tag => page.test(tag)),
        `${route}: crew-v2.js loads before the vendored script`
      );
    }

    assert.doesNotMatch(readFileSync(fileForRoute('/'), 'utf8'), /open-bot-avatar|scripts\/components\/crew-v2\.js/);

    const elsewhere = htmlFiles()
      .filter(file => !avatarPages.includes(urlForFile(file)))
      .filter(file => /open-bot-avatar|scripts\/components\/crew-v2\.js/.test(readFileSync(file, 'utf8')))
      .map(urlForFile);
    assert.deepEqual(elsewhere, []);

    assert.ok(isFile(path.join(DIST, 'assets/scripts/vendor/open-bot-avatar.js')), 'vendored script was not copied');
    assert.ok(isFile(path.join(DIST, 'assets/scripts/vendor/open-bot-avatar.LICENSE')), 'vendored license was not copied');
    assert.ok(isFile(path.join(DIST, 'assets/scripts/components/crew.js')), 'crew.js was not built');
    assert.ok(isFile(path.join(DIST, 'assets/scripts/components/crew-v2.js')), 'crew-v2.js was not built');
    for (const route of avatarPages) {
      assert.doesNotMatch(readFileSync(fileForRoute(route), 'utf8'), /src="\/assets\/scripts\/components\/crew\.js"/);
    }
  });

  it('keeps five crew colors in the board stylesheet and leaves them off / and /ai', () => {
    const slugs = ['bolt', 'inky', 'postcard', 'imogen', 'captain'];
    const home = readFileSync(fileForRoute('/'), 'utf8');
    const template = readFileSync(path.join(ROOT, 'src/_includes/next-2027/crew-board.njk'), 'utf8');
    assert.match(template, /data-crew-card="\{\{ card\.slug \}\}"/);
    assert.match(template, /data-crew-color="var\(--crew-\{\{ card\.slug \}\}\)"/);
    assert.doesNotMatch(home, /id="crew-board"|Sample data|data-crew-card|--crew-bolt/);

    const css = readFileSync(path.join(ROOT, 'src/assets/css/rasa/next-2027-board.css'), 'utf8');
    const site = readFileSync(path.join(ROOT, 'src/assets/css/rasa/site.css'), 'utf8');
    const block = (source, pattern) => {
      const match = source.match(pattern);
      assert.ok(match, `missing ${pattern}`);
      return match[1];
    };
    const props = text => Object.fromEntries(
      [...text.matchAll(/--crew-([a-z]+):\s*(#[0-9a-f]{6})/g)].map(([, slug, hex]) => [slug, hex])
    );
    const light = props(block(css, /:root \{\s*([^}]*--crew-bolt:[^}]*)\}/));
    const systemDark = props(block(css, /:root:not\(\[data-theme='light'\]\) \{\s*([^}]*)\}/));
    const explicitDark = props(block(css, /:root\[data-theme='dark'\] \{\s*([^}]*)\}/));
    const edges = Object.fromEntries(
      [...css.matchAll(/--crew-([a-z]+)-edge:\s*(#[0-9a-f]{6})/g)].map(([, slug, hex]) => [slug, hex])
    );
    assert.deepEqual(Object.keys(light), slugs);
    assert.deepEqual(Object.keys(edges), slugs);
    assert.deepEqual(systemDark, explicitDark);
    assert.equal(new Set(Object.values(light)).size, slugs.length);
    assert.equal(new Set(Object.values(edges)).size, slugs.length);
    assert.equal(new Set(Object.values(explicitDark)).size, slugs.length);
    for (const slug of slugs) assert.notEqual(light[slug], explicitDark[slug], `${slug} does not change with the theme`);

    const cardLight = site.match(/:root \{[^}]*--card:\s*(#[0-9a-f]{6})/)[1];
    const cardDark = site.match(/:root\[data-theme='dark'\] \{[^}]*--card:\s*(#[0-9a-f]{6})/)[1];
    const eye = '#151515';
    const channel = value => {
      const scaled = value / 255;
      return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
    };
    const luminance = hex => {
      const number = parseInt(hex.slice(1), 16);
      return 0.2126 * channel(number >> 16) + 0.7152 * channel((number >> 8) & 255) + 0.0722 * channel(number & 255);
    };
    const contrast = (a, b) => {
      const [lighter, darker] = [luminance(a), luminance(b)].sort((left, right) => right - left);
      return (lighter + 0.05) / (darker + 0.05);
    };
    const hue = hex => {
      const number = parseInt(hex.slice(1), 16);
      const red = (number >> 16) / 255;
      const green = ((number >> 8) & 255) / 255;
      const blue = (number & 255) / 255;
      const max = Math.max(red, green, blue);
      const min = Math.min(red, green, blue);
      const delta = max - min;
      if (delta === 0) return 0;
      const sector = max === red ? ((green - blue) / delta) % 6
        : max === green ? (blue - red) / delta + 2
          : (red - green) / delta + 4;
      return (sector * 60 + 360) % 360;
    };
    const apart = (left, right) => {
      const gap = Math.abs(hue(left) - hue(right));
      return Math.min(gap, 360 - gap);
    };
    for (let index = 0; index < slugs.length; index += 1) {
      for (let other = index + 1; other < slugs.length; other += 1) {
        assert.ok(apart(light[slugs[index]], light[slugs[other]]) >= 40, `${slugs[index]} and ${slugs[other]} are too close in hue`);
      }
    }
    assert.match(css, /\.next-board \[data-crew-avatar\] canvas \{\s*filter:\s*drop-shadow\(1px 0 0 var\(--crew-edge\)\)/);
    assert.match(css, /:root:not\(\[data-theme='light'\]\) \.next-board \[data-crew-avatar\] canvas \{\s*filter: none;/);
    assert.match(css, /:root\[data-theme='dark'\] \.next-board \[data-crew-avatar\] canvas \{\s*filter: none;/);
    for (const slug of slugs) {
      assert.ok(contrast(edges[slug], cardLight) >= 3, `${slug} light outline is under 3:1 on the card`);
      assert.ok(contrast(explicitDark[slug], cardDark) >= 3, `${slug} dark is under 3:1 on the card`);
      assert.ok(contrast(light[slug], eye) >= 3, `${slug} light hides the eyes`);
      assert.ok(contrast(explicitDark[slug], eye) >= 3, `${slug} dark hides the eyes`);
      assert.ok(apart(light[slug], edges[slug]) <= 15, `${slug} outline is not its own hue`);
      assert.match(css, new RegExp(`\\[data-crew-card='${slug}'\\] \\[data-crew-avatar\\] \\{[^}]*--crew-edge: var\\(--crew-${slug}-edge\\)`));
    }
    assert.doesNotMatch(readFileSync(path.join(ROOT, 'src/assets/css/rasa/next-2027.css'), 'utf8'), /--crew-|\\.next-board/);

    const ai = aiHtml();
    assert.doesNotMatch(ai, /data-crew-color|--crew-bolt/);
    const script = readFileSync(path.join(DIST, 'assets/scripts/components/crew-v2.js'), 'utf8');
    assert.match(script, /var\(--accent\)/);
    assert.match(script, /crewColor/);
  });
});

describe('2027 home', () => {
  const boardPath = path.join(ROOT, 'src/_data/next2027Board.json');
  const boardTemplate = path.join(ROOT, 'src/_includes/next-2027/crew-board.njk');
  const liveRoutes = ['/', '/now/', '/now/archive/'];
  const h1s = html => [...html.matchAll(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi)].map(match => match[0]);

  it('keeps postcard to a fixed line with no time in the sample file or the template', () => {
    const board = JSON.parse(readFileSync(boardPath, 'utf8'));
    assert.equal(board.source, 'sample');
    assert.deepEqual(
      board.members.map(member => member.slug),
      ['bolt', 'inky', 'postcard', 'imogen', 'captain']
    );

    for (const member of board.members) {
      if (member.slug === 'postcard') {
        assert.deepEqual(Object.keys(member).sort(), ['line', 'slug']);
        assert.equal(member.line, 'check-ins post a day later');
      } else {
        assert.deepEqual(Object.keys(member).sort(), ['doing', 'lastJobAt', 'lastJobLabel', 'slug']);
        assert.match(member.lastJobLabel, /^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} [AP]M CT$/);
        assert.doesNotMatch(`${member.doing} ${member.lastJobLabel}`, /mail|calendar|inbox|finance|UTC/i);
      }
    }

    const template = readFileSync(boardTemplate, 'utf8');
    const start = template.indexOf("card.slug == 'postcard'");
    const branch = template.slice(start, template.indexOf('{%- else %}', start));
    assert.ok(start > -1, 'postcard branch missing');
    assert.match(branch, /check-ins post a day later/);
    assert.doesNotMatch(branch, /lastJob|<time|doing/);
  });

  it('renders the exact home introduction and its seven destinations', () => {
    const home = readFileSync(fileForRoute('/'), 'utf8');
    // The paragraph is the page: the approved sentences, with these links in this order.
    const para = home.match(/<p class="home-para">([\s\S]*?)<\/p>/);
    assert.ok(para, 'home has no paragraph');
    assert.match(para[1], /<span\b[^>]* aria-hidden="true"[^>]*>👋🏽<\/span>/);
    assert.equal(
      para[1].replace(/<[^>]+>/g, ''),
      "Hello friend, I'm Stefan. 👋🏽 I built a sticker machine you can talk to, and I turn the places I visit into little clay scenes. I write software for a living, started playing chess in my late twenties, and most of my books go through my ears. I write things down now and then and send a letter on the first Monday of every month. Here's what I'm up to now."
    );
    assert.deepEqual(
      [...para[1].matchAll(/<a href="([^"]+)" data-door="([a-z]+)"( rel="noopener")?>([^<]+)<\/a>/g)].map(link => link.slice(1)),
      [
        ['/projects/#sticker-machine', 'sticker', undefined, 'sticker machine'],
        ['/checkins/', 'places', undefined, 'clay scenes'],
        ['/chess/', 'chess', undefined, 'chess'],
        ['/bookshelf/', 'books', undefined, 'my books'],
        ['/articles/', 'writing', undefined, 'write things down'],
        ['https://buttondown.com/stefantaitano/archive/field-notes-003-a-week-in-alaska-my-own-assistant/', 'letter', ' rel="noopener"', 'a letter'],
        ['/now/', 'now', undefined, 'up to now']
      ]
    );
    assert.equal([...para[1].matchAll(/<a\b/g)].length, 7, 'paragraph has a link the test does not know');
  });

  it('renders one ordinary Search link per public destination', () => {
    const sitemap = readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
    const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname);
    const posts = walk(path.join(ROOT, 'src/posts')).filter(file => file.endsWith('.md'))
      .map(file => yaml.load(readFileSync(file, 'utf8').split(/^---\s*$/m)[1]));
    assert.ok(posts.length);
    const html = readFileSync(fileForRoute('/search/'), 'utf8');
    const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/)[1];
    const links = [...main.matchAll(/<a href="([^"]+)"/g)].map(match => match[1]);
    assertSearchLinks(links, paths, posts);
    for (const link of links) assert.ok(isFile(fileForRoute(link.split('#')[0])), link);
    const archive = readFileSync(fileForRoute('/now/archive/'), 'utf8');
    assert.equal(archive.match(/id="now-2026-11-28-switch-2"/g)?.length, 1);
  });

  it('keeps Timeline inside Poke around and matches public titles, dates and year targets', () => {
    const all = (root, tag) => [...descendants(root)].filter(node => node.tagName === tag);
    const main = route => all(parse(readFileSync(fileForRoute(route), 'utf8')), 'main')[0];
    const href = node => attr(node, 'href');
    const text = node => readableText(node).trim();
    const home = main('/');
    const disclosure = all(home, 'details').find(node => attr(node, 'id') === 'poke-around');
    const rooms = all(disclosure, 'a').map(href);
    assert.equal(rooms[rooms.indexOf('/articles/') + 1], '/timeline/');
    assert.equal(all(home, 'a').filter(a => href(a) === '/timeline/').length, 1);

    const page = main('/timeline/');
    const [heading] = all(page, 'h1');
    assert.deepEqual([attr(heading, 'id'), text(heading)], ['top', 'Timeline']);
    const [nav] = all(page, 'nav');
    assert.equal(attr(nav, 'aria-label'), 'Jump to year');
    const sections = all(page, 'section');
    const years = sections.map(section => text(all(section, 'h2')[0]));
    assert.deepEqual(years, [...new Set(years)].sort().reverse());
    assert.deepEqual(all(nav, 'a').map(a => [href(a), text(a)]), years.map(y => ['#y' + y, y]));
    const back = all(page, 'a').at(-1);
    assert.deepEqual([href(back), text(back)], ['#top', 'Back to top ↑']);

    const expected = all(main('/search/'), 'a').filter(a => href(a) !== '/projects/');
    const links = all(page, 'a').filter(a => href(a).startsWith('/'));
    const pair = a => [href(a), text(a)];
    assert.deepEqual(links.map(pair).sort(), expected.map(pair).sort());
    const dates = new Map();
    for (const file of walk(path.join(DIST, 'articles')).filter(f => f.endsWith('index.html'))) {
      const route = urlForFile(file);
      if (!/^\/articles\/(?:page-\d+\/)?$/.test(route)) continue;
      for (const li of all(main(route), 'li')) dates.set(href(all(li, 'a')[0]), text(all(li, 'time')[0]));
    }
    const days = [];
    for (const section of sections) {
      const [year] = all(section, 'h2');
      assert.equal(attr(year, 'id'), 'y' + text(year));
      assert.equal(attr(year, 'tabindex'), '-1');
      const [list] = all(section, 'ol');
      assert.equal(attr(list, 'role'), 'list');
      assert.ok(all(list, 'li').length);
      for (const li of all(list, 'li')) {
        const [title, talk] = all(li, 'a');
        const [time] = all(li, 'time');
        days.push(attr(time, 'datetime'));
        assert.equal(days.at(-1).slice(0, 4), text(year));
        if (href(title).startsWith('/articles/')) {
          assert.equal(text(time).replace(' · Post', ', ' + text(year)), dates.get(href(title)));
        } else {
          assert.deepEqual([href(title), text(time)], ['/now/archive/#now-2026-11-28-switch-2', 'Nov 28 · Now']);
        }
        if (href(title) === '/articles/volunteering-at-rubyconf-before-i-felt-ready/') {
          assert.equal(href(talk), '/talks/rubyconf-2026/');
          assert.equal(text(all(li, 'small')[0]), 'Related talk: ' + text(talk));
        } else assert.equal(talk, undefined);
      }
    }
    assert.deepEqual(days, [...days].sort().reverse());
  });

  it('links to the latest published article below the disclosure', () => {
    const home = readFileSync(fileForRoute('/'), 'utf8');
    const articles = readFileSync(fileForRoute('/articles/'), 'utf8');
    const firstItem = articles.match(/<ol\b[^>]*class="rasa-posts"[^>]*>\s*<li>([\s\S]*?)<\/li>/)?.[1];
    const latest = firstItem?.match(/<a href="([^"]+)"(?:\s+data-public-article)?>([^<]+)<\/a>/);
    assert.ok(latest, 'published articles are missing');
    assert.ok(isFile(fileForRoute(latest[1])), 'latest article is missing from the build');
    const story = home.match(/<\/details>\s*<a [^>]*href="\/search\/"[^>]*>\s*<svg\b[^>]*>[\s\S]*?<\/svg>\s*Search\s*<\/a>\s*<p class="home-latest">\s*<a href="([^"]+)">([^<]+)<\/a>\s*<\/p>/);
    assert.deepEqual(story?.slice(1), latest.slice(1), 'home needs a direct link to the latest published article');
  });

  it('offers two Field Notes actions inside Poke around', () => {
    const home = readFileSync(fileForRoute('/'), 'utf8');
    const more = home.match(/<details id="poke-around" class="home-more">[\s\S]*?<\/details>/)?.[0];
    assert.ok(more, 'home has no Poke around disclosure');
    const fieldNotes = more.match(/<li[^>]*>\s*<b>Field Notes<\/b>[\s\S]*?<\/li>/)?.[0];
    assert.ok(fieldNotes, 'Field Notes needs its own row');
    assert.match(fieldNotes, /A short email on the first Monday of every month/);
    assert.deepEqual([...fieldNotes.matchAll(/<a href="([^"]+)" rel="noopener">([^<]+)<\/a>/g)].map(link => link.slice(1)), [
      ['https://buttondown.com/stefantaitano/archive/', 'Read the latest letter'],
      ['https://buttondown.com/stefantaitano', 'Get the next one']
    ]);
  });

  it('renders the live pages with one h1 and indexable meta, and leaves the sample board off the home page', () => {
    const home = readFileSync(fileForRoute('/'), 'utf8');
    const now = readFileSync(fileForRoute('/now/'), 'utf8');
    const archive = readFileSync(fileForRoute('/now/archive/'), 'utf8');
    const homeDescription = "I'm Stefan. Chess, audiobooks, little clay scenes of places I've been, and what I'm up to now.";

    for (const html of [home, now, archive]) {
      assert.equal(h1s(html).length, 1, 'page does not have exactly one h1');
      assert.match(html, /name="robots" content="index,follow"/);
      assert.doesNotMatch(html, /noindex|Preview mockup/);
      assert.match(html, /href="\/resume\/"/);
      assert.match(html, /href="\/feed\.xml"/);
      assert.match(html, /href="\/feed\.json"/);
      assert.match(html, /href="\/privacy\/"/);
      assert.match(html, /href="\/accessibility\/"/);
      assert.match(html, /href="\/colophon\/"/);
    }

    assert.equal(h1s(home)[0].includes('Stefan Taitano'), true);
    assert.match(home, /<title>\s*Stefan Taitano\s*<\/title>/);
    assert.match(home, new RegExp(`<meta name="description" content="${homeDescription}"`));
    assert.match(home, /<link rel="canonical" href="https:\/\/stefantaitano.com\/"\s*\/?>/);
    assert.match(home, /<meta property="og:url" content="https:\/\/stefantaitano.com\/"/);
    assert.match(home, /<meta property="og:title" content="Stefan Taitano"/);
    assert.match(home, new RegExp(`<meta property="og:description" content="${homeDescription}"`));
    // One footer sitewide: /now/ and the archive get the same Explore list as /chess/.
    const explore = html => html.match(/<nav aria-label="Explore">[\s\S]*?<\/nav>/)?.[0];
    const chessExplore = explore(readFileSync(fileForRoute('/chess/'), 'utf8')).replaceAll(' aria-current="page"', '');
    for (const html of [now, archive]) assert.equal(explore(html), chessExplore);
    assert.equal(explore(home), undefined);

    // Off the home page, the header's one link opens the home list.
    for (const html of [now, readFileSync(fileForRoute('/chess/'), 'utf8')]) {
      const topNav = html.match(/<header[\s\S]*?<\/header>/)[0].match(/<nav aria-label="Main">[\s\S]*?<\/nav>/)?.[0];
      assert.deepEqual([...(topNav ?? '').matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(link => [link[1], link[2]]), [['/#poke-around', 'Poke around']]);
    }
    assert.ok(home.includes('id="poke-around"'), 'the header link has no target on /');
    assert.ok(readFileSync(fileForRoute('/projects/'), 'utf8').includes('id="sticker-machine"'), 'the sticker door has no target on /projects/');
    assert.doesNotMatch(home, /<summary>More<\/summary>/);
    assert.doesNotMatch(home, /blurbs below/);
    assert.doesNotMatch(home, /placeholder copy, inky to write/);
    assert.doesNotMatch(home, /next-hello__move/);
    assert.doesNotMatch(home, /Hiring\?|class="rasa-intro"|class="home-row"|class="home-last-checkin"/);

    const reveals = [...home.matchAll(/<div\b([^>]*\bdata-reveal="([a-z]+)"[^>]*)>([\s\S]*?)<\/div>/g)];
    assert.deepEqual(reveals.map(match => match[2]), ['chess', 'books', 'places', 'sticker', 'letter']);
    for (const [, attrs, , art] of reveals) {
      assert.doesNotMatch(art, /<(?:a|button|input|select|textarea)\b|\btabindex=/);
      assert.match(attrs, /aria-hidden="true"/);
    }
    const [, , , scene] = reveals[2];
    const arboretum = yaml.load(
      readFileSync(path.join(ROOT, 'src/checkins/2026-11-27-minnesota-landscape-arboretum.md'), 'utf8').split('---')[1]
    );
    const sceneImages = [...scene.matchAll(/<img\b[^>]*>/g)].map(match => match[0]);
    assert.equal(sceneImages.length, 2);
    for (const [index, variant] of ['day', 'night'].entries()) {
      const img = sceneImages[index];
      assert.ok(img.includes(`data-variant="${variant}"`));
      assert.doesNotMatch(img, /\bfetchpriority=/);
      assert.equal(parseFragment(img).childNodes[0].attrs.find(attr => attr.name === 'alt')?.value, arboretum.image.alt);
      assert.match(img, /\bsrc="\/img\//);
      assert.match(img, /\bwidth="[1-9]\d*"/);
      assert.match(img, /\bheight="[1-9]\d*"/);
    }
    assert.match(home, /src="\/assets\/scripts\/components\/home-reveals\.js"/);

    // Under it, one closed disclosure with the rest of the site, then the Lichess card.
    const more = home.match(/<details id="poke-around" class="home-more">[\s\S]*?<\/details>/);
    assert.ok(more, 'home has no "Poke around" disclosure');
    assert.doesNotMatch(more[0], /<details[^>]*\sopen/);
    assert.match(more[0], /<summary>[\s\S]*?<span class="home-more__closed">Poke around<\/span>\s*<span class="home-more__open">Close<\/span>\s*<\/summary>/);
    assert.deepEqual(
      [...more[0].matchAll(/<li><a href="([^"]+)"(?: rel="noopener")?><b>([^<]+)<\/b><span>[^<]+<\/span><\/a><\/li>/g)].map(row => [
        row[2],
        row[1]
      ]),
      [
        ['Now', '/now/'],
        ['Places', '/checkins/'],
        ['Writing', '/articles/'],
        ['Chess', '/chess/'],
        ['Bookshelf', '/bookshelf/'],
        ['Talks', '/talks/'],
        ['Projects', '/projects/']
      ]
    );
    assert.match(more[0], /<b>Places<\/b><span>\d+ clay scenes\. Latest: [^<]+<\/span>/);
    assert.ok(more[0].includes('class="next-lichess"'), 'Lichess card is not inside the disclosure');
    assert.ok(home.indexOf('<p class="home-para">') < more.index, 'the disclosure is not under the paragraph');

    const fieldNotes = [...home.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)]
      .map(match => match[0])
      .filter(tag => tag.includes('https://buttondown.com/stefantaitano'));
    assert.equal(fieldNotes.length, 3);
    assert.ok(fieldNotes.every(tag => tag.includes('rel="noopener"')));

    // Atkinson Hyperlegible Soft, self-hosted.
    assert.match(home, /font-family:Atkinson Hyperlegible Soft/);
    assert.doesNotMatch(home, /Inter-(Regular|Medium)\.woff2|fonts\.googleapis|fonts\.gstatic/);
    for (const weight of ['Regular', 'Bold']) {
      const font = `/assets/fonts/atkinson-hyperlegible-soft/AtkinsonHyperlegibleSoft-${weight}.woff2`;
      assert.ok(home.includes(font), `home does not load ${font}`);
      assert.ok(isFile(path.join(DIST, font)), `${font} is not in the build`);
    }
    assert.ok(isFile(path.join(DIST, 'assets/fonts/atkinson-hyperlegible-soft/OFL.txt')), 'font license is not shipped');
    // The same font on every page, preloaded in both layouts.
    for (const html of [now, readFileSync(fileForRoute('/articles/'), 'utf8')]) {
      assert.match(html, /--font-body:"Atkinson Hyperlegible Soft","Atkinson Fallback"/);
      assert.match(html, /rel="preload" href="\/assets\/fonts\/atkinson-hyperlegible-soft\/AtkinsonHyperlegibleSoft-Regular\.woff2"/);
    }
    for (const html of [now, archive]) {
      const footerLink = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)]
        .map(match => match[0])
        .find(tag => tag.includes('https://buttondown.com/stefantaitano') && />Field Notes<\/a>/.test(tag));
      assert.ok(footerLink, 'footer is missing Field Notes');
      assert.match(footerLink, /rel="noopener"/);
    }
    assert.doesNotMatch(home, /Here(?:'|&#39;)s the latest/);
    assert.doesNotMatch(home, /Sample data|id="crew-board"|data-crew-card|Nov 22, 2026, 4:40 PM CT/);
    assert.doesNotMatch(readFileSync(path.join(ROOT, 'src/_layouts/next-2027.njk'), 'utf8'), /next-2027-board/);
    const homeHeader = home.match(/<header\b[^>]*>[\s\S]*?<\/header>/)[0];
    assert.doesNotMatch(homeHeader, /<nav\b/);

    assert.doesNotMatch(now, /placeholder copy, inky to write/);
    assert.doesNotMatch(now, /The move|Placeholder\./);
    for (const heading of ['Work', 'Learning', 'Lifting', 'Building', 'Playing']) {
      assert.match(now, new RegExp(`<h2\\b[^>]*>${heading}</h2>`));
    }
    assert.match(now, /I still write software for a living\./);
    assert.match(now, /On December 10, I was 23% through the Ruby course in The Odin Project(?:'|&#39;)s Full Stack Ruby on Rails path\./);
    assert.match(now, /On December 10, I was in week 4 of Obi Vincent(?:'|&#39;)s CrossLiftr\./);
    assert.match(now, /I(?:'|&#39;)m tinkering with bots and automations in Hermes\. The site bot can now record a quick video of what changed\./);
    assert.match(now, /Deadlock on PC and Slay the Spire on Nintendo Switch 2\./);
    assert.match(now, /href="\/now\/archive\/"/);
    assert.match(now, /<title>\s*Now\s*<\/title>/);
    assert.match(now, /<meta name="description" content="What I'm working on, learning and playing right now\."/);
    assert.match(now, /<link rel="canonical" href="https:\/\/stefantaitano.com\/now\/"/);
    assert.match(now, /<meta property="og:url" content="https:\/\/stefantaitano.com\/now\/"/);
    assert.equal(h1s(now)[0].includes('>Now<') || /<h1[^>]*>\s*Now\s*<\/h1>/.test(h1s(now)[0]), true);
    assert.match(now, /location\.replace\('\/now\/archive\/' \+ hash\)/);
    const forwarders = htmlFiles()
      .filter(file => readFileSync(file, 'utf8').includes("indexOf('#now-')"))
      .map(urlForFile);
    assert.deepEqual(forwarders, ['/now/']);

    const entries = readdirSync(path.join(ROOT, 'src/now-entries')).filter(name => name.endsWith('.md'));
    const ids = [...archive.matchAll(/\sid="(now-[^"]+)"/g)].map(match => match[1]);
    assert.equal(ids.length, entries.length);
    assert.equal(new Set(ids).size, entries.length);
    assert.match(archive, /<title>\s*Now archive\s*<\/title>/);
    assert.match(archive, /<link rel="canonical" href="https:\/\/stefantaitano.com\/now\/archive\/"/);
    assert.match(archive, /<h1>\s*Archive\s*<\/h1>/);
    assert.match(archive, /href="\/now\/"/);

    const stale = htmlFiles()
      .filter(file => readFileSync(file, 'utf8').includes('href="/now/#now-'))
      .map(urlForFile);
    assert.deepEqual(stale, []);
    const cardTargets = htmlFiles().flatMap(file =>
      [...readFileSync(file, 'utf8').matchAll(/href="\/now\/archive\/#(now-[^"]+)"/g)].map(match => match[1])
    );
    for (const id of cardTargets) assert.ok(ids.includes(id), `${id} is missing from the archive`);
  });

  it('lists the live URLs in the sitemap, redirects the preview paths, and leaves those paths unbuilt', () => {
    const sitemap = readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
    for (const loc of [
      'https://stefantaitano.com/',
      'https://stefantaitano.com/now/',
      'https://stefantaitano.com/now/archive/'
    ]) {
      assert.ok(sitemap.includes(`<loc>${loc}</loc>`), `${loc} is missing from the sitemap`);
    }
    assert.equal(sitemap.includes('next-2027'), false, 'sitemap lists a preview path');

    for (const name of ['feed.xml', 'feed.json']) {
      const text = readFileSync(path.join(DIST, name), 'utf8');
      assert.equal(text.includes('next-2027'), false, `${name} lists a preview path`);
    }

    const redirects = readFileSync(path.join(DIST, '_redirects'), 'utf8');
    assert.match(redirects, /^\/next-2027\/ \/\s*$/m);
    assert.match(redirects, /^\/next-2027\/now\/ \/now\/\s*$/m);
    assert.match(redirects, /^\/next-2027\/now\/archive\/ \/now\/archive\/\s*$/m);
    for (const route of ['/next-2027/', '/next-2027/now/', '/next-2027/now/archive/']) {
      assert.equal(isFile(fileForRoute(route)), false, `${route} is still a built page`);
    }

    const leaks = htmlFiles()
      .filter(file => readFileSync(file, 'utf8').includes('/next-2027/'))
      .map(urlForFile);
    assert.deepEqual(leaks, []);
    assert.deepEqual(liveRoutes, ['/', '/now/', '/now/archive/']);
  });

  it('keeps Chiang Mai and Thailand off the home, /now/, and the archive', () => {
    const pages = liveRoutes.map(route => fileForRoute(route));
    assert.ok(pages.every(isFile));
    const hits = pages
      .filter(file => /Chiang Mai|Thailand/.test(readFileSync(file, 'utf8')))
      .map(urlForFile);
    assert.deepEqual(hits, []);
  });

  it('preserves the Lichess card and leaves the homepage puzzle out of the build', () => {
    const home = readFileSync(fileForRoute('/'), 'utf8');
    const now = readFileSync(fileForRoute('/now/'), 'utf8');
    const chess = JSON.parse(readFileSync(path.join(ROOT, 'src/_data/next2027ChessSnapshot.json'), 'utf8'));
    const card = home.match(/<a\b[^>]*class="next-lichess"[^>]*>[\s\S]*?<\/a>/);
    assert.ok(card, 'preview home has no Lichess card');
    assert.match(card[0], /href="\/chess\/"/);
    assert.match(card[0], /Latest game on Lichess/);
    assert.ok(card[0].includes(chess.result), 'Lichess card has no result');
    assert.ok(card[0].includes(chess.white) && card[0].includes(chess.black));
    assert.equal([...card[0].matchAll(/class="chess-sq /g)].length, 64);
    const chessReveal = home.match(/<div\b[^>]*data-reveal="chess"[^>]*>([\s\S]*?)<\/div>/);
    const cardGrid = card[0].match(/<span\b[^>]*class="chess-grid chess-grid--mini"[\s\S]*?(?=<span class="next-lichess__copy")/);
    assert.ok(chessReveal && cardGrid, 'expected the chess board in the reveal and card');
    const normalizeGrid = html => html.trim().replace(/>\s+</g, '><');
    assert.equal(normalizeGrid(chessReveal[1]), normalizeGrid(cardGrid[0]));
    const cardCss = readFileSync(path.join(ROOT, 'src/assets/css/rasa/next-2027.css'), 'utf8');
    assert.match(cardCss, /\.next-lichess \{[^}]*grid-template-columns:\s*7\.25rem/);
    assert.match(cardCss, /\.chess-grid \{[^}]*width:\s*7\.25rem/);
    assert.match(cardCss, /\.next-lichess__players,\s*\.next-lichess__result \{[^}]*font-size:\s*1\.5rem/);
    assert.doesNotMatch(cardCss, /8\.5rem|font-size:\s*1\.75rem/);

    const puzzleMarkup = home.match(/<dialog\b|role="dialog"|data-puzzle-[\w-]+|next-puzzle[\w-]*|next-knight|Try a puzzle|chess-grid--play|next-2027-puzzle\.js/g);
    assert.deepEqual([...new Set(puzzleMarkup)], [], 'home contains puzzle markup, styles or script');
    assert.match(home, /<div class="home-poke">\s*<details id="poke-around" class="home-more">/);
    assert.equal(isFile(path.join(DIST, 'assets/scripts/components/next-2027-puzzle.js')), false);
    const nowBody = now.slice(now.indexOf('<body'));
    assert.doesNotMatch(nowBody, /class="next-lichess"|data-puzzle-open|next-2027-puzzle\.js|<dialog\b/);
    const scriptPages = htmlFiles()
      .filter(file => readFileSync(file, 'utf8').includes('next-2027-puzzle.js'))
      .map(urlForFile);
    assert.deepEqual(scriptPages, []);
    assert.doesNotMatch(readFileSync(fileForRoute('/ai/'), 'utf8'), /class="next-hello"|class="next-lichess"/);
  });
});

describe('coordinate scan', () => {
  it('catches a coordinate planted in a script or a path', () => {
    const script = '<p>Fine</p><script>const latitude = 1;</script>';
    assert.ok(coordinateHits(script).includes('coordinate wording'));

    const pathD = '<svg><path d="37.8,-122.4" /></svg>';
    assert.ok(coordinateHits(pathD).includes('city centroid pair'));
  });
});
