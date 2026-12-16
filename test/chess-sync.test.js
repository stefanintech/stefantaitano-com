import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {minify} from 'html-minifier-terser';
import {createRapidPublisher} from '../netlify/functions/rapid-publish.mjs';
import {createRapidEdge} from '../netlify/edge-functions/rapid-pages.js';
import {rapidMarker, renderRapid} from '../src/_lib/rapid-render.js';
import {canReplaceStats, collectRapid, guardPublished, publishedKey, selectChapter, watch} from '../scripts/chess-watch.mjs';

const createdAt = Date.parse('2025-01-01');
const now = Date.parse('2026-12-13');
const profile = {id: 'late2theboard', createdAt, perfs: {rapid: {rating: 1009, games: 3}}};
const baseline = 'ornquEGW';
const newer = 'newAAAAA';
const older = 'oldAAAAA';
const url = id => `https://lichess.org/study/SIFyPf3b/${id}`;
const game = (id, day, color, status, winner, rating, ratingDiff) => {
  const me = {user: {id: 'late2theboard', name: 'Late2TheBoard'}, rating, ratingDiff};
  const them = {user: {id: 'rival', name: 'Rival'}, rating: 1000};
  return {
    id, rated: true, perf: 'rapid', status, winner,
    createdAt: Date.parse(day), lastMoveAt: Date.parse(day) + 60000,
    players: color === 'white' ? {white: me, black: them} : {white: them, black: me}
  };
};
const win = game('winAAAAA', '2026-12-12', 'black', 'resign', 'black', 979, 30);
const draw = game('drawAAAA', '2026-08-27', 'white', 'draw', undefined, 979, 0);
const loss = game('lossAAAA', '2026-08-26', 'white', 'mate', 'black', 995, -16);
const games = [draw, win, loss];
const ndjson = list => list.map(item => JSON.stringify(item)).join('\n');
const snapshot = () => collectRapid(profile, ndjson(games), now).snapshot;
const annotation = 'I wanted to keep my rook active.';
const pgn = (id, g, comment = annotation, author = 'Late2TheBoard') => {
  const result = {white: '1-0', black: '0-1'}[g.winner] ?? '1/2-1/2';
  return `[Event "rated rapid game"]
[White "${g.players.white.user.name}"]
[Black "${g.players.black.user.name}"]
[Date "${new Date(g.createdAt).toISOString().slice(0, 10).replaceAll('-', '.')}"]
[Result "${result}"]
[ChapterURL "${url(id)}"]
[GameId "${g.id}"]
[Annotator "https://lichess.org/@/${author}"]

1. e4 { ${comment} } ${result}
`;
};

test('counts unique completed rated Rapid, with black wins and the UTC experiment boundary', () => {
  const casual = {...win, id: 'casualAA', rated: false};
  const blitz = {...win, id: 'blitzAAA', perf: 'blitz'};
  const aborted = {...win, id: 'abortedA', status: 'aborted', winner: undefined};
  const s = collectRapid(profile, ndjson([...games, win, casual, blitz, aborted]), now).snapshot;
  assert.deepEqual(s.record, {win: 1, draw: 1, loss: 1});
  assert.deepEqual(s.sinceRecord, {win: 1, draw: 1, loss: 0});
  assert.equal(s.lastFiveRatedRapid[0].id, win.id);
  assert.equal(s.lastFiveRatedRapid[0].ratingDiff, 30);
  assert.throws(() => collectRapid(profile, ndjson([draw, win]), now), /incomplete/i);
  assert.throws(() => collectRapid(profile, ndjson(games) + '\n{', now), /malformed/i);
  assert.throws(() => collectRapid({...profile, perfs: {rapid: {games: 3, rating: 999}}}, ndjson(games), now), /rating/i);
  const foreign = {...win, players: {white: win.players.white, black: win.players.white}};
  assert.throws(() => collectRapid(profile, ndjson([foreign, draw, loss]), now), /players/i);
  assert.throws(() => collectRapid(profile, ndjson([...games, {...win, winner: 'white'}]), now), /duplicate/i);
});

