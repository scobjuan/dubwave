import type { Page } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/**
 * The generic text track adapter on a Coursera-like lecture page (ADR 0043): many caption tracks,
 * none default, drawn by the browser, and swapped by the page for the next lecture.
 */
const seek = (page: Page, time: number) =>
  page.evaluate((value) => {
    const video = document.querySelector('video')
    if (video) video.currentTime = value
  }, time)

const modes = (page: Page) =>
  page.evaluate(() =>
    [...(document.querySelector('video')?.textTracks ?? [])]
      .map((track) => `${track.language}:${track.mode}`)
      .join(' ')
  )

test.beforeEach(async ({ page, background }) => {
  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: { targetLanguage: 'es' }
    })
  )
  await page.goto(`${SITE}/coursera/lecture.html`)
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 1
  )
})

test('with the captions off, picks a track worth translating and follows the next lecture', async ({
  page
}) => {
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 1)
  const line = page.locator('.dw-subs__line')
  await expect(line).toHaveText(
    '[es] One: a beep marks the start of every line.'
  )
  await page.getByRole('button', { name: 'Next lecture' }).click()
  await expect(line).toHaveText(
    '[es] Eins: ein Piepton markiert den Beginn jeder Zeile.'
  )
})

test('takes over the captions the viewer turned on and gives them back', async ({
  page
}) => {
  await page.getByRole('button', { name: 'Deutsch' }).click()
  await seek(page, 1)
  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  await button.click()
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] Eins: ein Piepton markiert den Beginn jeder Zeile.'
  )
  expect(await modes(page)).toBe('de:hidden en:disabled es:disabled')
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(await modes(page)).toBe('de:showing en:disabled es:disabled')
})
