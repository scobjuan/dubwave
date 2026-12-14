import type { Page } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/**
 * The YouTube adapter (ADR 0033) on a YouTube-like fixture page: the page script keeps the timed
 * text the stub player downloads, the source turns it into Dubwave's lines and hides the
 * player's own captions while Dubwave is on.
 */
const seek = (page: Page, time: number) =>
  page.evaluate((value) => {
    const video = document.querySelector('video')
    if (video) video.currentTime = value
  }, time)

const playerTrack = (page: Page) =>
  page.evaluate(() => {
    const player = document.getElementById('movie_player') as HTMLElement & {
      getOption: (module: string, option: string) => { languageCode?: string }
    }
    return player.getOption('captions', 'track').languageCode ?? null
  })

// `background` waits until the page script is registered: it must be in the page before the
// player requests captions.
test.beforeEach(async ({ page, background }) => {
  expect(background.url()).toContain('background')
  await page.goto(`${SITE}/youtube/watch.html`)
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 1
  )
})

test('reads the player captions, hides them, and gives them back when off', async ({
  page
}) => {
  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  const native = page.locator('.ytp-caption-window-container')
  expect(await playerTrack(page)).toBeNull()

  await button.click()
  // Dubwave turned the player's captions on, preferring the track a person wrote.
  await expect.poll(() => playerTrack(page)).toBe('en')
  await seek(page, 1)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'One: the YouTube-like player sent this line.'
  )
  await expect(native).toBeHidden()

  await seek(page, 16)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'Six: last line of the YouTube sample.'
  )

  // Off: the hiding rule is gone, and the captions Dubwave turned on are off again.
  await button.click()
  await expect(native).not.toHaveCSS('display', 'none')
  await expect.poll(() => playerTrack(page)).toBeNull()
})

test('translates the YouTube lines ahead of playback', async ({
  page,
  background
}) => {
  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: { targetLanguage: 'es' }
    })
  )
  await page.reload()
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 1
  )
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 4)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    '[es] Two: it came from the timed text payload.'
  )
  await expect(page.locator('.dw-subs__original')).toHaveText(
    'Two: it came from the timed text payload.'
  )
})

test('moves to the lines of the next video', async ({ page }) => {
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 1)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'One: the YouTube-like player sent this line.'
  )
  await page.evaluate(() => {
    ;(window as unknown as { fixtureNext: () => void }).fixtureNext()
  })
  await page.waitForFunction(
    () => document.querySelector('video')?.src.includes('fixture02') === true
  )
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 1
  )
  await seek(page, 1)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'Next video one: these lines belong to the second video.'
  )
  await seek(page, 16)
  await expect(page.locator('.dw-subs__line')).toHaveText('')
})
