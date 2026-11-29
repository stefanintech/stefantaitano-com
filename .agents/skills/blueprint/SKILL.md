---
name: blueprint
description: Use when a feature is big enough to need a plan before code.
---

Bigger features follow `.cursor/rules/phased-features.mdc` and `docs/phased-feature-plans.md`. `AGENTS.md` points at both.

Agree the outcome, what not to build, and which existing files to extend. Write `docs/<feature>-project-plan.md` (or update one that already exists) before the first implementation commit. One phase per session. Commit at the end. Do not start the next phase unless Stefan says to. When it ships, leave the plan in `docs/` and add a short Status note at the top.

Small work skips the plan. The skip list is in `.cursor/rules/phased-features.mdc`, `docs/phased-feature-plans.md`, and the last paragraph of `AGENTS.md`.

`docs/specs/done-archive.md` is separate. When a spec in that folder ships, add one row and leave the spec file where it is.
