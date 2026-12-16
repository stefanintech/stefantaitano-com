// Only preloaded for the accessibility build. Use the site's existing Chess snapshots.
globalThis.fetch = async () => { throw new Error('Offline accessibility build'); };
