import {randomUUID} from 'node:crypto';
import console from 'node:console';
import {mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';

const {AbortSignal, fetch, URL, URLSearchParams} = globalThis;
export const CACHE_MS = 30 * 60 * 1000;
const USER = 'Late2TheBoard';
const USER_ID = USER.toLowerCase();
const ORIGIN = 'https://lichess.org';
const STUDY = 'SIFyPf3b';
const BASELINE = 'ornquEGW';
const SITE = 'https://stefantaitano.com/chess/';
const EXPERIMENT_START = Date.parse('2026-08-27');
const MAX_GAMES = 300;
const MIN_TIMESTAMP = 1356998400070;
const ID = /^[a-zA-Z0-9]{8}$/;
const CHAPTER_URL = /^https:\/\/lichess\.org\/study\/SIFyPf3b\/([a-zA-Z0-9]{8})$/;
const UNFINISHED = new Set(['created', 'started', 'aborted', 'noStart']);
const FINISHED = new Set(['mate', 'resign', 'stalemate', 'timeout', 'draw', 'outoftime', 'cheat', 'variantEnd']);
const DRAW = new Set(['stalemate', 'timeout', 'draw', 'outoftime']);
const PGN_RESULTS = {white: '1-0', black: '0-1'};
const RESULT_LABELS = {win: 'Win', draw: 'Draw', loss: 'Loss'};
const day = ms => new Date(ms).toISOString().slice(0, 10);

class SyncError extends Error {}

function requireData(condition, message) {
  if (!condition) throw new SyncError(message);
}

export async function getText(url, accept, fetcher = fetch) {
  const source = new URL(url).pathname;
  try {
    const response = await fetcher(url, {
      headers: {Accept: accept},
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    });
    requireData(response.ok, `${source} returned HTTP ${response.status}`);
    return await response.text();
  } catch (error) {
    if (error instanceof SyncError) throw error;
    throw new SyncError(`${source} request failed`);
  }
}

function parseJSON(text, message) {
  try {
    return JSON.parse(text);
  } catch {
    throw new SyncError(message);
  }
}

function checkProfile(user) {
  const rapid = user?.perfs?.rapid;
  requireData(
    user?.id === USER_ID && Number.isSafeInteger(user.createdAt) && user.createdAt > 0 &&
    Number.isSafeInteger(rapid?.rating) && rapid.rating > 0 &&
    Number.isSafeInteger(rapid.games) && rapid.games >= 0,
    'malformed Rapid profile'
  );
  return rapid;
}

function record(games) {
  const counts = {win: 0, draw: 0, loss: 0};
  for (const game of games) counts[game.result]++;
  return counts;
}

function describeGame(game) {
  const {id, createdAt, result, color, players} = game;
  const opponent = players[color === 'white' ? 'black' : 'white'];
  return {
    id, createdAt, result, color,
    url: `${ORIGIN}/${id}`,
    resultLabel: RESULT_LABELS[result],
    opponent: opponent.user.name,
    opponentRating: opponent.rating ?? null,
    opponentProvisional: opponent.provisional === true,
    ratingDiff: players[color].ratingDiff ?? null
  };
}

export function collectRapid(user, ndjson, now, experimentStart = EXPERIMENT_START) {
  const rapid = checkProfile(user);
  const lines = ndjson.split('\n').filter(line => line.trim());
  requireData(lines.length < MAX_GAMES, 'incomplete Rapid export (game limit reached)');
  const unique = new Map();
  for (const line of lines) {
    const game = parseJSON(line, 'malformed Rapid export');
    requireData(
      typeof game?.id === 'string' && ID.test(game.id) && typeof game.rated === 'boolean' &&
      typeof game.perf === 'string' && typeof game.status === 'string',
      'malformed game in Rapid export'
    );
    requireData(!unique.has(game.id) || isDeepStrictEqual(unique.get(game.id), game), 'conflicting duplicate Rapid game');
    unique.set(game.id, game);
  }

  const ratedGames = [];
  for (const game of unique.values()) {
    if (!game.rated || game.perf !== 'rapid' || UNFINISHED.has(game.status)) continue;
    const {white, black} = game.players ?? {};
    const validPlayer = player => typeof player?.user?.id === 'string' && typeof player.user.name === 'string' &&
      player.user.name.toLowerCase() === player.user.id.toLowerCase() &&
      (player.rating == null || Number.isSafeInteger(player.rating)) &&
      (player.ratingDiff == null || Number.isSafeInteger(player.ratingDiff));
    requireData(validPlayer(white) && validPlayer(black), 'invalid Rapid game players');
    const meWhite = white.user.id.toLowerCase() === USER_ID;
    const meBlack = black.user.id.toLowerCase() === USER_ID;
    requireData(meWhite !== meBlack, 'invalid Rapid game players');
    requireData(
      FINISHED.has(game.status) &&
      (game.winner === 'white' || game.winner === 'black' || (game.winner == null && DRAW.has(game.status))) &&
      Number.isSafeInteger(game.createdAt) && Number.isSafeInteger(game.lastMoveAt) &&
      game.createdAt >= user.createdAt && game.lastMoveAt >= game.createdAt && game.lastMoveAt <= now,
      'invalid Rapid game result or time'
    );
    const color = meWhite ? 'white' : 'black';
    const result = game.winner == null ? 'draw' : game.winner === color ? 'win' : 'loss';
    ratedGames.push({...game, color, result});
  }
  ratedGames.sort((a, b) => b.lastMoveAt - a.lastMoveAt || b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  requireData(ratedGames.length === rapid.games, 'incomplete Rapid export (profile count differs)');
  const latest = ratedGames[0];
  const points = ratedGames.slice().reverse().flatMap(game => {
    const {rating, ratingDiff} = game.players[game.color];
    return Number.isSafeInteger(rating) && Number.isSafeInteger(ratingDiff)
      ? [{date: day(game.lastMoveAt), rating: rating + ratingDiff}]
      : [];
  });
  const lastRating = latest?.players[latest.color];
  if (Number.isSafeInteger(lastRating?.rating) && Number.isSafeInteger(lastRating?.ratingDiff)) {
    requireData(lastRating.rating + lastRating.ratingDiff === rapid.rating, 'Rapid export and profile rating differ');
  }
  const puzzle = user.perfs.puzzle;
  const perfs = {rapid: {rating: rapid.rating, games: rapid.games, prov: rapid.prov === true}};
  if (Number.isSafeInteger(puzzle?.rating) && Number.isSafeInteger(puzzle?.games)) {
    Object.assign(perfs, {puzzle: {rating: puzzle.rating, games: puzzle.games}});
  }
  const snapshot = {
    perfs, record: record(ratedGames),
    sinceRecord: record(ratedGames.filter(game => game.createdAt >= experimentStart)),
    lastFiveRatedRapid: ratedGames.slice(0, 5).map(describeGame),
    points, syncedAt: new Date(now).toISOString()
  };
  return {snapshot, ratedGames};
}

export async function fetchRapid(now = Date.now(), fetcher = fetch, experimentStart = EXPERIMENT_START) {
  const profile = parseJSON(await getText(`${ORIGIN}/api/user/${USER}`, 'application/json', fetcher), 'malformed Rapid profile');
  checkProfile(profile);
  const since = Math.max(profile.createdAt, MIN_TIMESTAMP);
  const until = Math.max(since, Math.floor(now / CACHE_MS) * CACHE_MS + CACHE_MS - 1);
  const query = new URLSearchParams({since: String(since), until: String(until), perfType: 'rapid', max: String(MAX_GAMES), moves: 'false'});
  const games = await getText(`${ORIGIN}/api/games/user/${USER}?${query}`, 'application/x-ndjson', fetcher);
  return collectRapid(profile, games, now, experimentStart);
}

function hasAnnotation(moves) {
  const comments = moves.matchAll(/\{([^{}]*)\}|;([^\r\n]*)/g);
  for (const [, brace, line] of comments) {
    const prose = (brace ?? line)
      .replace(/\[%[^\]]*\]/g, '')
      .replace(/\b(?:Inaccuracy|Mistake|Blunder)[.!]?\s*(?:(?:Best move was\s+\S+|\S+\s+was best)\.)?/gi, '')
      .trim();
    if ((prose.match(/[\p{L}]{2,}/gu) ?? []).length >= 3) return true;
  }
  return false;
}

function normalizeMovetext(moves) {
  // Keep line comments bounded by their original newline before normalizing whitespace.
  return [...moves.matchAll(/\{[^}]*\}|;[^\r\n]*|\d+\.+|\$\d+|[^\s{};()$]+|[{}()$]/g)]
    .map(([token]) => token.replace(/\s+/g, ' ').replace(/^\{ | \}$/g, match => match.trim()));
}

