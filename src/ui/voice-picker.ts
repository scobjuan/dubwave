import { browser } from 'wxt/browser'

import { t } from '@/shared/i18n'
import type { TargetLanguage } from '@/shared/languages'
import {
  type SpeechEngine,
  SpeechError,
  type SpeechFailure
} from '@/speech/engine'
import { systemSpeechEngine } from '@/speech/system-engine'
import { groupVoices, type VoiceGroup } from '@/speech/voice-groups'

/** Catalog key of the sentence the voice test speaks. */
export const SAMPLE_KEY = 'voiceSample'

/** Longest sample sentence accepted from a catalog. */
export const MAX_SAMPLE = 300

/** Documentation section on getting system voices, linked when a language has none. */
export const VOICES_HELP_URL =
  'https://scobjuan.github.io/dubwave/user-guide/dubbing/#voices'

/** Reads the message catalog of a language shipped with the extension. */
export type CatalogLoader = (language: TargetLanguage) => Promise<unknown>

const loadCatalog: CatalogLoader = async (language) => {
  const response = await fetch(
    browser.runtime.getURL(`/_locales/${language}/messages.json`)
  )
  return response.json()
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The sentence the voice test speaks, in the language of the voice (not of the interface): it is
 * read from that language's own catalog in `_locales`, so the text stays with the translations.
 * @param language - language of the voice
 * @param load - catalog reader
 * @returns the sample, or the interface sample when the catalog cannot be read
 */
export async function voiceSample(
  language: TargetLanguage,
  load: CatalogLoader = loadCatalog
): Promise<string> {
  try {
    const catalog = await load(language)
    const entry = isPlain(catalog) ? catalog[SAMPLE_KEY] : null
    const message = isPlain(entry) ? entry.message : null
    if (
      typeof message === 'string' &&
      message.trim() !== '' &&
      message.length <= MAX_SAMPLE
    )
      return message
  } catch {
    // A missing or broken catalog falls back to the interface language.
  }
  return t('voiceSample')
}

/**
 * The speech engine of an extension page (settings, popup): the system voices are the same as in
 * the video's frame, so ids chosen here work there.
 * @returns the engine, or null when the browser has no speech synthesis
 */
export function pageSpeechEngine(): SpeechEngine | null {
  return systemSpeechEngine(window)
}

/**
 * Lists the voices of a language, grouped by voice.
 * @param engine - speech engine, or null
 * @param language - target language
 * @returns the groups, empty when there is no voice
 */
export async function loadVoiceGroups(
  engine: SpeechEngine | null,
  language: TargetLanguage
): Promise<VoiceGroup[]> {
  if (!engine) return []
  try {
    return groupVoices(await engine.voices(language))
  } catch {
    return []
  }
}

/**
 * Speaks the sample sentence with a voice. Call it from a click: Chromium speaks only after a user
 * gesture.
 * @param engine - speech engine, or null
 * @param voice - voice id, or null for the first voice
 * @param language - language of the voice
 * @param sample - sentence to speak
 * @returns null when the sentence was spoken, otherwise why not
 */
export async function testVoice(
  engine: SpeechEngine | null,
  voice: string | null,
  language: TargetLanguage,
  sample: string
): Promise<SpeechFailure | null> {
  if (!engine) return 'no-voice'
  try {
    await engine.speak(sample, { voice, lang: language, rate: 1 })
    return null
  } catch (error) {
    return error instanceof SpeechError ? error.reason : 'failed'
  }
}
