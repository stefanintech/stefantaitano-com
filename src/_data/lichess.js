import {readFileSync} from 'node:fs';
import {mkdir, readFile} from 'node:fs/promises';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import yaml from 'js-yaml';
import {atomicJSON, CACHE_MS, canReplaceStats, fetchRapid, getText, guardPublished, publishedKey} from '../../scripts/chess-watch.mjs';

dayjs.extend(utc);

const USERNAME = 'Late2TheBoard';
const CACHE_PATH = '.cache/chess-sync.json';
const readData = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const experiment = yaml.load(readData('experiment.yaml'));
const fallback = JSON.parse(readData('chessSnapshot.json'));
const EXPERIMENT_START = dayjs.utc(experiment.start).startOf('day');
const TARGET_RATING = Number(experiment.target);
const START_RATING = Number(experiment.startRating);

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

function experimentScoreboard({currentRating, games}) {
  const ratingGain = TARGET_RATING - START_RATING;
  const hasCurrent = typeof currentRating === 'number';
  const progressPercent = hasCurrent && ratingGain !== 0 ? ((currentRating - START_RATING) / ratingGain) * 100 : null;
  const belowStart = hasCurrent ? currentRating < START_RATING : false;

  let status = null;
  let statusLine = 'Lichess didn’t return a Rapid rating this build.';

  if (hasCurrent) {
    if (currentRating >= TARGET_RATING) {
      status = 'done';
      statusLine = `Reached ${TARGET_RATING}.`;
    } else {
      status = 'climbing';
      const pointsToGo = TARGET_RATING - currentRating;
      statusLine = `${pointsToGo} point${pointsToGo === 1 ? '' : 's'} to ${TARGET_RATING}. No deadline.`;
    }
  }

  return {
    start: EXPERIMENT_START.format('YYYY-MM-DD'),
    startRating: START_RATING,
    currentRating: hasCurrent ? currentRating : null,
    target: TARGET_RATING,
    games,
    progressPercent,
    barPercent: progressPercent == null ? 0 : Math.min(Math.max(progressPercent, 0), 100),
    belowBarPercent: progressPercent != null && progressPercent < 0 ? Math.min(Math.abs(progressPercent), 100) : 0,
    belowStart,
    status,
    statusLine,
    progressLabel:
      progressPercent == null
        ? null
        : `${Number.isInteger(progressPercent) ? progressPercent : progressPercent.toFixed(1)}%`
  };
}

function plotRatingCurve(points, {width, height, pad}) {
  if (!Array.isArray(points) || points.length === 0) {
    return null;
  }

  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const ratings = points.map(point => point.rating);
  const minRating = Math.min(...ratings);
  const maxRating = Math.max(...ratings);
  const yMin = Math.floor((minRating - 10) / 50) * 50;
  const yMax = Math.ceil((maxRating + 10) / 50) * 50;
  const ySpan = Math.max(yMax - yMin, 1);
  const times = points.map(point => Date.UTC(point.year, point.month - 1, point.day));
  const tMin = times[0];
  const tMax = times[times.length - 1];
  const tSpan = Math.max(tMax - tMin, 1);

  const plotted = points.map((point, index) => {
    const x = pad.left + ((times[index] - tMin) / tSpan) * innerW;
    const y = pad.top + ((yMax - point.rating) / ySpan) * innerH;
    return {
      date: point.date,
      rating: point.rating,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10
    };
  });

  const last = plotted.at(-1);
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const firstPoint = points[0];
  const lastPoint = points.at(-1);

  return {
    width,
    height,
    pad,
    minRating,
    maxRating,
    yMin,
    yMax,
    firstDate: plotted[0].date,
    lastDate: last.date,
    firstLabel: `${monthNames[firstPoint.month - 1]} ${firstPoint.year}`,
    lastLabel: `${monthNames[lastPoint.month - 1]} ${lastPoint.year}`,
    lastDisplay: `${lastPoint.day} ${monthNames[lastPoint.month - 1]} ${lastPoint.year}`,
    polyline: plotted.map(point => `${point.x},${point.y}`).join(' '),
    last
  };
}

function buildRapidChart(points) {
  return plotRatingCurve(points, {
    width: 720,
    height: 280,
    pad: {top: 28, right: 16, bottom: 40, left: 52}
  });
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

  const currentRating = snapshot.perfs.rapid.rating;
  const {win, draw, loss} = snapshot.sinceRecord;
  const scoreboard = experimentScoreboard({currentRating, games: win + draw + loss});
  const rapidPoints = snapshot.points.map(point => {
    const [year, month, day] = point.date.split('-').map(Number);
    return {...point, year, month, day};
  });

  return {
    ...snapshot,
    username: USERNAME,
    available: true,
    scoreboard,
    ratingChange: currentRating - START_RATING,
    lastGame: snapshot.lastFiveRatedRapid[0],
    publishedStats: publishedKey(snapshot),
    rapidChart: buildRapidChart(rapidPoints),
    ogChart: buildOgChart(rapidPoints),
    compareJson: JSON.stringify({
      username: USERNAME,
      rating: currentRating,
      games: snapshot.perfs.rapid.games,
      points: rapidPoints
    })
  };
}
