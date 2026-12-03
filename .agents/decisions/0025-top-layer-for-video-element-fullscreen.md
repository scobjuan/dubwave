---
id: 0025
title: Draw the layer in the top layer when the video element is fullscreen
status: accepted
date: 2026-12-03
---

# 0025. Draw the layer in the top layer when the video element is fullscreen

## Context

ADR 0008 says the layer follows the player into fullscreen. When a player makes its container
fullscreen (most sites), the layer moves inside that container. When the `<video>` element itself
is fullscreen (native video controls, some players), the layer stayed under it, so Phase 2 showed
the lines through a native text track. The owner's manual check found that this loses every
Dubwave style (size, colors, background, dual mode) and the floating button.

A spike showed that an element shown as a popover after the video entered fullscreen is placed
above it in the top layer, inside a closed shadow root too, in Chromium 157 and Firefox 159. Both
support popovers in every version Dubwave targets (ADR 0001).

## Decision

While the `<video>` element itself is fullscreen, the layer host becomes a manual popover
(`popover="manual"`) and is shown with `showPopover()`. It is hidden and shown again on every
`fullscreenchange`, so it is the last element to enter the top layer, and also when the layer is
created during fullscreen. When fullscreen ends, the popover is hidden and the attribute removed.
The native text track (`NativeFallback`) remains only for browsers where `showPopover()` fails.

## Alternatives considered

- Keep the native track and style it with `::cue`: no padding, radius, positioning or floating
  button, and the style would leak to the page's own tracks.
- Redirect the fullscreen request to a wrapper element: changes the host page's DOM and behavior,
  and native controls do not go through a script call.

## Consequences

The same layer, styles and floating button in every kind of fullscreen. A manual popover does not
close the page's popovers; a page that adds a top-layer element after ours may cover the layer
until the next `fullscreenchange`. E2E specs check that the layer is in the top layer, not only
that the lines exist.
