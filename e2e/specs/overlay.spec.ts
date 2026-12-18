import AxeBuilder from '@axe-core/playwright'
import type { FrameLocator, Page } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

/** Waits until the video can seek, then jumps to a time inside the first cue. */
async function seekToFirstCue(
  page: Page | ReturnType<Page['mainFrame']>
): Promise<void> {
  await page.waitForFunction(() => {
    const video = document.querySelector('video')
    return video !== null && video.readyState >= 1
  })
  await page.evaluate(() => {
    const video = document.querySelector('video')
    if (video) video.currentTime = 1
  })
}

const trackMode = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => document.querySelector('video')?.textTracks[0]?.mode)

test('the floating button turns subtitles on and off over a plain video', async ({
  page,
  background
}) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/index.html`)
  const button = page.getByRole('button', { name: 'Dubwave subtitles' })
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => trackMode(page)).toBe('showing')

  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => trackMode(page)).toBe('hidden')
  await seekToFirstCue(page)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'One: a beep marks the start of every line.'
  )

  await page.evaluate(() => {
    const video = document.querySelector('video')
    if (video) video.currentTime = 4
  })
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'Two: the big number in the video is the line number.'
  )

  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.dw-subs')).toBeHidden()
  await expect.poll(() => trackMode(page)).toBe('showing')
})

test('the page with the layer on passes axe', async ({ page, background }) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/index.html`)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await seekToFirstCue(page)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'One: a beep marks the start of every line.'
  )
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
})

test('videos inside shadow roots and embedded frames get the layer', async ({
  page,
  background
}) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/shadow.html`)
  await expect(
    page.getByRole('button', { name: 'Dubwave subtitles' })
  ).toBeVisible()

  await page.goto(`${SITE}/frame.html`)
  const frame: FrameLocator = page.frameLocator('iframe')
  const button = frame.getByRole('button', { name: 'Dubwave subtitles' })
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  const child = page
    .frames()
    .find((candidate) => candidate.url().endsWith('/index.html'))
  if (!child) throw new Error('embedded frame not found')
  await seekToFirstCue(child)
  await expect(frame.locator('.dw-subs__line')).toHaveText(
    'One: a beep marks the start of every line.'
  )
})

test('an always-on site starts by itself and follows display settings', async ({
  page,
  background
}) => {
  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: {
        alwaysOnSites: ['127.0.0.1'],
        subtitles: { position: 'top', color: 'yellow' }
      }
    })
  )
  await page.goto(`${SITE}/index.html`)
  await expect(
    page.getByRole('button', { name: 'Dubwave subtitles' })
  ).toHaveAttribute('aria-pressed', 'true')
  await seekToFirstCue(page)
  await expect(page.locator('.dw-subs__line')).toHaveText(
    'One: a beep marks the start of every line.'
  )
  await expect(page.locator('.dw-subs')).toHaveClass(/dw-subs--top/)
  await expect(page.locator('.dw-subs__line')).toHaveCSS(
    'color',
    'rgb(255, 225, 77)'
  )

  await background.evaluate(() =>
    (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
      settings: { floatingButton: false }
    })
  )
  await expect(page.locator('.dw-fab')).toBeHidden()
})

test('the extension reads and drives the tab through the frame API', async ({
  page,
  background
}) => {
  await page.goto(`${SITE}/frame.html`)
  await expect(
    page
      .frameLocator('iframe')
      .getByRole('button', { name: 'Dubwave subtitles' })
  ).toBeVisible()
  const run = (active: boolean | null) =>
    background.evaluate(async (value) => {
      const [tab] = await (
        globalThis as unknown as WorkerGlobal
      ).chrome.tabs.query({ url: 'http://127.0.0.1/*' })
      if (tab?.id === undefined) throw new Error('fixture tab not found')
      const target = { tabId: tab.id, allFrames: true }
      if (value !== null)
        await (
          globalThis as unknown as WorkerGlobal
        ).chrome.scripting.executeScript({
          target,
          func: (on: boolean) => {
            globalThis.__dubwave?.setActive(on)
          },
          args: [value]
        })
      const results = await (
        globalThis as unknown as WorkerGlobal
      ).chrome.scripting.executeScript({
        target,
        func: () => globalThis.__dubwave?.status() ?? null
      })
      return results.map((entry) => entry.result)
    }, active)

  expect(await run(null)).toEqual([
    { videos: 0, active: false },
    { videos: 1, active: false }
  ])
  expect(await run(true)).toEqual([
    { videos: 0, active: true },
    { videos: 1, active: true }
  ])
  await expect(
    page
      .frameLocator('iframe')
      .getByRole('button', { name: 'Dubwave subtitles' })
  ).toHaveAttribute('aria-pressed', 'true')
})

test('the floating button moves off the player buttons in its corner', async ({
  page,
  background
}) => {
  expect(background).toBeDefined()
  await page.goto(`${SITE}/corner.html`)
  const fab = page.getByRole('button', { name: 'Dubwave subtitles' })
  const apart = async (name: string) => {
    const [own, other] = await Promise.all([
      fab.boundingBox(),
      page.getByRole('button', { name }).boundingBox()
    ])
    if (!own || !other) return false
    return (
      own.x >= other.x + other.width ||
      other.x >= own.x + own.width ||
      own.y >= other.y + other.height ||
      other.y >= own.y + own.height
    )
  }
  // The button moves once the dock has been under it for a moment (ADR 0041).
  for (const name of ['Like', 'Watch later', 'Share'])
    await expect.poll(() => apart(name), { message: name }).toBe(true)
  await fab.click()
  await expect(fab).toHaveAttribute('aria-pressed', 'true')

  // Scrolled under the page header: its Sign in button covers the Dubwave button but is not the
  // player's, so the button keeps its spot.
  const before = await fab.boundingBox()
  const scroll = Math.round((before?.y ?? 0) - 20)
  await page.evaluate((y) => {
    scrollTo(0, y)
  }, scroll)
  await page.waitForTimeout(1000)
  const after = await fab.boundingBox()
  expect(after?.x).toBe(before?.x)
  expect((after?.y ?? 0) - (before?.y ?? 0)).toBe(-scroll)
})
