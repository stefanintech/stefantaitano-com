---
name: now-post
description: Use when adding a dated /now entry.
---

Add `src/now-entries/YYYY-MM-DD.md`, or `YYYY-MM-DD-slug.md` when two notes share a day. `src/now-entries/now-entries.json` sets `permalink: false`. The collection is `getNowEntries` in `src/_config/collections.js`. Dated notes render on `/now/archive/` from `src/pages/next-2027/now-archive.njk`.

Copy is locked text from inky. Publish it verbatim.

Images follow an existing entry. Put the file in `src/assets/images/now/` and an `img` in the note, as in `src/now-entries/2026-11-28-switch-2.md`. Alt text goes on that `img` only.
