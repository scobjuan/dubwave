---
id: 0033
title: Site adapter registry and YouTube subtitles from the player's own requests
status: accepted
date: 2026-12-14
---

# 0033. Site adapter registry and YouTube subtitles from the player's own requests

## Context

Phase 5 adds site adapters (ADR 0009). Until now the controller builds the generic
`TextTrackSource` for every video. YouTube draws its captions itself: its `<video>` has no text
tracks, so the generic adapter sees nothing.

A spike on 2026-12-14 (headless Chromium 157, public video) found:

- `ytInitialPlayerResponse.captions.playerCaptionsTracklistRenderer.captionTracks` lists the
  tracks (`languageCode`, `kind: 'asr'` for automatic captions, signed `baseUrl`).
- Fetching a `baseUrl` ourselves (`&fmt=json3`) answers 200 with an empty body: the player adds a
  proof-of-origin token (`pot`, `potc=1`, `c=WEB`) that only its own code computes.
- When captions are turned on, the player requests `/api/timedtext?...&fmt=json3&pot=...` and
  renders `.ytp-caption-segment` elements. The body was empty in the headless browser too; it is
  expected to be filled in a real browser, to be confirmed by the owner's manual run.
- Ducking: whether the player puts the volume back while Dubwave lowers it is still open
  (ADR 0006).

## Decision

1. **Registry.** `src/adapters/` exports a `SubtitleSource` interface, which is what the
   controller already uses: `start()`, `stop()`, `sample(limit)`, `upcoming(from, to)`,
   `available` and updates of `{ text, cues, lang, track }`. A registry asks each site adapter
   `matches(video, location)` in order and falls back to `TextTrackSource`. Hostnames and
   selectors live only in the adapters, and the controller never checks a host.
2. **YouTube source.** The adapter reads the full track from the player's own `json3` response
   and never sends a timedtext request itself. A main-world script wraps `fetch` and
   `XMLHttpRequest`, clones only responses whose path is `/api/timedtext` with `fmt=json3`, and
   forwards the body, the video id and the language to the isolated world with
   `window.postMessage`. The isolated world validates every message (shape, sizes, known fields
   only). A forged message can only change the subtitles of the page that forged it.
3. **Turning captions on.** While Dubwave is on, the main-world script turns the player's
   captions on if they are off, which makes the player send the request. It picks the track in
   the language spoken in the video: the automatic captions exist only in that language, and
   otherwise the player's default caption track names it. A track a person wrote in that
   language comes first, then the automatic one. (Videos such as TED talks list dozens of
   translations, and the first one is often not the spoken language.) The adapter hides
   YouTube's caption window with a style rule in the page while it reads, and on `stop()` it
   restores the captions state and removes the rule.
4. **Navigation.** YouTube reuses the same `<video>` across videos. The main-world script reports
   the current video id (player API, on `yt-navigate-finish`), and the adapter drops cues of
   another video id and emits a new track identity, so language detection and the lookahead
   start over.
5. **Injection.** No new permission. The background registers a second content script with
   `world: 'MAIN'` only for the granted origins that match YouTube's patterns, which the adapter
   exports (Chromium 111+, Firefox 128+; both are below our minimums). Popup and shortcut
   injection under `activeTab` also runs it with `executeScript({ world: 'MAIN' })` on those
   hosts. The script is idempotent and does nothing until the isolated world asks.
6. **Ducking on YouTube.** The adapter may declare a volume hook. If the owner's manual run shows
   that the player puts the volume back, `Ducking` re-applies the lowered level on
   `volumechange` while a line is spoken, which the adapter turns on. The decision is recorded in
   this ADR's "Consequences" when confirmed.
7. **Fixtures.** `e2e/site/youtube/` is a YouTube-like page: a stub `#movie_player` with the same
   API surface, a `json3` payload written for the tests (no real captions), and a local
   `/api/timedtext` route. E2E builds also match the fixture origin for that path, and production
   builds match only YouTube.

## Alternatives considered

- Fetch `baseUrl` ourselves: empty without the `pot` token, and computing that token would mean
  imitating the player's integrity checks.
- Read the rendered `.ytp-caption-segment` text: no lookahead, so translation and the dub always
  run late. Automatic captions are also rendered word by word.
- Inject the main-world script with a `<script src>` tag: it needs `web_accessible_resources`,
  which lets any site detect the extension, and it runs into YouTube's Trusted Types policy.

## Consequences

- Confirmed in the owner's manual run on 2026-12-14 (Chromium 157, Firefox 160): the YouTube
  player keeps the lowered volume while a line is spoken, so no volume hook is needed (point 6).
- YouTube captions work only after the player has requested them, which happens a moment after
  Dubwave turns on. If the page script arrives after the player already downloaded the captions
  (captions on before an `activeTab` injection), the viewer turns them off and on once; the
  documentation says so.
- A change in YouTube's timedtext path or `json3` format breaks the adapter. The fixture and the
  manual release checklist catch that.
- The `world: 'MAIN'` registration is the first page-context code. Netflix, Prime Video and
  Disney+ (Phase 6) reuse the same interception pattern.
