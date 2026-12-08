# Project memory (max 250 lines, prune every session)

Updated: 2026-12-08 | Version: 0.0.0 (unreleased) | Phase: 3 in progress (cache)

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

- Phase 3, in PLAN.md order. Done: engine interface, translation host (ADR 0027), browser
  Translator engine, download card (owner's check 2026-12-04; Chromium installs en-es once for
  both directions, so a second pair may not show it). Bergamot #1-#3 merged on 2026-12-04;
  owner's Firefox check passed on 2026-12-07 (download, check, no card after reload).
- Language detection (#4) and the sweeping checking bar (#5) merged on 2026-12-07.
- Lookahead pipeline: PR #6 (`feat/lookahead-pipeline`) open since 2026-12-08, waiting for the
  owner's manual check and merge. Per-video `Lookahead`, 30 s window, batches of 8.
- Translation cache (ADR 0030) on local branch `feat/translation-cache`, stacked on #6 (not
  pushed): IndexedDB in the host, hash(pair, text) keys, 20,000 lines, nothing stored from
  private windows. make check and 29 e2e green.

## Next steps (max 20)

1. Owner's manual check of PR #6 with real engines (Chromium: browser translator; Firefox:
   Bergamot, `make run-firefox`): fixtures `index.html` with "Translate into" Spanish show Spanish
   lines under the English ones. After the owner merges #6: clean up the branch, rebase
   `feat/translation-cache` on `main`, ask the owner's OK to push it and open its PR.
2. Then tell the user the translation state when no card shows (`Lookahead.state`; unknown
   language too), and a "clear cache" control in settings (privacy pages promise it;
   `TranslationCache.clear()`). Firefox Cancel check still open (throttle the network in the
   background inspector).
3. GitHub settings, each with the owner's OK: Pages source "GitHub Actions" (docs.yml), protect
   `main` (squash only, required CI), topics. Then ADR 0020 applies: short branches and PRs.
4. Phase 7: re-enable the Release workflow (`gh workflow enable release.yml`); the owner disabled
   it on 2026-12-04 so no 0.1.0 release PR opens early. `RELEASE_PLEASE_TOKEN` is already set
   (owner's fine-grained token, check its expiry). Onboarding offers "Allow on all sites" (ADR 0021).
5. Spikes still open: Firefox e2e with Playwright, YouTube volume reset (Phase 4/5).

## Blockers and waiting on owner (max 10)

- Nothing.

## Open questions (max 10)

- Nothing.

## Environment status (max 15)

- Host: Arch Linux, Node 24.22, pnpm 12.16.1, podman; Playwright Chromium installed on the host.
- No mkdocs or actionlint on the host: `make docs` and `make workflows` use containers.
- Remote `origin` on GitHub; secret `RELEASE_PLEASE_TOKEN`; Release workflow disabled; no other
  settings or store accounts yet. Dependabot is active and opens update PRs.

## Session log (max 40)

- 2026-11-30 Planning interview with the owner and Phase 0 implemented (6 local commits, make check
  and make e2e green). Stopped at: owner ended the session to continue the next day, before
  answering the Dependabot and Phase 1 questions. Next: "Next steps" 1.
- 2026-12-02 Owner chose the Dependabot exception (ADR 0022) and did Phase 1 on a design canvas:
  the owner picked the two-voices icon (option B) and approved the design; it was then brought into
  the repository (tokens, fonts, icons, mockups, ADR 0023). Then Phase 2: the owner chose the
  hybrid site access model (ADR 0021); core engine, popup, settings, e2e fixture site. Two manual
  checks by the owner led to fixes (shortcut Alt+Shift+U per ADR 0024, responsive settings with a
  menu button, live popup, fullscreen fallback and its start-during-fullscreen bug, timing sample
  with sound, Firefox install docs). Stopped at: owner ended the day before re-testing native
  fullscreen in Chromium; make check and 15 e2e green. Next: "Next steps" 1.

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
  `feat/translation-cache` (ADR 0030): make check (336 unit) and 29 e2e green. Next: "Next steps" 1.

## ADR index

- See `.agents/decisions/README.md`.
