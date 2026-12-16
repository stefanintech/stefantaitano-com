import assert from 'node:assert/strict';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {parse, parseFragment} from 'parse5';
import sax from 'sax';
import yaml from 'js-yaml';
import {rapidMarker, renderRapid} from '../../src/_lib/rapid-render.js';
import {validRapid, rapidStatsKey} from '../../src/_lib/rapid-snapshot.js';

const fallback = JSON.parse(readFileSync('src/_data/chessSnapshot.json', 'utf8'));
const study = JSON.parse(readFileSync('src/_data/study.json', 'utf8'));

const origin = 'https://stefantaitano.com';
const experiment = yaml.load(readFileSync('src/_data/experiment.yaml', 'utf8'));
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const nodes = node => [node, ...(node.childNodes ?? []).flatMap(nodes)];
const visible = node => !node || (attr(node, 'hidden') === undefined && attr(node, 'aria-hidden') !== 'true' &&
  !/display:\s*none|visibility:\s*hidden/i.test(attr(node, 'style')) && visible(node.parentNode));
const text = node => nodes(node).filter(n => n.nodeName === '#text' && visible(n)).map(n => n.value).join('').trim();

function xml(source, file) {
  const parser = sax.parser(true, {strictEntities: true});
  const stack = [{children: []}];
  parser.onopentag = ({name, attributes}) => {
    const node = {name, attributes, children: [], value: ''};
    stack.at(-1).children.push(node);
    stack.push(node);
  };
  parser.ontext = parser.oncdata = value => { stack.at(-1).value += value; };
  parser.onclosetag = () => stack.pop();
  try {
    parser.write(source).close();
  } catch {
    assert.fail(file + ' invalid XML');
  }
  assert.ok(stack[0].children.length === 1, file + ' expected one root');
  return stack[0].children[0];
}

function checkFeeds(read, pages, checkDestinations) {
  let data;
  try {
    data = JSON.parse(read('/feed.json'));
  } catch {
    assert.fail('/feed.json invalid JSON');
  }
  const atom = xml(read('/feed.xml'), '/feed.xml');
  const children = (node, name) => node?.children.filter(child => child.name === name) ?? [];
  const field = (node, name) => {
    const matches = children(node, name);
    assert.ok(matches.length === 1 && matches[0].value.trim(), '/feed.xml invalid ' + name);
    return matches[0].value.trim();
  };
  const entries = children(atom, 'entry');
  const posts = new Set(pages.filter(path => /^\/articles\/[^/]+\/$/.test(path)).map(path => origin + path));
  assert.ok(atom.name === 'feed' && atom.attributes.xmlns === 'http://www.w3.org/2005/Atom' &&
    [origin, origin + '/'].includes(data?.home_page_url) && data.feed_url === origin + '/feed.json' &&
    field(atom, 'id') === data.home_page_url &&
    children(atom, 'link').some(link => link.attributes.href === data.home_page_url) &&
    children(atom, 'link').some(link => link.attributes.rel === 'self' && link.attributes.href === origin + '/feed.xml') &&
    data.title === field(atom, 'title') && data.description === field(atom, 'subtitle') &&
    data.authors?.[0]?.name === field(children(atom, 'author')[0], 'name'), '/feed.json and /feed.xml metadata');
  assert.ok(posts.size && Array.isArray(data.items) && data.items.length === posts.size && entries.length === posts.size,
    '/feed.json and /feed.xml entry count');
  // Atom can expand relative URLs while JSON retains the original paths.
  function body(elements, postUrl) {
    const absolute = value => value === undefined ? undefined : new URL(value, postUrl).href;
    return JSON.stringify(elements.map(n => [
      n.tagName, n.value, absolute(attr(n, 'href')), absolute(attr(n, 'src')), attr(n, 'alt')
    ]));
  }
  for (const [i, item] of data.items.entries()) {
    const entry = entries[i];
    const date = field(entry, 'updated');
    assert.ok(posts.delete(item?.url) && item.id === item.url && field(entry, 'id') === item.url &&
      children(entry, 'link')[0]?.attributes.href === item.url && field(entry, 'title') === item.title &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(date) && Number.isFinite(Date.parse(date)) &&
      date === item.date_published && children(entry, 'content')[0]?.attributes.type === 'html' &&
      typeof item.content_html === 'string',
    '/feed.json and /feed.xml disagree at entry ' + (i + 1));
    const jsonBody = nodes(parseFragment(item.content_html.trim()));
    const atomBody = nodes(parseFragment(field(entry, 'content')));
    assert.equal(body(jsonBody, item.url), body(atomBody, item.url), '/feed.json and /feed.xml disagree at entry ' + (i + 1));
    const page = new URL(item.url).pathname;
    checkDestinations(page, jsonBody);
    checkDestinations(page, atomBody);
  }
}

