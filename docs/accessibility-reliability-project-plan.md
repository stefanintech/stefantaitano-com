# Project 1 — Accessibility and reliability

**Status** — 1.0 complete. Stefan approved 1.1 through 1.4, each independently shippable in its own session.

Catch inaccessible pages and broken publishing output locally, then tell Stefan privately when a problem persists.

| Existing files | Responsibility |
| --- | --- |
| `src/common/sitemap.njk`, `src/_config/collections.js`, `src/common/pa11y.njk`, `src/_data/meta.js` | Public routes and runner policy |
| `eleventy.config.js`, `src/_config/setup/test-a11y.js` | Test-only output and local server |
| `src/pages/next-2027/now-archive.njk`, `src/assets/talks/rubyconf-2026/slides/index.html` | Keyboard access and landmarks |
| `src/common/feed-atom.njk`, `src/common/feed-json.njk`, `test/smoke.test.js`, `test/home-interactions.test.js`, `test/chess-sync.test.js` | Serialization, output and interaction checks |
| `scripts/chess-watch.mjs`, `.github/workflows/ci.yml`, `package.json` | Existing checks and later automation |

**Cut** — No redesign, copy or CSS changes, paid monitoring, public alerts, private content, secrets in output, or gates that depend on external availability. Keep the existing layout, build and focus styles. Inspect responses with curl before adding any endpoint parser. Use fixtures for external failures. Check the actual deploy preview before shipping.

## 1.0 — Audit (complete)

- **Build and verify** — Compare the existing Pa11y run with the live sitemap and deck. Check `https://stefantaitano.com/sitemap.xml`, `/chess/` and the routes below.
- **Done when** — Recorded 18/18 passing after one Chess timeout and 24 live routes. A timeout alone does not establish an accessibility defect.
- **Rollback** — Audit only. No runtime change.

## 1.1 — Coverage, archive keyboard access and slides

- **Build** — Generate test targets from the public sitemap collection plus the standalone deck. Preserve page ignores, runners and axe paths. Measure archive code overflow and group the exit link in a landmark.
- **Verify first** — Compare `http://localhost:8080/sitemap.xml` with test-only `dist/pa11y.json`. Inspect `/now/archive/` at 348 px of available width and on desktop, and `/talks/rubyconf-2026/slides/` by keyboard.
- **Done when** — All 24 current routes including seven posts appear once, future public posts join automatically, and unsafe paths, drafts and private entries stay out. Production emits no test config. The 605 px block takes focus when clipped, loses its extra tab stop when it fits and remains readable without JS. Check axe scrollable-region-focusable, existing focus indication and unchanged slide exit position and tab order.
- **Rollback** — Restore the previous target list, archive markup and deck link and remove the associated script and tests together.

## 1.2 — Publishing integrity

- **Build** — Fix feed serialization and add local internal link, image, feed and Chess integrity tests.
- **Verify first** — Inspect local `/feed.xml`, `/feed.json`, `/chess/` and linked files under `dist/`. Include quotes, markup, ampersands, fragments and missing assets in fixtures.
- **Done when** — Both feeds parse and round-trip content. Broken local destinations, missing images and inconsistent Chess data fail with the offending path. External requests remain advisory.
- **Rollback** — Restore both feed templates and their previous checks together.

## 1.3 — Private failure and recovery alerts

- **Build** — Use existing free automation and a private delivery channel. Track consecutive failures per check across runs and suppress duplicates.
- **Verify first** — Inspect the existing watcher's public Chess and Lichess requests before reuse. Confirm the private destination before delivery. Simulate timeout, repeat, continued failure and recovery locally.
- **Done when** — A transient failure stays quiet, repeated failures send one private alert and recovery sends one follow-up. External checks never block publishing. Keep payloads and logs free of sensitive data.
- **Rollback** — Disable the notifier and clear its incident state. Retain advisory checks.

## 1.4 — Local CI protection

- **Build** — Add automated local accessibility checks and mobile and desktop visual comparisons to the existing workflow.
- **Verify first** — Serve the 1.1 routes locally. Stabilize fonts, dynamic data and external embeds before reviewing baselines.
- **Done when** — An unchanged run passes repeatedly. Seeded accessibility and visual regressions fail with route, viewport and useful evidence. Never refresh baselines automatically.
- **Rollback** — Remove the added jobs and baselines while preserving existing gates and manual checks.