test('selects by game time and requires exact chapter URL, author, match and human annotation', () => {
  const {ratedGames} = collectRapid(profile, ndjson(games), now);
  const base = pgn(baseline, draw);
  const good = pgn(newer, win, '[%eval 0.2] Inaccuracy. Best move was e5. ' + annotation);
  assert.equal(selectChapter(good + '\n' + pgn(older, loss) + '\n' + base, ratedGames, baseline).chapterId, newer);
  for (const invalid of [
    pgn(older, loss),
    pgn(newer, win, '[%clk 0:10:00] [%eval 0.2]'),
    pgn(newer, win, 'Inaccuracy. Best move was e5.'),
    pgn(newer, win, annotation, 'Rival'),
    good.replace(url(newer), url(newer) + '?other=1'),
    good.replace('[Result "0-1"]', '[Result "1-0"]'),
    good.replace('[White "Rival"]', '[White "Someone"]'),
    good.replace('[GameId "winAAAAA"]', '[GameId "unknownA"]')
  ]) {
    assert.equal(selectChapter(base + '\n' + invalid, ratedGames, baseline).chapterId, baseline);
  }
  assert.throws(() => selectChapter(good, ratedGames, baseline), /selected chapter/i);
});

test('a production build rejects a snapshot older than the published stats', async () => {
  const s = snapshot();
  const published = key => async () => new Response(`<section data-chess-stats="${key}"></section>`);
  await guardPublished(s, published(publishedKey(s)));
  await guardPublished(s, published('1009/3/0/1/1/1/winAAAAA/win/30'));
  await assert.rejects(guardPublished(s, published('1025/4/0/2/1/1/nextAAAA/win/16/2/1/0')), /game count/);
  await assert.rejects(guardPublished(s, published('1009/3/0/2/0/1/winAAAAA/win/30/1/0/0')), /lifetime W\/D\/L/);
  await assert.rejects(guardPublished(s, async () => { throw new Error('offline'); }), /request failed/);
});

test('Rapid records can only grow by adding games to each result bucket', () => {
  const previous = publishedKey(snapshot());
  const next = snapshot();
  next.perfs.rapid.games++;
  next.record.win++;
  next.sinceRecord.win++;
  assert.ok(canReplaceStats(next, previous));
  assert.equal(canReplaceStats({...next, record: {win: 3, draw: 0, loss: 1}}, previous), false);
  assert.equal(canReplaceStats({...next, sinceRecord: {win: 2, draw: 0, loss: 0}}, previous), false);
  assert.equal(canReplaceStats({...next, sinceRecord: {win: 2, draw: 1, loss: 1}}, previous), false);
});

