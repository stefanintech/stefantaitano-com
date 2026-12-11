# One paragraph — Project plan

**Status (11 Dec 2026):** Phases 1 to 5 are built. Phase 1 shipped in #129. Phases 2 to 5 are one PR, at Stefan's request ("Implement 1-4"), with one commit per phase. Open decisions are listed under each phase.

**Outcome:** The site stops reading like a developer's portfolio. The home page is a few personal sentences where every underlined phrase opens a part of the site, and the rest of the pages match that look and that framing.

**Why:** Stefan said on 11 Dec 2026 that he doesn't want to market himself as a developer or to employers. The reference is [ky.fyi](https://ky.fyi/): simple, and it makes you want to click around to find out who the person is. The concept, not a copy.

**Cut**

- A "Hiring?" line, résumé buttons, or "developer" as the headline anywhere new.
- Travel plans in site copy. They stay out until Stefan says to publish them. The smoke test that keeps two place names off `/`, `/now/`, and the archive stays as it is.
- Rewriting or re-dating posts, talks, check-ins, or dated `/now` notes. They are a record of when they were written.
- A second layout. Phase 2 merges two header and footer sets into one; it does not add a third.
- Client-side JavaScript for the paragraph, the peeks, or the list. They are HTML and CSS.
- A font from a third-party host. Fonts are self-hosted.

---

## Files this work extends

| File | What it does today |
| --- | --- |
| `src/pages/next-2027/index.njk` | The home page. Finds the newest post, check-in, and `/now` note, then prints the paragraph, the peeks, and the list. |
| `src/_data/siteCopy.js` | `homeParagraph`, `homeDoors`, the button labels, and the three fixed lines in the list. Edit copy here, not in the template. |
| `src/_config/filters/home.js` | `fillDoors` turns `{key}` in the paragraph into links. `teaser` cuts a `/now` note down to one line. |
| `src/assets/css/rasa/home.css` | Home-only styles. |
| `src/_includes/rasa/header.njk`, `footer.njk` | The one header and footer for every page. On `/` the header has no nav and the footer is one row. |
| `src/assets/css/rasa/site.css` | Colours, the Caveat heading font, and the Atkinson Hyperlegible Soft body font (with its metric-matched Arial fallback) for every page. |
| `test/smoke.test.js` | "2027 home" pins the paragraph, its seven links, the list, and the font. |

## Standing rules

- Copy follows `docs/site-voice.md`. New sentences come from Stefan or inky and are locked before a PR starts.
- Any phase that changes how a page looks starts with a mockup Stefan OKs.
- Light and dark both keep working, with text contrast at 4.5:1 or better.
- Every check-in rule in `.cursor/rules/checkins.mdc` still applies. The home page reads check-ins only through `collections.checkins`.
- A phase that changes what a test asserts replaces the assertion with one for the new behaviour. It does not delete it.

---

## Phase 1 — The home page (built)

**Build**

- The paragraph, from `siteCopy.homeParagraph`. Seven links: chess, bookshelf, check-ins, the sticker machine post, posts, Field Notes, `/now/`.
- A peek beside the paragraph when a link is hovered or focused, on screens 68rem and wider with a pointer that hovers. The check-ins peek shows the newest clay scene.
- A "Poke around" button that opens the list: Now, Places, Writing, Chess, Bookshelf, Field Notes, Talks, Projects. Now, Places, Writing, Talks, and Projects fill in from the newest item. The Lichess card sits under the list.
- The knight button and the `e` then `4` puzzle stay.
- Atkinson Hyperlegible Soft (Regular and Bold, SIL OFL) replaces Inter on the home page. Inter's files are deleted. The colophon names the new font.
- Resume moves to the home footer with Privacy, Accessibility, Colophon, and the two feeds.

**Gotchas**

- The paragraph is a first draft Stefan OK'd as a starting point on 11 Dec 2026. If it changes, change `homeParagraph`, `homeDoors`, and the sentence in the smoke test together.
- The HTML minifier reorders attributes. Test regexes for the built page should not depend on attribute order.
- `{sticker}` links to a fixed post URL. If that post's permalink changes, the smoke test for internal links fails.

**Done when:** `/` shows the paragraph and the closed list in both themes at 1440 and 390 wide, `npm run check` passes, and the deploy preview matches the mockup.

## Phase 2 — One look on every page (built)

**Built:** Atkinson Hyperlegible Soft is the body font on every page, preloaded in both layouts, with an Arial fallback sized to its metrics. Headings and the name stay in Caveat. `next-2027/header.njk` and `footer.njk` are folded into the `rasa` ones and deleted. `/now/` and the archive now get the same Explore footer as every other page. No italic file: three lines on the site are italic, and the browser slants them.

**Open:** Stefan didn't see a mockup first; he asked for the build directly. He OKs it from the deploy preview screenshots. Follow-up (11 Dec 2026, Stefan): a "Poke around" link to `/#poke-around` replaced the Posts / Check-ins / Now header links; the sticker door goes to `/projects/#sticker-machine`; the `/now/` Work line reads "I still write software for a living." He keeps the slashed zero. Atkinson draws a slashed zero, which shows in dates and chess numbers.

The home page now uses one font and has no header nav. Every other page still has Caveat headings over `system-ui` text, a three-link header, and a different footer. `/now/` and `/now/archive/` sit in between.

**Build**

