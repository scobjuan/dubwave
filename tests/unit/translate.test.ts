import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  ensureOffscreen,
  fromPrivateWindow,
  hasOffscreen,
  OFFSCREEN_PATH,
  onTranslationMessage,
  routeStorage,
  routeTranslate
} from '@/background/translation'
import type { TranslationCache } from '@/translate/cache'
import {
  askStorage,
  TRANSLATE_TIMEOUT_MS,
  translateLines
} from '@/translate/client'
import type { LanguagePair, TranslationEngine } from '@/translate/engine'
import { FakeEngine } from '@/translate/fake-engine'
import {
  CACHE_ENGINE,
  createHost,
  defaultEngines,
  ENGINE_TIMEOUT_MS,
  TranslationHost
} from '@/translate/host'
import { hostListener } from '@/translate/host-listener'
import {
  HOST_STORAGE,
  HOST_TRANSLATE,
  MAX_BATCH,
  MAX_MODELS,
  MAX_TEXT,
  parsePair,
  parseStorageRequest,
  parseStorageResponse,
  parseTranslateRequest,
  parseTranslateResponse,
  STORAGE,
  TRANSLATE
} from '@/translate/messages'

const pair = { source: 'en', target: 'es' }
const request = (texts: unknown = ['Hello'], extra: object = {}) => ({
  type: TRANSLATE,
  pair,
  texts,
  ...extra
})

