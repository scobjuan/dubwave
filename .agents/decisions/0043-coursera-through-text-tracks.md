---
id: 0043
title: Coursera works through the generic text track adapter, which now picks a track to translate
status: proposed
date: 2026-12-27
---

# 0043. Coursera works through the generic text track adapter

## Context

Phase 5, step 3 (PLAN.md). Coursera's `robots.txt` disallows `/lecture/` for automated agents and
lectures need an account, so the owner read the player's structure in their own browser on
2026-12-27, with English captions on and Dubwave off:

- One `<video crossorigin="anonymous">` with 33 `<track kind="captions">` elements, none marked
  `default`, served by `www.coursera.org/api`. The first is German.
- The captions that are on have the mode `showing` with their cues loaded, and the page has no
  caption elements of its own: the browser draws them. The other tracks are `disabled`.
- The class names around the video are generated (`css-...`), so they cannot be matched.

The generic adapter reads such a player, with two faults: with the captions off it took the first
track (German), and it kept reading the old track when a page swapped the tracks of one video.

## Decision

- No Coursera adapter: the generic text track adapter (ADR 0009) serves it.
- The generic adapter picks the track the viewer has showing; else the best one by the order of
  ADR 0040 (a language Dubwave translates that is not the target first). `trackOrder` moves to
  `src/adapters/track-order.ts`, shared with Vimeo.
- It follows tracks added and removed later: a removed track is dropped at once with its lines,
  and the choice is made again.

## Alternatives considered

- A Coursera adapter with a detached track, as on Vimeo: only needed if the player resets the
  track modes, which the owner's manual run has to show.
- Matching on generated class names: they change with every release of the site.

## Consequences

- Every site with several plain text tracks gets the better choice, not only Coursera.
- Not yet checked on the real site: whether the player resets the modes Dubwave sets. If it
  does, Coursera needs its own adapter and a new ADR.
