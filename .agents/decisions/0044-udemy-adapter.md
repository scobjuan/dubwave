---
id: 0044
title: Udemy subtitles from the player's own list of files, read in the page's components
status: accepted
date: 2026-12-28
---

# 0044. Udemy subtitles from the player's own list of files

## Context

Phase 5, step 4 (PLAN.md). Spike on 2026-12-28 with a public course preview, plus the owner's
console reports from a real lecture (lectures need an account):

- Udemy has two players. Neither has `<track>` elements or text tracks, so the generic adapter
  (ADR 0009) finds nothing. Both fetch one signed WebVTT file from `vtt-*.udemycdn.com` and draw
  the lines themselves.
- Lecture player: a React component above the `<video>` holds a `captionsStore` whose `captions`
  (array-like) list every file: `locale` (`en_US`), signed `url`, `mode` (`showing` for the one
  the viewer turned on). Lines are drawn in `[data-purpose="captions-cue-text"]`.
- Preview player: a component above the `<video>` has a `captions` array (`language`, `url`), with
  no sign of the active one. Lines are drawn in `[class*="_caption-container_"]`.
- The list is there with the captions on or off. The files allow `https://www.udemy.com` (CORS),
  and a `<track>` of a detached video parses them.

## Decision

- A Udemy adapter (`src/adapters/udemy/`) for `www.udemy.com`, with a page script, as YouTube has
  (ADR 0033). While a source asks, the script reads the list every 500 ms from the React
  components around the video (their current copy) and sends it when it changes. It only reads.
- The receiving side validates each list; files must be `.vtt` on `*.udemycdn.com` over HTTPS.
- Choosing, loading and following a file is the Vimeo logic (ADR 0040), moved to
  `src/adapters/caption-files.ts` and shared. A file whose signature changes is the same file.
- Udemy's own lines are hidden while Dubwave runs; the player's setting is never changed.

## Alternatives considered

- Catching the file the player downloads: nothing arrives with the captions off, and starting
  Dubwave after the download would miss it.
- Asking Udemy's API: `robots.txt` closes most of it, and it needs the viewer's session.
- Reading the drawn lines: no lookahead for the translation, and none with the captions off.

## Consequences

- No new permission. Lectures and course previews work; in previews Dubwave does not follow the
  language picked in the player's menu.
- The names `captionsStore` and `captions` are Udemy's internals: if they change, the lines stop
  and the page keeps working. The fixture `e2e/site/udemy/lecture.html` mirrors them.
- The owner checked real lectures in Chromium on 2026-12-28. Firefox is not checked yet.
- Udemy Business (`<company>.udemy.com`) is not covered: it could not be checked.
