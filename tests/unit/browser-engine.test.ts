import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  type BrowserTranslator,
  BrowserTranslatorEngine,
  type DownloadMonitor,
  downloadPair,
  toAvailability,
  type TranslatorApi,
  translatorApi
} from '@/translate/browser-engine'

const pair = { source: 'en', target: 'es' }

const notSupported = () =>
  Object.assign(new Error('Unable to create translator'), {
    name: 'NotSupportedError'
  })

/** A fake browser Translator API; `create` reports progress to the monitor it gets. */
const fakeApi = (
  overrides: Partial<TranslatorApi> = {}
): TranslatorApi & { create: ReturnType<typeof vi.fn> } => {
  const translator: BrowserTranslator = {
    translate: (text) => Promise.resolve(`es(${text})`),
    destroy: vi.fn()
  }
  return {
    availability: () => Promise.resolve('available'),
    create: vi.fn(
      (options: { monitor?: (monitor: DownloadMonitor) => void }) => {
        options.monitor?.({
          addEventListener: (_type, listener) => {
            listener({ loaded: 0.5 })
            listener({ loaded: 1.2 })
          }
        })
        return Promise.resolve(translator)
      }
    ),
    ...overrides
  } as TranslatorApi & { create: ReturnType<typeof vi.fn> }
}

describe('browser Translator API', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is found only where the browser has it', () => {
    expect(translatorApi({})).toBeUndefined()
    expect(
      translatorApi({ Translator: { create: () => null } })
    ).toBeUndefined()
    const api = fakeApi()
    expect(translatorApi({ Translator: api })).toBe(api)
  })

  it('is left out in Brave, which lists it but can never download its models', () => {
    const api = fakeApi()
    expect(
      translatorApi({ Translator: api, navigator: { brave: {} } })
    ).toBeUndefined()
    expect(translatorApi({ Translator: api, navigator: {} })).toBe(api)
  })

  it('maps the browser availability, with a pair still downloading as not ready', () => {
    expect(toAvailability('available')).toBe('available')
    expect(toAvailability('downloadable')).toBe('downloadable')
    expect(toAvailability('downloading')).toBe('downloadable')
    expect(toAvailability('unavailable')).toBe('unavailable')
    expect(toAvailability('something new')).toBe('unavailable')
  })

  it('reports no availability without the API or when it fails', async () => {
    expect(
      await new BrowserTranslatorEngine(() => undefined).availability(pair)
    ).toBe('unavailable')
    const failing = fakeApi({
      availability: () => Promise.reject(new Error('boom'))
    })
    expect(
      await new BrowserTranslatorEngine(() => failing).availability(pair)
    ).toBe('unavailable')
    const downloadable = fakeApi({
      availability: () => Promise.resolve('downloadable')
    })
    expect(
      await new BrowserTranslatorEngine(() => downloadable).availability(pair)
    ).toBe('downloadable')
  })

  it('translates with one translator per pair and keeps blank lines', async () => {
    const api = fakeApi()
    const engine = new BrowserTranslatorEngine(() => api)
    expect(await engine.translate(pair, ['Hello', '  ', 'Bye'])).toEqual([
      'es(Hello)',
      '  ',
      'es(Bye)'
    ])
    await engine.translate(pair, ['Again'])
    expect(api.create).toHaveBeenCalledTimes(1)
    expect(api.create).toHaveBeenCalledWith({
      sourceLanguage: 'en',
      targetLanguage: 'es'
    })
  })

  it('drops a stuck translator on reset, so the next batch creates a fresh one', async () => {
    const destroy = vi.fn()
    const api = fakeApi()
    api.create
      .mockReturnValueOnce(
        Promise.resolve({
          translate: () => new Promise<string>(() => undefined),
          destroy
        })
      )
      .mockReturnValueOnce(new Promise(() => undefined))
    const engine = new BrowserTranslatorEngine(() => api)
    void engine.translate(pair, ['Hi'])
    await Promise.resolve()
    engine.reset()
    await Promise.resolve()
    expect(destroy).toHaveBeenCalledOnce()
    // A create that never settled is dropped too.
    void engine.translate(pair, ['Hi'])
    engine.reset()
    expect(await engine.translate(pair, ['Hi'])).toEqual(['es(Hi)'])
    expect(api.create).toHaveBeenCalledTimes(3)
    // A create that fails after the reset is ignored.
    api.create.mockReturnValueOnce(Promise.reject(notSupported()))
    const failing = new BrowserTranslatorEngine(() => api)
    const late = failing.translate(pair, ['Hi'])
    failing.reset()
    await expect(late).rejects.toThrow('Unable to create translator')
  })

  it('forgets a translator that failed and fails without the API', async () => {
    const api = fakeApi()
    api.create.mockRejectedValueOnce(notSupported())
    const engine = new BrowserTranslatorEngine(() => api)
    await expect(engine.translate(pair, ['Hi'])).rejects.toThrow(
      'Unable to create translator'
    )
    expect(await engine.translate(pair, ['Hi'])).toEqual(['es(Hi)'])
    await expect(
      new BrowserTranslatorEngine(() => undefined).translate(pair, ['Hi'])
    ).rejects.toThrow('No browser translator')
  })

  it('downloads a pair with progress clamped to 0..1 and releases the translator', async () => {
    const api = fakeApi()
    const progress: number[] = []
    await downloadPair(pair, (fraction) => progress.push(fraction), { api })
    expect(progress).toEqual([0.5, 1])
    const translator = await (api.create.mock.results[0]
      ?.value as Promise<BrowserTranslator>)
    expect(translator.destroy).toHaveBeenCalled()
  })

  it('retries while the browser is still starting, then gives up', async () => {
    vi.useFakeTimers()
    const api = fakeApi()
    api.create.mockRejectedValueOnce(notSupported())
    const done = downloadPair(pair, () => undefined, { api, delayMs: 10 })
    await vi.advanceTimersByTimeAsync(10)
    await expect(done).resolves.toBeUndefined()
    expect(api.create).toHaveBeenCalledTimes(2)

    const stuck = fakeApi()
    stuck.create.mockRejectedValue(notSupported())
    const failing = downloadPair(pair, () => undefined, {
      api: stuck,
      retries: 1,
      delayMs: 10
    })
    const expectation = expect(failing).rejects.toThrow(
      'Unable to create translator'
    )
    await vi.advanceTimersByTimeAsync(10)
    await expectation
    expect(stuck.create).toHaveBeenCalledTimes(2)
  })

  it('passes a stop signal to the browser and does not retry once stopped', async () => {
    const api = fakeApi()
    api.create.mockRejectedValue(notSupported())
    const controller = new AbortController()
    controller.abort()
    await expect(
      downloadPair(pair, () => undefined, { api, signal: controller.signal })
    ).rejects.toThrow('Unable to create translator')
    expect(api.create).toHaveBeenCalledOnce()
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ signal: controller.signal })
    )
  })

  it('does not retry other errors and needs the API', async () => {
    const api = fakeApi()
    api.create.mockRejectedValueOnce(new Error('NotAllowedError'))
    await expect(downloadPair(pair, () => undefined, { api })).rejects.toThrow(
      'NotAllowedError'
    )
    expect(api.create).toHaveBeenCalledTimes(1)
    await expect(
      downloadPair(pair, () => undefined, { api: undefined })
    ).rejects.toThrow('No browser translator')
    await expect(downloadPair(pair, () => undefined)).rejects.toThrow(
      'No browser translator'
    )
  })
})
