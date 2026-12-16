# Find something on stefantaitano.com

**Status** Stefan chose A on 16 December 2026. Issue #151 covers the implementation. Phase 2.1 stands alone. Filtering follows in a separate session.

Someone who remembers a subject can reach the right page from Home on a phone or keyboard.

**Cut** Shortcuts, overlays, full-text indexing, third-party search and wider coverage can wait.

## Existing files

| File | Use |
| --- | --- |
| `src/pages/next-2027/index.njk`, `src/assets/css/rasa/home.css` | Keep the letter, artwork, disclosure and latest link. |
| `src/_layouts/rasa.njk`, `src/assets/css/rasa/` | Use the base layout, both themes and the inline CSS bucket. |
| `src/_config/collections.js`, `src/pages/articles.njk`, `src/posts/` | Follow Posts order and canonical links. Keep selection reusable for Timeline. |
| `src/talks/`, `src/pages/projects.njk`, `src/_data/projects.yaml` | Verify the talk and Projects overview. |
| `src/now-entries/`, `src/pages/next-2027/now-archive.njk` | Check the archive fragment with `nowAnchor`. |

## Standing rules

Keep existing URLs and native navigation. Use approved labels verbatim. All phases use local content and need no external endpoints. Keep ordinary HTML links available if scripts fail. Load search assets only on `/search/`.

## 2.0 Choose the placement

- **Build** Compare current Home, A beside Poke around and B inside it.
- **Verify first** Check 390 and 1440 px, both themes, keyboard, tap and zoom.
- **Gotchas** B takes another action to discover.
- **Done when** Stefan selects the placement and labels. A is approved.

## 2.1 Browse public destinations

- **Build** Put the magnifier and Search link beside Poke around. Render grouped links at `/search/` for public posts, the RubyConf 2026 talk, Projects and Nintendo Switch 2.
- **Verify first** Check canonical routes and `/now/archive/#now-2026-11-28-switch-2`. Fail on missing targets, ambiguous fragments or duplicate destinations.
- **Gotchas** RubyConf has a post and a talk. Sticker Machine has an article. Projects has no heading anchors. Same-day notes need distinct slugs. Allow only public titles, types, paths, dates and reviewed notes or keywords. Exclude drafts, private, excluded and future posts, raw content, check-ins, books and other notes.
- **Done when** The list works without JavaScript, Search wraps at zoom, and the latest link appears only while closed. Tests cover exclusions and sitemap eligibility.

## 2.2 Filter on device

- **Build** Enhance the list when ready. Match titles and keywords case-insensitively, normalize punctuation and whitespace, and rank title matches first. Label the field, announce counts politely, keep focus and offer clear and no-match guidance.
- **Verify first** Check empty, mixed-case, punctuation and impossible queries. Clearing restores all groups.
- **Gotchas** Keep terms out of requests, URLs, storage and analytics. Destination visits still use normal hosting logs.
- **Done when** Sticker machine, Rails and Switch 2 reach their destinations and RubyConf finds both pages. Blocked scripts leave the list usable.

## 2.3 Verify and ship

- **Build** Check the complete experience on the deploy preview.
- **Verify first** Run full checks and Pa11y including Search. Check Back, keyboard, VoiceOver, both themes, 200% zoom, scripts off, network and storage.
- **Gotchas** Compare Home to Now before and after. Aim for under 100 ms from typing to visible results on throttled mobile.
- **Done when** Independent review is clean, Stefan approves merge and the live routes are verified. Revert the page and Home link together if needed.
