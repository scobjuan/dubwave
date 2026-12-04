# Project memory (max 250 lines, prune every session)

Updated: 2026-12-03 | Version: 0.0.0 (unreleased) | Phase: 2 done, waiting for the owner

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

- Phase 3. Spikes done: ADR 0027 (Translator API: translation host in offscreen/background page,
  first download needs a click), ADR 0028 (Bergamot: Mozilla CDN, pinned SHA-256, zstd plus a
  bundled decoder, engine shipped in the extension; engine run verified with the owner's OK).
  Built: `TranslationEngine`, fake engine (e2e build only), validated messages, translation host
  (offscreen document on Chromium, background page on Firefox), `offscreen` permission, browser
  Translator engine (production default) and `downloadPair` for click handlers; checked by hand
  in Chromium 157. Download card done: target setting (browser language by default), source
  from the track, availability messages, card per mockup (no Cancel for browser downloads).
  Translations not on screen yet: "Ready. Translating now." waits for the pipeline step.

## Next steps (max 20)

1. Owner tries the download card by hand (a video with a Spanish track, browser in English),
   then chooses the next Phase 3 step: lookahead pipeline and cache wired to the layer (makes
   translations visible), Bergamot (ADR 0028), language detection, popup download card.
   Owner asked to stay strictly within the agreed task: confirm before starting any of them.
2. Onboarding (Phase 7) offers "Allow on all sites" (ADR 0021); until then it lives in settings.
3. Spikes still open: Firefox e2e with Playwright, YouTube volume reset (Phase 4/5).

## Blockers and waiting on owner (max 10)

- Nothing.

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

## ADR index

- See `.agents/decisions/README.md`.
