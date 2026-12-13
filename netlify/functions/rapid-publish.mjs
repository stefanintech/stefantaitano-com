import {getStore} from '@netlify/blobs';
import fallback from '../../src/_data/chessSnapshot.json' with {type: 'json'};
import {canReplaceStats, fetchRapid, publishedKey} from '../../scripts/chess-watch.mjs';
import {latestGameTime, rapidKey, rapidStore, validRapid} from '../../src/_lib/rapid-snapshot.js';

export const config = {schedule: '23,53 * * * *'};

export function createRapidPublisher({
  getStore: openStore = () => getStore(rapidStore),
  fallback: baseline = fallback,
  fetcher = globalThis.fetch,
  now = Date.now
} = {}) {
  return async function publishRapid() {
    try {
      const store = openStore();
      const stored = await store.getWithMetadata(rapidKey, {type: 'json'});
      if (stored && (!validRapid(stored.data) || typeof stored.etag !== 'string' || !stored.etag)) return;

      const {snapshot} = await fetchRapid(now(), fetcher);
      if (!validRapid(snapshot)) return;
      const key = publishedKey(snapshot);
      for (const previous of [baseline, stored?.data].filter(Boolean)) {
        const previousKey = publishedKey(previous);
        if (key === previousKey || !canReplaceStats(snapshot, previousKey) ||
            latestGameTime(snapshot) < latestGameTime(previous) ||
            Date.parse(snapshot.syncedAt) < Date.parse(previous.syncedAt)) return;
      }

      const {perfs: {rapid}, record, sinceRecord, points, syncedAt} = snapshot;
      const lastFiveRatedRapid = snapshot.lastFiveRatedRapid.map(({
        id, createdAt, result, url, opponent, opponentRating, opponentProvisional, ratingDiff
      }) => ({id, createdAt, result, url, opponent, opponentRating, opponentProvisional, ratingDiff}));
      await store.setJSON(rapidKey, {
        perfs: {rapid}, record, sinceRecord, lastFiveRatedRapid, points, syncedAt
      }, stored ? {onlyIfMatch: stored.etag} : {onlyIfNew: true});
    } catch {
      globalThis.console.warn('[rapid-publish] Refresh unavailable. Keeping the existing Rapid snapshot.');
    }
  };
}

export default createRapidPublisher();
