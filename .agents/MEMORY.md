# Project memory (max 250 lines, prune every session)

Updated: 2026-12-10 | Version: 0.0.0 (unreleased) | Phase: 4 in progress (speech engine)

Live state for the next session. Keep it short and current; git keeps the history.
Decisions go to `.agents/decisions/`, reusable knowledge to `.agents/KNOWLEDGE.md`.

## Current state (max 20)

- Phase 0 (foundation) done on 2026-11-30: WXT + Vue 3 + TypeScript scaffold building MV3 for
  Chromium and Firefox, popup and settings placeholders in English and Spanish, unit tests (100%
  coverage), Playwright smoke and axe specs, agent setup, ADRs 0001-0021, playbooks, docs, CI files.
- Public repo github.com/scobjuan/dubwave since 2026-12-04. Owner chose branches and PRs (ADR 0020)
  from now on; every push and PR needs the owner's OK. Owner-only authorship.
- Owner works phase after phase and says when to continue. Dependabot exception: ADR 0022.
- Phase 1 (design) done on 2026-12-02, approved by the owner: tokens with dark, light, system,
  high-contrast, forced-colors and reduced-motion variants (AA checked by a unit test), Inter and
  Space Grotesk bundled, two-voices mark and icons, mockups in `docs/design/` passing axe, ADR 0023.
- Phase 2 (core engine) done on 2026-12-02: site access per ADR 0021 (hybrid), video detection,
  text track adapter, shadow-root layer with floating button, fullscreen (all kinds), settings,
  popup and settings pages (responsive), Alt+Shift+U (ADR 0024, Dark Reader uses Alt+Shift+D),
  123 unit tests, 15 e2e specs (timing sample with sound, fullscreens, axe). No translation yet.
- Owner's manual checks (2026-12-02, 12-03) led to fixes: shortcut clash (Alt+Shift+U), Firefox
  "corrupt" (use a temporary add-on), responsive settings with a menu button, live popup, start
  during fullscreen, and video-element fullscreen now in the top layer with the Dubwave style
  (ADR 0025; native track only as fallback), confirmed by the owner on 2026-12-03. Owner runs
  Arch Linux Chromium 157. Firefox manual run passed on 2026-12-03: site permission from the
  popup, "Change shortcut" link, fullscreen (plain, player, video element) and Alt+Shift+U.
- Firefox toolbar icon per theme (ADR 0026), confirmed by the owner on 2026-12-03.

## In progress (max 10)

