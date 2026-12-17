# Timeline, issue #153

Visitors can browse public writing by year from Home’s Poke around disclosure.

## Phase 3A (independently shippable)

**Build** the approved Option B at `/timeline/` with native year links, dated post titles, the November 28 Nintendo Switch 2 archive link and a related talk under the RubyConf volunteer post. Use the approved labels and source titles verbatim.

| Existing files | Extension |
| --- | --- |
| `src/_config/filters/search.js`, `eleventy.config.js` | Share public eligibility and register the Timeline filter. |
| `src/_layouts/rasa-page.njk`, `src/pages/next-2027/index.njk` | Use the standard page and metadata, inline scoped rasa CSS and add one link beside Writing. |
| `package.json`, `test/smoke.test.js`, `src/common/pa11y.njk` | Register unit coverage and verify built links and automatic sitemap-based Pa11y inclusion. |

**Cut** all other sources, standalone talk dates, extra copy, comparison controls, client code and dependencies.

**Endpoints** are unnecessary. Use local Eleventy collections only.

**Verify first** by tracing CI and running a failing targeted unit test before implementation.

**Gotchas** include local post dates versus UTC archive dates, duplicate URLs, hidden destinations and a missing fragment. Omit unavailable items and empty years. Pass only public display fields to the template.

**Done when** year jumps and Back to top work, links match built destinations, dates match Posts, and Home keeps Search, artwork and the latest link. Check focus, narrow screens and both themes. The host handles the full gate, preview, review and release.
