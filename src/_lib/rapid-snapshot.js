export const rapidStore = {
  name: 'rapid-scoreboard',
  consistency: 'strong',
  fetch: (url, options) => globalThis.fetch(url, {...options, signal: globalThis.AbortSignal.timeout(3000)})
};
export const rapidKey = 'snapshot';
export const resultLabels = {win: 'Win', draw: 'Draw', loss: 'Loss'};

const gameId = /^[A-Za-z0-9]{8}$/;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const rating = value => integer(value, 1, 9999);
const time = value => integer(value, 1, 8640000000000000);
const date = /^\d{4}-\d{2}-\d{2}$/;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const results = Object.keys(resultLabels);

export function validRapid(snapshot) {
  const rapid = snapshot?.perfs?.rapid;
  const {record, sinceRecord, points, lastFiveRatedRapid: recent, syncedAt} = snapshot ?? {};
  if (!rating(rapid?.rating) || !integer(rapid.games, 0, 299) || typeof rapid.prov !== 'boolean' ||
      typeof syncedAt !== 'string' || !timestamp.test(syncedAt) || !Number.isFinite(Date.parse(syncedAt)) ||
      !results.every(result => integer(record?.[result], 0, rapid.games) &&
        integer(sinceRecord?.[result], 0, record[result])) ||
      results.reduce((total, result) => total + record[result], 0) !== rapid.games ||
      !Array.isArray(recent) || recent.length !== Math.min(5, rapid.games) ||
      !Array.isArray(points) || points.length > rapid.games ||
      (rapid.games > 0 && points.at(-1)?.rating !== rapid.rating)) return false;

  return new Set(recent.map(game => game?.id)).size === recent.length &&
    recent.every(game =>
      typeof game?.id === 'string' && gameId.test(game.id) &&
      time(game.createdAt) && game.createdAt <= Date.parse(syncedAt) &&
      results.includes(game.result) && record[game.result] > 0 &&
      game.url === `https://lichess.org/${game.id}` &&
      typeof game.opponent === 'string' && game.opponent.length > 0 && game.opponent.length <= 80 &&
      (game.opponentRating === null || rating(game.opponentRating)) &&
      typeof game.opponentProvisional === 'boolean' &&
      (game.ratingDiff === null || integer(game.ratingDiff, -9999, 9999))
    ) &&
    points.every((point, index) => typeof point?.date === 'string' && date.test(point.date) &&
      Number.isFinite(Date.parse(point.date)) && point.date <= syncedAt.slice(0, 10) &&
      (!index || point.date >= points[index - 1].date) && rating(point.rating)) &&
    (!recent.length || points.at(-1).date >= new Date(recent[0].createdAt).toISOString().slice(0, 10));
}

export function latestGameTime(snapshot) {
  return snapshot.lastFiveRatedRapid[0]?.createdAt ?? 0;
}

// Matches the standalone host watch marker, including empty fields for a missing game.
export function rapidStatsKey(snapshot) {
  const {rating, games, prov} = snapshot.perfs.rapid;
  const latest = snapshot.lastFiveRatedRapid[0];
  return [
    rating, games, prov ? 1 : 0, ...results.map(result => snapshot.record[result]),
    latest?.id, latest?.result, latest?.ratingDiff, ...results.map(result => snapshot.sinceRecord[result])
  ].join('/');
}
