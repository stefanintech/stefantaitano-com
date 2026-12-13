import {latestGameTime, rapidStatsKey, resultLabels} from './rapid-snapshot.js';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function experimentScoreboard({currentRating, games}, {start, startRating: START_RATING, target: TARGET_RATING}) {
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
    start,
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

export function plotRatingCurve(points, {width, height, pad}) {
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
    firstLabel: `${months[firstPoint.month - 1]} ${firstPoint.year}`,
    lastLabel: `${months[lastPoint.month - 1]} ${lastPoint.year}`,
    lastDisplay: `${lastPoint.day} ${months[lastPoint.month - 1]} ${lastPoint.year}`,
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


const entities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
const escape = value => String(value).replace(/[&<>"']/g, char => entities[char]);
const iso = value => new Date(value).toISOString();
const signed = value => value >= 0 ? `+${value}` : value;
const gameUrl = game => `https://lichess.org/${encodeURIComponent(game.id)}`;
const recordText = ({win, draw, loss}) => `${win}W / ${draw}D / ${loss}L`;
const recordLine = record => `<p>Rated Rapid record: <strong>${recordText(record)}</strong></p>`;

function dateParts(value) {
  const [year, month, day] = iso(value).slice(0, 10).split('-').map(Number);
  return {year, month: months[month - 1], day};
}

export function rapidPoints(snapshot) {
  return snapshot.points.map(point => {
    const [year, month, day] = point.date.split('-').map(Number);
    return {date: point.date, rating: point.rating, year, month, day};
  });
}

function scoreboard(snapshot, experiment) {
  const {win, draw, loss} = snapshot.sinceRecord;
  const board = experimentScoreboard({
    currentRating: snapshot.perfs.rapid.rating, games: win + draw + loss
  }, experiment);
  const {startRating, currentRating, target, belowStart, progressLabel} = board;
  const {day, month} = dateParts(experiment.start);
  const start = `${day} ${month}`;
  const modifier = belowStart ? ' chess-progress--below' : '';
  const trackModifier = belowStart ? ' chess-progress__track--below' : '';
  const fillModifier = belowStart ? ' chess-progress__fill--below' : '';
  const width = belowStart ? board.belowBarPercent : board.barPercent;
  const caption = belowStart
    ? `${currentRating} is below the ${startRating} start (${progressLabel}). That drop is shown, not hidden at zero.`
    : `${startRating} → ${target}. Now ${currentRating} (${progressLabel}).`;

  return `<section class="chess-scoreboard flow" aria-labelledby="chess-scoreboard-title">
    <h2 id="chess-scoreboard-title">Scoreboard</h2>
    <p class="chess-scoreboard__status">${board.statusLine}</p>
    <dl class="chess-scoreboard__stats">
      <div><dt>Start (${start})</dt><dd>${startRating}</dd></div>
      <div><dt>Current</dt><dd>${currentRating}</dd></div>
      <div><dt>Target</dt><dd>${target}</dd></div>
      <div><dt>Games since ${start}</dt><dd>${board.games}</dd></div>
    </dl>
    ${board.progressPercent == null ? '' : `<div class="chess-progress${modifier}" role="img"
      aria-label="Progress from ${startRating} toward ${target}. Current ${currentRating}, ${progressLabel}.">
      <div class="chess-progress__track${trackModifier}">
        <div class="chess-progress__fill${fillModifier}" style="width: ${width}%;"></div>
      </div>
      <p class="chess-progress__caption">${caption}</p>
    </div>`}
  </section>`;
}

function chartSection(snapshot) {
  const chart = buildRapidChart(rapidPoints(snapshot));
  if (!chart) return '';
  const {width, height, pad, last} = chart;
  return `<section class="chess-chart flow" aria-labelledby="chess-chart-title">
    <h2 id="chess-chart-title">Rapid rating</h2>
    <figure class="chess-chart__figure">
      <svg class="chess-chart__svg" viewBox="0 0 ${width} ${height}" role="img"
        aria-labelledby="chess-chart-svg-title chess-chart-svg-desc">
        <title id="chess-chart-svg-title">Rapid rating curve</title>
        <desc id="chess-chart-svg-desc">
          Rapid rating from ${chart.minRating} to ${chart.maxRating}.
          Latest point is ${last.rating} on ${chart.lastDate}.
        </desc>
        <text class="chess-chart__axis" x="${pad.left - 8}" y="${pad.top + 4}" text-anchor="end">${chart.yMax}</text>
        <text class="chess-chart__axis" x="${pad.left - 8}" y="${height - pad.bottom}" text-anchor="end">${chart.yMin}</text>
        <line class="chess-chart__baseline" x1="${pad.left}" y1="${height - pad.bottom}"
          x2="${width - pad.right}" y2="${height - pad.bottom}" />
        <polyline class="chess-chart__line" fill="none" points="${chart.polyline}" />
        <circle class="chess-chart__now" cx="${last.x}" cy="${last.y}" r="4" />
        <text class="chess-chart__axis" x="${pad.left}" y="${height - 12}" text-anchor="start">${chart.firstLabel}</text>
        <text class="chess-chart__axis" x="${width - pad.right}" y="${height - 12}" text-anchor="end">${chart.lastLabel}</text>
      </svg>
      <figcaption>Latest Rapid rating: ${last.rating} on <time datetime="${chart.lastDate}">${chart.lastDisplay}</time>.</figcaption>
    </figure>
  </section>`;
}

function gameRow(game) {
  const {day, month, year} = dateParts(game.createdAt);
  return `<tr>
    <td><span class="chess-result chess-result--${game.result}">${resultLabels[game.result]}</span></td>
    <td>${escape(game.opponent)}</td>
    <td>${game.opponentRating ?? ''}${game.opponentProvisional ? ' <span class="chess-provisional">prov</span>' : ''}</td>
    <td><time datetime="${iso(game.createdAt).slice(0, 10)}">${month} ${day}, ${year}</time></td>
    <td><a href="${gameUrl(game)}">${game.id}</a></td>
  </tr>`;
}

function recentGames(games) {
  return `<section class="chess-games flow" aria-labelledby="chess-games-title">
    <h2 id="chess-games-title">Last five rated Rapid games</h2>
    ${games.length ? `<div class="now-stats-wrap">
      <table class="now-stats chess-games__table">
        <caption>Most recent rated Rapid games</caption>
        <thead><tr>
          <th scope="col">Result</th><th scope="col">Opponent</th><th scope="col">Rating</th>
          <th scope="col">Date</th><th scope="col">Game</th>
        </tr></thead>
        <tbody>${games.map(gameRow).join('')}</tbody>
      </table>
    </div>` : '<p>No rated Rapid games came back this build.</p>'}
  </section>`;
}

function current(snapshot, experiment) {
  const {rating, games, prov} = snapshot.perfs.rapid;
  const latest = snapshot.lastFiveRatedRapid[0];
  const {day, month} = dateParts(experiment.start);
  const synced = dateParts(snapshot.syncedAt);
  const syncTime = snapshot.syncedAt.slice(11, 16);
  const lastGame = latest ? `<p>Last game: <a href="${gameUrl(latest)}">${resultLabels[latest.result]}</a>${
    latest.ratingDiff == null ? '' : ` (${signed(latest.ratingDiff)})`}</p>` : '';
  return `<section class="chess-current flow" aria-labelledby="chess-current-title" data-chess-stats="${rapidStatsKey(snapshot)}">
    <h2 id="chess-current-title">Right now</h2>
    <div class="now-stats-wrap">
      <table class="now-stats">
        <caption>Rapid rating and games from Lichess</caption>
        <thead><tr><th scope="col">Mode</th><th scope="col">Rating</th><th scope="col">Games</th></tr></thead>
        <tbody><tr>
          <th scope="row">Rapid</th>
          <td>${rating}${prov ? ' <span class="chess-provisional">provisional</span>' : ''}</td><td>${games}</td>
        </tr></tbody>
      </table>
    </div>
    ${recordLine(snapshot.record)}
    <p>Since ${day} ${month}: <strong>${recordText(snapshot.sinceRecord)}</strong></p>
    <p>Rating change: <strong>${signed(rating - experiment.startRating)}</strong></p>
    ${lastGame}
    <p>Last synced: <time datetime="${snapshot.syncedAt}">${synced.day} ${synced.month} ${synced.year}, ${syncTime} UTC</time></p>
  </section>
  ${chartSection(snapshot)}
  ${recentGames(snapshot.lastFiveRatedRapid)}`;
}

function compare(snapshot) {
  const {rating, games} = snapshot.perfs.rapid;
  const data = JSON.stringify({username: 'Late2TheBoard', rating, games, points: rapidPoints(snapshot)})
    .replaceAll('<', '\\u003c');
  return `<script type="application/json" id="lichess-compare-data">${data}</script>`;
}

const renderers = {scoreboard, current, compare, now: snapshot => recordLine(snapshot.record)};

export function renderRapid(slot, snapshot, experiment) {
  return `<!--!rapid:${slot}-->${renderers[slot](snapshot, experiment)}<!--!rapid:/${slot}-->`;
}

export function rapidMarker(snapshot, experiment) {
  return `<!--!rapid-base:${rapidStatsKey(snapshot)};${latestGameTime(snapshot)};${Date.parse(snapshot.syncedAt)};${experiment.start};${experiment.startRating};${experiment.target}-->`;
}
