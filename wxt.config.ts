import { defineConfig } from 'wxt'

/** Local fixture server of the e2e tests (e2e/support/serve-site.mjs). */
const E2E_ORIGIN = 'http://127.0.0.1/*'

// Manifest V3 for Chromium browsers and Firefox from one codebase (ADR 0001, ADR 0013).
// Site access is granted by the user at runtime (ADR 0021): no host permission at install.
export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  modules: ['@wxt-dev/module-vue'],
  manifest: ({ mode }) => ({
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    homepage_url: 'https://scobjuan.github.io/dubwave/',
    permissions: ['storage', 'scripting', 'activeTab'],
    optional_host_permissions: ['<all_urls>'],
    // The e2e build may run on the local fixture server without a permission prompt.
    host_permissions: mode === 'e2e' ? [E2E_ORIGIN] : [],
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
