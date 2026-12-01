---
id: 0019
title: Testing stack and blocking coverage gates
status: accepted
date: 2026-11-30
---

# 0019. Testing stack and blocking coverage gates

## Context

Regressions on third-party sites are easy to introduce and hard to notice.

## Decision

Vitest with happy-dom and the WXT fake browser for unit tests (coverage of `src/` >= 90%,
entrypoints excluded), Playwright with the unpacked Chromium build for e2e on local fixture pages,
axe on every UI surface, `web-ext lint` on the Firefox build, bundle budgets. Firefox e2e is
evaluated with a spike; until then Firefox is covered by the add-on linter and manual checks.

## Alternatives considered

Lower coverage gates; live-site e2e.

## Consequences

Every change in `src/` ships with tests; a bug fix starts with a failing test.
