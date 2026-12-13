import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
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
