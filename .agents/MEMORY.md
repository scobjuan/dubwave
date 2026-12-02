# Project memory (max 250 lines, prune every session)

Updated: 2026-12-02 | Version: 0.0.0 (unreleased) | Phase: 1 (design) in progress

Live state for the next session. Keep it short and current; git keeps the history.
Decisions go to `.agents/decisions/`, reusable knowledge to `.agents/KNOWLEDGE.md`.

## Current state (max 20)

- Phase 0 (foundation) done on 2026-11-30: WXT + Vue 3 + TypeScript scaffold building MV3 for
  Chromium and Firefox, popup and settings placeholders in English and Spanish, unit tests (100%
  coverage), Playwright smoke and axe specs, agent setup, ADRs 0001-0021, playbooks, docs, CI files.
- Local repository only, branch `main`, no remote (ADR 0020). Commits authored by the owner only.
- Working mode decided by the owner: work phase after phase; the owner says when to continue or stop.
- Dependabot configured with the authorship exception (ADR 0022, RULES.md section 1).

## In progress (max 10)

- Phase 1 design drafted on a design canvas in the owner's web account,
  as the owner asked: validate there first, then bring it into the repository. Direction chosen by
  the owner: minimal dark with one vivid accent. Draft: mint accent #2EE6B8 (light theme #0A7D63),
  neutrals #0E1116/#161A21/#1E232C/#2A303B, Space Grotesk headings + Inter body (to be bundled),
  four-bar wave mark. Boards: tokens, popup, player (floating button + single/dual overlay),
  settings, onboarding, model download states.

## Next steps (max 20)

1. Get the owner's feedback on the design canvas; apply changes there until approved.
2. After approval: write the tokens as CSS custom properties (light, dark, high contrast), the
   icons (16, 32, 48, 128 px) in `public/icon/`, and static HTML mockups in `docs/design/`; ADR for
   the bundled fonts. Sample subtitle lines in committed mockups must be English (RULES 1.3).
3. Phase 2 starts by deciding ADR 0021 (content script scope) with the owner.
4. Spikes recorded as ADRs: Translator API reachability (Phase 3), Bergamot model source and
   license (Phase 3), Firefox e2e with Playwright (any phase), YouTube volume reset (Phase 4/5).

## Blockers and waiting on owner (max 10)

- Approval of the Phase 1 design canvas.

## Open questions (max 10)

- Design canvas: private, in the owner's web account; the owner has the link (not recorded here, RULES 1.2).
- Remote repository: the owner creates `scobjuan/dubwave` when ready (public, GPL-3.0).

## Environment status (max 15)

- Host: Arch Linux, Node 24.22, pnpm 12.16.1, podman; Playwright Chromium installed on the host.
- No mkdocs or actionlint on the host: `make docs` and `make workflows` use containers.
- No remote, no secrets, no GitHub settings, no store accounts yet.

## Session log (max 40)

- 2026-11-30 Planning interview with the owner and Phase 0 implemented (6 local commits, make check
  and make e2e green). Stopped at: owner ended the session to continue the next day, before
  answering the Dependabot and Phase 1 questions. Next: "Next steps" 1.
- 2026-12-02 Owner chose the Dependabot exception (ADR 0022, committed) and started Phase 1 with a
  design canvas for validation before any repository change. Stopped at: canvas drafted, waiting
  for the owner's feedback. Next: "Next steps" 1.

## ADR index

- See `.agents/decisions/README.md`.
