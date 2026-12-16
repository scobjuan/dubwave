import { defineConfig } from 'wxt'

/** Local fixture server of the e2e tests (e2e/support/serve-site.mjs). */
const E2E_ORIGIN = 'http://127.0.0.1/*'

/**
 * Mozilla's model bucket (ADR 0039). It sends no CORS headers, so Chromium builds need this host
 * permission to download Bergamot models; Firefox reads Mozilla's CDN, which allows any origin.
 */
export const MODEL_BUCKET =
  'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/*'

/** Sizes rendered by `pnpm icons` into public/icon/ (dark) and public/icon-light/ (light). */
const ICON_SIZES = [16, 32, 48, 96, 128]

/**
 * Firefox toolbar icons per theme (ADR 0026). In `theme_icons`, `light` is the light-colored icon
 * that Firefox shows on dark toolbars, and `dark` the dark one for light toolbars.
 */
export const FIREFOX_THEME_ICONS = ICON_SIZES.map((size) => ({
  size,
  light: `icon-light/${String(size)}.png`,
  dark: `icon/${String(size)}.png`
}))

// Manifest V3 for Chromium browsers and Firefox from one codebase (ADR 0001, ADR 0013).
// Site access is granted by the user at runtime (ADR 0021): no site permission at install. The
// only install-time host is Mozilla's model bucket, in Chromium builds (ADR 0039).
export default defineConfig({
  srcDir: 'src',
  hooks: {
    // Only Firefox uses the light icons (ADR 0026): keep them out of the Chromium package.
    'build:publicAssets': (wxt, files) => {
      if (wxt.config.browser === 'firefox') return
      const kept = files.filter(
        (file) => !file.relativeDest.startsWith('icon-light/')
      )
      files.splice(0, files.length, ...kept)
    }
  },
  manifestVersion: 3,
  modules: ['@wxt-dev/module-vue'],
  manifest: ({ browser, mode }) => ({
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    homepage_url: 'https://scobjuan.github.io/dubwave/',
    // `offscreen` hosts the translation engines on Chromium; Firefox uses its background page
    // (ADR 0027).
    permissions: [
      'storage',
      'scripting',
      'activeTab',
      ...(browser === 'firefox' ? [] : ['offscreen'])
    ],
    // The Bergamot engine is WebAssembly (ADR 0028): extension pages and their workers may
    // compile WASM shipped in the package. JavaScript eval stays forbidden (ADR 0029).
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"
    },
    optional_host_permissions: ['<all_urls>'],
    // The e2e build may run on the local fixture server without a permission prompt.
    host_permissions: [
      ...(browser === 'firefox' ? [] : [MODEL_BUCKET]),
      ...(mode === 'e2e' ? [E2E_ORIGIN] : [])
    ],
    // Chromium has no theme-specific toolbar icons: it keeps the dark icon everywhere.
    ...(browser === 'firefox'
      ? { action: { theme_icons: FIREFOX_THEME_ICONS } }
      : {}),
    commands: {
      'toggle-dubwave': {
        suggested_key: { default: 'Alt+Shift+U' },
        description: '__MSG_commandToggle__'
      }
    },
    browser_specific_settings: {
      gecko: {
        id: 'dubwave@scobjuan.github.io',
        // First version that understands data_collection_permissions (ADR 0017).
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['none'] }
      }
    }
  })
})
