import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  DEFAULT_SETTINGS,
  isAlwaysOn,
  loadSettings,
  MAX_SITES,
  parseSettings,
  saveSettings,
  SETTINGS_KEY,
  watchSettings,
  withAlwaysOn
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
