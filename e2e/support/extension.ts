import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import {
  type BrowserContext,
  chromium,
  expect,
  test as base,
  type Worker
} from '@playwright/test'
import type { browser } from 'wxt/browser'

/**
 * Unpacked Chromium build produced by `pnpm build:e2e`: the production build plus host access to
 * the local fixture site (ADR 0021) and an open shadow root for the in-page layer.
 */
export const EXTENSION_PATH = resolve(
  import.meta.dirname,
  '../../.output/chrome-mv3-e2e'
)

/**
 * Global of the extension service worker, for `background.evaluate` callbacks: they run in the
 * worker, where the extension API is `chrome`.
 */
export interface WorkerGlobal {
  chrome: typeof browser
}

/** Address of the fixture site served by e2e/support/serve-site.mjs. */
export const SITE = 'http://127.0.0.1:4310'

interface ExtensionFixtures {
  context: BrowserContext
  extensionId: string
  /** Background service worker, once the content scripts are registered for the fixture site. */
  background: Worker
}

/**
 * Playwright test with a persistent Chromium context that has the extension loaded.
 * `extensionId` is read from the background service worker URL.
 */
export const test = base.extend<ExtensionFixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring.
  context: async ({}, use) => {
    if (!existsSync(EXTENSION_PATH))
      throw new Error(`${EXTENSION_PATH} not found, run "pnpm build:e2e" first`)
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
  background: async ({ context }, use) => {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker'))
    // The background registers the content script and the page scripts of YouTube and
    // Udemy on install (ADR 0021, ADR 0033, ADR 0044); wait for the three.
    await expect
      .poll(() =>
        worker.evaluate(
          async () =>
            (
              await (
                globalThis as unknown as WorkerGlobal
              ).chrome.scripting.getRegisteredContentScripts()
            ).length
        )
      )
      .toBe(3)
    await use(worker)
  },
  extensionId: async ({ background }, use) => {
    await use(new URL(background.url()).host)
  }
})

export { expect }
