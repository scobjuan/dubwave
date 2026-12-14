# Project memory (max 250 lines, prune every session)

Updated: 2026-12-14 | Version: 0.0.0 (unreleased) | Phase: 5 in progress (site adapters)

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
- Phase 4 (dubbing) complete: speech engine, voice picker, scheduler and ducking merged to `main`
  by 2026-12-14 (PRs #13-#16); owner's manual runs passed in Chromium and Firefox.
- Phase 5 step 1, YouTube, on `feat/youtube-adapter` (not pushed): ADR 0033 proposed; adapter
  registry; YouTube page script (main world, json3 from the player's own requests, captions on and
  off through the player API, navigation), `YoutubeSource`, page script registration and
  `activeTab` injection, YouTube-like fixture and e2e spec, docs and manual checklist. make check
  green (505 unit); full e2e green except the host-download checking specs, which also fail on
  `main` under load (load average about 5 on 2026-12-14).

## Next steps (max 20)

1. Owner's manual run on real YouTube with the production build: captions read and hidden,
   automatic captions, next video, dub, and whether the player puts the volume back while
   ducking (ADR 0033 point 6; if it does, add the `volumechange` re-apply). Then the owner decides
   on ADR 0033 and the push of `feat/youtube-adapter`.
2. Rerun the host-download specs on a quiet machine before the push.
3. Then Vimeo, Coursera, Udemy (Phase 5 order).
4. GitHub settings, each with the owner's OK: Pages source "GitHub Actions" (docs.yml), protect
   `main` (squash only, required CI), topics.
5. Phase 7: re-enable the Release workflow (`gh workflow enable release.yml`); the owner disabled
   it on 2026-12-04 so no 0.1.0 release PR opens early. `RELEASE_PLEASE_TOKEN` is already set
   (owner's fine-grained token, check its expiry). Onboarding offers "Allow on all sites" (ADR 0021).
6. Spike still open: Firefox e2e with Playwright.

## Blockers and waiting on owner (max 10)

- Chromium bug found in the YouTube manual run (2026-12-14): the card's page download does not
  serve the translation host (per-origin Translator availability), and an offscreen document
  created right after browser start has no `Translator` (KNOWLEDGE). Needs a new ADR superseding
  part of ADR 0027; proposed fix: the card's Download opens an extension window where the click
  downloads, and the host recreates the offscreen document when `Translator` is missing. Waiting on
  the owner's choice after the manual run.

## Open questions (max 10)

- Nothing.

## Environment status (max 15)

- Host: Arch Linux, Node 24.22, pnpm 12.16.1, podman; Playwright Chromium installed on the host.
- `speech-dispatcher` + `espeak-ng` installed on the host 2026-12-10; Chromium needs
  `--enable-speech-dispatcher` to see the voices (the owner's own Chromium too).
- No mkdocs or actionlint on the host: `make docs` and `make workflows` use containers.
- Remote `origin` on GitHub; secret `RELEASE_PLEASE_TOKEN`; Release workflow disabled; no other
  settings or store accounts yet. Dependabot is active and opens update PRs.

## Session log (max 40)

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
  Phase 4 per PLAN order: system speech engine on `feat/speech-engine` (ADR 0031 proposed). Owner
  installed Speech Dispatcher; audible spike (owner's OK) found Firefox marks its voices not
  local (fixed) and Chromium needs a switch on Linux. make check green. Owner ended the session with a shutdown before
  answering on ADR 0031 and the push. Next: "Next steps" 1.

- 2026-12-12 Owner accepted ADR 0031 and OK'd PR #13; merged #11, #12 (rebased by Dependabot after
  a lockfile conflict, on the owner's OK) and #13. Voice picker on `feat/voice-picker` (owner
  chose voice + variant lists). Owner merged #14; dub scheduler on `feat/dub-scheduler`
  (ADR 0032 proposed). Owner tested the dub in a Chromium I prepared, merged #15; ducking on
  `feat/ducking`. Owner's manual runs passed in Chromium and Firefox; owner accepted ADR 0032 and
  OK'd pushing `feat/ducking` with its PR. Next: "Next steps" 1.

- 2026-12-14 Owner merged #16 (ducking); branch deleted, `main` updated over HTTPS. Phase 5 per
  PLAN order: YouTube spike (player's timedtext needs `pot`), ADR 0033 proposed, adapter registry
  and the YouTube adapter on `feat/youtube-adapter`. Next: "Next steps" 1.

## ADR index

- See `.agents/decisions/README.md`.
