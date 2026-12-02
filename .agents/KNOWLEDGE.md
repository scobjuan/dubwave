# Project knowledge (max 300 lines)

Reusable building blocks and hard-won lessons. Read the utilities section before writing
any helper; register every new reusable piece here in the same session. Remove entries
that become false. Format: `path` `signature` - purpose.

## Existing utilities - USE, do not duplicate

### Source (src)

- `shared/i18n.ts` `t(key: MessageKey, substitutions?)`, `localizePage(doc, titleKey)`, type `MessageKey` - user-facing strings from `public/_locales/`; falls back to the key; `MessageKey` is derived from the English catalog.
- `ui/popup/PopupApp.vue`, `ui/options/OptionsApp.vue` - extension page roots mounted by `entrypoints/*/main.ts`.
- `env.d.ts` - `*.vue` module shim for the type-aware linter.
- `shared/design/tokens.css` - design tokens `--dw-*` for `:root` and `:host`; colors are `light-dark()`, themes via `data-theme` (ADR 0023). Never hard-code a color in a component.
- `ui/styles/base.css` - imported by every extension page `main.ts`: tokens, bundled fonts (Latin subsets), page colors, focus ring.
- `ui/components/DwMark.vue` `<DwMark :size>` - the two-voices mark, themed through tokens, `aria-hidden`.

### Tests and e2e

- `tests/unit/support/i18n.ts` `mockI18n(locale = 'en')` - mocks `browser.i18n` with the real catalogs (restore with `vi.restoreAllMocks()`).
- `tests/unit/support/contrast.ts` `parseColor`, `blend`, `contrastRatio` - WCAG contrast math; `tests/unit/design-tokens.test.ts` uses it to check every theme.
- `e2e/support/extension.ts` `test` (fixtures `context`, `extensionId`), `expect`, `EXTENSION_PATH` - persistent Chromium with the unpacked build.

### Scripts and tools

- `scripts/agents-check.mjs` - rule guards; `--message FILE` (commit-msg), `--text-env VAR` (PR text in CI).
- `scripts/lib/agents-check-lib.mjs` `findEmojis`, `findAttribution`, `checkCappedFile`, `findLocaleMismatches(en, other)`, `checkFrontmatter`, `stripCommitComments`, `sha256`, `FORBIDDEN_TOKEN_HASHES` - pure checks, tested in `scripts/tests/`.
- `scripts/agents-link.mjs` - local, excluded symlink to AGENTS.md under another filename.
- `scripts/size-check.mjs` - gzip budgets of `.output/chrome-mv3` (content scripts 60 KB, background 40 KB).
- `scripts/render-icons.mjs` (`pnpm icons`) - renders `public/icon/*.png` from `docs/design/icon/*.svg` with Playwright Chromium.
- `docs/design/` - approved mockups; `tokens.css` there is a symlink to the real tokens, `mockups.css` has mockup-only components.

## Patterns

- Entrypoints in `src/entrypoints/` only wire modules together and are excluded from unit coverage; logic lives in modules under `src/` with unit tests.
- Extension pages: `index.html` + `main.ts` (`localizePage`, `createApp(...).mount('#app')`) + a root component in `src/ui/<page>/`.
- WXT manifest keys from HTML: the popup `<title>` becomes `action.default_title` (it is `__MSG_extName__`); `<meta name="manifest.open_in_tab">` on the options page.
- WXT picks up `public/icon/<size>.png` as manifest `icons` automatically (no config).
- Theme a subtree with `style="color-scheme: light"`: `light-dark()` inside unregistered custom properties resolves where the variable is used.

## Browser and site gotchas

- WXT builds Firefox as MV2 by default; `manifestVersion: 3` in `wxt.config.ts` forces MV3 for both targets.
- The manifest `author` key is deprecated in Chromium (typed as deprecated, lint fails); it is not used.
- Firefox `data_collection_permissions` is understood from Firefox 140; web-ext lint warns about Firefox for Android (out of scope, ADR 0017).
- web-ext lint warns `UNSAFE_VAR_ASSIGNMENT` on the Vue runtime chunk; expected, not our code.
- Chromium injects a system font on the `body` of extension pages; set `font-family` on `body`, not only on `html`.
- A component rule like `display: grid` beats the `hidden` attribute; add `[hidden] { display: none }` for that class.

## Testing learnings

- The WXT fake browser does not implement `i18n.*` or `runtime.openOptionsPage`; spy on them (`vi.spyOn(fakeBrowser.i18n, 'getMessage')`).
- Vitest needs `@vitejs/plugin-vue` next to `WxtVitest()`; the WXT plugin does not load the Vue module's plugin.
- Playwright loads the extension only in a persistent context with `channel: 'chromium'`; the extension id is the host of the background service worker URL.

## Tooling learnings

- TypeScript stays on 6.0.x: typescript-eslint 8.74 supports `<6.1`.
- pnpm adds `minimumReleaseAgeExclude` entries to `pnpm-workspace.yaml` for packages younger than the release age gate; keep them.
- Vite resolves bare package paths inside CSS `url()` (for example `@fontsource-variable/inter/files/...woff2`), so single font subsets can be bundled without the package CSS.
- Quick visual checks: `node --input-type=module -e "..."` from the repository root can import `@playwright/test` and screenshot extension pages or `docs/design/*.html`.
- Documentation and workflow lint run in containers (`make docs`, `make workflows`): mkdocs and actionlint are not installed on the host.