test('watch initializes, dedupes stale data and errors, and verifies catch-up', async t => {
  const stateDir = await mkdtemp(join(import.meta.dirname, '../.chess-watch-'));
  t.after(() => rm(stateDir, {recursive: true, force: true}));
  const chapter = pgn(newer, win);
  const full = chapter + '\n' + pgn(baseline, draw);
  const output = [];
  let site = '<div class="wrapper flow chess"><section class="chess-study"></section></div>';
  let failure;
  let individual = chapter.replace('1. e4 { ', '1.e4\r\n{').replace(' }', '}');
  let requests = [];
  const fetcher = async (input, options) => {
    const {pathname, searchParams} = new URL(input);
    assert.ok(options.signal instanceof AbortSignal);
    requests.push(pathname);
    if (pathname === '/api/user/Late2TheBoard') {
      return failure ? new Response('', {status: failure}) : Response.json(profile);
    }
    if (pathname.startsWith('/api/games/')) {
      assert.equal(searchParams.get('max'), '300');
      assert.equal(searchParams.get('since'), String(createdAt));
      assert.equal(searchParams.get('moves'), 'false');
      assert.equal(searchParams.get('perfType'), 'rapid');
      return new Response(ndjson(games));
    }
    const body = {
      '/api/study/SIFyPf3b.pgn': full,
      [`/api/study/SIFyPf3b/${newer}.pgn`]: individual,
      '/chess/': site
    }[pathname];
    assert.ok(body);
    return new Response(body);
  };
  const run = at => watch(stateDir, {fetcher, now: at ?? now, notify: message => output.push(message)});
  await run();
  assert.deepEqual(requests, [
    '/api/user/Late2TheBoard', '/api/games/user/Late2TheBoard', '/api/study/SIFyPf3b.pgn',
    '/chess/', `/api/study/SIFyPf3b/${newer}.pgn`
  ]);
  assert.equal(output.length, 1);
  const candidatePath = join(stateDir, 'candidate.json');
  const candidate = await readFile(candidatePath, 'utf8');
  assert.equal(JSON.parse(candidate).study.detectedOn, '2026-12-13');
  assert.equal(JSON.parse(candidate).study.annotatedOn, undefined);
  await run(now + 86400000);
  assert.equal(await readFile(candidatePath, 'utf8'), candidate);
  assert.equal(output.length, 1);
  assert.ok(!candidate.includes(annotation));
  individual = chapter.replace('e4', 'd4');
  await run();
  await run();
  assert.equal(output.length, 2);
  assert.match(output.at(-1), /chapter.*moves or annotations/i);
  assert.equal(await readFile(candidatePath, 'utf8'), candidate);
  individual = chapter;
  await run();
  individual = chapter.replace(annotation, 'I wanted to keep my queen active.');
  await run();
  assert.match(output.at(-1), /chapter.*moves or annotations/i);
  assert.equal(await readFile(candidatePath, 'utf8'), candidate);
  individual = chapter;
  await run();
  failure = 429;
  await run();
  await run();
  assert.equal(output.length, 4);
  assert.match(output.at(-1), /429/);
  assert.equal(await readFile(candidatePath, 'utf8'), candidate);
  failure = undefined;
  site = `<section data-chess-stats="${publishedKey(snapshot())}"><iframe src="https://lichess.org/study/embed/SIFyPf3b/${newer}?bg=auto"></iframe></section>`;
  await run();
  await run();
  assert.equal(output.length, 4);
  const stale = snapshot();
  stale.sinceRecord.win--;
  await assert.rejects(guardPublished(snapshot(), async () => new Response(site.replace(publishedKey(snapshot()), publishedKey(stale)))), /experiment W\/D\/L/);
  site = site.replace(publishedKey(snapshot()), publishedKey(stale));
  await run(now + 86400000);
  await run(now + 86400000);
  assert.equal(output.length, 5);
  assert.equal(await readFile(candidatePath, 'utf8'), candidate);
  assert.match(output.at(-1), /Chess sync paused: .*experiment W\/D\/L cannot extend the published record/i);
  site = '<div class="wrapper flow chess"></div>';
  await run();
  assert.equal(output.length, 6);
});

const experiment = {start: '2026-08-27', startRating: 963, target: 1200};
const oldProfile = {...profile, perfs: {rapid: {rating: 979, games: 2}}};
const oldGames = [draw, loss];
const oldSnapshot = collectRapid(oldProfile, ndjson(oldGames), now - 3600000).snapshot;
const productionContext = {deploy: {context: 'production', published: true}};
const slotsFor = path => path.startsWith('/chess') ? ['scoreboard', 'compare', 'current'] : ['now'];

function memoryStore() {
  return {
    entry: null,
    writes: 0,
    attempts: [],
    async getWithMetadata(key, {type}) {
      assert.equal(key, 'snapshot');
      assert.ok(type === 'text' || type === 'json');
      if (!this.entry) return null;
      const text = this.entry.raw ?? JSON.stringify(this.entry.data);
      return {data: type === 'text' ? text : JSON.parse(text), etag: this.entry.etag};
    },
    async setJSON(key, data, condition) {
      assert.equal(key, 'snapshot');
      this.attempts.push(condition);
      if (this.entry ? condition.onlyIfMatch !== this.entry.etag : condition.onlyIfNew !== true) {
        return {modified: false};
      }
      this.entry = {data, etag: String(++this.writes)};
      return {modified: true};
    }
  };
}

function api({user = profile, list = games} = {}) {
  return async url => {
    const path = new URL(url).pathname;
    if (path === '/api/user/Late2TheBoard') return new Response(JSON.stringify(user));
    assert.equal(path, '/api/games/user/Late2TheBoard');
    return new Response(ndjson(list));
  };
}

function publish(store, fetcher = api()) {
  return createRapidPublisher({getStore: () => store, fallback: oldSnapshot, now: () => now, fetcher})(
    undefined, productionContext
  );
}