function readChapters(pgn, ratedGames, single = false) {
  const games = new Map(ratedGames.map(game => [game.id, game]));
  const chapters = new Map();
  const movetext = new Map();
  const sections = pgn.trim().split(/\r?\n\s*\r?\n(?=\[Event\s)/);
  requireData(!single || sections.length === 1, 'individual chapter export contains multiple chapters');
  for (const section of sections) {
    const [header, ...body] = section.split(/\r?\n\s*\r?\n/);
    const tags = new Map();
    for (const line of header.split(/\r?\n/)) {
      const tag = line.match(/^\[([A-Za-z0-9_]+) "((?:[^"\\]|\\.)*)"\]$/);
      requireData(tag && !tags.has(tag[1]), 'malformed study PGN');
      tags.set(tag[1], tag[2]);
    }
    requireData(tags.has('Event') && tags.has('Result') && body.join('\n').trim(), 'malformed study PGN');
    const chapterId = tags.get('ChapterURL')?.match(CHAPTER_URL)?.[1];
    if (!chapterId) continue;
    requireData(!chapters.has(chapterId), 'duplicate study chapter');
    const gameId = tags.get('GameId');
    const game = games.get(gameId);
    const white = tags.get('White');
    const black = tags.get('Black');
    const result = tags.get('Result');
    const moves = body.join('\n\n').trim();
    const playedOn = (tags.get('UTCDate') ?? tags.get('Date'))?.replaceAll('.', '-');
    if (
      game && white?.toLowerCase() === game.players.white.user.id.toLowerCase() &&
      black?.toLowerCase() === game.players.black.user.id.toLowerCase() &&
      result === (PGN_RESULTS[game.winner] ?? '1/2-1/2') && playedOn === day(game.createdAt) &&
      tags.get('Annotator') === `${ORIGIN}/@/${USER}` && /\b1\./.test(moves) &&
      moves.split(/\s+/).at(-1) === result && hasAnnotation(moves)
    ) {
      const elo = color => {
        const value = tags.get(`${color}Elo`) ?? '';
        return /^\d{1,4}$/.test(value) ? value : '';
      };
      chapters.set(chapterId, {
        studyId: STUDY, chapterId, gameId, playedOn, white, black, result,
        whiteElo: elo('White'), blackElo: elo('Black'), blurb: ''
      });
      movetext.set(chapterId, normalizeMovetext(moves));
    } else {
      chapters.set(chapterId, null);
    }
  }
  return {chapters, movetext};
}

