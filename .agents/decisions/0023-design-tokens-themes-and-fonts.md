---
id: 0023
title: Design tokens, themes, bundled fonts and the two-voices mark
status: accepted
date: 2026-12-02
---

# 0023. Design tokens, themes, bundled fonts and the two-voices mark

## Context

Phase 1 (ADR 0012) needed a visual system before any interface code. The owner chose a minimal
dark direction with one vivid accent, reviewed the mockups and picked the "two voices" mark among
six icon proposals. The extension may not load anything from a server (ADR 0017), and the in-page
layer has a 60 KB gzip budget.

## Decision

- Tokens are CSS custom properties prefixed `--dw-` in `src/shared/design/tokens.css`, declared
  on `:root` (extension pages) and `:host` (the in-page shadow root). Colors use
  `light-dark(light, dark)`, so a theme only sets `color-scheme`.
- Themes: dark is the default. `data-theme="light"` forces light and `data-theme="system"`
  follows the operating system; the theme setting arrives with the settings page (Phase 2).
  `prefers-contrast: more` switches to high-contrast values, `forced-colors: active` maps
  tokens to system colors, and `prefers-reduced-motion: reduce` sets durations to zero.
- Palette: neutrals `#0E1116`, `#161A21`, `#1E232C`, `#2A303B`; accent mint `#2EE6B8`
  (`#0A7D63` in light). Form controls use `--dw-color-control-border`, which keeps 3:1 against
  its background (WCAG 1.4.11), unlike the decorative `--dw-color-border`. A unit test checks
  AA contrast for every theme.
- The subtitle overlay has its own theme-independent tokens (`--dw-overlay-*`), readable over a
  white frame.
- Fonts: Inter and Space Grotesk (variable, SIL OFL 1.1), from the Fontsource packages, bundled
  into the extension pages; only the Latin and Latin Extended subsets ship (about 175 KB).
  Their licenses ship in `public/licenses/`. The in-page layer uses the system font stack and
  loads no font files.
- Mark: two offset half circles, the original voice (text color) and the dubbed one (accent), on
  a dark tile. SVG sources in `docs/design/icon/` (with a pixel-tuned 16 px source);
  `pnpm icons` renders `public/icon/{16,32,48,96,128}.png`. The same dark icon is used on light
  and dark browser toolbars.

## Alternatives considered

- Follow the system theme by default: the owner asked for a dark-first look.
- System fonts only: lighter, but loses the chosen identity on the extension pages.
- Bundling every font subset: about 1 MB more for languages the interface does not use.
- Theme-specific toolbar icons (Firefox `theme_icons`): Chromium has no equivalent; revisit if
  the icon proves hard to see on dark toolbars.

## Consequences

Components style themselves only through tokens. Mockups in `docs/design/` link the same
`tokens.css`. A new language with another script needs its font subset added to
`src/ui/styles/base.css`.
