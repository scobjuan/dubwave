---
id: 0045
title: The layer comes just before the player's controls in the keyboard order
status: accepted
date: 2026-12-29
---

# 0045. The layer comes just before the player's controls in the keyboard order

## Context

The layer is appended at the end of the page (ADR 0008, ADR 0025), so its button and the download
card were the last stops of the Tab key. On 2026-12-29 the owner could not reach them on YouTube.
Measured there without an account: 63 presses on the watch page (more once comments load) and 31 in
fullscreen. It worked in the e2e fixtures only because those pages are almost empty.

## Decision

- The layer stays where it is in the page. `FocusOrder` follows the Tab key and the focus: when a
  Tab press lands in the player, the layer's controls get the focus first, and the next press goes
  on to where the browser was going. Shift+Tab on the control after the layer goes back to it.
- The layer has one turn each time the focus enters the player, and a new one after a click, on
  entering or leaving fullscreen, and when the page takes the focus away by script.
- The player is the one of ADR 0041 (`playerOf`); in fullscreen, everything is the player.
- Only Tab is followed. Focus moved by clicks or by the page is never redirected.
- Enter and Space on the layer's buttons do not reach the page's key handlers in the bubble phase.

## Alternatives considered

- Placing the layer next to the video: its styles and stacking would depend on the player's
  ancestors (clipping, transforms), and it changes a tree that the page's framework manages.
- A positive `tabindex`: it would put Dubwave before everything on the page, not at the player.
- Only a shortcut to focus the button: one more key to learn, and Tab would still not work.
- Going to the layer after the player's last control: about 30 presses in YouTube's fullscreen.

## Consequences

- One Tab reaches Dubwave after a click on the video or in fullscreen, on every site.
- The page sees a short focus on its own control before the layer takes it.
- The layer also remains reachable at the end of the page, which is also its place in the reading
  order of screen readers.
- A player without focusable controls has no such stop; the end of the page still works.
