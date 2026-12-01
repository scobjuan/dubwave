# Dubwave - Master plan

> Source of truth for scope, specification, decisions and roadmap. Approved by the owner
> on 2026-11-30 after a structured planning interview. Live progress is tracked in
> `.agents/MEMORY.md`; decisions are recorded one per file in `.agents/decisions/`
> (ADRs 0001 to 0021 come from section 2). Change this plan only with owner approval, and
> record the change in an ADR.

## 1. Context

The owner wants a free, modern, accessible browser extension that translates the subtitles of any
web video (English <-> Spanish first) and dubs the video in real time with a synthetic voice. It
must work on any site that shows video, on every major desktop browser, using only free resources.
The project must reuse the agent workflow and standards of `~/projects/ticketboost` (AGENTS.md +
`.agents/`, agents-check guards, commitlint, husky, release-please, MkDocs, owner rules).

Owner / sole author: Juan A. Escobar <scobjuan@gmail.com> (GitHub scobjuan). Local path:
`~/projects/dubwave`. No GitHub remote for now (owner decision). Name checked on 2026-11-30: no
store listing or product named "Dubwave" found ("Dubb" was taken by dubb.com's extension).

Working mode decided by the owner: work phase after phase; the owner says when to continue or stop.
Commits stay local; nothing is pushed.

## 2. Decisions from the planning interview (2026-11-30)

| Topic                    | Decision                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browsers                 | Chromium family (Chrome, Edge, Brave, Opera, Vivaldi) + Firefox desktop, one MV3 codebase. No Safari (paid), no mobile                                                     |
| Distribution             | Chrome Web Store (one-time US$5 fee paid by the owner), Firefox AMO, Edge Add-ons; GitHub release archives                                                                 |
| Videos without subtitles | Not in the MVP. Speech recognition (Whisper on WebGPU, opt-in download) in a later phase                                                                                   |
| Translation              | Hybrid, on-device: Chrome built-in Translator API when present; Bergamot (Firefox Translations models, WASM) fallback with one-time model download. No cloud APIs          |
| Voice                    | Default: system `speechSynthesis`. Optional neural local voices (Piper) in a later phase                                                                                   |
| Original audio           | Ducked to 15% while the dub speaks, restored between lines; level and mute configurable                                                                                    |
| Sync                     | Speed the voice up to 1.5x to fit the cue; if it still does not fit, chain into the next line. Never pause the video, never accumulate delay                               |
| Subtitles                | Own overlay in Shadow DOM, native captions hidden; translated-only or dual mode; size, colors, background, position configurable; works in fullscreen                      |
| MVP sites                | Generic HTML5 (`<video>` + TextTrack/`<track>`), YouTube, Vimeo, Coursera, Udemy, Netflix, Prime Video, Disney+                                                            |
| Paid-site testing        | Recorded fixtures (subtitle payloads + minimal DOM) in CI; manual checklist with the owner's accounts before each release                                                  |
| Activation               | Floating button over detected players + per-site "always on" rule + popup + keyboard shortcut (Alt+Shift+D, remappable)                                                    |
| Languages                | Source auto-detected (declared track language, then on-device detector); target defaults to browser language. UI in English and Spanish. Architecture ready for more pairs |
| Design                   | Design phase first: tokens, light/dark, logo and icon, static HTML mockups in `docs/design/`, owner approval before UI code                                                |
| Stack                    | WXT (Vite, MV3, cross-browser builds), TypeScript strict, Vue 3 for popup/options/onboarding, framework-free TS for the in-page layer                                      |
| License / repo           | GPL-3.0-or-later, public when a remote is created; local only for now                                                                                                      |
| Docs                     | MkDocs Material in `docs/`, GitHub Pages later; privacy policy page in English and Spanish (required by stores)                                                            |
| Accessibility            | WCAG 2.2 AA: full keyboard, visible focus, AA contrast, reduced motion, ARIA, axe in e2e, optional screen-reader announcement of subtitles                                 |
| Privacy                  | Everything runs on the device. No accounts, no telemetry, no analytics, no remote code                                                                                     |

### Non-negotiable rules (from the owner) - copied as-is from ticketboost

These go word for word into `.agents/RULES.md` section 1, `.agents/PLAN.md` and `AGENTS.md`, exactly
as in `~/projects/ticketboost/.agents/RULES.md`:

1. No emojis anywhere: code, comments, docs, agent files, PR titles and bodies, release notes. The
   only exception is commit messages, where Conventional Commits tooling may use them. (enforced)
2. Everything is authored by the developer, Juan A. Escobar, and only by the developer: code, docs,
   commits, branches, pull requests, merges, tags, releases. Never leave a trace of an agent or
   tool: no `Co-Authored-By` trailers, no tool-generated footers or signatures, no tool or vendor
   names in code, comments, docs, commit messages or PR text. This overrides any default
   attribution behavior of the tooling. (enforced)
3. English for code, identifiers, comments, docs, commits, PRs and agent files. The only Spanish
   allowed is user-facing extension text in `_locales/es/` and the Spanish privacy page. Every
   user-facing string exists in English and Spanish. (enforced for translations)
4. Conventional Commits and Semantic Versioning. (enforced by commitlint)

How rule 2 is applied and enforced in this project (same mechanism as ticketboost, ADR 0012 there):

- Git author and committer are always `Juan A. Escobar <scobjuan@gmail.com>` (repo-local git config
  set in Phase 0). No commit ever carries a `Co-Authored-By` or any other trailer, footer,
  tool-generated line or signature, regardless of what the tooling suggests.
- `package.json` `author`, `LICENSE` copyright, docs, README, store listings,
  release notes and changelog name only the owner.
- The only versioned agent entry point is the neutral `AGENTS.md`; tool-specific filenames are local
  symlinks created by `pnpm agents:link` and excluded through `.git/info/exclude`, never committed.
- `scripts/agents-check.mjs` (copied from ticketboost) scans the tree, every commit message
  (commit-msg hook) and PR title/body (CI) for attribution trailers, footers and tool names, matched
  by SHA-256 hashes so the names never appear in plain text in the repository. It runs in
  pre-commit, commit-msg and CI; a finding blocks the commit.
- Phase 0 exit check: `git log --format='%an <%ae>%n%cn <%ce>%n%b'` shows only the owner and no
  trailers, and `pnpm agents:check` reports zero attribution findings.

## 3. Architecture

```
content script (every frame, <all_urls>, isolated world)
  detect/       video discovery: MutationObserver, open shadow roots, SPA navigation, iframes
  adapters/     SubtitleSource per site -> normalized Cue { id, start, end, text, lang }
  overlay/      Shadow DOM subtitle layer, floating button, fullscreen re-parenting
  dub/          scheduler on video.currentTime: seek, pause, playbackRate, buffering, ducking
main-world script (only for sites that need page context)
  hooks for YouTube player response and fetch/XHR interception of TTML/WebVTT (Netflix, Prime, Disney+)
background (service worker on Chromium, event page on Firefox)
  message router, settings, per-site rules, commands (shortcut), model download manager
offscreen document (Chromium) / background page (Firefox)
  translation engines, language detection, WASM workers, TTS with neural voices (later)
ui/ (Vue 3)  popup, options, onboarding
shared/      typed message bus with runtime validation, settings schema, cue model, i18n helpers
```

Key interfaces (designed in Phase 2, extended later):

- `SubtitleSource`: `matches(ctx)`, `load(video): Promise<CueTrack>` or a cue stream, `language`.
- `TranslationEngine`: `isAvailable(pair)`, `prepare(pair, onProgress)`, `translate(batch)`.
  Implementations: `ChromeTranslatorEngine`, `BergamotEngine`. Pipeline translates a lookahead
  window (about 30 s ahead of playback) in batches, cached in IndexedDB by hash(text, pair).
- `SpeechEngine`: `voices(lang)`, `speak(text, { rate, voice })`, `cancel()`. Implementations:
  `SystemSpeechEngine` (MVP), `PiperSpeechEngine` (later).
- Ducking through `HTMLMediaElement.volume` (Web Audio routing would silence cross-origin media).
- Storage: `storage.sync` for settings and site rules, `storage.local` for state, IndexedDB and
  Cache Storage for translation cache and models.
- Budgets (enforced by a size script like ticketboost `scripts/size-check.mjs`): content script
  <= 60 KB gzip; models never bundled, downloaded on demand with progress and integrity check.

Facts to confirm with spikes in Phase 0/2 (each one ends in an ADR): Translator API availability
in the offscreen document; Bergamot model source, size and license (MPL-2.0 is GPL-compatible);
Playwright loading the extension in Firefox (else `web-ext` smoke + manual); Firefox
`data_collection_permissions` manifest key; YouTube volume override behavior during ducking.

## 4. Repository layout and tooling (mirrors ticketboost)

```
AGENTS.md (only versioned agent entry point; other filenames are local symlinks via agents:link)
.agents/ RULES.md PLAN.md MEMORY.md KNOWLEDGE.md decisions/ playbooks/ templates/
src/ entrypoints/ (WXT: background, content, main-world, offscreen, popup, options, onboarding)
src/{detect,adapters,overlay,dub,translate,speech,shared,ui}/
public/_locales/{en,es}/messages.json   tests/unit/   e2e/{specs,support,fixtures,site}/
docs/ (MkDocs, design/ mockups, privacy.md, privacy.es.md)   scripts/   .github/   .husky/
```

Reuse from ticketboost (copy and adapt, do not rewrite):

- `scripts/agents-check.mjs`, `scripts/lib/agents-check-lib.mjs`, `scripts/tests/agents-check-lib.test.mjs`
  (keep `checkCappedFile`, `checkFrontmatter`, `findAttribution`, `findEmojis`, `stripCommitComments`;
  replace `findUntranslated` (gettext) with a check that `_locales/en` and `_locales/es` have the same keys).
- `scripts/agents-link.mjs`, `scripts/size-check.mjs`.
- `.agents/templates/*`, playbooks `start-session.md`, `end-session.md`, `release.md`, `debug-e2e.md`
  (adapted); new playbooks `add-site-adapter.md`, `add-language-pair.md`, `add-ui-string.md`,
  `store-submission.md`, `manual-release-check.md` (paid sites checklist).
- `.editorconfig`, `.prettierrc.json` (no semicolons, single quotes, no trailing commas),
  `eslint.config.mjs` (strict type-checked, jsdoc, simple-import-sort, named exports only; add
  `eslint-plugin-vue`), `.stylelintrc.json`, `commitlint.config.mjs`, `.husky/*`,
  `release-please-config.json` (release-type `node`, version from `package.json`), PR and issue
  templates, `mkdocs.yml`. No `dependabot.yml` until the owner decides on bot pull requests (ADR 0020).
- MEMORY.md and KNOWLEDGE.md structure and caps (250 / 300 lines); KNOWLEDGE replaces
  "GLPI gotchas" with "Browser and site gotchas".

Commit scopes: `detect`, `adapters`, `overlay`, `translate`, `speech`, `dub`, `ui`, `settings`,
`i18n`, `a11y`, `design`, `e2e`, `ci`, `docs`, `agents`, `deps`, `release`, `main` (release commits).

Quality gates (same as ticketboost): Vitest + happy-dom coverage >= 90%; Playwright e2e on a local
fixture site with the unpacked extension (Chromium in CI; Firefox per Phase 0 spike); axe on popup,
options and overlay; `web-ext lint`; `tsc` and `vue-tsc`; bundle budget; MkDocs `--strict`;
actionlint. Every change in `src/` ships with tests; a bug fix starts with a failing test.

CI (`.github/workflows`, committed now, active when a remote exists): `ci.yml` (conventions,
lint, types, unit, builds for chrome and firefox, budget, web-ext lint, e2e, docs, actionlint),
`release.yml` (release-please; on release: chrome zip, firefox zip and AMO source zip), `docs.yml`.

## 5. Roadmap (each phase: green checks, updated MEMORY, report to owner, owner decides to continue)

- **Phase 0 - Foundation.** `git init -b main`, local user Juan A. Escobar / scobjuan@gmail.com, no
  remote. WXT + Vue + TS scaffold, tooling and hooks above, agent setup (AGENTS.md, RULES, PLAN from
  this document, MEMORY, KNOWLEDGE, ADRs 0001-00NN from section 2, playbooks, templates, guards),
  `_locales` en/es, smoke unit test, smoke e2e (extension loads, popup opens), MkDocs skeleton,
  README, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, LICENSE (GPL-3.0), CI files, Makefile wrapper.
- **Phase 1 - Design.** Tokens (color, type, spacing, motion, light/dark), logo and icons
  (16-128 px), HTML mockups in `docs/design/`: popup, options, onboarding, floating button,
  subtitle overlay (single and dual), model download progress. Owner approval.
- **Phase 2 - Core engine.** Video detection (frames, shadow DOM, SPA), generic TextTrack adapter,
  cue model, overlay with fullscreen, floating button, settings and site rules, popup and options
  (basic), shortcut, i18n. E2E on the fixture site.
- **Phase 3 - Translation.** Engine interface, Chrome Translator engine, Bergamot WASM engine with
  model manager (progress, integrity, storage), language detection, lookahead pipeline, cache.
- **Phase 4 - Dubbing.** System speech engine, voice picker, scheduler (fit up to 1.5x, chaining),
  ducking, seek/pause/rate/buffering handling.
- **Phase 5 - Site adapters.** YouTube, Vimeo, Coursera, Udemy with fixtures.
- **Phase 6 - DRM site adapters.** Netflix, Prime Video, Disney+ with fixtures and the manual checklist.
- **Phase 7 - Hardening and 0.1.0.** Onboarding, WCAG 2.2 AA audit, screen-reader announcements,
  performance budgets, Firefox parity, docs and privacy policy, store listing assets, release
  0.1.0. Owner creates the remote, pays the CWS fee and submits to the stores.
- **Later phases.** 8: neural voices (Piper, opt-in download). 9: speech recognition for videos
  without subtitles and live streams (Whisper on WebGPU). 10: more language pairs.

## 6. Verification

- Phase 0: `pnpm install`, `pnpm build` produces `.output/chrome-mv3` and `.output/firefox-mv3`;
  `make check` passes (lint, format, types, unit with coverage, agents:check, docs build, web-ext
  lint, actionlint); `make e2e` smoke green on Chromium; `git log --format='%an <%ae>%n%b'` shows
  only the owner and no trailers; `pnpm agents:check` reports zero emoji and attribution findings.
- Feature phases: unit tests per module; e2e on the local fixture site (`e2e/site/`: plain video
  with VTT, YouTube-like, recorded TTML players) checking overlay text, translation, speech calls
  (stubbed `speechSynthesis`), ducking volume and sync after seek; axe on every UI surface; manual
  run in Chrome and Firefox (`pnpm dev` / `pnpm dev:firefox`) on real YouTube and Vimeo videos.
- Release: `manual-release-check.md` on the paid sites with the owner's accounts.
