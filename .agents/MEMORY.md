# Project memory (max 250 lines, prune every session)

Updated: 2026-12-02 | Version: 0.0.0 (unreleased) | Phase: 1 done, waiting for the owner

Live state for the next session. Keep it short and current; git keeps the history.
Decisions go to `.agents/decisions/`, reusable knowledge to `.agents/KNOWLEDGE.md`.

## Current state (max 20)

- Phase 0 (foundation) done on 2026-11-30: WXT + Vue 3 + TypeScript scaffold building MV3 for
  Chromium and Firefox, popup and settings placeholders in English and Spanish, unit tests (100%
  coverage), Playwright smoke and axe specs, agent setup, ADRs 0001-0021, playbooks, docs, CI files.
- Local repository only, branch `main`, no remote (ADR 0020). Commits authored by the owner only.
- Working mode decided by the owner: work phase after phase; the owner says when to continue or stop.
- Dependabot configured with the authorship exception (ADR 0022, RULES.md section 1).
- Phase 1 (design) done on 2026-12-02, approved by the owner: tokens with dark, light, system,
  high-contrast, forced-colors and reduced-motion variants (AA checked by a unit test), Inter and
  Space Grotesk bundled, two-voices mark and icons, mockups in `docs/design/` passing axe, ADR 0023.

## In progress (max 10)

- Nothing.

## Next steps (max 20)

1. Report Phase 1 to the owner and ask, in Spanish, for the go-ahead for Phase 2 (core engine).
2. Phase 2 starts by deciding ADR 0021 (content script scope) with the owner. Build the in-page
   layer, popup, settings and onboarding from `docs/design/` and the tokens; theme setting
   (dark default, light, system) per ADR 0023; inputs use `--dw-color-control-border`.
3. Optional: Firefox `action.theme_icons` if the dark icon is hard to see on dark toolbars.
4. Spikes recorded as ADRs: Translator API reachability (Phase 3), Bergamot model source and
   license (Phase 3), Firefox e2e with Playwright (any phase), YouTube volume reset (Phase 4/5).

## Blockers and waiting on owner (max 10)

- Go-ahead for Phase 2.

## Open questions (max 10)

- Remote repository: the owner creates `scobjuan/dubwave` when ready (public, GPL-3.0).

## Environment status (max 15)

- Host: Arch Linux, Node 24.22, pnpm 12.16.1, podman; Playwright Chromium installed on the host.
- No mkdocs or actionlint on the host: `make docs` and `make workflows` use containers.
- No remote, no secrets, no GitHub settings, no store accounts yet.

## Session log (max 40)

- 2026-11-30 Planning interview with the owner and Phase 0 implemented (6 local commits, make check
  and make e2e green). Stopped at: owner ended the session to continue the next day, before
  answering the Dependabot and Phase 1 questions. Next: "Next steps" 1.
- 2026-12-02 Owner chose the Dependabot exception (ADR 0022) and did Phase 1 on a design canvas:
  the owner picked the two-voices icon (option B) and approved the design; it was then brought into
  the repository (tokens, fonts, icons, mockups, ADR 0023). Stopped at: Phase 1 done, waiting for
  the go-ahead for Phase 2. Next: "Next steps" 1.

## ADR index

- See `.agents/decisions/README.md`.
