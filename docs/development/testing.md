# Testing

- **Unit tests**: Vitest with happy-dom and the WXT fake browser, in `tests/unit/`.
  Coverage of `src/` (entrypoints excluded) must stay at 90% or more for lines,
  branches, functions and statements.
- **E2E tests**: Playwright in `e2e/specs/`, with the unpacked Chromium build loaded in a
  persistent context (`e2e/support/extension.ts`). Every user interface is scanned with
  axe for WCAG 2.2 AA.
- **Site adapters** are tested against recorded fixtures (subtitle payloads and minimal
  page markup), never against live paid services. Before each release the owner runs the
  manual checklist on the real sites.
- **Static checks**: ESLint (strict type-checked), Stylelint, Prettier, vue-tsc, the
  Mozilla add-on linter, bundle budgets and the project rule guards.