/** Waits for the pending promise callbacks of a listener. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('translation messages', () => {
  it('accepts language pairs made of BCP 47 tags only', () => {
    expect(parsePair({ source: 'en', target: 'pt-BR' })).toEqual({
      source: 'en',
      target: 'pt-BR'
    })
    expect(parsePair({ source: 'zh-Hant', target: 'es' })).not.toBeNull()
    for (const bad of [
      null,
      'en',
      [],
      { source: 'en' },
      { source: 'EN', target: 'es' },
      { source: 'en', target: 'es; drop' },
      { source: 'en', target: 'es', extra: true },
      { source: 1, target: 'es' }
    ])
      expect(parsePair(bad)).toBeNull()
  })

  it('validates requests and drops nothing it accepts', () => {
    expect(parseTranslateRequest(request(['a', 'b']), TRANSLATE)).toEqual({
      type: TRANSLATE,
      pair,
      texts: ['a', 'b']
    })
    expect(
      parseTranslateRequest(
        { ...request(), type: HOST_TRANSLATE },
        HOST_TRANSLATE
      )
    ).not.toBeNull()
    for (const bad of [
      null,
      [],
      { ...request(), type: 'other' },
      request(['a'], { extra: 1 }),
      { ...request(), pair: { source: 'en' } },
      request('Hello'),
      request([]),
      request(Array.from({ length: MAX_BATCH + 1 }, () => 'a')),
      request([42]),
      request(['x'.repeat(MAX_TEXT + 1)])
    ])
      expect(parseTranslateRequest(bad, TRANSLATE)).toBeNull()
    // A request is accepted only as the type the receiving context expects.
    expect(parseTranslateRequest(request(), HOST_TRANSLATE)).toBeNull()
  })

  it('lets only the background mark a request as coming from a private window', () => {
    const forwarded = { ...request(['a']), type: HOST_TRANSLATE }
    expect(
      parseTranslateRequest(
        { ...forwarded, privateWindow: true },
        HOST_TRANSLATE
      )
    ).toEqual({ ...forwarded, privateWindow: true })
    expect(
      parseTranslateRequest(
        { ...forwarded, privateWindow: false },
        HOST_TRANSLATE
      )
    ).toBeNull()
    // Pages talk to the background with TRANSLATE: they cannot set the flag.
    expect(
      parseTranslateRequest(request(['a'], { privateWindow: true }), TRANSLATE)
    ).toBeNull()
  })

  it('validates storage requests', () => {
    expect(
      parseStorageRequest({ type: STORAGE, action: 'info' }, STORAGE)
    ).toEqual({ type: STORAGE, action: 'info' })
    expect(
      parseStorageRequest({ type: STORAGE, action: 'remove', pair }, STORAGE)
    ).toEqual({ type: STORAGE, action: 'remove', pair })
    for (const bad of [
      null,
      { type: STORAGE },
      { type: STORAGE, action: 'drop' },
      { type: STORAGE, action: 'info', pair },
      { type: STORAGE, action: 'clear', extra: 1 },
      { type: STORAGE, action: 'remove' },
      { type: STORAGE, action: 'remove', pair: { source: 'en' } },
      { type: STORAGE, action: 'remove', pair, extra: 1 },
      { type: HOST_STORAGE, action: 'info' }
    ])
      expect(parseStorageRequest(bad, STORAGE)).toBeNull()
  })

  it('validates storage answers', () => {
    const info = { lines: 3, bytes: 300, models: [{ pair, bytes: 10 }] }
    expect(parseStorageResponse({ ok: true, info })).toEqual({ ok: true, info })
    expect(parseStorageResponse({ ok: false, error: 'invalid' })).toEqual({
      ok: false,
      error: 'invalid'
    })
    const failed = { ok: false, error: 'failed' }
    for (const bad of [
      undefined,
      { ok: false, error: 'boom' },
      { ok: true },
      { ok: true, info, extra: 1 },
      { ok: true, info: { ...info, extra: 1 } },
      { ok: true, info: { ...info, lines: -1 } },
      { ok: true, info: { ...info, bytes: 1.5 } },
      { ok: true, info: { ...info, models: 'none' } },
      { ok: true, info: { ...info, models: [{ pair, bytes: -1 }] } },
      { ok: true, info: { ...info, models: [{ pair, bytes: 1, extra: 1 }] } },
      { ok: true, info: { ...info, models: [{ pair: 'en', bytes: 1 }] } },
      {
        ok: true,
        info: {
          ...info,
          models: Array.from({ length: MAX_MODELS + 1 }, () => ({
            pair,
            bytes: 1
          }))
        }
      }
    ])
      expect(parseStorageResponse(bad)).toEqual(failed)
  })

  it('validates responses against the number of lines sent', () => {
    expect(
      parseTranslateResponse({ ok: true, engine: 'fake', texts: ['a'] }, 1)
    ).toEqual({ ok: true, engine: 'fake', texts: ['a'] })
    expect(
      parseTranslateResponse({ ok: false, error: 'unavailable' }, 1)
    ).toEqual({ ok: false, error: 'unavailable' })
    const failed = { ok: false, error: 'failed' }
    for (const bad of [
      undefined,
      'yes',
      { ok: false, error: 'boom' },
      { ok: false, error: 'invalid', extra: 1 },
      { ok: 'true', engine: 'fake', texts: ['a'] },
      { ok: true, engine: 'fake', texts: ['a'], extra: 1 },
      { ok: true, engine: 7, texts: ['a'] },
      { ok: true, engine: 'fake', texts: 'a' },
      { ok: true, engine: 'fake', texts: ['a', 'b'] },
      { ok: true, engine: 'fake', texts: [1] }
    ])
      expect(parseTranslateResponse(bad, 1)).toEqual(failed)
  })
})

describe('FakeEngine', () => {
  it('marks each line with the target language', async () => {
    const engine = new FakeEngine()
    expect(await engine.availability(pair)).toBe('available')
    expect(await engine.availability({ source: 'es', target: 'es' })).toBe(
      'unavailable'
    )
    expect(await engine.availability({ source: 'es', target: 'en' })).toBe(
      'downloadable'
    )
    expect(await engine.translate(pair, ['Hello', 'Bye'])).toEqual([
      '[es] Hello',
      '[es] Bye'
    ])
  })

  it('is the only engine of the e2e build; other builds use the browser translator, then Bergamot', () => {
    expect(defaultEngines().map((engine) => engine.id)).toEqual([
      'browser',
      'bergamot'
    ])
    vi.stubEnv('MODE', 'e2e')
    expect(defaultEngines().map((engine) => engine.id)).toEqual(['fake'])
    vi.unstubAllEnvs()
  })
})

describe('TranslationHost', () => {
  const engine = (
    id: string,
    availability: Awaited<ReturnType<TranslationEngine['availability']>>,
    translate: TranslationEngine['translate'] = (_pair, texts) =>
      Promise.resolve(texts.map((text) => `${id}:${text}`))
  ): TranslationEngine => ({
    id,
    availability: () => Promise.resolve(availability),
    translate
  })

  it('uses the first engine that has the pair available', async () => {
    const host = new TranslationHost([
      engine('browser', 'downloadable'),
      engine('bergamot', 'available'),
      engine('other', 'available')
    ])
    expect(await host.handle(request(['Hi']), TRANSLATE)).toEqual({
      ok: true,
      engine: 'bergamot',
      texts: ['bergamot:Hi']
    })
  })

  it('reports invalid requests, missing engines and engine failures', async () => {
    expect(await new TranslationHost([]).handle(request(), TRANSLATE)).toEqual({
      ok: false,
      error: 'unavailable'
    })
    const host = new TranslationHost([engine('a', 'available')])
    expect(await host.handle({ type: TRANSLATE }, TRANSLATE)).toEqual({
      ok: false,
      error: 'invalid'
    })
    const throwing = new TranslationHost([
      engine('a', 'available', () => Promise.reject(new Error('boom')))
    ])
    expect(await throwing.handle(request(), TRANSLATE)).toEqual({
      ok: false,
      error: 'failed'
    })
    const short = new TranslationHost([
      engine('a', 'available', () => Promise.resolve([]))
    ])
    expect(await short.handle(request(), TRANSLATE)).toEqual({
      ok: false,
      error: 'failed'
    })
  })

  it('gives up an engine that stops answering and resets it', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const reset = vi.fn()
      const stuck: TranslationEngine = {
        id: 'browser',
        availability: () => Promise.resolve('available'),
        // The first batch never settles (owner's report: no translation after a pause).
        translate: (_pair, texts) =>
          ++calls === 1
            ? new Promise<string[]>(() => undefined)
            : Promise.resolve(texts.map((text) => `ok:${text}`)),
        reset
      }
      const host = new TranslationHost([stuck])
      const first = host.handle(request(['Hi']), TRANSLATE)
      await vi.advanceTimersByTimeAsync(ENGINE_TIMEOUT_MS)
      expect(await first).toEqual({ ok: false, error: 'failed' })
      expect(reset).toHaveBeenCalledOnce()
      expect(await host.handle(request(['Hi']), TRANSLATE)).toEqual({
        ok: true,
        engine: 'browser',
        texts: ['ok:Hi']
      })
      const hanging = new TranslationHost([
        {
          id: 'x',
          availability: () => new Promise(() => undefined),
          translate: () => Promise.resolve([])
        }
      ])
      const second = hanging.handle(request(['Hi']), TRANSLATE)
      await vi.advanceTimersByTimeAsync(ENGINE_TIMEOUT_MS)
      expect(await second).toEqual({ ok: false, error: 'failed' })
    } finally {
      vi.useRealTimers()
    }
  })

  describe('with a cache', () => {
    /** In-memory cache keyed like the real one: pair and text. */
    const memoryCache = (): TranslationCache & {
      lines: Map<string, string>
      puts: number
    } => {
      const lines = new Map<string, string>()
      const key = (p: LanguagePair, text: string) =>
        JSON.stringify([p.source, p.target, text])
      const cache = {
        lines,
        puts: 0,
        getMany: (p: LanguagePair, texts: readonly string[]) =>
          Promise.resolve(texts.map((text) => lines.get(key(p, text)))),
        putMany: (
          p: LanguagePair,
          texts: readonly string[],
          translations: readonly string[]
        ) => {
          cache.puts += 1
          texts.forEach((text, index) => {
            lines.set(key(p, text), translations[index] ?? '')
          })
          return Promise.resolve()
        },
        clear: () => {
          lines.clear()
          return Promise.resolve()
        },
        stats: () =>
          Promise.resolve({ lines: lines.size, bytes: lines.size * 100 })
      }
      return cache
    }

    it('translates only the lines it has not seen, and keeps their order', async () => {
      const cache = memoryCache()
      const translate = vi.fn((_pair: LanguagePair, texts: readonly string[]) =>
        Promise.resolve(texts.map((text) => `t:${text}`))
      )
      const host = new TranslationHost(
        [engine('a', 'available', translate)],
        cache
      )
      expect(await host.handle(request(['one', 'two']), TRANSLATE)).toEqual({
        ok: true,
        engine: 'a',
        texts: ['t:one', 't:two']
      })
      await flush()
      expect(
        await host.handle(request(['one', 'three', 'two']), TRANSLATE)
      ).toEqual({ ok: true, engine: 'a', texts: ['t:one', 't:three', 't:two'] })
      expect(translate).toHaveBeenLastCalledWith(pair, ['three'])
    })

    it('answers from the cache alone, even when no engine has the pair', async () => {
      const cache = memoryCache()
      await cache.putMany(pair, ['Hi', 'Bye'], ['Hola', ''])
      const host = new TranslationHost([engine('a', 'unavailable')], cache)
      expect(await host.handle(request(['Bye', 'Hi']), TRANSLATE)).toEqual({
        ok: true,
        engine: CACHE_ENGINE,
        texts: ['', 'Hola']
      })
      expect(await host.handle(request(['New']), TRANSLATE)).toEqual({
        ok: false,
        error: 'unavailable'
      })
    })

    it('stores nothing for private windows, but still reads', async () => {
      const cache = memoryCache()
      await cache.putMany(pair, ['Hi'], ['Hola'])
      cache.puts = 0
      const host = new TranslationHost([engine('a', 'available')], cache)
      expect(
        await host.handle(request(['Hi', 'New']), TRANSLATE, true)
      ).toEqual({ ok: true, engine: 'a', texts: ['Hola', 'a:New'] })
      const forwarded = {
        ...request(['Other']),
        type: HOST_TRANSLATE,
        privateWindow: true
      }
      expect(await host.handle(forwarded, HOST_TRANSLATE)).toEqual({
        ok: true,
        engine: 'a',
        texts: ['a:Other']
      })
      await flush()
      expect(cache.puts).toBe(0)
    })

    it('keeps translating when the cache fails', async () => {
      const broken: TranslationCache = {
        getMany: () => Promise.reject(new Error('no database')),
        putMany: () => Promise.reject(new Error('disk full')),
        clear: () => Promise.resolve(),
        stats: () => Promise.reject(new Error('no database'))
      }
      const host = new TranslationHost([engine('a', 'available')], broken)
      expect(await host.handle(request(['Hi']), TRANSLATE)).toEqual({
        ok: true,
        engine: 'a',
        texts: ['a:Hi']
      })
      await flush()
    })

    it('reports, clears and frees what it keeps on the device', async () => {
      const cache = memoryCache()
      await cache.putMany(pair, ['Hi', 'Bye'], ['Hola', 'Adiós'])
      const remove = vi.fn(() => Promise.resolve())
      const local: TranslationEngine = {
        ...engine('local', 'available'),
        storedModels: () => Promise.resolve([{ pair, bytes: 26_000_000 }]),
        remove
      }
      const host = new TranslationHost([engine('a', 'available'), local], cache)
      expect(
        await host.storage({ type: STORAGE, action: 'info' }, STORAGE)
      ).toEqual({
        ok: true,
        info: { lines: 2, bytes: 200, models: [{ pair, bytes: 26_000_000 }] }
      })
      expect(
        await host.storage({ type: STORAGE, action: 'remove', pair }, STORAGE)
      ).toMatchObject({ ok: true })
      expect(remove).toHaveBeenCalledWith(pair)
      expect(
        await host.storage({ type: STORAGE, action: 'clear' }, STORAGE)
      ).toMatchObject({ ok: true, info: { lines: 0, bytes: 0 } })
      expect(await host.storage({ type: STORAGE }, STORAGE)).toEqual({
        ok: false,
        error: 'invalid'
      })
    })

    it('reports nothing kept without a cache, and a failure when it cannot read it', async () => {
      expect(
        await new TranslationHost([engine('a', 'available')]).storage(
          { type: STORAGE, action: 'info' },
          STORAGE
        )
      ).toEqual({ ok: true, info: { lines: 0, bytes: 0, models: [] } })
      const broken: TranslationCache = {
        getMany: () => Promise.resolve([]),
        putMany: () => Promise.resolve(),
        clear: () => Promise.resolve(),
        stats: () => Promise.reject(new Error('no database'))
      }
      expect(
        await new TranslationHost([], broken).storage(
          { type: STORAGE, action: 'info' },
          STORAGE
        )
      ).toEqual({ ok: false, error: 'failed' })
    })

    it('is built with the engines of this build and IndexedDB', () => {
      expect(createHost()).toBeInstanceOf(TranslationHost)
    })
  })
})

