import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { type BrowserContext, chromium, test as base } from '@playwright/test'

/** Unpacked Chromium build produced by `pnpm build`. */
export const EXTENSION_PATH = resolve(
  import.meta.dirname,
  '../../.output/chrome-mv3'
)

interface ExtensionFixtures {
  context: BrowserContext
  extensionId: string
}

/**
 * Playwright test with a persistent Chromium context that has the extension loaded.
 * `extensionId` is read from the background service worker URL.
 */
export const test = base.extend<ExtensionFixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring.
  context: async ({}, use) => {
    if (!existsSync(EXTENSION_PATH))
      throw new Error(`${EXTENSION_PATH} not found, run "pnpm build" first`)
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      locale: 'en-US',
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`
      ]
    })
    await use(context)
    await context.close()
  },
  extensionId: async ({ context }, use) => {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker'))
    await use(new URL(worker.url()).host)
  }
})

export { expect } from '@playwright/test'
