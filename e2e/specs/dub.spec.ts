import type { Page, Worker } from '@playwright/test'

import { expect, SITE, test, type WorkerGlobal } from '../support/extension'

interface Spoken {
  text: string
  voice: string | null
  lang: string
  rate: number
  /** Video time when the line was handed to the voice. */
  at: number
}

/**
 * Replaces `speechSynthesis` in the extension's isolated world (where the content script speaks)
 * with a fake that lists one Spanish voice, records each line with the video time and ends it
 * after 40 ms per character: the test browser has no system voices. `blocked` makes every line
 * fail as Chromium does before the viewer interacts with the page.
 */
const fakeVoices = (background: Worker, blocked = false) =>
  background.evaluate(async (refuse) => {
    const { chrome } = globalThis as unknown as WorkerGlobal
    const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1/*' })
    if (tab?.id === undefined) throw new Error('fixture tab not found')
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [refuse],
      func: (fail: boolean) => {
        const scope = globalThis as unknown as Record<string, unknown>
        const spoken: unknown[] = []
        const cancels: number[] = []
        scope.__spoken = spoken
        scope.__cancels = cancels
        const voice = {
          voiceURI: 'Spanish (Spain) espeak-ng',
          name: 'Spanish (Spain) espeak-ng',
          lang: 'es',
          localService: true,
          default: false
        }
        let current: {
          onstart: (() => void) | null
          onend: (() => void) | null
          onerror: ((event: { error: string }) => void) | null
        } | null = null
        let timers: number[] = []
        const Utterance = class {
          voice: unknown = null
          lang = ''
          rate = 1
          onstart: (() => void) | null = null
          onend: (() => void) | null = null
          onerror: ((event: { error: string }) => void) | null = null
          constructor(readonly text: string) {}
        }
        Object.defineProperty(scope, 'SpeechSynthesisUtterance', {
          value: Utterance,
          configurable: true
        })
        const synth = {
          paused: false,
          getVoices: () => [voice],
          speak: (utterance: {
            text: string
            voice: { voiceURI: string } | null
            lang: string
            rate: number
            onstart: (() => void) | null
            onend: (() => void) | null
            onerror: ((event: { error: string }) => void) | null
          }) => {
            spoken.push({
              text: utterance.text,
              voice: utterance.voice?.voiceURI ?? null,
              lang: utterance.lang,
              rate: utterance.rate,
              at: document.querySelector('video')?.currentTime ?? -1
            })
            current = utterance
            if (fail) {
              timers.push(
                window.setTimeout(() => {
                  utterance.onerror?.({ error: 'not-allowed' })
                }, 5)
              )
              return
            }
            timers.push(
              window.setTimeout(() => utterance.onstart?.(), 5),
              window.setTimeout(
                () => utterance.onend?.(),
                (40 * utterance.text.length) / utterance.rate
              )
            )
          },
          cancel: () => {
            cancels.push(document.querySelector('video')?.currentTime ?? -1)
            for (const id of timers) window.clearTimeout(id)
            timers = []
            current?.onerror?.({ error: 'interrupted' })
            current = null
          },
          resume: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined
        }
        Object.defineProperty(scope, 'speechSynthesis', {
          value: synth,
          configurable: true
        })
      }
    })
  }, blocked)

/** Reads a value the fake left in the isolated world. */
const isolated = (background: Worker, name: '__spoken' | '__cancels') =>
  background.evaluate(async (key) => {
    const { chrome } = globalThis as unknown as WorkerGlobal
    const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1/*' })
    if (tab?.id === undefined) throw new Error('fixture tab not found')
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [key],
      func: (field: string) =>
        (globalThis as unknown as Record<string, unknown>)[field]
    })
    return result?.result
  }, name)

const settings = (background: Worker, value: Record<string, unknown>) =>
  background.evaluate(
    (next) =>
      (globalThis as unknown as WorkerGlobal).chrome.storage.sync.set({
        settings: next
      }),
    value
  )

/**
 * Plays from the start once the first line is translated: the first batch can take seconds on a
 * busy machine while the translation host starts, and a line translated too late is dropped.
 */
const play = async (page: Page) => {
  const seek = (time: number) =>
    page.evaluate((value) => {
      const element = document.querySelector('video')
      if (element) element.currentTime = value
    }, time)
  await seek(1)
  await expect(page.locator('.dw-subs__line')).toHaveText(/^\[es\] One: /)
  await seek(0)
  await page.evaluate(async () => {
    const element = document.querySelector('video')
    if (!element) return
    element.muted = true
    await element.play()
  })
}

const video = (page: Page, action: 'pause' | 'play') =>
  page.evaluate(async (what) => {
    const element = document.querySelector('video')
    if (what === 'pause') element?.pause()
    else await element?.play()
  }, action)

test.beforeEach(async ({ page, background }) => {
  await settings(background, {
    targetLanguage: 'es',
    voices: { es: 'Spanish (Spain) espeak-ng' }
  })
  await page.goto(`${SITE}/index.html`)
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 3
  )
})

test('the dub speaks each translated line at its cue with the chosen voice', async ({
  page,
  background
}) => {
  await fakeVoices(background)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await play(page)
  await expect
    .poll(
      async () => ((await isolated(background, '__spoken')) as Spoken[]).length,
      {
        timeout: 10_000
      }
    )
    .toBeGreaterThanOrEqual(2)
  const [first, second] = (await isolated(background, '__spoken')) as Spoken[]
  expect(first).toMatchObject({
    // The fake engine's `[es] ` tag reads like a sound description: the voice leaves it out.
    text: 'One: a beep marks the start of every line.',
    voice: 'Spanish (Spain) espeak-ng',
    lang: 'es'
  })
  expect(second?.text).toBe(
    'Two: the big number in the video is the line number.'
  )
  // Each line starts with its cue (0.5 s and 3.5 s), with room for slow CI machines.
  expect(first?.at).toBeGreaterThanOrEqual(0.3)
  expect(first?.at).toBeLessThan(1)
  expect(second?.at).toBeGreaterThanOrEqual(3.3)
  expect(second?.at).toBeLessThan(4)
  // The subtitles stay in "Both" mode.
  await expect(page.locator('.dw-subs__line')).toHaveText(/^\[es\] /)

  // The original audio is lowered to 15% while a line is spoken (ADR 0006).
  const volume = () =>
    page.evaluate(() => document.querySelector('video')?.volume)
  await expect.poll(volume).toBeCloseTo(0.15)

  await video(page, 'pause')
  await expect.poll(volume).toBe(1)
  await expect
    .poll(
      async () => ((await isolated(background, '__cancels')) as number[]).length
    )
    .toBeGreaterThanOrEqual(1)
})

test('dub mode hides the subtitles while the voice speaks', async ({
  page,
  background
}) => {
  await fakeVoices(background)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await play(page)
  await settings(background, {
    targetLanguage: 'es',
    mode: 'dub',
    voices: { es: 'Spanish (Spain) espeak-ng' }
  })
  await expect(page.locator('.dw-subs')).toBeHidden()
  await expect
    .poll(
      async () => ((await isolated(background, '__spoken')) as Spoken[]).length,
      { timeout: 10_000 }
    )
    .toBeGreaterThanOrEqual(1)
})

test('the video asks for a click when the browser refuses to speak', async ({
  page,
  background
}) => {
  await fakeVoices(background, true)
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await play(page)
  await expect(page.locator('.dw-dl__title')).toHaveText(
    'Click the video to hear the voice'
  )
  // The subtitles keep working.
  await expect(page.locator('.dw-subs__line')).toHaveText(/^\[es\] /)
})

test('subtitles the viewer picks in the target language are read as they are', async ({
  page,
  background
}) => {
  await page.goto(`${SITE}/vimeo/player.html`)
  await page.waitForFunction(
    () => (document.querySelector('video')?.readyState ?? 0) >= 3
  )
  await fakeVoices(background)
  await page.getByRole('button', { name: 'Español' }).click()
  await page.getByRole('button', { name: 'Dubwave subtitles' }).click()
  await video(page, 'play')
  await expect
    .poll(
      async () => ((await isolated(background, '__spoken')) as Spoken[]).length
    )
    .toBeGreaterThanOrEqual(1)
  const [first] = (await isolated(background, '__spoken')) as Spoken[]
  expect(first).toMatchObject({ lang: 'es' })
  expect(first?.text).toMatch(/^Uno/)
  await expect(page.locator('.dw-subs__line')).not.toHaveText(/^\[es\]/)
})
