import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { startDubwave, topHost } from '@/content/start'
import * as settingsModule from '@/shared/settings'
import { DEFAULT_SETTINGS, saveSettings } from '@/shared/settings'
import * as browserEngine from '@/translate/browser-engine'
import * as client from '@/translate/client'
import { downloadByPlan, downloadFromVideo } from '@/translate/download'

import { mockI18n } from './support/i18n'
import { cue, FakeTrack, makeVideo } from './support/media'

const fakeWindow = (href: string, top: unknown, ancestors?: string[]): Window =>
  ({
    top,
    location: {
      href,
      ancestorOrigins: ancestors
        ? Object.assign([...ancestors], {
            contains: () => false,
            item: () => null
          })
        : undefined
    }
  }) as unknown as Window

describe('topHost', () => {
  it('uses the top page when it is readable', () => {
    const top = { location: { href: 'https://videos.example.com/watch' } }
    expect(topHost(fakeWindow('https://player.example.net/embed', top))).toBe(
      'videos.example.com'
    )
  })

  it('falls back to the ancestor origins, then to the frame itself', () => {
    const blocked = {
      get location(): never {
        throw new Error('cross-origin')
      }
    }
    expect(
      topHost(
        fakeWindow('https://player.example.net/embed', blocked, [
          'https://learn.example.org'
        ])
      )
    ).toBe('learn.example.org')
    expect(
      topHost(fakeWindow('https://player.example.net/embed', blocked))
    ).toBe('player.example.net')
    expect(
      topHost(fakeWindow('https://player.example.net/embed', null, []))
    ).toBe('player.example.net')
  })
})

describe('startDubwave', () => {
  beforeEach(() => {
    fakeBrowser.reset()
    mockI18n('en')
    globalThis.__dubwave = undefined
  })

  afterEach(() => {
    globalThis.__dubwave = undefined
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  it('starts once, exposes the frame API and follows settings', async () => {
    document.body.append(makeVideo(document).video)
    const controller = await startDubwave(window)
    expect(controller).not.toBeNull()
    expect(globalThis.__dubwave?.status()).toEqual({ videos: 1, active: false })
    expect(await startDubwave(window)).toBeNull()

    globalThis.__dubwave?.setActive('yes')
    expect(globalThis.__dubwave?.status().active).toBe(false)
    globalThis.__dubwave?.setActive(true)
    expect(globalThis.__dubwave?.status().active).toBe(true)

    const apply = vi.spyOn(controller!, 'applySettings')
    await saveSettings({ ...DEFAULT_SETTINGS, theme: 'light' })
    expect(apply).toHaveBeenCalledWith(
      expect.objectContaining({ theme: 'light' })
    )
    apply.mockImplementation(() => {
      throw new Error('boom')
    })
    await expect(saveSettings(DEFAULT_SETTINGS)).resolves.toBeDefined()
    controller?.stop()
  })

  it('tells open popups when the frame state changes', async () => {
    const send = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockRejectedValue(new Error('no popup'))
    const controller = await startDubwave(window)
    globalThis.__dubwave?.setActive(true)
    expect(send).toHaveBeenCalledWith({ type: 'dubwave:frame-changed' })
    controller?.stop()
  })

  it('keeps a request that arrives while settings load', async () => {
    const started = startDubwave(window)
    expect(globalThis.__dubwave?.status()).toEqual({ videos: 0, active: false })
    globalThis.__dubwave?.setActive(true)
    expect(globalThis.__dubwave?.status().active).toBe(true)
    globalThis.__dubwave?.setActive(7)
    const controller = await started
    expect(controller?.status().active).toBe(true)
    controller?.stop()
  })

  it('detects undeclared track languages with the browser detector', async () => {
    const detect = vi.fn(() =>
      Promise.resolve({
        isReliable: true,
        languages: [{ language: 'es', percentage: 97 }]
      })
    )
    Object.assign(fakeBrowser.i18n, { detectLanguage: detect })
    const ask = vi
      .spyOn(client, 'askAvailability')
      .mockResolvedValue({ ok: true, availability: 'available' })
    const track = new FakeTrack('subtitles')
    track.cues = [1, 2, 3, 4, 5].map((index) =>
      cue(`Línea ${String(index)} de la muestra en español.`)
    )
    document.body.append(makeVideo(document, [track]).video)
    const controller = await startDubwave(window)
    controller?.setActive(true)
    await vi.waitFor(() => {
      expect(ask).toHaveBeenCalledWith({ source: 'es', target: 'en' })
    })
    expect(detect).toHaveBeenCalledOnce()
    controller?.stop()
  })

  it('sends lookahead batches to the translation host', async () => {
    const send = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValue(undefined)
    await saveSettings({ ...DEFAULT_SETTINGS, targetLanguage: 'es' })
    const track = new FakeTrack('subtitles', 'en')
    track.cues = [cue('Hello there', 1)]
    document.body.append(makeVideo(document, [track]).video)
    const controller = await startDubwave(window)
    controller?.setActive(true)
    expect(send).toHaveBeenCalledWith({
      type: 'dubwave:translate',
      pair: { source: 'en', target: 'es' },
      texts: ['Hello there']
    })
    controller?.stop()
  })

  it('never throws into the page and lets a later injection retry', async () => {
    vi.spyOn(settingsModule, 'loadSettings').mockRejectedValue(
      new Error('storage')
    )
    expect(await startDubwave(window)).toBeNull()
    expect(globalThis.__dubwave).toBeUndefined()
  })
})

describe('downloadByPlan', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('downloads a local model in the host and the browser model in the page', async () => {
    const pair = { source: 'fr', target: 'en' }
    const signal = new AbortController().signal
    const onProgress = vi.fn()
    const host = vi.spyOn(client, 'hostDownload').mockResolvedValue()
    const page = vi
      .spyOn(browserEngine, 'downloadPair')
      .mockImplementation((_pair, progress) => {
        progress(0.5)
        return Promise.resolve()
      })
    await downloadByPlan(pair, { where: 'host', bytes: 10 }, onProgress, signal)
    expect(host).toHaveBeenCalledWith(pair, onProgress, signal)
    expect(page).not.toHaveBeenCalled()
    await downloadByPlan(pair, { where: 'page' }, onProgress, signal)
    expect(page).toHaveBeenCalledWith(pair, expect.any(Function))
    expect(onProgress).toHaveBeenCalledWith({
      phase: 'download',
      loaded: 0.5,
      total: 1
    })
  })
})

describe('downloadFromVideo', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('downloads a local model in the host and the browser model from a window', async () => {
    const pair = { source: 'en', target: 'es' }
    const signal = new AbortController().signal
    const onProgress = vi.fn()
    const host = vi.spyOn(client, 'hostDownload').mockResolvedValue()
    const window = vi.spyOn(client, 'windowDownload').mockResolvedValue()
    const page = vi.spyOn(browserEngine, 'downloadPair')
    await downloadFromVideo(
      pair,
      { where: 'host', bytes: 10 },
      onProgress,
      signal
    )
    expect(host).toHaveBeenCalledWith(pair, onProgress, signal)
    expect(window).not.toHaveBeenCalled()
    await downloadFromVideo(pair, { where: 'page' }, onProgress, signal)
    expect(window).toHaveBeenCalledWith(pair, onProgress, signal)
    // The web page's own translator would not serve the extension (ADR 0034).
    expect(page).not.toHaveBeenCalled()
  })
})
