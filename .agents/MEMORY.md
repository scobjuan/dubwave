# Project memory (max 250 lines, prune every session)

Updated: 2026-12-15 | Version: 0.0.0 (unreleased) | Phase: 5 paused for reliability fixes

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
- `fix/reliable-dub` (local, includes `chore/agents-session-notes`, NOT pushed): 6 fix commits,
  ADRs 0035-0038 `proposed`, make check and 42 e2e green.
- Blocking: Mozilla's CDN answers 406 to "Chrome" User-Agents, so Bergamot cannot download in
  Chromium browsers (Brave and the window fallback fail there). GCS registry spike done, needs a
  host permission (KNOWLEDGE, Mozilla CDN gotcha). Never spoof the User-Agent.

## Next steps (max 20)

1. Ask the owner (owner asked to be asked on 2026-12-16) how to get Bergamot models in Chromium:
   (a, recommended) GCS source + fixed host permission in the Chromium build only, Firefox keeps
   Mozilla's CDN; (b) GCS + permission for both browsers; (c) optional permission requested when
   "Use Dubwave's translator" is clicked (via the window, content scripts cannot request);
   (d) none: hide Bergamot in Chromium, Brave stays without translation. Any option needs an ADR
   superseding the source part of ADR 0028, a privacy page update (en and es) and gzip
   decoding (`DecompressionStream('gzip')`) with the pinned decompressed hashes.
2. Then ask the owner to accept ADRs 0035-0038, run the manual check on Windows/Chrome (pause and
   play, dense automatic captions) and Brave, and OK pushing `fix/reliable-dub` with its PR.
3. Phase 5 step 2, Vimeo (PLAN order): spike on how the Vimeo player delivers captions, short
   ADR, `feat/vimeo-adapter` from `main` once the fixes are merged.
4. Then Coursera and Udemy (Phase 5 order).
5. GitHub settings, each with the owner's OK: Pages source "GitHub Actions" (docs.yml), protect
   `main` (squash only, required CI), topics.
6. Phase 7: re-enable the Release workflow (`gh workflow enable release.yml`); the owner disabled
   it on 2026-12-04 so no 0.1.0 release PR opens early. `RELEASE_PLEASE_TOKEN` is already set
   (owner's fine-grained token, check its expiry). Onboarding offers "Allow on all sites" (ADR 0021).
7. Spike still open: Firefox e2e with Playwright.

## Blockers and waiting on owner (max 10)

- Owner's choice on the Bergamot model source for Chromium (Next steps 1).
- Owner's OK to push `fix/reliable-dub` and open its PR.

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

## ADR index

- See `.agents/decisions/README.md`.