export function selectChapter(pgn, ratedGames, selected = BASELINE) {
  return newestChapter(readChapters(pgn, ratedGames).chapters, ratedGames, selected);
}

function newestChapter(chapters, ratedGames, selected) {
  const baseline = chapters.get(selected);
  requireData(baseline, 'selected chapter is missing or invalid');
  const times = new Map(ratedGames.map(game => [game.id, game.createdAt]));
  let latest = baseline;
  for (const chapter of chapters.values()) {
    if (chapter && times.get(chapter.gameId) > times.get(latest.gameId)) latest = chapter;
  }
  const equallyRecent = [...chapters.values()].filter(chapter =>
    chapter && times.get(chapter.gameId) === times.get(latest.gameId)
  );
  requireData(latest === baseline || equallyRecent.length === 1, 'newest annotated chapter is ambiguous');
  return latest;
}

export function publishedKey(snapshot) {
  const {rating, games, prov} = snapshot.perfs.rapid;
  const {win, draw, loss} = snapshot.record;
  const latest = snapshot.lastFiveRatedRapid[0];
  const since = snapshot.sinceRecord;
  return [
    rating, games, prov ? 1 : 0, win, draw, loss, latest?.id, latest?.result, latest?.ratingDiff,
    since.win, since.draw, since.loss
  ].join('/');
}