describe('offscreen host listener', () => {
  const listen = hostListener(new TranslationHost([new FakeEngine()]))
  const self = { id: fakeBrowser.runtime.id }

  it('answers requests forwarded by the background', async () => {
    const sendResponse = vi.fn()
    const message = { ...request(['Hi']), type: HOST_TRANSLATE }
    expect(listen(message, self, sendResponse)).toBe(true)
    await flush()
    expect(sendResponse).toHaveBeenCalledWith({
      ok: true,
      engine: 'fake',
      texts: ['[es] Hi']
    })
  })

  it('answers storage requests forwarded by the background', async () => {
    const sendResponse = vi.fn()
    expect(
      listen({ type: HOST_STORAGE, action: 'info' }, self, sendResponse)
    ).toBe(true)
    await flush()
    expect(sendResponse).toHaveBeenCalledWith({
      ok: true,
      info: { lines: 0, bytes: 0, models: [] }
    })
  })

  it('ignores tabs, other extensions and other messages', () => {
    const sendResponse = vi.fn()
    const message = { ...request(), type: HOST_TRANSLATE }
    expect(listen(message, { ...self, tab: { id: 1 } }, sendResponse)).toBe(
      false
    )
    expect(listen(message, { id: 'someone-else' }, sendResponse)).toBe(false)
    expect(listen(request(), self, sendResponse)).toBe(false)
    expect(listen(null, self, sendResponse)).toBe(false)
    expect(sendResponse).not.toHaveBeenCalled()
  })
})