function checkChess(read, snapshots) {
  const now = read('/now/');
  const chess = read('/chess/');
  const snapshot = snapshots.find(s => validRapid(s) && now.includes(rapidMarker(s, experiment)));
  assert.ok(snapshot, '/now/ unverified Rapid marker');
  for (const [route, html, slots] of [['/now/', now, ['now']], ['/chess/', chess, ['scoreboard', 'compare', 'current']]]) {
    assert.ok(html.split('<!--!rapid-base:').length === 2 && html.includes(rapidMarker(snapshot, experiment)), route + ' Rapid marker');
    for (const slot of slots) {
      const start = '<!--!rapid:' + slot + '-->';
      const end = '<!--!rapid:/' + slot + '-->';
      const parts = html.split(start);
      assert.ok(parts.length === 2 && html.split(end).length === 2 && parts[1].includes(end), route + ' Rapid ' + slot);
      const signature = fragment => nodes(parseFragment(fragment)).filter(visible)
        .map(n => n.value ?? attr(n, 'href') ?? attr(n, 'class')?.match(/chess-result--\w+/)?.[0] ?? '')
        .map(value => value.replace(/\s+/g, '')).filter(Boolean).join('|');
      assert.ok(signature(parts[1].split(end)[0]) === signature(renderRapid(slot, snapshot, experiment)), route + ' Rapid results');
    }
  }
  const all = nodes(parse(chess));
  const stats = all.filter(n => attr(n, 'data-chess-stats') !== undefined);
  assert.ok(stats.length === 1 && attr(stats[0], 'data-chess-stats') === rapidStatsKey(snapshot), '/chess/ Rapid stats');
  const chapter = study.studyId + '/' + study.chapterId;
  const section = all.find(n => attr(n, 'class')?.split(/\s+/).includes('chess-study'));
  assert.ok(section && nodes(section).some(n => n.tagName === 'iframe' &&
    attr(n, 'src')?.split('?')[0] === 'https://lichess.org/study/embed/' + chapter) &&
    nodes(section).some(n => n.tagName === 'a' && attr(n, 'href') === 'https://lichess.org/study/' + chapter && text(n)),
  '/chess/ annotated study or visible fallback');
}

export function checkPublishing(root, snapshots = [fallback]) {
  const redirects = new Map();
  const documents = new Map();
  function file(path, from = '') {
    const rel = decodeURIComponent(path);
    assert.ok(!rel.includes('\\') && !rel.split('/').includes('..'), from + ' unsafe path');
    const target = [rel, rel + '/index.html', rel + '.html'].map(name => join(root, name))
      .find(name => statSync(name, {throwIfNoEntry: false})?.isFile());
    assert.ok(target && statSync(target).size, from + ' missing or empty ' + path);
    return target;
  }
  const read = path => readFileSync(file(path), 'utf8');
  const document = path => {
    if (!documents.has(path)) documents.set(path, nodes(parse(read(path))));
    return documents.get(path);
  };
  for (const line of read('/_redirects').split(/\r?\n/)) {
    const [from, to] = line.trim().split(/\s+/);
    if (from.startsWith('/') && to?.startsWith('/')) redirects.set(from.replace(/\/$/, ''), to);
  }
  const pages = xml(read('/sitemap.xml'), '/sitemap.xml').children.map(url => {
    const loc = url.children.find(n => n.name === 'loc')?.value;
    assert.ok(loc?.startsWith(origin + '/'), '/sitemap.xml invalid location');
    return new URL(loc).pathname;
  });
  function checkDestinations(page, elements) {
    function check(value, image = false) {
      assert.ok(value?.trim(), page + ' empty source');
      assert.ok(URL.canParse(value, origin + page), page + ' invalid URL');
      const url = new URL(value, origin + page);
      if (!['stefantaitano.com', 'www.stefantaitano.com'].includes(url.hostname)) return;
      const path = (!image && redirects.get(url.pathname.replace(/\/$/, ''))) || url.pathname;
      const target = file(path, page);
      if (image) assert.ok(!target.endsWith('.html'), page + ' invalid image ' + path);
      if (!image && url.hash && target.endsWith('.html')) {
        const id = decodeURIComponent(url.hash.slice(1));
        assert.ok(id.toLowerCase() === 'top' || document(path).some(n =>
          attr(n, 'id') === id || (n.tagName === 'a' && attr(n, 'name') === id)), page + ' missing ' + path + url.hash);
      }
    }
    for (const node of elements) {
      if (node.tagName === 'a' && attr(node, 'href') !== undefined) check(attr(node, 'href'));
      if (!['img', 'source'].includes(node.tagName)) continue;
      if (node.tagName === 'img' || attr(node, 'src') !== undefined) check(attr(node, 'src'), true);
      const srcset = attr(node, 'srcset');
      if (srcset !== undefined) {
        assert.ok(srcset.trim(), page + ' empty srcset');
        // A data URL's first comma separates its media type from the payload.
        for (const [, src] of srcset.matchAll(/(?:^|,)\s*(data:[^\s,]*,[^\s,]*|[^\s,]+)[^,]*/gi)) check(src, true);
      }
    }
  }
  for (const page of [...pages, '/talks/rubyconf-2026/slides/']) checkDestinations(page, document(page));
  checkFeeds(read, pages, checkDestinations);
  checkChess(read, snapshots);
}

export function checkBuild(root) {
  const cache = '.cache/chess-sync.json';
  const snapshots = [fallback];
  if (existsSync(cache)) {
    try {
      snapshots.push(JSON.parse(readFileSync(cache, 'utf8')));
    } catch {
      // The build also falls back when the cache cannot be read.
    }
  }
  checkPublishing(root, snapshots);
}
