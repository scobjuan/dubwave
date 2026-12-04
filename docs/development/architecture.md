# Architecture

Dubwave is a Manifest V3 extension built with WXT (Vite) for Chromium browsers and
Firefox from one codebase. The full specification lives in `.agents/PLAN.md`; decisions
are recorded in `.agents/decisions/`.

## Components

| Part                           | Runs in                                         | Responsibility                                                          |
| ------------------------------ | ----------------------------------------------- | ----------------------------------------------------------------------- |
| Content script                 | Every frame, isolated world                     | Find videos, read subtitles, draw the overlay and button, drive the dub |
| Main-world script              | Page context, only on sites that need it        | Read player data and subtitle responses the isolated world cannot see   |
| Background                     | Service worker (Chromium), event page (Firefox) | Message routing, settings, site rules, shortcut, model downloads        |
| Offscreen document             | Chromium only; Firefox uses the background page | Translation engines, language detection, WASM workers, neural voices    |
| Popup, settings and onboarding | Extension pages (Vue 3)                         | User interface                                                          |

## Design system

- Design tokens are CSS custom properties (`--dw-*`) in `src/shared/design/tokens.css`,
  shared by the extension pages and the in-page layer. Dark is the default theme;
  `data-theme="light"` and `data-theme="system"` switch it, and high contrast, forced colors
  and reduced motion are honored automatically.
- The extension pages import `src/ui/styles/base.css`, which bundles the Inter and Space
  Grotesk fonts (Latin subsets). The in-page layer uses the system font stack.
- Icons are rendered from `docs/design/icon/*.svg` with `pnpm icons`: a dark icon for every browser
  and a light one that Firefox shows on dark toolbars (`action.theme_icons`, ADR 0026).
- Approved mockups live in `docs/design/` (see its README).

## Translation host

Translation runs in one place per browser (ADR 0027): content scripts and extension pages send
`dubwave:translate` requests (`src/translate/messages.ts`, validated on arrival) to the
background (`src/background/translation.ts`). On Chromium it opens the offscreen document once
and forwards each request as `dubwave:host-translate`; on Firefox it answers in the background
page. The `TranslationHost` (`src/translate/host.ts`) picks the first engine that has the
language pair available: the browser Translator API (`src/translate/browser-engine.ts`), then
Bergamot in a later step. The browser engine never starts a model download; that needs a click
and goes through `downloadPair`. The e2e build has only a fake engine that prefixes each line
with the target language, so tests never download models; it reports Spanish pairs as
`downloadable` so the e2e fixture `spanish.html` shows the download card.

`dubwave:availability` asks the same host whether a pair is `available`, `downloadable` or
`unavailable` (the best answer among the engines). Each video's `DownloadOffer`
(`src/content/download-offer.ts`) builds the pair from the primary subtag of the track language
and the target setting (`src/shared/languages.ts`: browser language by default), asks once per
pair and drives the download card of the layer (`src/overlay/download-card.ts`, approved mockup
`docs/design/model-download.html`). Download runs `downloadPair` inside the click handler,
because the first browser download needs a user gesture in a window.

## Pipeline

1. A site adapter turns the subtitles of the video into normalized cues
   (`start`, `end`, `text`, `lang`).
2. The translation pipeline translates a window of about 30 seconds ahead of playback,
   in batches, with a local cache.
3. The overlay shows the translated cue (or both lines) for the current time.
4. The dub scheduler speaks each cue at its start time, lowers the original volume while
   it speaks and speeds the voice up to fit the cue duration.

## Roadmap

| Phase | Content                                                                  |
| ----- | ------------------------------------------------------------------------ |
| 0     | Foundation: scaffold, tooling, agent workflow, docs, CI                  |
| 1     | Design: tokens, logo, mockups                                            |
| 2     | Core engine: detection, generic adapter, overlay, settings               |
| 3     | Translation: browser translator, local models, language detection, cache |
| 4     | Dubbing: system voices, scheduler, ducking                               |
| 5     | Site adapters: YouTube, Vimeo, Coursera, Udemy                           |
| 6     | Site adapters: Netflix, Prime Video, Disney+                             |
| 7     | Hardening and release 0.1.0                                              |
| Later | Neural voices, speech recognition, more language pairs                   |
