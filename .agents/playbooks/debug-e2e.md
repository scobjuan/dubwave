---
title: Debug a failing e2e test
when: A Playwright spec fails locally or in CI.
---

# Debug a failing e2e test

1. CI: download the `playwright-report` artifact and open the trace
   (`pnpm exec playwright show-trace trace.zip`).
2. Locally: `make build`, then `pnpm e2e e2e/specs/<file> --debug` or `make e2e-ui`.
3. A stale build is the most common cause: the fixture loads `.output/chrome-mv3`, so
   rebuild after every source change.
4. Extension pages: open `chrome-extension://<id>/<page>.html`; the id comes from the
   background service worker URL (see `e2e/support/extension.ts`).
5. Prefer role and label selectors; wait for state, never for time.
6. Flaky test: fix the cause. Never add retries or sleeps to hide it.
7. Record the root cause in KNOWLEDGE "Testing learnings" if it can happen again.
