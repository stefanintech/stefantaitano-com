import {getStore} from '@netlify/blobs';
import {latestGameTime, rapidKey, rapidStatsKey, rapidStore, validRapid} from '../../src/_lib/rapid-snapshot.js';
import {renderRapid} from '../../src/_lib/rapid-render.js';

const chessSlots = ['scoreboard', 'compare', 'current'];
const nowSlots = ['now'];
const basePattern = /<!--!rapid-base:([\w/-]+);(\d+);(\d+);(\d{4}-\d{2}-\d{2});(\d{1,4});(\d{1,4})-->/g;
const pages = new Map([
  ['/chess', chessSlots], ['/chess/', chessSlots],
  ['/now', nowSlots], ['/now/', nowSlots]
]);
export const config = {path: ['/chess', '/chess/', '/now', '/now/'], method: 'GET', onError: 'bypass'};

function canOverlay(snapshot, key, latest, syncedAt) {
  const nextKey = rapidStatsKey(snapshot);
  if (nextKey === key || latestGameTime(snapshot) < latest) return false;

  const before = key.split('/');
  const after = nextKey.split('/');
  const gameDelta = Number(after[1]) - Number(before[1]);
  if (gameDelta < 0) return false;
  if (gameDelta === 0 && (Date.parse(snapshot.syncedAt) <= syncedAt ||
      [0, 6, 7, 8].some(index => before[index] !== after[index]))) return false;

  const deltas = after.slice(3, 6).map((value, index) => Number(value) - Number(before[index + 3]));
  return deltas.reduce((total, delta) => total + delta, 0) === gameDelta &&
    deltas.every((delta, index) => {
      const sinceDelta = Number(after[index + 9]) - Number(before[index + 9]);
      return sinceDelta >= 0 && sinceDelta <= delta;
    });
}

function overlay(html, slots, snapshot) {
  const markers = [...html.matchAll(basePattern)];
  if (markers.length !== 1) return null;
  const [, key, latest, syncedAt, start, startRating, target] = markers[0];
  if (!Number.isFinite(Date.parse(start)) || !canOverlay(snapshot, key, Number(latest), Number(syncedAt))) return null;

  const experiment = {start, startRating: Number(startRating), target: Number(target)};
  for (const slot of slots) {
    const pattern = new RegExp(`<!--!rapid:${slot}-->[\\s\\S]*?<!--!rapid:/${slot}-->`, 'g');
    if ([...html.matchAll(pattern)].length !== 1) return null;
    html = html.replace(pattern, () => renderRapid(slot, snapshot, experiment));
  }
  return html;
}

async function readSnapshot(openStore) {
  let deadline;
  try {
    const timeout = new Promise(resolve => { deadline = setTimeout(resolve, 3000); });
    const stored = await Promise.race([openStore().getWithMetadata(rapidKey, {type: 'json'}), timeout]);
    return stored?.data;
  } finally {
    clearTimeout(deadline);
  }
}

function encodedResponse(response, headers, body) {
  void response.body?.cancel().catch(() => {});
  for (const name of ['content-length', 'content-encoding', 'content-md5', 'digest',
    'content-digest', 'repr-digest', 'accept-ranges']) headers.delete(name);
  return new Response(body, {headers});
}

function pageSplit(html, slots) {
  const base = html.matchAll(basePattern).next().value;
  if (!base || !Number.isFinite(Date.parse(base[4]))) return -1;
  const markers = html.matchAll(/<!--!rapid(?:-base)?:/g);
  if (markers.next().value?.index !== base.index) return -1;
  for (const slot of slots) {
    for (const name of [slot, '/' + slot]) {
      const marker = markers.next().value;
      if (!marker || !html.startsWith('<!--!rapid:' + name + '-->', marker.index)) return -1;
    }
  }
  return markers.next().done ? base.index : -1;
}

function streamPage(html, split, slots, pending) {
  const encoder = new TextEncoder();
  let cancelled = false;
  return new ReadableStream({
    start(controller) {
      if (split) controller.enqueue(encoder.encode(html.slice(0, split)));
    },
    async pull(controller) {
      const snapshot = await pending;
      if (cancelled) return;
      let page = html;
      try {
        if (validRapid(snapshot)) page = overlay(html, slots, snapshot) ?? html;
      } catch {
        // The prefix is already sent. Finish with the deployed suffix.
      }
      controller.enqueue(encoder.encode(page.slice(split)));
      controller.close();
    },
    cancel() { cancelled = true; }
  });
}

export function createRapidEdge(openStore = () => getStore(rapidStore)) {
  return async function rapidPages(request, context) {
    const slots = pages.get(new URL(request.url).pathname);
    if (!slots || request.method !== 'GET') return;

    const response = await context.next();
    const type = response.headers.get('content-type') ?? '';
    if (response.status !== 200) return response;
    if (!/^text\/html\s*(?:;|$)/i.test(type)) return response;
    const pending = readSnapshot(openStore).catch(() => null);

    const headers = new Headers(response.headers);
    headers.set('cache-control', 'no-store');
    headers.set('netlify-cdn-cache-control', 'no-store');
    headers.set('cdn-cache-control', 'no-store');
    for (const name of ['etag', 'last-modified']) headers.delete(name);

    try {
      const html = await response.clone().text();
      const split = pageSplit(html, slots);
      if (split >= 0) {
        headers.delete('content-range');
        return encodedResponse(response, headers, streamPage(html, split, slots, pending));
      }
    } catch {
      // A store or transformation failure keeps the deployed HTML.
    }
    return new Response(response.body, {headers});
  };
}

export default createRapidEdge();
