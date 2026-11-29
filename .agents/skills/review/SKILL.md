---
name: review
description: Use before asking Stefan to merge a pull request.
---

Follow `.cursor/skills/review/SKILL.md` and `AGENTS.md`. The longer form is `docs/site-loop-project-plan.md`.

Settle content first. Lock copy from inky, alt text from Imogen, and any open fact questions before the build starts.

Scaled review. Copy-only, alt-text-only, or data-only PRs self-check the deploy preview. A PR that touches code, layout, CSS, templates, tests, or config gets a full separate review on the final head.

Security review areas are in `AGENTS.md`: secrets (names only, never values), unsafe embeds or scripts, location or privacy leaks, dependency risks, and missing security headers.

Check the Netlify deploy preview. The six required checks are lint, typecheck, test, build, checkins, and smoke.
