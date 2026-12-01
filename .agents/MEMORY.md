# Project memory (max 250 lines, prune every session)

Updated: 2026-11-30 | Version: 0.0.0 (unreleased) | Phase: 0 done, waiting for the owner

Live state for the next session. Keep it short and current; git keeps the history.
Decisions go to `.agents/decisions/`, reusable knowledge to `.agents/KNOWLEDGE.md`.

## Current state (max 20)

- Phase 0 (foundation) done on 2026-11-30: WXT + Vue 3 + TypeScript scaffold building MV3 for
  Chromium and Firefox, popup and settings placeholders in English and Spanish, unit tests (100%
  coverage), Playwright smoke and axe specs, agent setup, ADRs 0001-0021, playbooks, docs, CI files.
- Local repository only, branch `main`, no remote (ADR 0020). Commits authored by the owner only.
- Working mode decided by the owner: work phase after phase; the owner says when to continue or stop.

## In progress (max 10)

- Nothing.

## Next steps (max 20)

1. Ask the owner, in Spanish, the two pending questions: Dependabot (exception like ticketboost or
   not configured) and the go-ahead for Phase 1. Then start Phase 1 (design): design tokens, logo and icons,
   HTML mockups in `docs/design/` (popup, settings, onboarding, floating button, overlay single
   and dual, model download progress) for owner approval.
2. Phase 2 starts by deciding ADR 0021 (content script scope) with the owner.
3. Spikes recorded as ADRs: Translator API reachability (Phase 3), Bergamot model source and
   license (Phase 3), Firefox e2e with Playwright (any phase), YouTube volume reset (Phase 4/5).

## Blockers and waiting on owner (max 10)

- Go-ahead for Phase 1 and the Dependabot decision (both asked on 2026-11-30, unanswered).

## Open questions (max 10)

- Dependabot: bot pull requests conflict with the authorship rule; ticketboost needed an
  exception (its ADR 0020). Not configured here until the owner decides.
- Remote repository: the owner creates `scobjuan/dubwave` when ready (public, GPL-3.0).

## Environment status (max 15)

- Host: Arch Linux, Node 24.22, pnpm 12.16.1, podman; Playwright Chromium installed on the host.
- No mkdocs or actionlint on the host: `make docs` and `make workflows` use containers.
- No remote, no secrets, no GitHub settings, no store accounts yet.

## Session log (max 40)

- 2026-11-30 Planning interview with the owner and Phase 0 implemented (6 local commits, make check
  and make e2e green). Stopped at: owner ended the session to continue the next day, before
  answering the Dependabot and Phase 1 questions. Next: "Next steps" 1.

## ADR index

- See `.agents/decisions/README.md`.