- Phase 3 (translation) merged to `main` on 2026-12-10 (PR #10). Owner's Firefox Cancel check of
  the host download is still open (throttle the network in the inspector).
- Phase 4 step 1, system speech engine, on `feat/speech-engine`: `SpeechEngine` interface and
  `SystemSpeechEngine` (ADR 0031, proposed), unit tested, not wired yet. Not pushed.

## Next steps (max 20)

1. Owner installs system voices (`sudo pacman -S speech-dispatcher espeak-ng`), then run the
   real-voice spike in Chromium 157 and Firefox 160 (scratch script: list voices, `speak()` with
   and without user activation, end events, spoken time per character at rate 1 and 1.5) and
   accept ADR 0031 with the results. Then, with the owner's OK, push `feat/speech-engine` and open
   its PR.
2. Phase 4 per PLAN order after the engine: voice picker (settings `voice` per target language,
   "Test voice", popup Voice and Dub/Both mode, per the Phase 1 mockups), scheduler (fit up to
   1.5x, chaining, stale lines dropped, ADR 0007; duration estimate calibrated from spoken
   times), ducking (ADR 0006, 15% default, level setting), seek/pause/rate/buffering. Notices:
   no local voice for the language; "click the video to hear the voice" on `not-allowed`.
3. GitHub settings, each with the owner's OK: Pages source "GitHub Actions" (docs.yml), protect
   `main` (squash only, required CI), topics.
4. Phase 7: re-enable the Release workflow (`gh workflow enable release.yml`); the owner disabled
   it on 2026-12-04 so no 0.1.0 release PR opens early. `RELEASE_PLEASE_TOKEN` is already set
   (owner's fine-grained token, check its expiry). Onboarding offers "Allow on all sites" (ADR 0021).
5. Spikes still open: Firefox e2e with Playwright, YouTube volume reset (Phase 4/5).

## Blockers and waiting on owner (max 10)

- No system voices on the owner's host: Speech Dispatcher is not installed, so the real-voice
  check of Phase 4 waits for the owner to install it (needs sudo).

## Open questions (max 10)

- Nothing.

## Environment status (max 15)

- Host: Arch Linux, Node 24.22, pnpm 12.16.1, podman; Playwright Chromium installed on the host.
- No `speech-dispatcher` on the host (2026-12-10): browsers list no system voices.
- No mkdocs or actionlint on the host: `make docs` and `make workflows` use containers.
- Remote `origin` on GitHub; secret `RELEASE_PLEASE_TOKEN`; Release workflow disabled; no other
  settings or store accounts yet. Dependabot is active and opens update PRs.

## Session log (max 40)

- 2026-11-30 to 12-02 Planning, Phase 0, Phase 1 on a design canvas (two-voices icon, ADR 0023) and
  Phase 2 (ADRs 0021, 0024), with fixes from two manual checks by the owner.

- 2026-12-03 Owner re-tested fullscreen: lines showed in video-element fullscreen but without the
  Dubwave style. Spike proved a popover shown after fullscreen draws above the video (Chromium 157,
  Firefox 159); implemented (ADR 0025), e2e now checks the top layer. make check and 15 e2e green.
  Owner re-tested and confirmed it works, then passed a full Firefox manual run (permissions from
  the popup, shortcut link, every fullscreen). Owner asked for an icon per toolbar theme before
  Phase 3: light icon for dark Firefox toolbars (ADR 0026). Phase 3 spikes: ADR 0027 accepted,
  ADR 0028 accepted after the owner-approved engine run. Translation host and engine interface
  built (fake engine in e2e), then the browser Translator engine; then the full download card
  (owner's option 1). make check and 20 e2e green. Next: "Next steps" 1.

- 2026-12-04 Owner asked to pause Phase 3 and upload the work to GitHub: make check green, history
  audited (owner-only authorship, no secrets), public repo created, `main` pushed; CI green (20 e2e),
  Release failed (no token); owner added the token, then chose to disable Release until Phase 7.
  Owner chose branches and PRs from now on. Next: "Next steps" 1.

- 2026-12-04 (later) Owner checked the download card by hand. Started Bergamot PR 1 per PLAN order
  (owner: do not ask which step is next). Engine files fetched and verified; the e2e found the
  missing WASM CSP, fixed with ADR 0029 (accepted by the owner); branch pushed, PR opened. Next: "Next steps" 1.

- 2026-12-04 (night) PRs #1, #2 and #3 merged by the owner (Bergamot engine, model manager,
  wiring); I delete merged branches. make check, 24 e2e and CI green. Stopped at: owner ended the
  session before the manual Firefox check of the Bergamot card. Next: "Next steps" 1.

- 2026-12-07 Language detection per PLAN order on `feat/language-detection`: `SourceLanguage`,
  adapter sample and `<track>` load, controller wiring, docs, undeclared-language e2e. make check
  (303 unit) and 25 e2e green. Owner's Firefox run: detection and Bergamot download pass; the
  still checking bar looked frozen, so it now sweeps (`fix/checking-motion`, owner's choice).
  Next: "Next steps" 1.
- 2026-12-07 (later) PRs #4 and #5 merged by the owner, branches deleted. Lookahead pipeline on
  `feat/lookahead-pipeline`: make check (318 unit) and 28 e2e green. Next: "Next steps" 1.
- 2026-12-08 Owner OK'd pushing the lookahead: PR #6 opened. Translation cache per PLAN order on
  `feat/translation-cache` (ADR 0030): make check (336 unit) and 29 e2e green. Owner approved the
  Phase 3 states design (canvas); part 1, pairs and storage in Settings, on `feat/pair-list`;
  part 2, notices on the video, on `feat/translation-state`: make check (369 unit) and 32 e2e
  green. Owner OK'd pushing: PRs #7, #8, #9 opened, CI green. Next: "Next steps" 1.

- 2026-12-09 Owner merged #6-#9, but #7-#9 landed in their stacked bases, not `main`. Rebuilt them
  on `main` as `feat/phase3-finish` (same tree that passed CI); owner OK'd pushing it and opening
  its PR. Owner ended the session with a shutdown. Next: "Next steps" 1.
- 2026-12-10 Owner merged PR #10 (Phase 3 to `main`); deleted the merged and stacked branches.
  Phase 4 per PLAN order: system speech engine on `feat/speech-engine` (ADR 0031 proposed). Spike
  found no system voices on the host (no Speech Dispatcher). Next: "Next steps" 1.

## ADR index

- See `.agents/decisions/README.md`.