describe('background translation router', () => {
  const self = { id: fakeBrowser.runtime.id, tab: { id: 3 } }

  // The fake browser has an offscreen stub; without it the background acts like Firefox.
  beforeEach(() => {
    delete (fakeBrowser as { offscreen?: unknown }).offscreen
  })

  afterEach(() => {
    delete (fakeBrowser as { offscreen?: unknown }).offscreen
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('rejects invalid requests before doing anything', async () => {
    expect(await routeTranslate({ type: TRANSLATE, pair })).toEqual({
      ok: false,
      error: 'invalid'
    })
  })

  it('accepts only translation requests from this extension', () => {
    const sendResponse = vi.fn()
    expect(onTranslationMessage({ type: 'other' }, self, sendResponse)).toBe(
      false
    )
    expect(onTranslationMessage(null, self, sendResponse)).toBe(false)
    expect(
      onTranslationMessage(request(), { id: 'someone-else' }, sendResponse)
    ).toBe(false)
    expect(sendResponse).not.toHaveBeenCalled()
  })

  describe('on Firefox (no offscreen documents)', () => {
    beforeEach(() => {
      vi.stubEnv('MODE', 'e2e')
    })

    it('answers storage requests in the background page itself', async () => {
      // No IndexedDB in unit tests: the cache cannot be read.
      expect(await routeStorage({ type: STORAGE, action: 'info' })).toEqual({
        ok: false,
        error: 'failed'
      })
    })

    it('translates in the background page itself', async () => {
      expect(hasOffscreen()).toBe(false)
      const sendResponse = vi.fn()
      expect(onTranslationMessage(request(['Hi']), self, sendResponse)).toBe(
        true
      )
      // The cache key is hashed off the main thread: one macrotask may not be enough.
      await vi.waitFor(() => {
        expect(sendResponse).toHaveBeenCalledWith({
          ok: true,
          engine: 'fake',
          texts: ['[es] Hi']
        })
      })
    })
  })

  describe('on Chromium (offscreen document)', () => {
    let open: boolean
    let createDocument: ReturnType<typeof vi.fn>

    beforeEach(() => {
      open = false
      createDocument = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(() => {
              open = true
              resolve()
            }, 0)
          })
      )
      Object.assign(fakeBrowser, {
        offscreen: {
          hasDocument: () => Promise.resolve(open),
          createDocument
        }
      })
    })

    it('opens the offscreen document once, even for parallel requests', async () => {
      expect(hasOffscreen()).toBe(true)
      await Promise.all([ensureOffscreen(), ensureOffscreen()])
      await ensureOffscreen()
      expect(createDocument).toHaveBeenCalledTimes(1)
      expect(createDocument).toHaveBeenCalledWith(
        expect.objectContaining({ url: OFFSCREEN_PATH, reasons: ['WORKERS'] })
      )
    })

    it('waits for a document the browser already lists but is still loading', async () => {
      // Chromium lists the document as soon as creation starts; its listener comes later
      // ("Receiving end does not exist" for the second request of a fresh session).
      let loaded = false
      createDocument.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            open = true
            setTimeout(() => {
              loaded = true
              resolve()
            }, 0)
          })
      )
      const first = ensureOffscreen()
      await Promise.resolve()
      await Promise.resolve()
      await ensureOffscreen()
      expect(loaded).toBe(true)
      await first
      expect(createDocument).toHaveBeenCalledTimes(1)
    })

    it('forwards the request to the offscreen document and checks the answer', async () => {
      const send = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValueOnce({
          ok: true,
          engine: 'fake',
          texts: ['[es] Hi']
        } as never)
        .mockResolvedValueOnce({ ok: true, engine: 'fake', texts: [] } as never)
      expect(await routeTranslate(request(['Hi']))).toEqual({
        ok: true,
        engine: 'fake',
        texts: ['[es] Hi']
      })
      expect(send).toHaveBeenCalledWith({
        type: HOST_TRANSLATE,
        pair,
        texts: ['Hi']
      })
      expect(await routeTranslate(request(['Hi']))).toEqual({
        ok: false,
        error: 'failed'
      })
    })

    it('marks requests from private windows for the offscreen document', async () => {
      const send = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValue({ ok: true, engine: 'fake', texts: ['x'] } as never)
      const sendResponse = vi.fn()
      const privateTab = {
        id: fakeBrowser.runtime.id,
        tab: { incognito: true }
      }
      expect(
        onTranslationMessage(request(['Hi']), privateTab, sendResponse)
      ).toBe(true)
      await vi.waitFor(() => {
        expect(sendResponse).toHaveBeenCalled()
      })
      expect(send).toHaveBeenCalledWith({
        type: HOST_TRANSLATE,
        pair,
        texts: ['Hi'],
        privateWindow: true
      })
    })

    it('forwards storage requests from extension pages only', async () => {
      const info = { lines: 1, bytes: 100, models: [] }
      const send = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValue({ ok: true, info } as never)
      const page = {
        id: fakeBrowser.runtime.id,
        tab: { id: 4 },
        url: fakeBrowser.runtime.getURL('/options.html')
      }
      const sendResponse = vi.fn()
      expect(
        onTranslationMessage(
          { type: STORAGE, action: 'clear' },
          page,
          sendResponse
        )
      ).toBe(true)
      await vi.waitFor(() => {
        expect(sendResponse).toHaveBeenCalledWith({ ok: true, info })
      })
      expect(send).toHaveBeenCalledWith({ type: HOST_STORAGE, action: 'clear' })
      // A content script cannot read or delete what is stored.
      for (const sender of [
        self,
        { ...self, url: 'https://videos.example.com/watch' }
      ])
        expect(
          onTranslationMessage(
            { type: STORAGE, action: 'clear' },
            sender,
            vi.fn()
          )
        ).toBe(false)
      expect(await routeStorage({ type: STORAGE, action: 'drop' })).toEqual({
        ok: false,
        error: 'invalid'
      })
      send.mockRejectedValue(new Error('no receiver'))
      expect(await routeStorage({ type: STORAGE, action: 'info' })).toEqual({
        ok: false,
        error: 'failed'
      })
    })

    it('reports a failure when the offscreen document cannot be reached', async () => {
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockRejectedValue(
        new Error('no receiver')
      )
      expect(await routeTranslate(request())).toEqual({
        ok: false,
        error: 'failed'
      })
    })
  })
})

