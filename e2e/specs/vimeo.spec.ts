import type { Page } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/**
 * The Vimeo adapter (ADR 0040) on a Vimeo-like fixture page: the player lists German, Spanish
 * and English tracks, resets any track mode it did not set and draws its own captions. Dubwave
 * reads a file through a detached track, follows the viewer's choice and hides the player's
 * captions while it is on.
 */
const seek = (page: Page, time: number) =>
  page.evaluate((value) => {
    const video = document.querySelector('video')
    if (video) video.currentTime = value
  }, time)

const playerModes = (page: Page) =>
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
  await page.goto(`${SITE}/vimeo/player.html`)
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 1
  )
})

test('translates a track Dubwave picks without touching the player', async ({
  page
}) => {
  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  await button.click()
  // Target Spanish: the English track is the one worth translating, not the German default.
  await seek(page, 1)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] One: a beep marks the start of every line.'
  )
  await expect(page.locator('.dw-subs__original')).toHaveText(
    'One: a beep marks the start of every line.'
  )
  await seek(page, 16)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] Six: last line of the timing sample.'
  )
  expect(await playerModes(page)).toBe('de:disabled es:disabled en:disabled')

  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.dw-subs')).toBeHidden()
  expect(await playerModes(page)).toBe('de:disabled es:disabled en:disabled')
})

test('follows the captions the viewer turns on, and hides the player rendering', async ({
  page
}) => {
  const native = page.locator('.vp-captions')
  await page.getByRole('button', { name: 'Deutsch' }).click()
  await seek(page, 1)
  await expect(native).toHaveText(
    'Eins: ein Piepton markiert den Beginn jeder Zeile.'
  )

  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  await button.click()
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] Eins: ein Piepton markiert den Beginn jeder Zeile.'
  )
  await expect(native).toBeHidden()

  // The viewer switches to English in the player: Dubwave follows.
  await page.getByRole('button', { name: 'English' }).click()
  await seek(page, 4)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] Two: the big number in the video is the line number.'
  )
  expect(await playerModes(page)).toBe('de:disabled es:disabled en:hidden')

  // Off: the player's captions show again.
  await button.click()
  await expect(native).toBeVisible()
  await expect(native).toHaveText(
    'Two: the big number in the video is the line number.'
  )
})
