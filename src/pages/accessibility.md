---
title: 'Accessibility Statement'
description: 'How I test this site for accessibility and where to report a problem.'
date: "Last Modified"
permalink: /accessibility/index.html
layout: page
---

If you have trouble using this site, email me at [{{ meta.creator.email }}](mailto:{{ meta.creator.email }}) or [open a GitHub issue](https://github.com/stefanintech/stefantaitano-com/issues). I generally reply within a week. {id=feedback}

## Conformance status

The [Web Content Accessibility Guidelines (WCAG)](https://www.w3.org/WAI/standards-guidelines/wcag/) define three levels of conformance: A, AA, and AAA.

This site is built on the [Eleventy Excellent](https://github.com/madrilene/eleventy-excellent) starter, which is **intended** to support WCAG 2.1 Level AA. My **content and customizations** can affect how well that holds in practice, so I do not claim guaranteed compliance with any specific legal standard—only that I work toward the same goals and welcome corrections.

## Testing

The project includes **pa11y-ci** for automated checks. From the repository you can run `npm run test:a11y` after a local build setup (see `package.json` and `src/_data/meta.js` for configured paths). Automated tests do not catch every issue; manual testing and real-user feedback still matter.

---

*Last updated: {{ page.date | formatDate('MMMM D, YYYY') }}*