export function canReplaceStats(snapshot, previousKey) {
  return !statsReplacementError(snapshot, previousKey);
}

function statsReplacementError(snapshot, previousKey) {
  const previous = previousKey.split('/');
  const current = publishedKey(snapshot).split('/');
  const gameDelta = Number(current[1]) - Number(previous[1]);
  if (gameDelta < 0) return 'Rapid snapshot game count is below the published page';

  const deltas = current.slice(3, 6).map((value, i) => Number(value) - Number(previous[i + 3]));
  if (deltas.some(delta => !Number.isSafeInteger(delta) || delta < 0) ||
      deltas.reduce((total, delta) => total + delta, 0) !== gameDelta) {
    return 'Rapid snapshot lifetime W/D/L cannot extend the published record';
  }
  if (previous.length > 9 && deltas.some((delta, i) => {
    const sinceDelta = Number(current[i + 9]) - Number(previous[i + 9]);
    return !Number.isSafeInteger(sinceDelta) || sinceDelta < 0 || sinceDelta > delta;
  })) {
    return 'Rapid snapshot experiment W/D/L cannot extend the published record';
  }
  // Provisional status can change between games as rating deviation changes.
  if (gameDelta === 0 && [0, 6, 7, 8].some(i => current[i] !== previous[i])) {
    return 'Rapid snapshot rating or latest game differs from the published page at the same game count';
  }
  return null;
}

function readSite(html) {
  const stats = [...html.matchAll(/\bdata-chess-stats="([^"]*)"/g)];
  const chapters = [...html.matchAll(/<iframe\b[^>]*\bsrc="https:\/\/lichess\.org\/study\/embed\/SIFyPf3b\/([a-zA-Z0-9]{8})(?:\?[^"]*)?"/g)];
  requireData(
    stats.length <= 1 && chapters.length <= 1 &&
    (stats.length || /class="[^"]*\bwrapper flow chess\b[^"]*"/.test(html)),
    'published Chess page is malformed'
  );
  if (stats.length) {
    // Accept the previous marker format during the rollout.
    requireData(
      /^\d+\/\d+\/[01]\/\d+\/\d+\/\d+\/(?:[A-Za-z0-9]{8}\/(?:win|draw|loss)\/(?:-?\d+)?|\/\/)(?:\/\d+\/\d+\/\d+)?$/.test(stats[0][1]),
      'published Rapid stats are malformed'
    );
  }
  return {stats: stats[0]?.[1], chapter: chapters[0]?.[1]};
}

export async function guardPublished(snapshot, fetcher = fetch) {
  const site = readSite(await getText(SITE, 'text/html', fetcher));
  const error = site.stats && statsReplacementError(snapshot, site.stats);
  requireData(!error, error);
}

export async function atomicJSON(path, value) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', {flag: 'wx', mode: 0o600});
    await rename(temporary, path);
  } finally {
    await rm(temporary, {force: true});
  }
}

async function readState(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
}

