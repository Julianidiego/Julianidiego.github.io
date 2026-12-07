---
name: audit-codebase
description: Perform an evidence-based maintainability, accessibility, and reliability audit of this repository.
argument-hint: "Scope, changed files, or a specific concern"
agent: ask
---

Audit the requested scope: $ARGUMENTS

Follow `.github/copilot-instructions.md`. Inspect relevant implementation and tests before reporting. Do not make changes unless the user explicitly asks for fixes.

Return findings ordered by severity. For each finding include:
- The exact file and line(s).
- A concrete failure scenario and impact.
- Why existing validation does not catch it.
- The smallest safe remediation.

Check semantic HTML and heading/landmark structure, keyboard focus, contrast and reduced motion, responsive layout, safe handling of external data, URL validation, fetch failures, static-site subpath behavior, workflow permissions, bot request etiquette, deterministic deduplication, and unit-test isolation from network access.

Do not report speculative issues as facts, do not claim WCAG conformance without evaluating the relevant criteria, and do not invent performance measurements.
