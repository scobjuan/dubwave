# Design

Approved Phase 1 design (ADR 0012, ADR 0023). Open `index.html` in a browser from a clone of the
repository; the pages are static and need no build. They are not part of the documentation site.

| File                  | Content                                                                                               |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| `index.html`          | Entry page with a theme switcher (dark, light, system)                                                |
| `identity.html`       | Mark, color, type, space, shape and motion                                                            |
| `popup.html`          | Popup in dark and light                                                                               |
| `player.html`         | Floating button and its menu, single and dual subtitles, dub indicator                                |
| `settings.html`       | Settings page                                                                                         |
| `onboarding.html`     | The three onboarding steps                                                                            |
| `model-download.html` | Model download states: ask, downloading, checking, ready, failed                                      |
| `icon/`               | SVG sources of the dark and light icons; `pnpm icons` renders `public/icon/` and `public/icon-light/` |

`tokens.css` is a link to `src/shared/design/tokens.css`, so the mockups always use the real
tokens. `mockups.css` holds mockup-only component styles and `mockups.js` makes switches,
radios and menus clickable. Fonts load from `node_modules` when dependencies are installed.

Sample subtitle lines are placeholders in English; the extension shows the real lines of the
video. Changes to the design go through the owner and, when they change a token or the mark,
an update of ADR 0023.
