---
id: 0010
title: Floating button, per-site rules, popup and shortcut
status: superseded-by 0024
date: 2026-11-30
---

# 0010. Floating button, per-site rules, popup and shortcut

## Context

Users need a quick, discoverable way to start subtitles and dubbing without clutter on every page.

## Decision

When a video is detected, a small Dubwave button appears over the player; one click enables
subtitles and dubbing. The user can mark a site as always on. The popup and a keyboard shortcut
(Alt+Shift+D by default, remappable through the browser shortcut settings) toggle it too.

## Alternatives considered

Always automatic everywhere; popup only.

## Consequences

Per-site rules live in settings; the button must be keyboard reachable and hide in fullscreen when
idle.
