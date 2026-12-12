import { browser } from 'wxt/browser'

import {
  AUTO_TARGET,
  TARGET_LANGUAGES,
  type TargetLanguage,
  type TargetSetting
} from '@/shared/languages'
import { isValidHost } from '@/shared/sites'

/** Interface theme (ADR 0023): dark by default. */
export type Theme = 'dark' | 'light' | 'system'

/** Subtitle overlay preferences (ADR 0008). */
export interface SubtitleSettings {
  show: 'translation' | 'both'
  size: 's' | 'm' | 'l'
  color: 'white' | 'yellow' | 'cyan'
  background: number
  position: 'bottom' | 'top'
}

/** What Dubwave gives the viewer: translated subtitles, the dubbed voice, or both. */
export type DubMode = 'subtitles' | 'dub' | 'both'

/** Chosen voice id per target language (ADR 0005); a missing language uses the first voice. */
export type VoiceSettings = Partial<Record<TargetLanguage, string>>

/** Every user setting, stored in `storage.sync` under {@link SETTINGS_KEY}. */
export interface Settings {
  theme: Theme
  subtitles: SubtitleSettings
  /** Language to translate into: the browser language or a chosen one (ADR 0011). */
  targetLanguage: TargetSetting
  mode: DubMode
  voices: VoiceSettings
  /** Original volume kept while the voice speaks, in percent; 0 mutes it (ADR 0006). */
  duckLevel: number
  floatingButton: boolean
  announce: boolean
  alwaysOnSites: string[]
}

/** Storage key of the settings object. */
export const SETTINGS_KEY = 'settings'

/** Maximum number of sites in the "always on" list (keeps the sync quota safe). */
export const MAX_SITES = 200

/** Longest voice id kept (Firefox voice URIs are about 70 characters). */
export const MAX_VOICE_ID = 512

/** Settings of a fresh install. */
export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  subtitles: {
    show: 'both',
    size: 'm',
    color: 'white',
    background: 80,
    position: 'bottom'
  },
  targetLanguage: AUTO_TARGET,
  mode: 'both',
  voices: {},
  duckLevel: 15,
  floatingButton: true,
  announce: false,
  alwaysOnSites: []
}

type Plain = Record<string, unknown>

const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const pick = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T => (allowed.includes(value as T) ? (value as T) : fallback)

const percent = (value: unknown, fallback: number): number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 100
    ? value
    : fallback

const voiceIds = (value: unknown): VoiceSettings => {
  const input = isPlain(value) ? value : {}
  const voices: VoiceSettings = {}
  for (const language of TARGET_LANGUAGES) {
    const id = input[language]
    if (typeof id === 'string' && id.length > 0 && id.length <= MAX_VOICE_ID)
      voices[language] = id
  }
  return voices
}

const flag = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback

/**
 * Validates stored or received settings. Unknown fields are dropped and invalid values fall back
 * to the defaults, so a corrupted or older object never breaks the extension (RULES.md section 6).
 * @param raw - untrusted value
 * @returns complete, valid settings
 */
export function parseSettings(raw: unknown): Settings {
  const input = isPlain(raw) ? raw : {}
  const subs = isPlain(input.subtitles) ? input.subtitles : {}
  const defaults = DEFAULT_SETTINGS.subtitles
  const sites = Array.isArray(input.alwaysOnSites) ? input.alwaysOnSites : []
  return {
    theme: pick(
      input.theme,
      ['dark', 'light', 'system'],
      DEFAULT_SETTINGS.theme
    ),
    subtitles: {
      show: pick(subs.show, ['translation', 'both'], defaults.show),
      size: pick(subs.size, ['s', 'm', 'l'], defaults.size),
      color: pick(subs.color, ['white', 'yellow', 'cyan'], defaults.color),
      background: percent(subs.background, defaults.background),
      position: pick(subs.position, ['bottom', 'top'], defaults.position)
    },
    targetLanguage: pick<TargetSetting>(
      input.targetLanguage,
      [AUTO_TARGET, ...TARGET_LANGUAGES],
      DEFAULT_SETTINGS.targetLanguage
    ),
    mode: pick(input.mode, ['subtitles', 'dub', 'both'], DEFAULT_SETTINGS.mode),
    voices: voiceIds(input.voices),
    duckLevel: percent(input.duckLevel, DEFAULT_SETTINGS.duckLevel),
    floatingButton: flag(input.floatingButton, DEFAULT_SETTINGS.floatingButton),
    announce: flag(input.announce, DEFAULT_SETTINGS.announce),
    alwaysOnSites: [
      ...new Set(
        sites.filter(
          (site): site is string =>
            typeof site === 'string' && isValidHost(site)
        )
      )
    ].slice(0, MAX_SITES)
  }
}

/**
 * Reads the settings.
 * @returns the stored settings, validated
 */
export async function loadSettings(): Promise<Settings> {
  const stored = await browser.storage.sync.get(SETTINGS_KEY)
  return parseSettings(stored[SETTINGS_KEY])
}

/**
 * Replaces the stored settings after validating them.
 * @param settings - new settings
 * @returns the settings as stored
 */
export async function saveSettings(settings: Settings): Promise<Settings> {
  const valid = parseSettings(settings)
  await browser.storage.sync.set({ [SETTINGS_KEY]: valid })
  return valid
}

/**
 * Calls back with the new settings whenever they change in any context.
 * @param listener - receives the validated settings
 * @returns a function that stops listening
 */
export function watchSettings(
  listener: (settings: Settings) => void
): () => void {
  const onChanged = (
    changes: Record<string, { newValue?: unknown }>,
    area: string
  ): void => {
    const change = changes[SETTINGS_KEY]
    if (area === 'sync' && change) listener(parseSettings(change.newValue))
  }
  browser.storage.onChanged.addListener(onChanged)
  return () => {
    browser.storage.onChanged.removeListener(onChanged)
  }
}

/**
 * Tells whether a site is in the "always on" list.
 * @param settings - current settings
 * @param host - page host, or null
 * @returns true when Dubwave starts by itself on that site
 */
export function isAlwaysOn(settings: Settings, host: string | null): boolean {
  return host !== null && settings.alwaysOnSites.includes(host)
}

/**
 * Adds or removes a site from the "always on" list.
 * @param settings - current settings
 * @param host - site host
 * @param on - whether the site should start by itself
 * @returns new settings
 */
export function withAlwaysOn(
  settings: Settings,
  host: string,
  on: boolean
): Settings {
  const others = settings.alwaysOnSites.filter((site) => site !== host)
  return parseSettings({
    ...settings,
    alwaysOnSites: on ? [...others, host] : others
  })
}

/**
 * Chooses the voice of a target language.
 * @param settings - current settings
 * @param language - target language
 * @param id - voice id from the speech engine
 * @returns new settings
 */
export function withVoice(
  settings: Settings,
  language: TargetLanguage,
  id: string
): Settings {
  return parseSettings({
    ...settings,
    voices: { ...settings.voices, [language]: id }
  })
}