async function staticPage(path, baseline = oldSnapshot, missingSlot) {
  const slots = slotsFor(path).filter(slot => slot !== missingSlot);
  const between = '<section class="chess-study"><h2>Annotated game</h2><iframe src="https://lichess.org/study/embed/SIFyPf3b/ornquEGW?bg=auto"></iframe></section>';
  return minify(`<!doctype html><html><body><main class="wrapper flow chess">
    ${rapidMarker(baseline, experiment)}${slots.map(slot => renderRapid(slot, baseline, experiment) + (slot === 'scoreboard' ? between : '')).join('')}
    <p id="unrelated">Dated notes and existing links.</p>
  </main></body></html>`, {removeComments: true, collapseWhitespace: true, decodeEntities: true});
}

function serve(edge, path, html) {
  return edge(new Request('https://example.com' + path), {next: async () => new Response(html, {
    headers: {
      'content-type': 'text/html', 'content-security-policy': 'upgrade-insecure-requests;',
      'content-length': String(html.length), 'content-encoding': 'gzip', etag: 'static'
    }
  })});
}

const staleHeaders = ['etag', 'last-modified', 'content-length', 'content-encoding', 'content-md5',
  'digest', 'content-digest', 'repr-digest', 'accept-ranges', 'content-range'];

function deferredStore() {
  const store = {reads: 0};
  const pending = new Promise((resolve, reject) => {
    store.resolve = resolve;
    store.reject = reject;
  });
  store.getWithMetadata = () => { store.reads++; return pending; };
  return store;
}

for (const outcome of ['refresh', 'failure', 'cancel']) {
  test('Chess streams only the opening before lookup settles: ' + outcome, async t => {
    const path = outcome === 'failure' ? '/chess' : '/chess/';
    const base = rapidMarker(oldSnapshot, experiment);
    const page = (await staticPage(path)).replace(base, '<h1>Chess</h1><p>Stefan’s opening</p>' + base);
    const store = deferredStore();
    t.after(() => store.resolve(null));
    const response = await serve(createRapidEdge(() => store), path, page);
    const reader = response.body.getReader();
    const first = await reader.read();
    assert.equal(store.reads, 1);
    assert.equal(new TextDecoder().decode(first.value), page.slice(0, page.indexOf(base)));
    for (const name of ['cache-control', 'netlify-cdn-cache-control', 'cdn-cache-control']) {
      assert.equal(response.headers.get(name), 'no-store');
    }
    const rest = reader.read();
    assert.equal(await Promise.race([rest, new Promise(resolve => setImmediate(resolve, 'pending'))]), 'pending');
    if (outcome === 'cancel') {
      await reader.cancel();
      store.reject(new Error('late failure'));
      assert.ok((await rest).done);
      return;
    }
    let expected = page;
    if (outcome === 'refresh') {
      const fresh = snapshot();
      store.resolve({data: fresh});
      for (const slot of slotsFor(path)) {
        const pattern = new RegExp('<!--!rapid:' + slot + '-->[\\s\\S]*?<!--!rapid:/' + slot + '-->');
        expected = expected.replace(pattern, () => renderRapid(slot, fresh, experiment));
      }
    } else {
      store.reject(new Error('offline'));
    }
    assert.deepEqual(Buffer.concat([first.value, (await rest).value]), Buffer.from(expected));
    assert.ok((await reader.read()).done);
    assert.equal(store.reads, 1);
  });
}

test('Chess leaves ambiguous or out-of-order markers intact', async () => {
  const page = await staticPage('/chess/');
  const base = rapidMarker(oldSnapshot, experiment);
  const start = '<!--!rapid:compare-->';
  const end = '<!--!rapid:/compare-->';
  const current = '<!--!rapid:current-->';
  const edge = createRapidEdge(() => ({getWithMetadata: async () => ({data: snapshot()})}));
  for (const malformed of [
    page.replace(base, ''), page + base, page + '<!--!rapid-base:bad-->',
    page.replace(base, '').replace(start, base + start),
    page + start, page + end, page.replace(end, ''),
    page.replace(end, '').replace(current, current + end),
    page.replace(/<!--!rapid:compare-->[\s\S]*?<!--!rapid:\/compare-->/, '') + start + end
  ]) {
    assert.equal(await (await serve(edge, '/chess/', malformed)).text(), malformed);
  }
});

