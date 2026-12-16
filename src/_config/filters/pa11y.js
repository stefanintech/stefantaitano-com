// The deck is copied verbatim, so it has no Eleventy collection entry.
const slides = '/talks/rubyconf-2026/slides/';

export function pa11yUrls(pages, {axePaths = []}) {
  const targets = new Map();
  for (const {url, data = {}} of [...pages, {url: slides}]) {
    if (data.excludeFromSitemap || data.eleventyExcludeFromCollections || data.draft || data.private || data.permalink === false) continue;
    // Only canonical directory routes. Reject origins, traversal, escapes and non-page files.
    if (typeof url !== 'string' || !/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(url) || targets.has(url)) continue;
    const runners = data.pa11yRunners || (axePaths.includes(url) ? ['htmlcs', 'axe'] : undefined);
    targets.set(url, {
      url: 'http://localhost:8080' + url, ignore: data.pa11yIgnore || [], runners,
      runnerOverride: data.pa11yRunners || undefined
    });
  }
  return [...targets.values()];
}
