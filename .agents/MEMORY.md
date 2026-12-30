# Project memory (max 250 lines, prune every session)

Updated: 2026-12-29 | Version: 0.0.0 (unreleased) | Phase: 7 (6 postponed)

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

- Phases 3, 4 and 5 done: YouTube merged 2026-12-15 (PR #17), Udemy (ADR 0044) on 2026-12-28.
- Phase 7: welcome page (PR #31) and WCAG audit (PR #32, ADR 0045) done, the audit tested by the
  owner in Chromium on 2026-12-29. Not tried: a real screen reader, the keyboard order in Firefox.
- Performance budgets done (PR #33, ADR 0046): YouTube main-thread use with Dubwave on went
  from 223 to 17 ms/s; `Pace`, geometry before hit tests, sliced shadow root search, e2e budget.
- Vimeo (Phase 5 step 2, PR #19, ADR 0040) and the floating button off the player's buttons
  (PR #20, ADR 0041) merged 2026-12-22 on the owner's word after my real-player checks in
  Chromium (`vimeo.com` and an embed). Firefox checked by the owner on 2026-12-28.
- Target language subtitles read aloud (PR #28, ADR 0042) and Coursera (Phase 5 step 3, PR #29,
  ADR 0043) merged 2026-12-27 after the owner's Chromium run on the real sites.

## Next steps (max 20)

1. Phase 7, Firefox parity: with the prepared Firefox (KNOWLEDGE, "Manual test Firefox"), check the keyboard order
   (ADR 0045) and the main-thread work (ADR 0046) on real YouTube, and step 2. Then docs and privacy policy,
   store assets, 0.1.0. This file's last changes are on local `chore/agents-session-notes`, not pushed: start
   the next branch from it.
   Phase 6 is postponed: the owner has no Netflix, Prime Video or Disney+ account now. Ready for Netflix:
   `~/.cache/dubwave-test/probe-netflix` (measuring extension; the owner presses its button and pastes the
   report). Before 0.1.0, ask whether it ships without these three sites (ADR 0009 lists them).
2. Firefox Cancel check of the host download (owner's Firefox run on Udemy, Coursera and Vimeo passed
   on 2026-12-28).
3. Udemy Business (`<company>.udemy.com`) is not covered (ADR 0044): needs someone with an account.
4. GitHub settings, each with the owner's OK: Pages source "GitHub Actions" (docs.yml), protect
   `main` (squash only, required CI), topics.
5. Phase 7: re-enable the Release workflow (`gh workflow enable release.yml`); the owner disabled
   it on 2026-12-04 so no 0.1.0 release PR opens early. `RELEASE_PLEASE_TOKEN` is already set
   (owner's fine-grained token, check its expiry).
6. Spike still open: Firefox e2e with Playwright.

## Blockers and waiting on owner (max 10)

- Accounts for Netflix, Prime Video and Disney+ (Phase 6).

## Open questions (max 10)

- None.

## Environment status (max 15)

- Host: Arch Linux, Node 24.22, pnpm 12.16.1, podman; Playwright Chromium installed on the host.
- `speech-dispatcher` + `espeak-ng` installed on the host 2026-12-10; Chromium needs
  `--enable-speech-dispatcher` to see the voices (the owner's own Chromium too).
- No mkdocs or actionlint on the host: `make docs` and `make workflows` use containers.
- Remote `origin` on GitHub; secret `RELEASE_PLEASE_TOKEN`; Release workflow disabled; no other
  settings or store accounts yet. Dependabot is active and opens update PRs.

## Session log (max 40)

- 2026-12-17 Owner asked me to run the Vimeo checks myself and to move the floating button off
  the players' buttons (seen on YouTube). Real embed checks over CDP passed (items 11, 12, pause,
  seek, off); `vimeo.com` blocked by Cloudflare. Button fix with hit-testing (ADR 0041) on its
  own branch. Owner asked for both PRs and tests them before accepting: #19 and #20 opened.

- 2026-12-22 Owner asked me to prepare their pending checks, then to run them myself and merge if
  they pass (button confirmed by the owner). Combined build of both PRs; Chromium and Firefox
  profiles prepared. The "error" the owner saw: Vimeo now refuses the embed of 76979871 in any
  Chromium (not Dubwave); checked the embed with 313204479 instead. All Vimeo items passed in
  Chromium; Firefox blocked by Cloudflare. Accepted ADRs 0040 and 0041, merged #19 and #20.

- 2026-12-27 Fixed a test race that left `main` CI red since #20 (PR #27). Owner wants target
  language subtitles read aloud (ADR 0042) and reported Coursera's player structure (`robots.txt`
  keeps me out): generic adapter improved (ADR 0043). Owner merged Dependabot #23-#26, tested in the
  Chromium I prepared (`~/.cache/dubwave-test/abrir.sh`) and OK'd PRs #28 and #29. Merged branches
  deleted. Next: "Next steps" 1.

- 2026-12-28 Udemy: spike on a course preview, owner's console reports from a lecture, ADR 0044, adapter
  with a page script, Vimeo's file reading shared (`caption-files.ts`). Real preview checked in Chromium
  with the fake translator. The flaky `host-download` axe test (also failing on `main`) split in two.
  Owner tested a lecture in the Chromium I left open, accepted ADR 0044 and OK'd the PR and its merge. PR #30 merged, `main` CI
  green. Firefox run on Udemy, Coursera and Vimeo passed (I prepare and open the browser). Owner has no Netflix,
  Prime Video or Disney+ account: Phase 6 postponed, Phase 7 started with the welcome page.

- 2026-12-28 (end) Onboarding merged (PR #31). Accessibility audit found and fixed eight faults that axe does
  not see. Stopped at: owner ended the day before trying it or approving the commit. Next: "Next steps" 1.

- 2026-12-29 Owner's keyboard test failed on YouTube (button 63 Tabs away): `FocusOrder` and ADR 0045, accepted.
  Second test passed; PR #32 merged, `main` CI green. Performance budgets: profiled real YouTube, found and
  fixed two costly searches (PR #33). `main` CI then failed on a real race of PR #32 (Shift right after Tab), fixed in
  PR #34. All merged, `main` CI green. Stopped at: end of the day. Next: "Next steps" 1.

## ADR index

- See `.agents/decisions/README.md`.
