---
id: 0040
title: Vimeo subtitles from the player's track list, read through a detached track
status: accepted
date: 2026-12-16
---

# 0040. Vimeo subtitles from the player's track list, read through a detached track

## Context

Phase 5, step 2 (PLAN.md). Spike on 2026-12-16 with `player.vimeo.com/video/76979871` (four
uploaded tracks: German, Spanish, English, French) in Chromium 157 and Firefox:

- The player lists every caption file as a `<track>` element of its `<video>` (`kind`,
  `srclang`, `label`, a signed `captions.vimeo.com/captions/<id>.vtt` URL). The video has
  `crossorigin="anonymous"`; the caption server answers `access-control-allow-origin: *`.
- All tracks start `disabled`. When the viewer picks a language in the player's CC menu, the
  player sets that track to `hidden`, loads its file and draws the lines itself in
  `.vp-captions`; the choice is kept in `localStorage` (`sync_captions`).
- The player forces its tracks back: a track Dubwave sets to `hidden` returns to `disabled`
  within moments and loses its cues. The generic text track adapter (ADR 0009) would fight the
  player.
- A `<track>` with the same URL inside a `<video>` element that is never attached to the page
  loads and parses the file in both browsers (14 cues, the player's tracks untouched).
- The player's configuration knows each file's origin (`provenance`: `user_uploaded`,
  `ai_generated`), but the track elements do not, and nothing says which language is spoken. The
  track marked `default` was German in an English video.
- The video sits in `.vp-video-wrapper > .vp-video > .vp-telecine` on `player.vimeo.com`.
  `vimeo.com` itself answered the test browser with a bot check, so its page layout is confirmed
  in the owner's manual run, not here.

## Decision

- A Vimeo site adapter (`src/adapters/vimeo/`) serves videos inside `.vp-video-wrapper` on
  `vimeo.com`, `www.vimeo.com` and `player.vimeo.com` (embeds). It needs no page script and no new
  permission; an embed on another site works where `player.vimeo.com` is allowed (all sites, or
  that host added in the settings).
- It reads the player's `<track>` list and never changes the player's track modes. The chosen
  file is loaded through a `<track>` in a detached `<video crossorigin="anonymous">`; the browser
  parses it and the source follows the page video's time, like the YouTube source.
- Track choice, in order: the track the viewer turned on in the player (mode `hidden` or
  `showing`); else a track in a language Dubwave translates (en, es) that is not the target,
  the `default` one first; else the `default` track; else the first. The source follows the
  viewer's later choices in the CC menu. A file that fails to load moves to the next candidate.
- Site adapters receive an optional context with the current target language
  (`SourceContext.target()`); the YouTube adapter ignores it.
- While Dubwave reads, the player's own caption layer `.vp-captions` is hidden; it comes back
  when Dubwave stops.
- The privacy pages say that Dubwave may ask the site being watched for the video's subtitle
  file, as the player does when subtitles are turned on (the generic adapter already did so).

## Alternatives considered

- The generic text track adapter: the player resets the modes it sets, so cues disappear.
- A page script reading the player configuration (to prefer `ai_generated` tracks): more code in
  the page's world for a hint the track list does not need; revisit if the choice proves wrong.
- Driving the player's CC menu to turn captions on: depends on menu markup and changes the
  viewer's own setting.
- Fetching and parsing the WebVTT file ourselves: the browser's parser is already there and
  handles the format's edge cases.

## Consequences

- Vimeo videos with captions translate and dub without touching the player's own settings.
- Videos without a caption file stay without lines (speech recognition is a later phase).
- If the player renames `.vp-video-wrapper` or `.vp-captions`, the adapter stops matching or the
  player's lines show under Dubwave's; the e2e fixture mirrors the current markup.
- Embeds on other sites need `player.vimeo.com` allowed; the user guide says so.
