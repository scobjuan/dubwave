import type { Page } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/**
 * The translation lookahead (PLAN.md section 3) with the e2e build's fake engine, which prefixes
 * each line with the target language: the English sample is translated into Spanish ahead of
 * playback and shown under the original line.
 */
const seek = (page: Page, time: number) =>
  page.evaluate((value) => {
    const video = document.querySelector('video')
    if (video) video.currentTime = value
  }, time)

test.beforeEach(async ({ page, background }) => {
  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: { targetLanguage: 'es' }
    })
  )
  await page.goto(`${SITE}/index.html`)
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 1
  )
})

test('subtitles are translated ahead of playback and shown under the original', async ({
  page
}) => {
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 1)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] One: a beep marks the start of every line.'
  )
  await expect(page.locator('.dw-subs__original')).toHaveText(
    'One: a beep marks the start of every line.'
  )

  // A later line was translated with the first batch: it shows at once after a seek.
  await seek(page, 16)
  await expect(page.locator('.dw-subs__line')).toHaveText(/^\[es\] Six: /)
})

test('translation-only mode shows just the translated line', async ({
  page,
  background
}) => {
  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: { targetLanguage: 'es', subtitles: { show: 'translation' } }
    })
  )
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 1)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] One: a beep marks the start of every line.'
  )
  await expect(page.locator('.dw-subs__original')).toHaveText('')
})
