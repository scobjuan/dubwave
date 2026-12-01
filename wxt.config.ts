import { defineConfig } from 'wxt'

// Manifest V3 for Chromium browsers and Firefox from one codebase (ADR 0001, ADR 0013).
export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  modules: ['@wxt-dev/module-vue'],
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    homepage_url: 'https://scobjuan.github.io/dubwave/',
    permissions: ['storage'],
    browser_specific_settings: {
      gecko: {
        id: 'dubwave@scobjuan.github.io',
        // First version that understands data_collection_permissions (ADR 0017).
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['none'] }
      }
    }
  }
})