test('Now streams just the lead while the verified record is pending', async () => {
  const base = rapidMarker(oldSnapshot, experiment);
  const page = (await staticPage('/now/')).replace(base, '<p>Today’s lead</p>' + base);
  const fresh = snapshot();
  const expected = page.replace(/<!--!rapid:now-->[\s\S]*?<!--!rapid:\/now-->/, renderRapid('now', fresh, experiment));
  for (const path of ['/now', '/now/']) {
    const store = deferredStore();
    const edge = createRapidEdge(() => store);
    const origin = new Response(page, {headers: {'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'self'"}});
    for (const name of staleHeaders) origin.headers.set(name, 'static');
    const response = await edge(new Request('https://example.com' + path), {next: async () => origin});
    for (const name of staleHeaders) assert.equal(response.headers.get(name), null, name);
    for (const name of ['cache-control', 'netlify-cdn-cache-control', 'cdn-cache-control']) {
      assert.equal(response.headers.get(name), 'no-store');
    }
    assert.equal(response.headers.get('content-security-policy'), "default-src 'self'");
    const reader = response.body.getReader();
    const first = await reader.read();
    assert.equal(store.reads, 1);
    assert.equal(new TextDecoder().decode(first.value), page.slice(0, page.indexOf(base)));
    const rest = reader.read();
    assert.equal(await Promise.race([rest, new Promise(resolve => setImmediate(resolve, 'pending'))]), 'pending');
    store.resolve({data: fresh});
    assert.deepEqual(Buffer.concat([first.value, (await rest).value]), Buffer.from(expected));
    assert.ok((await reader.read()).done);
    assert.equal(store.reads, 1);
  }
});

test('Now preserves deployed HTML on lookup, read or marker failure', async () => {
  const page = await staticPage('/now/');
  const base = rapidMarker(oldSnapshot, experiment);
  const start = '<!--!rapid:now-->';
  const end = '<!--!rapid:/now-->';
  const edge = createRapidEdge(() => ({getWithMetadata: async () => ({data: snapshot()})}));
  for (const malformed of [
    page.replace(base, ''), page.replace(base, '<!--!rapid-base:bad-->'),
    page + base, page + start, page + end, page.replace(end, ''),
    page.replace(base, '') + base, page.replace(end, '').replace(start, end + start)
  ]) {
    assert.equal(await (await serve(edge, '/now/', malformed)).text(), malformed);
  }
  const offline = createRapidEdge(() => ({getWithMetadata: async () => { throw new Error('offline'); }}));
  assert.equal(await (await serve(offline, '/now/', page)).text(), page);
  const origin = new Response(page, {headers: {'content-type': 'text/html'}});
  origin.clone = () => ({text: async () => { throw new Error('read failed'); }});
  const response = await edge(new Request('https://example.com/now'), {next: async () => origin});
  assert.equal(await response.text(), page);
});

test('Now bypasses other methods, statuses and content types and tolerates cancellation', async () => {
  const store = deferredStore();
  const edge = createRapidEdge(() => store);
  const url = 'https://example.com/now';
  assert.equal(await edge(new Request(url, {method: 'HEAD'}), {}), undefined);
  for (const origin of [
    new Response('plain'), new Response('other', {headers: {'content-type': 'text/htmlx'}}),
    new Response('missing', {status: 404, headers: {'content-type': 'text/html'}})
  ]) {
    assert.equal(await edge(new Request(url), {next: async () => origin}), origin);
  }
  assert.equal(store.reads, 0);
  const reader = (await serve(edge, '/now', await staticPage('/now'))).body.getReader();
  await reader.read();
  const rest = reader.read();
  await reader.cancel();
  store.reject(new Error('late failure'));
  assert.ok((await rest).done);
  assert.equal(store.reads, 1);
});

test('scheduled Rapid publication opens the store only for published production deploys', async () => {
  const store = memoryStore();
  let opens = 0;
  const run = createRapidPublisher({
    getStore: () => { opens++; return store; },
    fallback: oldSnapshot,
    now: () => now,
    fetcher: api()
  });
  for (const context of [
    undefined,
    {},
    {deploy: {context: 'production'}},
    {deploy: {context: 'production', published: false}},
    {deploy: {context: 'production', published: 'true'}},
    {deploy: {published: true}},
    {deploy: {context: 'deploy-preview', published: true}},
    {deploy: {context: 'branch-deploy', published: true}}
  ]) {
    await run(undefined, context);
  }
  assert.equal(opens, 0);
  assert.deepEqual(store.attempts, []);
  await run(undefined, productionContext);
  assert.equal(opens, 1);
  assert.equal(store.writes, 1);
});

test('scheduled Rapid publication updates both server-rendered pages as a unit', async () => {
  const store = memoryStore();
  const edge = createRapidEdge(() => store);
  const chess = await staticPage('/chess/');
  const nowPage = await staticPage('/now/');
  assert.equal(await (await serve(edge, '/chess/', chess)).text(), chess);

  await publish(store);
  assert.equal(store.writes, 1);
  assert.deepEqual(store.attempts, [{onlyIfNew: true}]);
  assert.equal(store.entry.data.perfs.puzzle, undefined);
  assert.equal(store.entry.data.lastFiveRatedRapid[0].players, undefined);
  await publish(store);
  assert.equal(store.attempts.length, 1);
  const response = await serve(edge, '/chess/', chess);
  for (const header of ['etag', 'content-length', 'content-encoding']) assert.equal(response.headers.get(header), null);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('content-security-policy'), 'upgrade-insecure-requests;');
  const html = await response.text();
  assert.ok(html.includes('data-chess-stats="' + publishedKey(snapshot()) + '"'));
  assert.match(html, /191 points to 1200/);
  assert.match(html, /Rating change: <strong>\+46/);
  assert.match(html, /Games since 27 Aug<\/dt><dd>2/);
  assert.match(html, /Last synced: <time datetime="2026-12-13/);
  assert.match(html, /Latest Rapid rating: 1009/);
  assert.match(html, /chess-chart__line" fill="none" points="[\d., ]+"/);
  assert.match(html, /"rating":1009,"games":3/);
  assert.match(html, /https:\/\/lichess.org\/winAAAAA/);
  assert.match(html, /https:\/\/lichess.org\/study\/embed\/SIFyPf3b\/ornquEGW\?bg=auto/);
  assert.match(html, /Dated notes and existing links/);
  assert.match(await (await serve(edge, '/now/', nowPage)).text(), /1W \/ 1D \/ 1L/);
  assert.match(await (await serve(edge, '/now', nowPage)).text(), /1W \/ 1D \/ 1L/);
  assert.equal(await serve(edge, '/', chess), undefined);
  assert.equal(store.attempts.length, 1);
  await guardPublished(oldSnapshot, async () => new Response(html));
  await assert.rejects(guardPublished({...oldSnapshot, perfs: {rapid: {rating: 995, games: 1}}},
    async () => new Response(html)), /game count/);
});

test('Rapid publisher preserves the last good record on regression, partial data, cache failure and races', async () => {
  const store = memoryStore();
  await Promise.all([publish(store), publish(store)]);
  assert.deepEqual(store.attempts, [{onlyIfNew: true}, {onlyIfNew: true}]);
  assert.equal(store.writes, 1);
  const good = store.entry;
  await publish(store, api({user: oldProfile, list: oldGames}));
  await publish(store, api({list: [draw, win]}));
  const subsequent = game('nextAAAA', '2026-12-12', 'white', 'resign', 'black', 1009, -20);
  subsequent.createdAt = win.createdAt - 1000;
  subsequent.lastMoveAt = win.lastMoveAt + 1000;
  const nextProfile = {...profile, perfs: {rapid: {rating: 989, games: 4}}};
  await publish(store, api({user: nextProfile, list: [...games, subsequent]}));
  await publish({...store, getWithMetadata: async () => { throw new Error('offline'); }});
  assert.equal(store.entry, good);
  assert.equal(store.attempts.length, 2);
  subsequent.createdAt = win.createdAt + 1000;
  await Promise.all([
    publish(store, api({user: nextProfile, list: [...games, subsequent]})),
    publish(store, api({user: nextProfile, list: [...games, subsequent]}))
  ]);
  assert.deepEqual(store.attempts.slice(2), [{onlyIfMatch: '1'}, {onlyIfMatch: '1'}]);
  assert.equal(store.writes, 2);
});

test('Rapid Edge preserves fresh static pages and escapes store values', async () => {
  const store = memoryStore();
  const edge = createRapidEdge(() => store);
  const chess = await staticPage('/chess/');
  const nowPage = await staticPage('/now/');
  const offline = createRapidEdge(() => { throw new Error('offline'); });
  assert.equal(await (await serve(offline, '/chess/', chess)).text(), chess);

  store.entry = {data: {...snapshot(), points: [null]}, etag: '1'};
  assert.equal(await (await serve(edge, '/chess/', chess)).text(), chess);
  assert.equal(await (await serve(edge, '/now/', nowPage)).text(), nowPage);
  store.entry.data = oldSnapshot;
  for (const path of ['/chess/', '/now/']) {
    const fresh = await staticPage(path, snapshot());
    assert.equal(await (await serve(edge, path, fresh)).text(), fresh);
  }

  const attack = snapshot();
  attack.lastFiveRatedRapid[0].opponent = '</td><script>alert(1)</script>';
  store.entry.data = attack;
  const html = await (await serve(edge, '/chess/', chess)).text();
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;\/td&gt;&lt;script&gt;alert\(1\)/);
  const incomplete = await staticPage('/chess/', oldSnapshot, 'compare');
  assert.equal(await (await serve(edge, '/chess/', incomplete)).text(), incomplete);

  attack.lastFiveRatedRapid[0].url = 'javascript:alert(1)';
  assert.equal(await (await serve(edge, '/chess/', chess)).text(), chess);
  assert.equal(store.attempts.length, 0);
});

test('Rapid publisher repairs malformed snapshots using the ETag, even when fresh stats match the baseline', async () => {
  const store = memoryStore();
  store.entry = {raw: '{', etag: 'invalid-json'};
  await publish(store, api({user: oldProfile, list: oldGames}));
  assert.deepEqual(store.attempts, [{onlyIfMatch: 'invalid-json'}]);
  assert.equal(publishedKey(store.entry.data), publishedKey(oldSnapshot));

  store.entry = {data: {...snapshot(), points: [null]}, etag: 'invalid-snapshot'};
  await publish(store);
  assert.deepEqual(store.attempts.at(-1), {onlyIfMatch: 'invalid-snapshot'});
  assert.equal(publishedKey(store.entry.data), publishedKey(snapshot()));
});

test('Rapid publisher leaves malformed data alone without a usable ETag or fresh baseline-compatible data', async () => {
  const store = memoryStore();
  for (const etag of [undefined, '', 1]) {
    store.entry = {raw: '{', etag};
    await publish(store);
  }
  store.entry = {raw: '{', etag: 'invalid-json'};
  await publish(store, api({list: [draw, win]}));
  const staleProfile = {...profile, perfs: {rapid: {rating: 979, games: 1}}};
  await publish(store, api({user: staleProfile, list: [loss]}));
  assert.deepEqual(store.attempts, []);
  assert.equal(store.entry.raw, '{');
});

test('real Lichess scheduled refresh and local Eleventy HTML readback', {
  skip: !process.env.RAPID_TEST_BASELINE
}, async () => {
  const baseline = JSON.parse(await readFile(process.env.RAPID_TEST_BASELINE, 'utf8'));
  const store = memoryStore();
  await createRapidPublisher({getStore: () => store, fallback: baseline})(undefined, productionContext);
  assert.ok(store.entry, 'Lichess must return a verified extension of the supplied older snapshot');
  const edge = createRapidEdge(() => store);
  const expected = store.entry.data;
  for (const path of ['/chess/', '/now/']) {
    const output = process.env.RAPID_TEST_OUTPUT ?? new URL('../dist', import.meta.url).pathname;
    const built = await readFile(join(output, path, 'index.html'), 'utf8');
    assert.match(built, /<!--!rapid-base:/);
    // Rebase only the local fixture to simulate an already deployed, older build.
    let stale = built.replace(/<!--!rapid-base:[^>]+-->/, () => rapidMarker(baseline, experiment));
    for (const slot of slotsFor(path)) {
      const pattern = new RegExp(`<!--!rapid:${slot}-->[\\s\\S]*?<!--!rapid:/${slot}-->`);
      assert.match(stale, pattern);
      stale = stale.replace(pattern, () => renderRapid(slot, baseline, experiment));
    }
    const refreshed = await (await serve(edge, path, stale)).text();
    assert.ok(refreshed.includes(renderRapid(path === '/now/' ? 'now' : 'current', expected, experiment)));
    assert.match(refreshed, /<!--!rapid-base:/);
  }
  assert.equal(store.writes, 1);
});
