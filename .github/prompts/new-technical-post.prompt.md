---
name: new-technical-post
description: Draft and validate an original Spanish technical essay for this editorial site.
argument-hint: "Topic, intended reader, and any source material"
agent: ask
---

Write an original Spanish-language essay for the static publication in this repository.

Requirements:
- Follow `.github/copilot-instructions.md` and the `editorial-engineering` skill.
- Inspect the existing post schema, content renderer, and neighboring essays before editing.
- Create a Markdown file in `posts/` with quoted YAML scalar fields `title`, `date` (`YYYY-MM-DD`), `category`, `summary`, `slug`, and `reading_time` (`N min`).
- Explain the problem, assumptions, mechanism, trade-offs, failure modes, and practical verification. Prefer precise examples to generic claims.
- Do not invent personal experience, benchmarks, citations, customer outcomes, or deployments. Clearly label estimates and unknowns.
- Link primary sources for factual claims; do not reproduce long passages from external sources.
- Use only Markdown supported by `js/content-engine.js`; do not embed raw HTML or scripts.
- Add the post to `data/posts.json` with matching slug, title, date, category, summary, reading-time estimate, and a short tag list.
- Update only the directly relevant tests or index data. Run `npm test` and verify the new post parses and renders safely.

Topic and reader: $ARGUMENTS
