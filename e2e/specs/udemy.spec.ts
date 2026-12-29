import type { Page } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/**
 * The Udemy adapter (ADR 0044) on a Udemy-like lecture page: no text tracks, the caption files
 * are listed in the page's own components and the player draws the lines itself.
 */
const seek = (page: Page, time: number) =>
  page.evaluate((value) => {
    const video = document.querySelector('video')
    if (video) video.currentTime = value
  }, time)

const GERMAN = '[es] Eins: ein Piepton markiert den Beginn jeder Zeile.'

test.beforeEach(async ({ page, background }) => {
  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: { targetLanguage: 'es' }
    })
  )
  await page.goto(`${SITE}/udemy/lecture.html`)
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 1
  )
})

test('with the captions off, reads a file worth translating and follows the next lecture', async ({
  page
}) => {
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 1)
  const line = page.locator('.dw-subs__line')
  await expect(line).toHaveText(
    '[es] One: a beep marks the start of every line.'
  )
  await page.getByRole('button', { name: 'Next lecture' }).click()
  await expect(line).toHaveText(GERMAN)
})

test('follows the captions the viewer turns on, and hides the player rendering', async ({
  page
}) => {
  const native = page.locator('[data-purpose="captions-cue-text"]')
  await page.getByRole('button', { name: 'Deutsch' }).click()
  await seek(page, 1)
  await expect(native).toBeVisible()
  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  await button.click()
  const line = page.locator('.dw-subs__line')
  await expect(line).toHaveText(GERMAN)
  await expect(native).toBeHidden()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(line).toHaveText(
    '[es] One: a beep marks the start of every line.'
  )
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(native).toBeVisible()
})
