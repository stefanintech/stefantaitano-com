---
name: checkin
description: Use when adding, imaging, or publishing a check-in.
---

Follow `.cursor/rules/checkins.mdc`. Plans: `docs/checkins-project-plan.md` and `docs/checkins-map-project-plan.md`.

Never push a check-in before `publishAfter`. That time is 24 hours after the visit, rounded up to the next hour. The rule file has the math.

No people in the note or in photos. Day and night images are clay scenes. Re-encode them with sharp (`npm run checkins:images`) and strip EXIF and GPS. Original photos stay out of the repo.
