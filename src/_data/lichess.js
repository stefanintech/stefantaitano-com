import {readFileSync} from 'node:fs';
import {mkdir, readFile} from 'node:fs/promises';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import yaml from 'js-yaml';
import {atomicJSON, CACHE_MS, canReplaceStats, fetchRapid, getText, guardPublished, publishedKey} from '../../scripts/chess-watch.mjs';
import {experimentScoreboard, plotRatingCurve, rapidPoints} from '../_lib/rapid-render.js';

dayjs.extend(utc);

const CACHE_PATH = '.cache/chess-sync.json';
const readData = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const experiment = yaml.load(readData('experiment.yaml'));
const fallback = JSON.parse(readData('chessSnapshot.json'));
const EXPERIMENT_START = dayjs.utc(experiment.start).startOf('day');

async function rapidHistory(snapshot) {
  try {
    const text = await getText('https://lichess.org/api/user/Late2TheBoard/rating-history', 'application/json');
    const series = JSON.parse(text).find(entry => entry.name === 'Rapid');
    const points = series.points.map(([year, month, date, rating]) => {
      if (![year, month, date, rating].every(Number.isSafeInteger) || month < 0 || month > 11 || date < 1 || date > 31 || rating < 1) {
        throw new Error('invalid Rapid history point');
      }
      return {date: dayjs.utc(Date.UTC(year, month, date)).format('YYYY-MM-DD'), rating};
    }).sort((a, b) => a.date.localeCompare(b.date));
    const last = points.at(-1);
    const lastGame = snapshot.lastFiveRatedRapid[0];
    if (last?.rating === snapshot.perfs.rapid.rating &&
      (!lastGame || last.date >= dayjs.utc(lastGame.createdAt).format('YYYY-MM-DD'))) return points;
  } catch {
    console.warn('[lichess] Rapid history unavailable. Plotting from verified games.');
  }
  return snapshot.points;
}

function usableCache(candidate) {
  return Number.isFinite(Date.parse(candidate?.syncedAt)) &&
    candidate.perfs?.rapid?.games >= fallback.perfs.rapid.games &&
    candidate.record?.win + candidate.record?.draw + candidate.record?.loss === candidate.perfs.rapid.games &&
    candidate.sinceRecord && Array.isArray(candidate.lastFiveRatedRapid) && Array.isArray(candidate.points) &&
    Date.parse(candidate.syncedAt) >= Date.parse(fallback.syncedAt);
}

async function currentSnapshot() {
  let previous = fallback;
  try {
    const cached = JSON.parse(await readFile(CACHE_PATH, 'utf8'));
    if (usableCache(cached)) previous = cached;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('[lichess] Ignoring unreadable Rapid cache.');
  }

  const age = Date.now() - Date.parse(previous.syncedAt);
  if (previous !== fallback && age >= 0 && age < CACHE_MS) return previous;

  let next;
  try {
    const {snapshot} = await fetchRapid(Date.now(), fetch, EXPERIMENT_START.valueOf());
    if (!canReplaceStats(snapshot, publishedKey(previous)) ||
      (snapshot.lastFiveRatedRapid[0]?.createdAt ?? 0) < (previous.lastFiveRatedRapid[0]?.createdAt ?? 0)) {
      throw new Error('Rapid export regressed');
    }
    snapshot.points = await rapidHistory(snapshot);
    next = snapshot;
  } catch {
    console.warn('[lichess] Refresh unavailable. Using the verified Rapid snapshot.');
    return previous;
  }

  await mkdir('.cache', {recursive: true});
  await atomicJSON(CACHE_PATH, next);
  return next;
}

function buildOgChart(points) {
  return plotRatingCurve(points, {
    width: 1200,
    height: 630,
    pad: {top: 150, right: 88, bottom: 130, left: 500}
  });
}

export default async function () {
  const snapshot = await currentSnapshot();
  if (process.env.CONTEXT === 'production') await guardPublished(snapshot);

  const {win, draw, loss} = snapshot.sinceRecord;
  return {
    ...snapshot,
    available: true,
    scoreboard: experimentScoreboard({currentRating: snapshot.perfs.rapid.rating, games: win + draw + loss}, experiment),
    ogChart: buildOgChart(rapidPoints(snapshot))
  };
}
