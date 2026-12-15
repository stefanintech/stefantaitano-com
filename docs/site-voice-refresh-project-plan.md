# Site voice refresh project plan

**Status:** Phase 1 approved. Phases 2 and 3 follow in order after production verification and separate approval to proceed.

Update the site with approved privacy, factual, and voice edits in three independently shippable phases.

**Cut:** Redesign, new features, external copies, and changes to history or caches.

| Existing route | What it continues to handle |
| --- | --- |
| Post collection and templates | Article pages, stable URLs, and metadata |
| Now collection and archive template | Dated notes, display order, and anchors |
| Feed templates | Full article bodies and stable IDs |
| Default social image template | Generated SVG and PNG |

Work on one PR at a time. Use approved copy verbatim. Run the local gate and require passing CI on the exact final head, with independent review as applicable on that same head. Verify the actual deploy preview with phone and desktop proof. Get separate explicit merge approval and verify production before starting the next phase. No new endpoints are required.

## Phase 1 — Privacy cleanup

**Build:** Edit four posts and selected dated Now notes, give one archive follow-up a neutral label and anchor, and remove the default social subtitle.

**Verify first:** Check existing article URLs and feed IDs, the archive sort tie-break, and social image generation.

**Gotchas:** Preserve dates, same-day order, unrelated copy and links, and the existing social image styling. Update affected internal links without a compatibility alias.

**Done when:** Approved edits render on existing routes, both feeds carry the full edited articles with stable IDs, the sitemap is unchanged, archive anchors resolve, and both social image formats reflect the subtitle removal.

## Phase 2 — Current facts

**Build:** Correct current facts on Chess, Check-ins, AI, Now, and the résumé.

**Verify first:** Confirm each fact and affected link before settling copy.

**Gotchas:** Keep dated archive material and unrelated page copy intact.

**Done when:** The five pages reflect the approved facts and pass the release checks above.

## Phase 3 — Current voice

**Build:** Pilot the voice refresh on Projects, then apply the remaining approved current-page edits.

**Verify first:** Review the Projects pilot before applying the remaining edits.

**Gotchas:** Preserve confirmed facts, links, and existing layouts.

**Done when:** The pilot and remaining edits match approved copy and pass the release checks above.
