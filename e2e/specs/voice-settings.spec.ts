import AxeBuilder from '@axe-core/playwright'

import { expect, test, type WorkerGlobal } from '../support/extension'

interface FakeVoice {
  voiceURI: string
  name: string
  lang: string
  localService: boolean
  default: boolean
}

/**
 * Replaces `speechSynthesis` in the page with a fake that lists the given voices and records each
 * spoken line (`globalThis.__spoken`): the test browser has no system voices.
 */
const stubVoices = (voices: FakeVoice[]): void => {
  const scope = globalThis as unknown as Record<string, unknown>
  const spoken: { text: string; voice: string | null; lang: string }[] = []
  scope.__spoken = spoken
  class Utterance {
    voice: FakeVoice | null = null
    lang = ''
    rate = 1
    onstart: (() => void) | null = null
    onend: (() => void) | null = null
    onerror: ((event: { error: string }) => void) | null = null
    constructor(readonly text: string) {}
  }
  Object.defineProperty(scope, 'SpeechSynthesisUtterance', { value: Utterance })
  Object.defineProperty(scope, 'speechSynthesis', {
    value: {
      paused: false,
      getVoices: () => voices,
      speak: (utterance: Utterance) => {
        spoken.push({
          text: utterance.text,
          voice: utterance.voice?.voiceURI ?? null,
          lang: utterance.lang
        })
        setTimeout(() => utterance.onstart?.(), 5)
        setTimeout(() => utterance.onend?.(), 20)
      },
      cancel: () => undefined,
      resume: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined
    }
  })
}

const voice = (name: string, lang: string, localService = true): FakeVoice => ({
  voiceURI: `${name} espeak-ng`,
  name: `${name} espeak-ng`,
  lang,
  localService,
  default: false
})

const VOICES = [
  voice('English (America)', 'en-US'),
  voice('English (America)+Max', 'en-US'),
  voice('English (Great Britain)', 'en-GB'),
  voice('Google US English', 'en-US', false),
  voice('Spanish (Spain)', 'es'),
  voice('Spanish (Spain)+Annie', 'es')
]

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

test('the settings page picks a voice and variant per language and tests it', async ({
  page,
  extensionId,
  background
}) => {
  await page.addInitScript(stubVoices, VOICES)
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  const section = page.locator('#voice')
  const voiceList = section.getByLabel('English voice')
  await expect(voiceList.locator('option')).toHaveText([
    'English (America) espeak-ng',
    'English (Great Britain) espeak-ng'
  ])
  const variant = section.getByLabel('Variant')
  await expect(variant.locator('option')).toHaveText(['Standard', 'Max'])
  await variant.selectOption({ label: 'Max' })
  await expect
    .poll(() =>
      background.evaluate(async () => {
        const stored = await (
          globalThis as unknown as WorkerGlobal
        ).chrome.storage.sync.get('settings')
        return (stored.settings as { voices?: unknown } | undefined)?.voices
      })
    )
    .toEqual({ en: 'English (America)+Max espeak-ng' })

  await section.getByRole('button', { name: 'Test voice' }).click()
  await expect
    .poll(() =>
      page.evaluate(
        () => (globalThis as unknown as { __spoken: unknown }).__spoken
      )
    )
    .toEqual([
      {
        text: 'Hello. This is how Dubwave sounds with this voice.',
        voice: 'English (America)+Max espeak-ng',
        lang: 'en-US'
      }
    ])
  const results = await new AxeBuilder({ page })
    .include('#voice')
    .withTags(AXE_TAGS)
    .analyze()
  expect(results.violations).toEqual([])

  // Spanish has its own voice and speaks the sample from the Spanish catalog.
  await voiceList.selectOption({ index: 1 })
  await expect(variant).toBeHidden()
  await page.locator('#translation select').selectOption('es')
  await expect(section.getByLabel('Spanish voice')).toBeVisible()
  await section.getByRole('button', { name: 'Test voice' }).click()
  await expect
    .poll(() =>
      page.evaluate(() =>
        (globalThis as unknown as { __spoken: { text: string }[] }).__spoken.at(
          -1
        )
      )
    )
    .toEqual({
      text: 'Hola. Así suena Dubwave con esta voz.',
      voice: 'Spanish (Spain) espeak-ng',
      lang: 'es'
    })
})

test('the settings page explains how to get a voice when there is none', async ({
  page,
  extensionId
}) => {
  await page.addInitScript(stubVoices, [
    voice('Google US English', 'en-US', false),
    voice('Spanish (Spain)', 'es')
  ])
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  const section = page.locator('#voice')
  await expect(
    section.getByText(
      'No English voice on this device. The dub needs a voice installed on your system.'
    )
  ).toBeVisible()
  await expect(
    section.getByRole('link', { name: 'How to add voices' })
  ).toHaveAttribute('href', /user-guide\/dubbing\/#voices$/)
  const results = await new AxeBuilder({ page })
    .include('#voice')
    .withTags(AXE_TAGS)
    .analyze()
  expect(results.violations).toEqual([])
})
