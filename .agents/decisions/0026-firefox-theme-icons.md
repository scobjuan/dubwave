---
id: 0026
title: Theme-specific toolbar icons in Firefox
status: accepted
date: 2026-12-03
---

# 0026. Theme-specific toolbar icons in Firefox

## Context

ADR 0023 used the same dark icon on light and dark browser toolbars and left theme-specific icons
open until the icon proved hard to see. After the Firefox manual run, the owner asked for one icon
per toolbar theme. Firefox supports this with `action.theme_icons`; Chromium has no equivalent
manifest key.

## Decision

This replaces the toolbar icon point of ADR 0023; the rest of ADR 0023 stands.

- Two icon sets, both rendered by `pnpm icons` from SVG sources in `docs/design/icon/`:
  `public/icon/` keeps the dark icon (dark tile), `public/icon-light/` holds the light icon
  (`dubwave-light.svg` and `dubwave-light-16.svg`). The light icon is the mark as the light theme
  draws it (tokens `--dw-color-mark-*` in light mode): white tile, dark original voice, green dub.
- The Firefox manifest declares `action.theme_icons` for every size: `light` is the light icon,
  shown on dark toolbars; `dark` is the dark icon, shown on light toolbars. Firefox names the
  icon color, not the toolbar color.
- Chromium keeps the dark icon everywhere, and its package leaves out `icon-light/`.

## Alternatives considered

- One icon with a transparent tile: loses the tile the owner chose and the contrast of the light
  half on light toolbars.
- Switching the icon at runtime with `action.setIcon` from the system color scheme: the
  background has no reliable view of the toolbar theme, and it would cost code for every browser.

## Consequences

Firefox shows a readable icon on light and dark toolbars. Chromium users on dark toolbars still
see the dark icon. A change to the mark now means editing four SVG sources.
