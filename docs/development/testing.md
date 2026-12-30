# Testing

- **Unit tests**: Vitest with happy-dom and the WXT fake browser, in `tests/unit/`.
  Coverage of `src/` (entrypoints excluded) must stay at 90% or more for lines,
  branches, functions and statements.
- **E2E tests**: Playwright in `e2e/specs/`, with the unpacked Chromium build loaded in a
  persistent context (`e2e/support/extension.ts`). Every user interface is scanned with
  axe for WCAG 2.2 AA. They use the e2e build (`pnpm build:e2e`, output
  `.output/chrome-mv3-e2e`), which differs from production only in two points: it has host
  access to the local fixture site and the in-page layer uses an open shadow root so that
  tests can read it.
- **Fixture site**: `e2e/site/` (plain video with a WebVTT track, a player inside a shadow
  root, an embedded frame), served on `http://127.0.0.1:4310` by `e2e/support/serve-site.mjs`
  with byte-range support so videos can seek. The sample video is synthetic (a plain color clip made with
  ffmpeg); fixtures never contain copyrighted media.
- **Main-thread budget** (ADR 0046): `e2e/specs/performance.spec.ts` profiles the content script on
  a page of 40,000 elements. It may use at most 50 ms of every second, and 50 ms in a row. The
  report shows the measured numbers as annotations.
- **Site adapters** are tested against recorded fixtures (subtitle payloads and minimal
  page markup), never against live paid services. Before each release the owner runs the
  manual checklist on the real sites.
- **Static checks**: ESLint (strict type-checked), Stylelint, Prettier, vue-tsc, the
  Mozilla add-on linter, bundle budgets and the project rule guards.