- Mockups first: `/articles/`, one post, `/checkins/`, `/now/`, and `/chess/` in the new font, light and dark, 1440 and 390.
- Move the two `@font-face` rules from `home.css` to `site.css` and set the body font there. Decide with the mockups whether headings stay in Caveat or move to Atkinson Hyperlegible Soft Bold, with Caveat kept for the name only.
- One header and one footer for the whole site. Fold `src/_includes/next-2027/header.njk` and `footer.njk` into the `rasa` ones, or the other way round, and delete the set that loses.
- A way back and a way sideways on every page: the name links home, and a "Poke around" link or the same list replaces the Posts / Check-ins / Now header links.
- Add the italic font file only if a page needs italics. Check posts for `<em>` first.

**Verify first**

- `rg -n "font-family|--font-" src/assets/css` for every rule that names a font.
- Which pages use `layout: base`, `page`, `post`, and `next-2027`, so no page is missed.

**Gotchas**

- Caveat has a tuned fallback font in `site.css` so the swap doesn't move text. A new body font needs the same care, or a `font-display` choice that avoids a jump.
- OG images are drawn with Caveat from `src/_config/og-fonts/`. They can stay as they are in this phase.
- `/links/` and the talk slides have their own look. Leave the slides alone.

**Done when:** every page in the sitemap uses the same font, header, and footer, and pa11y and the smoke tests pass.

## Phase 3 — Take the job pitch out of the copy (built)

**Built:** new `siteDescription`, `homeDescription`, feed and `/articles/` description, `/links/` tagline ("Army veteran · Minneapolis") and description. They are drafts in Stefan's voice; he can swap any line. `/resume/`, its schema, and `resume.yaml` keep the job title. The default OG image and its alt keep "I build systems for a living and escape plans for fun." `docs/site-voice.md` cites that line as Stefan's voice, and it is still true until he quits. `humans.txt` "Developer" means who built the site, so it stays.

**Build.** One copy PR. Stefan or inky supplies each new line.

| Where | Today |
| --- | --- |
| `src/_data/meta.js` `siteDescription` | "Army veteran and ServiceNow developer writing about code, work, and life outside both." |
| `src/_data/siteCopy.js` `homeDescription` | "I'm Stefan, a veteran and software developer. Posts, places I've been, and what I'm up to now." |
| `src/_data/meta.js` `opengraph_default_alt` | "Stefan Taitano. I build systems for a living and escape plans for fun." |
| `src/_data/meta.js` `blog.description`, `src/pages/articles.njk` | "Articles about ServiceNow, code, chess, and life outside the browser." |
| `src/_data/links.yaml` `tagline`, `src/pages/links.njk` description | "ServiceNow developer · Minneapolis" |
| `src/_includes/schemas/ProfilePage.njk` | `jobTitle` and two descriptions that say "ServiceNow developer" |
| `src/common/humans.njk` | Check the role line. |
| `/projects/` and `/ai/` intros | Read them against the new framing. Change only what reads as a pitch. |

**Decide with Stefan**

- Does `/resume/` stay as it is, reachable from the footer only, or come down?
- Does Resume stay the second button on `/links/`?

**Gotchas**

- The smoke test pins `homeDescription` word for word. Update it in the same PR.
- The default OG image has the "I build systems…" line drawn into it (`src/_includes/rasa/og-default.njk`). New words mean a new image.

**Done when:** `rg -i "servicenow developer|software developer|hiring" src/_data src/pages src/_includes src/common` returns only `/resume/` data and dated writing.

## Phase 4 — The pages the paragraph opens (checked)

**Checked:** each of the seven links lands on a page whose first screen answers its phrase. No copy change was needed. `/articles/` has no intro under "Posts"; the list is the answer.

**Open:** the "Now" row and the sticker link stay as they are until Stefan decides.

A visitor now lands on these from a phrase in a sentence, not from a list of latest items.

**Build**

- `/articles/`, `/checkins/`, `/now/`, `/chess/`, `/bookshelf/`: read each page's first screen as the answer to the phrase that led there. Fix what doesn't follow. This is mostly intros, so it may fold into Phase 3.
- `/now/` is a five-line snapshot and the home list shows the newest dated note. Decide whether the "Now" row should quote the snapshot instead.
- Decide whether "a sticker machine" should go to the post or to `/projects/`.

**Done when:** Stefan has clicked every link in the paragraph on the live site and each landing makes sense.

## Phase 5 — Clean up what the home page no longer uses (built)

**Built:** everything below is deleted. The check-in tile and `/now` helper tests moved to `test/checkin-tiles.test.js` with the fixture at `test/fixtures/checkin-tiles/`. With the inlined CSS set aside, the built site matched `main` except one blank line in `sitemap.xml`.

Nothing here is visible to a visitor.

**Build**

- Delete the unrouted old home: `src/pages/index.njk`, `src/pages/index.11tydata.js`, `src/_includes/rasa/home.njk`, `stream.njk`, `card-post.njk`, `card-now.njk`, `card-checkin.njk`, and their rules in `site.css`. Grep each before deleting.
- Delete `collections.homeStream`, `buildHomeStream`, and `test/home-stream.test.js` if nothing else reads them.
- Delete the unused `siteCopy` keys: `intro`, `linkLine`, `linkLinePrefix`, `linkLineLabel`, `nowMore`.
- Delete the `.home-row`, `.next-hello`, `.next-notes`, and `.next-rest` rules left in `next-2027.css`.
- Add a Status line to `docs/specs/2027-new-year-refresh.md` saying the home page moved on.

**Gotchas**

- `docs/tabula-rasa-project-plan.md` and the check-in rules name `collections.homeStream`. Update the docs in the same PR.

**Done when:** `npm run check` passes and the built site is byte-for-byte the same as before the cleanup.

---

## Shippable on their own

Each phase ships alone. Phase 3 can go before Phase 2 if the copy is ready first. Phase 5 can go any time after Phase 1.
