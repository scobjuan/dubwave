# Project memory (max 250 lines, prune every session)

Updated: 2026-12-17 | Version: 0.0.0 (unreleased) | Phase: 5 (Vimeo and button PRs open)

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

- Phases 3 and 4 merged; YouTube (Phase 5 step 1) merged 2026-12-15 (PR #17). Owner's Firefox
  Cancel check of the host download still open.
- Reliability fixes and the Chromium model source (ADR 0039) merged 2026-12-16 (PR #18, owner's
  OK after my real-engine checks in Chromium 157 and Brave 155). Owner accepted ADRs 0035-0039 on
  2026-12-16. No Windows check was possible here.
- PR #19 `feat/vimeo-adapter` (Vimeo adapter, ADR 0040 proposed) and PR #20
  `fix/button-off-player-controls` (floating button moves off the player's own buttons, ADR 0041
  proposed), both from `main`, pushed 2026-12-17 with the owner's OK. Owner tests both before
  accepting the ADRs and merging. Real embed checks passed here (see PR #19); `vimeo.com` and
  Firefox are left to the owner. The second to merge needs a rebase (ADR index).

## Next steps (max 20)

1. Wait for the owner's tests of PRs #19 and #20; fix what they find, then (on their word) accept
   ADRs 0040 and 0041, merge, rebase the other PR, delete the branches and update `main`.
2. Then Coursera (Phase 5 order), from `main` once Vimeo is merged.
3. `host-download.spec.ts` axe test is flaky under load (seen in PR #17 and on 2026-12-16).
4. Then Udemy (Phase 5 order).
5. GitHub settings, each with the owner's OK: Pages source "GitHub Actions" (docs.yml), protect
   `main` (squash only, required CI), topics.
6. Phase 7: re-enable the Release workflow (`gh workflow enable release.yml`); the owner disabled
   it on 2026-12-04 so no 0.1.0 release PR opens early. `RELEASE_PLEASE_TOKEN` is already set
   (owner's fine-grained token, check its expiry). Onboarding offers "Allow on all sites" (ADR 0021).
7. Spike still open: Firefox e2e with Playwright.

## Blockers and waiting on owner (max 10)

- Owner's tests of PRs #19 and #20 and their word on ADRs 0040 and 0041.

## Open questions (max 10)

- Subtitles already in the target language (for example Spanish chosen in Vimeo's CC menu over
  English audio) show but are not spoken (ADR 0032, unit test "does not speak when the subtitles
  are already in the target language"). Asked the owner on 2026-12-17 whether the voice should read
  them; no answer yet. Changing it needs an ADR superseding that part of 0032.

## Environment status (max 15)

- Host: Arch Linux, Node 24.22, pnpm 12.16.1, podman; Playwright Chromium installed on the host.
- `speech-dispatcher` + `espeak-ng` installed on the host 2026-12-10; Chromium needs
  `--enable-speech-dispatcher` to see the voices (the owner's own Chromium too).
- No mkdocs or actionlint on the host: `make docs` and `make workflows` use containers.
- Remote `origin` on GitHub; secret `RELEASE_PLEASE_TOKEN`; Release workflow disabled; no other
  settings or store accounts yet. Dependabot is active and opens update PRs.

## Session log (max 40)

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
  PLAN order: YouTube spike (player's timedtext needs `pot`), adapter registry and the YouTube
  adapter. Owner's manual runs on real YouTube led to fixes: next-video resync, no emojis or
  music notes in the voice, and ADR 0034 (download window, Chromium per-origin Translator).
  Firefox manual checks need a plain Firefox (webdriver flag empties YouTube captions). Owner
  accepted ADR 0033 and 0034, OK'd PR #17 (CI caught a window-retry bug, fixed) and merged it on
  2026-12-15; branch deleted. Owner ended the session. Next: "Next steps" 1.

- 2026-12-15 Owner reported, from another computer: one line in two not dubbed, translation and
  dub dead after pause/play until restart (Windows, Chrome), nothing in Brave, a colleague's
  download stuck at 0%. Found and fixed on `fix/reliable-dub`: late-line drop rule, no time
  limits in host/client/speech, Brave lacks Chrome's TranslateKit, window reported 0% while
  waiting, offscreen creation race, window padding token. Found Mozilla CDN 406 for Chromium;
  GCS spike done. Owner ended the session before choosing (asked to be asked tomorrow) and asked
  for a shutdown. Next: "Next steps" 1.

- 2026-12-16 Owner chose GCS + fixed host permission in the Chromium build only (option a).
  ADR 0039, per-file URL and compression, gzip via `DecompressionStream`, model host kept out of
  the content script registration (Chromium reports it as the whole host). Real download and
  Bergamot translation checked in the Chromium build. make check and 42 e2e green. Owner asked me
  to push, open the PR, run the tests myself and merge if they pass: real-engine runs in Chromium
  and Brave (dense captions, two pauses, all lines spoken), CI green, merged PR #18. Notes on
  local `chore/agents-session-notes` (not pushed). Next: "Next steps" 1.
  Owner accepted ADRs 0035-0039. Phase 5 step 2, Vimeo: spike (player tracks, mode resets,
  detached track parsing in Chromium and Firefox, bot check on `vimeo.com`), ADR 0040, adapter,
  fixture and docs on `feat/vimeo-adapter`; real embed checked headless.

- 2026-12-17 Owner asked me to run the Vimeo checks myself and to move the floating button off
  the players' buttons (seen on YouTube). Real embed checks over CDP passed (items 11, 12, pause,
  seek, off); `vimeo.com` blocked by Cloudflare. Button fix with hit-testing (ADR 0041) on its
  own branch. Owner asked for both PRs and tests them before accepting: #19 and #20 opened.

## ADR index

- See `.agents/decisions/README.md`.
