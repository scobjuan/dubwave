---
id: 0046
title: In-page work has a main-thread budget, and repeated work paces itself
status: accepted
date: 2026-12-29
---

# 0046. In-page work has a main-thread budget, and repeated work paces itself

## Context

Only the size of the bundles had a budget. A CPU profile of a real YouTube page on 2026-12-29 (the
owner's machine, 30,000 to 40,000 elements once comments load) showed what the content script costs
while a video plays: 48 ms of every second with Dubwave off and 223 ms with it on, in stretches of
up to 171 ms. ADR 0041 had called its hit tests negligible; there they take 14 ms per point, nine
points every half second. Looking for videos in shadow roots took about 50 ms per scan.

## Decision

- Budgets, checked in e2e on a page of 40,000 elements that changes ten times a second: at most
  50 ms of main-thread time per second and no stretch over 50 ms, with Dubwave off, on and in
  fullscreen. They leave room for slow CI machines; the owner's machine measures about 20 and 12.
- Work that repeats on the page goes through `Pace`: after each run it rests at least 50 times what
  the run took (up to 2 s), so a slow page is looked at less often.
- Floating button (amends ADR 0041): the boxes of the player's controls are read first, and only the
  points inside one of them are hit-tested. A player has at most 3,000 elements, so a page that goes
  fullscreen as a whole is not taken for the player.
- Video search: the videos of the known roots are listed on every scan; the search for shadow roots
  runs in slices of 5 ms.

## Alternatives considered

- Only looking less often: each look would still block the page for over 100 ms.
- Boxes without hit tests: hidden, clipped or covered controls would move the button.
- Looking for shadow roots only in the elements just added: players that attach theirs later would
  be missed.
- `requestIdleCallback`: a page that is never idle would delay the search without a limit.

## Consequences

- On ordinary pages nothing changes: the first slice is the whole search.
- On very large pages, a video inside a new shadow root can take a few seconds to get its button.
- The e2e browser has no system voices, so its budget cannot see what they cost. Measured in Firefox
  on 2026-12-31 with the 14,805 voices of espeak-ng: reading the list for every line blocked the page
  for 64 to 94 ms. The speech engine now keeps the voices of a language until the list changes or a
  line fails (24 ms per second, longest stretch 6 ms).
- A budget in milliseconds depends on the machine; the test reports its numbers, and the limits are
  far enough from them to fail only on real regressions.
