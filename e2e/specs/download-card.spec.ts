import AxeBuilder from '@axe-core/playwright'
import type { BrowserContext, Page } from '@playwright/test'

import { expect, SITE, test } from '../support/extension'

/**
 * Replaces the browser Translator API in every page of the context that opens from now on, the
 * download window included (ADR 0034): real models never download in e2e (ADR 0027). `fail`
 * makes the first download of each page fail.
 */
const fakeTranslator = (context: BrowserContext, fail: boolean) =>
  context.addInitScript((shouldFail: boolean) => {
    let failures = shouldFail ? 1 : 0
    const scope = globalThis as unknown as Record<string, unknown>
    scope.Translator = {
      availability: () => Promise.resolve('downloadable'),
      create: (options: {
        monitor?: (monitor: {
          addEventListener: (
            type: string,
            listener: (event: { loaded: number }) => void
          ) => void
        }) => void
      }) =>
        new Promise((resolve, reject) => {
          if (failures > 0) {
            failures--
            setTimeout(() => {
              reject(new Error('network'))
            }, 100)
            return
          }
          options.monitor?.({
            addEventListener: (_type, listener) => {
              setTimeout(() => {
                listener({ loaded: 0.5 })
              }, 100)
              setTimeout(() => {
                listener({ loaded: 1 })
                resolve({ translate: (text: string) => Promise.resolve(text) })
              }, 600)
            }
          })
        })
    }
  }, fail)

/** Clicks the card's Download and returns the Dubwave window it opens. */
const openWindow = async (
  context: BrowserContext,
  page: Page,
  button = 'Download'
): Promise<Page> => {
  const opened = context.waitForEvent('page', {
    predicate: (other) => other.url().includes('/download.html')
  })
  await page.getByRole('button', { name: button }).click()
  const window = await opened
  await window.waitForLoadState()
  return window
}

const card = (page: Page) => page.getByRole('group', { name: /Spanish/ })

test.beforeEach(async ({ page, background }) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/spanish.html`)
})

test('a Spanish video offers the Spanish to English download and downloads it from a window', async ({
  context,
  page
}) => {
  await fakeTranslator(context, false)
  // No card while Dubwave is off.
  await expect(page.locator('.dw-dl')).toBeHidden()
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await expect(card(page)).toBeVisible()
  await expect(card(page)).toContainText(
    'Spanish → English needs a one-time download'
  )
  // The model downloads in a Dubwave window, so it serves the extension (ADR 0034).
  const window = await openWindow(context, page)
  await expect(window.getByRole('heading')).toHaveText(
    'Spanish → English needs a one-time download'
  )
  await window.getByRole('button', { name: 'Download' }).click()
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expect(page.locator('.dw-dl__title')).toHaveText(
    'Ready. Translating now.'
  )
  // The window and the card close by themselves.
  await window.waitForEvent('close')
  await expect(page.locator('.dw-dl')).toBeHidden({ timeout: 10_000 })
})

test('a failed download can be tried again, and a closed window offers it again', async ({
  context,
  page
}) => {
  await fakeTranslator(context, true)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  let window = await openWindow(context, page)
  // The window waits for its click, and the video says where to go (ADR 0038).
  await expect(page.locator('.dw-dl__title')).toHaveText(
    'Continue in the Dubwave window'
  )
  await window.getByRole('button', { name: 'Download' }).click()
  await expect(window.getByRole('heading')).toHaveText('Download failed')
  // The failure shows in the window, where Try again is; the video says to go there again.
  await expect(page.locator('.dw-dl__title')).toHaveText(
    'Continue in the Dubwave window'
  )
  await expect(
    window.getByRole('button', { name: "Use Dubwave's translator (25 MB)" })
  ).toBeVisible()

  // Closing the window brings the offer back on the video; "Not now" closes the card.
  await window.close()
  await expect(card(page)).toContainText('needs a one-time download')
  await page.getByRole('button', { name: 'Not now' }).click()
  await expect(page.locator('.dw-dl')).toBeHidden()

  // After a reload the offer comes back; this time the retry in the window succeeds.
  await page.reload()
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  window = await openWindow(context, page)
  await window.getByRole('button', { name: 'Download' }).click()
  await expect(window.getByRole('heading')).toHaveText('Download failed')
  // Give the card several status reads (250 ms apart): it still waits for the window.
  await expect(async () => {
    await expect(page.locator('.dw-dl__title')).toHaveText(
      'Continue in the Dubwave window'
    )
    expect(await window.getByRole('heading').textContent()).toBe(
      'Download failed'
    )
  }).toPass({ intervals: [1000] })
  await window.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.dw-dl__title')).toHaveText(
    'Ready. Translating now.'
  )
})

test('Cancel on the video closes the download window and offers it again', async ({
  context,
  page
}) => {
  await fakeTranslator(context, false)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  const window = await openWindow(context, page)
  const closed = window.waitForEvent('close')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await closed
  await expect(card(page)).toContainText('needs a one-time download')
})

test('the download card passes axe', async ({ page }) => {
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await expect(card(page)).toBeVisible()
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
})

test('the download window passes axe', async ({ context, page }) => {
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  const window = await openWindow(context, page)
  await expect(window.getByRole('button', { name: 'Download' })).toBeVisible()
  const results = await new AxeBuilder({ page: window })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
})
