import type { Page } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/** Jumps to a time of the timing sample once the video can seek. */
async function seek(page: Page, time: number): Promise<void> {
  await page.waitForFunction(() => {
    const video = document.querySelector('video')
    return video !== null && video.readyState >= 1
  })
  await page.evaluate((value) => {
    const video = document.querySelector('video')
    if (video) video.currentTime = value
  }, time)
}

/** Text of the cue Dubwave put in its own native track, read from the page. */
const ownTrack = (page: Page) =>
  page.evaluate(() => {
    const video = document.querySelector('video')
    const track = [...(video?.textTracks ?? [])].find(
      (item) => item.label === 'Dubwave'
    )
    const cue = track?.activeCues?.[0] as
      (TextTrackCue & { text?: string }) | undefined
    return { mode: track?.mode, text: cue?.text }
  })

/** Whether the Dubwave layer is in the top layer, where it is drawn above a fullscreen video. */
const inTopLayer = (page: Page) =>
  page.evaluate(
    () =>
      document.querySelector('[data-dubwave]')?.matches(':popover-open') ??
      false
  )

test.beforeEach(async ({ page, background }) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/player.html`)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
})

test('lines follow the timing sample, also after seeking back', async ({
  page
}) => {
  const line = page.locator('.dw-subs__line')
  await seek(page, 7)
  await expect(line).toHaveText(
    'Three: this text and the number change together.'
  )
  await seek(page, 3.2)
  await expect(page.locator('.dw-subs')).toBeHidden()
  await seek(page, 13)
  await expect(line).toHaveText('Five: try fullscreen from both buttons below.')
  await seek(page, 1)
  await expect(line).toHaveText('One: a beep marks the start of every line.')
})

test('subtitles stay visible when the player goes fullscreen', async ({
  page
}) => {
  await page.getByRole('button', { name: 'Fullscreen player' }).click()
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement?.id))
    .toBe('player')
  await seek(page, 7)
  const line = page.locator('.dw-subs__line')
  await expect(line).toHaveText(
    'Three: this text and the number change together.'
  )
  await expect(line).toBeVisible()
  expect(
    await page.evaluate(
      () => document.querySelector('[data-dubwave]')?.parentElement?.id
    )
  ).toBe('player')
})

test('a fullscreen video element keeps the Dubwave layer above it', async ({
  page
}) => {
  await seek(page, 4)
  await page.getByRole('button', { name: 'Fullscreen video element' }).click()
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement?.id))
    .toBe('video')
  await expect.poll(() => inTopLayer(page)).toBe(true)
  const line = page.locator('.dw-subs__line')
  await expect(line).toHaveText(
    'Two: the big number in the video is the line number.'
  )
  await expect(line).toBeVisible()
  await seek(page, 10)
  await expect(line).toHaveText(
    'Four: seek back and forth to check the timing.'
  )
  // The browser's own captions stay off: the layer draws the lines with the Dubwave style.
  expect((await ownTrack(page)).mode).not.toBe('showing')

  await page.evaluate(() => document.exitFullscreen())
  await expect.poll(() => inTopLayer(page)).toBe(false)
  await expect(line).toHaveText(
    'Four: seek back and forth to check the timing.'
  )
})

test('the native fullscreen of the plain player shows the lines', async ({
  page
}) => {
  await page.goto(`${SITE}/index.html`)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seek(page, 7)
  // Double click is the native fullscreen of Chromium's built-in video controls.
  await page.locator('video').dblclick({ position: { x: 320, y: 120 } })
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement?.tagName))
    .toBe('VIDEO')
  await expect.poll(() => inTopLayer(page)).toBe(true)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'Three: this text and the number change together.'
  )
})

test('turning Dubwave on during native fullscreen shows the lines', async ({
  page,
  background
}) => {
  // Like the shortcut on a site without access: the script arrives while the video is fullscreen.
  await background.evaluate(() =>
    (
      globalThis as unknown as WorkerGlobal
    ).chrome.scripting.unregisterContentScripts()
  )
  await page.goto(`${SITE}/index.html`)
  await seek(page, 7)
  await page.locator('video').dblclick({ position: { x: 320, y: 120 } })
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement?.tagName))
    .toBe('VIDEO')
  await background.evaluate(async () => {
    const { chrome } = globalThis as unknown as WorkerGlobal
    const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1/*' })
    if (tab?.id === undefined) throw new Error('fixture tab not found')
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['/content-scripts/content.js']
    })
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        globalThis.__dubwave?.setActive(true)
      }
    })
  })
  await expect.poll(() => inTopLayer(page)).toBe(true)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'Three: this text and the number change together.'
  )
})
