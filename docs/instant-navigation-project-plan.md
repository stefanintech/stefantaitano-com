# Instant navigation project plan

**Status** · Stefan approved phases 0–5 and release in order, one phase per session. Phase 0 is complete. Now shipped in #148. Chess is next.

Show the destination heading and opening text sooner while keeping native links and complete, verified HTML with JavaScript off. No router, redesign, migration, new dependencies, API, copy or data changes.

| Existing files | Responsibility |
| --- | --- |
| `src/pages/next-2027/now.njk`, `src/pages/chess.njk` | Opening, Rapid markers and study |
| `netlify/edge-functions/rapid-pages.js`, `src/_lib/rapid-snapshot.js`, `src/_lib/rapid-render.js`, `test/chess-sync.test.js` | Streaming, freshness guard, rendering and regression tests |
| `src/assets/scripts/bundle/`, `src/_layouts/rasa.njk`, `src/_layouts/next-2027.njk`, `src/_includes/rasa/checkin-tiles.njk`, `netlify.toml` | Links, font hints, image selection and caching |
| `test/smoke.test.js`, `package.json`, `.github/workflows/ci.yml` | Existing checks and budgets |

Before interpreting each endpoint, inspect GET status, headers and body with `curl -sS --compressed -D - "$URL"`. Check redirects separately. Keep the publisher and production store guard intact. The host runs the full gate, real Netlify preview and final review before release.

## 0 · Baseline

On 16 December 2026, production Home clicks gave these medians in ms over ten runs per route and profile. Source was inspected at `82bcc1c`. The deploy ID was unverified.

| Destination | Mobile first byte / FCP | Desktop first byte / FCP |
| --- | --- | --- |
| `/now/` | 659 / 719.5 | 646.5 / 695 |
| `/chess/` | 640 / 695 | 656.5 / 721 |
| `/articles/` | 112 / 167 | 17 / 73 |

**Done when** both profiles and limits are recorded. Repeat from `/` in foreground Chrome at 1440×900 unthrottled and 390×844 at 3×, 100 ms latency, 4/1 Mbps. Shared navigation can trigger FCP. Remeasure mismatched deployments.

**Goals for later phases** · Compare at least 20 clicks per route, condition and profile. Record first byte, FCP and filmstrip time until both heading and opening text appear. Aim for visible body median below 200 ms and p90 below 500 ms. Separate cold visits and prepared clicks. These targets remain unverified.

## 1 · Now streaming · shipped in #148

Stream the opening of `/now` and `/now/` while one bounded lookup runs. **Done when** the verified record or intact deployed fallback follows the opening without JavaScript. Check for proxy buffering and stale cache headers. Roll back to buffered Now delivery if parity fails.

## 2 · Chess streaming

Share the Now path on `/chess` and `/chess/`. Live HTML has 12,884 bytes before rapid-base including the opening. Split by marker, never byte count. Verify unique ordered scoreboard, compare and current pairs before streaming. Keep all scores behind one three-second lookup and the regression guard. Check the later `/.netlify/functions/lichess-status` request separately.

**Done when** deferred tests prove early opening, atomic refresh, cancellation and intact fallback. Confirm no-store, study and no-JS parity on preview and measure against phase 0. Buffering may hide gains. Restore buffered Chess alone if needed.

## 3 · Measure intent prefetch on static pages only

Test one public same-origin link from `/articles/` to `/articles/how-i-built-a-sticker-machine/` on sustained hover or focus. Respect data saving and slow connections. Exclude Rapid, private and no-store pages. Watch for duplicate transfers, unused bytes and stale responses.

Chromium trial on that route, alternating 20 clicks per arm per profile with 520 ms of focus before each click. All 40 prepared clicks reported `deliveryType` of `navigational-prefetch`. Median FCP fell from 162 to 58 ms on mobile (100 ms latency, 500 kB/s). Desktop was roughly flat at 68 vs 72 ms. Miss performance remains unverified.

**Done when** traces prove reuse and overall gain without slower misses. Aim for prepared median below 100 ms. Skip or remove the hint if reuse or gain is absent.

## 4 · Measure images, fonts and caching

Baseline from 20 cold-cache Chromium visits per profile on `/checkins/`. The featured image was the LCP element.

| Profile | Median / p90 LCP | Slot → selected width | Other competing AVIFs |
| --- | --- | --- | --- |
| Desktop | 156 / 196 ms | 704 CSS px → 800 px | 12 |
| Throttled phone at 3× | 688 / 708 ms | 350 CSS px → 1200 px | 3 |

Give the feature high fetch priority and the below-fold gallery tiles low priority only on `/checkins/`. Keep both theme variants lazy so the hidden one stays unfetched. The selected widths already cover each slot at its display density, so keep sizes, sources and resolution unchanged.

On `/now/`, the three fonts transferred 40,500, 27,924 and 30,084 bytes. Both preloads were used. Fonts and `/img/` already have one-year immutable caching. Leave preloads and cache headers alone.

**Done when** 20 cold visits per profile show improvement without blur, shifts or stale assets. Report median and p90. Aim for median LCP below 1 s desktop and 1.5 s mobile. Revert any ineffective asset or cache change.

## 5 · CI budgets and live site testing

The smoke suite reads each built `dist/` HTML file and measures gzip bytes at level 6. Missing files fail. Each route allows at most two preload or modulepreload links combined and zero linked stylesheets. The host measured two preloads and zero linked stylesheets on each route. Now and Chess must also have a readable heading and intro inside `main` before the unique Rapid marker.

| Route | Host gzip bytes | Maximum gzip bytes |
| --- | ---: | ---: |
| `/` | 8,409 | 10,500 |
| `/chess/` | 11,123 | 14,000 |
| `/now/` | 5,019 | 6,500 |
| `/projects/` | 6,837 | 8,500 |
| `/checkins/` | 18,356 | 26,000 |
| `/articles/` | 4,770 | 7,000 |
| `/bookshelf/` | 6,914 | 9,000 |
| `/talks/` | 6,303 | 8,000 |
| `/resume/` | 8,158 | 10,500 |
| `/articles/how-i-built-a-sticker-machine/` | 6,206 | 8,000 |

Most routes have roughly 25% room for edits. Check-ins has more room for gallery growth and Articles for the intent prefetch module.

Repeat preview and live GETs on the routes above plus `/feed.xml` and `/feed.json`. Record SHA, deploy ID, profile and sample counts. Keep variable network timings advisory.

**Done when** a good build passes, an oversized fixture fails clearly, missing samples are flagged and live checks confirm freshness and navigation after release. Revert noisy budgets individually while keeping correctness and privacy checks.
