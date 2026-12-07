---
name: editorial-engineering
description: Build and maintain the portfolio's restrained editorial UI, static publication system, project records, and ethical data curation.
---

# Editorial engineering skill

Use this skill when adding or changing pages, essays, project records, filters, styling, or the idea-curation pipeline in this repository.

## Before editing

1. Read `.github/copilot-instructions.md`.
2. Inspect the page, renderer, tests, and data schema involved in the change.
3. Keep the site static, dependency-light, usable under GitHub Pages, and consistent with the shared masthead/navigation/colophon.

## Design and accessibility invariants

- Preserve the warm paper, ink, muted text, and single cobalt accent palette. Do not introduce gradients, glass effects, large radii, decorative shadows, emoji, or generic floating cards.
- Use serif text for sustained reading and monospace for dates, version numbers, tags, and telemetry. Use thin or double rules to express hierarchy rather than decoration.
- Keep the asymmetrical main-column/metadata-rail layout on wide screens and reflow it before the columns become cramped.
- Use semantic landmarks, one page `h1`, descriptive link text, explicit form labels, visible keyboard focus, reduced-motion handling, and polite live status for dynamic results.
- Meet the WCAG AAA contrast target for normal text (7:1) and large text (4.5:1); verify actual foreground/background pairs rather than relying on color names.

## Content and data

- Keep project details evidence-based. Distinguish public repositories from author-provided project scope, prototypes, plans, and measured outcomes.
- Never invent metrics, customers, deployment claims, citations, completed education, or credentials.
- Keep project records in `data/projects.json` and post metadata in `data/posts.json`; validate records before rendering.
- Render untrusted or external values with DOM methods and `textContent`. Never use `innerHTML` for feed or project data.
- Write original essays in `posts/*.md` using the strict frontmatter accepted by `js/content-engine.js`. Do not add raw HTML or unsupported Markdown syntax.

## Automation and testing

- The browser consumes only checked-in JSON. Network harvesting belongs in `scripts/idea_harvester.py` and scheduled GitHub Actions.
- Respect source `robots.txt`, prefer RSS/Atom, request only the fields needed, cap excerpts and retry counts, back off on temporary failures, and preserve canonical source URLs.
- Keep the harvester idempotent and avoid rewriting its output when no new content exists.
- Mock HTTP, sleep, and filesystem boundaries in unit tests. Tests must not depend on network availability.
- Run `npm test` and `python -m unittest discover -s tests -p 'test_*.py' -v` for relevant changes.
