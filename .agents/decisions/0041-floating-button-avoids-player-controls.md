---
id: 0041
title: The floating button keeps clear of the player's own buttons
status: proposed
date: 2026-12-17
---

# 0041. The floating button keeps clear of the player's own buttons

## Context

The floating button (ADR 0010, ADR 0024) sits 12 px from the top right corner of the video. On
2026-12-17 the owner reported that it covers the player's own buttons on YouTube, and the
Vimeo check showed the same on `player.vimeo.com`: the side dock (Embed, Like, Watch later,
Share) lives in that corner, so the button hid it and took its clicks.

Checks in Chromium 157 on real players the same day:

- Vimeo: the side dock starts 8 px from the top right corner, one to four 32-40 px buttons.
- YouTube: anonymous sessions showed no control in the corner of the watch page, the embed or
  fullscreen, but the corner holds buttons in other states (cards, Watch later and Share in
  embeds). While the watch page enters fullscreen, the video takes its new size a few frames
  before the page header ("Settings", "Sign in") disappears, so for a moment header buttons
  cover the corner.
- Each site lays out its corner differently and changes it without notice; other players (Coursera,
  Udemy, generic pages) have their own.

## Decision

- The layer looks for the player's controls under the button and moves it off them. Core code,
  no site names: it works for every adapter and the generic one.
- A control is an element matching `button`, `a[href]`, `input`, `select`, `textarea` or the roles
  `button`, `link`, `menuitem`, `checkbox`, `switch`, found by hit-testing nine points of the
  button's box plus an 8 px margin (`elementsFromPoint`, also inside open shadow roots). It counts
  only when it belongs to the player (inside the highest ancestor of the video at most 1.5 times
  its size, through shadow roots) and is smaller than half the video in both directions (a title
  link or a clickable cover is not a button). Dubwave's own layer never counts.
- Search: from the corner, the button moves down the right edge, below the control that blocks
  it, at most to the middle of the video; past the middle it goes back to the top, left of that
  control, at most to the middle. With no free spot it stays in the corner.
- Stability: a farther spot is taken only after it has been found for 400 ms in a row, and it
  stays while the video keeps its size, even when the player fades its controls out. A new video
  size (fullscreen, theater mode, window resize) starts again from the corner.
- The model download card stays under the button, wherever the button is.

## Alternatives considered

- A fixed spot per site, declared by each adapter: every adapter has to know its player's
  layout, breaks silently on a redesign, and does nothing for the generic adapter.
- Another fixed corner for everyone: every corner of some player holds a title, buttons or the
  control bar.
- Putting the button inside the player's control bar: site-specific markup in the page, outside
  the shadow root; it breaks when the player changes and fights the player's own layout.
- Moving back to the corner as soon as the controls fade out: the button would jump every time
  the viewer moves the mouse.

## Consequences

- The button no longer hides or steals clicks from the player's buttons on Vimeo and on
  players that put controls in that corner. A player that draws its controls with plain `div`
  elements without a role is not detected; such a player needs its adapter to add them later.
- Hit-testing runs on each layer update (scroll, resize and every 500 ms), nine
  `elementsFromPoint` calls per tried spot: negligible next to the page's own work.
- A control that appears for the first time while the button is in the corner is covered for up
  to about a second before the button moves.
