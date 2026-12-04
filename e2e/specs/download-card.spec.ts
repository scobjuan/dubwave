import AxeBuilder from '@axe-core/playwright'
import type { Page, Worker } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/**
 * Replaces the browser Translator API in the extension's isolated world (where the content
 * script runs) with a fake: real models never download in e2e (ADR 0027). `fail` makes the
 * first download fail.
 */
const fakeTranslator = (background: Worker, fail: boolean) =>
  background.evaluate(async (failFirst) => {
    const { chrome } = globalThis as unknown as WorkerGlobal
    const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1/*' })
    if (tab?.id === undefined) throw new Error('fixture tab not found')
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [failFirst],
      func: (shouldFail: boolean) => {
        let failures = shouldFail ? 1 : 0
        const scope = globalThis as unknown as Record<string, unknown>
        scope.__downloads = 0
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
              scope.__downloads = (scope.__downloads as number) + 1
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
                    resolve({
                      translate: (text: string) => Promise.resolve(text)
                    })
                  }, 600)
                }
              })
            })
        }
      }
    })
  }, fail)

const card = (page: Page) => page.getByRole('group', { name: /Spanish/ })

test.beforeEach(async ({ page, background }) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/spanish.html`)
})

test('a Spanish video offers the Spanish to English download and downloads it', async ({
  page,
  background
}) => {
  await fakeTranslator(background, false)
  // No card while Dubwave is off.
  await expect(page.locator('.dw-dl')).toBeHidden()
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await expect(card(page)).toBeVisible()
  await expect(card(page)).toContainText(
    'Spanish → English needs a one-time download'
  )
  await page.getByRole('button', { name: 'Download' }).click()
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expect(page.locator('.dw-dl__title')).toHaveText(
    'Ready. Translating now.'
  )
  // The card closes by itself.
  await expect(page.locator('.dw-dl')).toBeHidden({ timeout: 10_000 })
})

test('a failed download can be tried again, and "Not now" closes the card', async ({
  page,
  background
}) => {
  await fakeTranslator(background, true)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await page.getByRole('button', { name: 'Download' }).click()
  await expect(page.locator('.dw-dl__title')).toHaveText('Download failed')
  await page.getByRole('button', { name: 'Not now' }).click()
  await expect(page.locator('.dw-dl')).toBeHidden()

  // After a reload the offer comes back; this time the retry succeeds.
  await page.reload()
  await fakeTranslator(background, true)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await page.getByRole('button', { name: 'Download' }).click()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.dw-dl__title')).toHaveText(
    'Ready. Translating now.'
  )
})

test('the download card passes axe', async ({ page }) => {
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await expect(card(page)).toBeVisible()
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
})
