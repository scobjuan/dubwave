import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  DEFAULT_SETTINGS,
  isAlwaysOn,
  loadSettings,
  MAX_SITES,
  MAX_VOICE_ID,
  parseSettings,
  saveSettings,
  SETTINGS_KEY,
  watchSettings,
  withAlwaysOn,
  withVoice
} from '@/shared/settings'

describe('parseSettings', () => {
  it('returns the defaults for missing or malformed input', () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('nope')).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings([1, 2])).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps valid values and replaces invalid ones', () => {
    const parsed = parseSettings({
      theme: 'light',
      subtitles: {
        show: 'translation',
        size: 'xl',
        color: 'cyan',
        background: 101,
        position: 'top'
      },
      targetLanguage: 'es',
      mode: 'dub',
      voices: { es: 'Spanish (Spain)+Max', en: 7, fr: 'French' },
      duckLevel: 101,
      floatingButton: 'yes',
      announce: true,
      alwaysOnSites: ['videos.example.com', 'BAD HOST', 7, 'videos.example.com']
    })
    expect(parsed).toEqual({
      theme: 'light',
      subtitles: {
        show: 'translation',
        size: 'm',
        color: 'cyan',
        background: 80,
        position: 'top'
      },
      targetLanguage: 'es',
      mode: 'dub',
      voices: { es: 'Spanish (Spain)+Max' },
      duckLevel: 15,
      floatingButton: true,
      announce: true,
      alwaysOnSites: ['videos.example.com']
    })
  })

  it('drops unknown fields and caps the site list', () => {
    const sites = Array.from(
      { length: MAX_SITES + 5 },
      (_, i) => `s${i}.example.com`
    )
    const parsed = parseSettings({ extra: 1, alwaysOnSites: sites })
    expect(parsed).not.toHaveProperty('extra')
    expect(parsed.alwaysOnSites).toHaveLength(MAX_SITES)
  })

  it('accepts only the browser language or a supported target language', () => {
    expect(parseSettings({}).targetLanguage).toBe('auto')
    expect(parseSettings({ targetLanguage: 'en' }).targetLanguage).toBe('en')
    for (const bad of ['fr', 'EN', '', 7, null])
      expect(parseSettings({ targetLanguage: bad }).targetLanguage).toBe('auto')
  })

  it('accepts the three modes only, both by default', () => {
    expect(parseSettings({}).mode).toBe('both')
    for (const mode of ['subtitles', 'dub', 'both'])
      expect(parseSettings({ mode }).mode).toBe(mode)
    for (const bad of ['voice', '', 1, null])
      expect(parseSettings({ mode: bad }).mode).toBe('both')
  })

  it('keeps the original volume while dubbing as a whole percentage, 15 by default', () => {
    expect(parseSettings({}).duckLevel).toBe(15)
    expect(parseSettings({ duckLevel: 0 }).duckLevel).toBe(0)
    expect(parseSettings({ duckLevel: 100 }).duckLevel).toBe(100)
    for (const bad of [-5, 7.5, '20', null])
      expect(parseSettings({ duckLevel: bad }).duckLevel).toBe(15)
  })

  it('keeps voice ids of target languages within the length limit', () => {
    expect(parseSettings({ voices: 'x' }).voices).toEqual({})
    expect(parseSettings({ voices: ['x'] }).voices).toEqual({})
    const long = 'v'.repeat(MAX_VOICE_ID)
    expect(
      parseSettings({ voices: { en: long, es: `${long}v` } }).voices
    ).toEqual({ en: long })
    expect(parseSettings({ voices: { en: '' } }).voices).toEqual({})
  })

  it('rejects background values that are not whole percentages', () => {
    expect(
      parseSettings({ subtitles: { background: 12.5 } }).subtitles.background
    ).toBe(80)
    expect(
      parseSettings({ subtitles: { background: 0 } }).subtitles.background
    ).toBe(0)
  })
})

describe('settings storage', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('loads defaults, then what was saved', async () => {
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS)
    await saveSettings({ ...DEFAULT_SETTINGS, theme: 'system' })
    expect((await loadSettings()).theme).toBe('system')
  })

  it('validates before saving', async () => {
    const saved = await saveSettings({
      ...DEFAULT_SETTINGS,
      alwaysOnSites: ['ok.example.com', 'not ok']
    })
    expect(saved.alwaysOnSites).toEqual(['ok.example.com'])
    const raw = await fakeBrowser.storage.sync.get(SETTINGS_KEY)
    expect(raw[SETTINGS_KEY]).toEqual(saved)
  })

  it('notifies sync changes until stopped', async () => {
    const listener = vi.fn()
    const stop = watchSettings(listener)
    await saveSettings({ ...DEFAULT_SETTINGS, announce: true })
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ announce: true })
    )
    await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: { announce: false } })
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
    await saveSettings(DEFAULT_SETTINGS)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('voices', () => {
  it('chooses a voice per target language', () => {
    const spanish = withVoice(DEFAULT_SETTINGS, 'es', 'urn:moz-tts:speechd:a')
    const both = withVoice(spanish, 'en', 'English (America)')
    expect(both.voices).toEqual({
      es: 'urn:moz-tts:speechd:a',
      en: 'English (America)'
    })
    expect(withVoice(both, 'es', 'b').voices.es).toBe('b')
    expect(DEFAULT_SETTINGS.voices).toEqual({})
  })
})

describe('always-on sites', () => {
  it('adds, finds and removes a site', () => {
    const on = withAlwaysOn(DEFAULT_SETTINGS, 'videos.example.com', true)
    expect(isAlwaysOn(on, 'videos.example.com')).toBe(true)
    expect(isAlwaysOn(on, null)).toBe(false)
    const again = withAlwaysOn(on, 'videos.example.com', true)
    expect(again.alwaysOnSites).toEqual(['videos.example.com'])
    const off = withAlwaysOn(on, 'videos.example.com', false)
    expect(isAlwaysOn(off, 'videos.example.com')).toBe(false)
  })
})