export async function watch(stateDir, {fetcher = fetch, now = Date.now(), notify = console.log} = {}) {
  await mkdir(stateDir, {recursive: true, mode: 0o700});
  const statePath = join(stateDir, 'state.json');
  const candidatePath = join(stateDir, 'candidate.json');
  const state = await readState(statePath);
  let mismatch;
  try {
    const {snapshot, ratedGames} = await fetchRapid(now, fetcher);
    const studyUrl = `${ORIGIN}/api/study/${STUDY}`;
    const full = await getText(`${studyUrl}.pgn`, 'application/x-chess-pgn', fetcher);
    const site = readSite(await getText(SITE, 'text/html', fetcher));
    // Start at the approved chapter. Preserve an equally recent or newer published choice.
    const {chapters, movetext: fullMovetext} = readChapters(full, ratedGames);
    const baseline = chapters.get(BASELINE);
    const published = site.chapter && chapters.get(site.chapter);
    requireData(baseline && (!site.chapter || published), 'selected chapter is missing or invalid');
    const times = new Map(ratedGames.map(game => [game.id, game.createdAt]));
    const selected = published && times.get(published.gameId) >= times.get(baseline.gameId) ? published : baseline;
    const study = newestChapter(chapters, ratedGames, selected.chapterId);
    const individual = await getText(`${studyUrl}/${study.chapterId}.pgn`, 'application/x-chess-pgn', fetcher);
    const {chapters: individualChapters, movetext: individualMovetext} = readChapters(individual, ratedGames, true);
    requireData(
      individualChapters.size === 1 && isDeepStrictEqual(study, individualChapters.get(study.chapterId)),
      'individual chapter verification failed'
    );
    requireData(
      isDeepStrictEqual(fullMovetext.get(study.chapterId), individualMovetext.get(study.chapterId)),
      'individual chapter moves or annotations differ from the full study export'
    );

    const stats = publishedKey(snapshot);
    mismatch = stats !== site.stats || study.chapterId !== site.chapter;
    if (mismatch) {
      const currentFields = stats.split('/');
      const publishedFields = site.stats?.split('/');
      const sinceOnly = publishedFields?.length === currentFields.length &&
        currentFields.slice(0, 9).every((value, i) => value === publishedFields[i]) &&
        study.chapterId === site.chapter;
      const key = sinceOnly ? `${stats}/${study.chapterId}:${site.stats}` : `${stats}/${study.chapterId}`;
      if (state.mismatch !== key) {
        const previous = (await readState(candidatePath)).study;
        const detectedOn = previous?.chapterId === study.chapterId && previous.gameId === study.gameId
          ? previous.detectedOn
          : day(now);
        await atomicJSON(candidatePath, {snapshot, study: {...study, detectedOn}});
        await atomicJSON(statePath, {mismatch: key});
        const {rating, games} = snapshot.perfs.rapid;
        const stale = sinceOnly ? 'Chess page experiment W/D/L is stale.' : 'Chess page is stale.';
        notify(`${stale} Candidate ready: Rapid ${rating} (${games} games), chapter ${study.chapterId}.`);
        return;
      }
    }
  } catch (error) {
    if (!(error instanceof SyncError)) throw error;
    if (!state.error) {
      await atomicJSON(statePath, {...state, error: true});
      notify(`Chess sync paused: ${error.message}.`);
    }
    return;
  }
  if (state.error || (!mismatch && state.mismatch)) {
    await atomicJSON(statePath, {mismatch: mismatch ? state.mismatch : null});
  } else if (!Object.keys(state).length) {
    await atomicJSON(statePath, {mismatch: null});
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [, , option, stateDir, ...extra] = process.argv;
  if (option !== '--state-dir' || !stateDir || extra.length) {
    console.error('Usage: node chess-watch.mjs --state-dir /path/to/private/state');
    process.exitCode = 2;
  } else {
    try {
      await watch(resolve(stateDir));
    } catch {
      console.error('Chess watch could not read or write its state.');
      process.exitCode = 1;
    }
  }
}