describe('translateLines', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lets content scripts send a batch and validates the answer', async () => {
    const send = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({
        ok: true,
        engine: 'fake',
        texts: ['[es] Hello']
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        engine: 'fake',
        texts: ['one', 'too many']
      } as never)
      .mockRejectedValueOnce(new Error('no background'))
    expect(await translateLines(pair, ['Hello'])).toEqual({
      ok: true,
      engine: 'fake',
      texts: ['[es] Hello']
    })
    expect(send).toHaveBeenCalledWith(request())
    expect(await translateLines(pair, ['Hello'])).toEqual({
      ok: false,
      error: 'failed'
    })
    expect(await translateLines(pair, ['Hello'])).toEqual({
      ok: false,
      error: 'failed'
    })
  })

  it('gives up a request the background never answers', async () => {
    vi.useFakeTimers()
    try {
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockReturnValue(
        new Promise(() => undefined) as never
      )
      const answer = translateLines(pair, ['Hello'])
      await vi.advanceTimersByTimeAsync(TRANSLATE_TIMEOUT_MS)
      expect(await answer).toEqual({ ok: false, error: 'failed' })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('askStorage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks the background and validates the answer', async () => {
    const info = { lines: 0, bytes: 0, models: [] }
    const send = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({ ok: true, info } as never)
      .mockResolvedValueOnce({ ok: true } as never)
      .mockRejectedValueOnce(new Error('no background'))
    expect(await askStorage({ action: 'remove', pair })).toEqual({
      ok: true,
      info
    })
    expect(send).toHaveBeenCalledWith({ type: STORAGE, action: 'remove', pair })
    expect(await askStorage({ action: 'info' })).toEqual({
      ok: false,
      error: 'failed'
    })
    expect(await askStorage({ action: 'info' })).toEqual({
      ok: false,
      error: 'failed'
    })
  })
})

describe('fromPrivateWindow', () => {
  it('trusts only the browser flag of the sender tab', () => {
    expect(fromPrivateWindow({ tab: { incognito: true } })).toBe(true)
    for (const sender of [
      undefined,
      {},
      { tab: null },
      { tab: { incognito: false } },
      { tab: { incognito: 'yes' } },
      { tab: 'tab' }
    ])
      expect(fromPrivateWindow(sender)).toBe(false)
  })
})
