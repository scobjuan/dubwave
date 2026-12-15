import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { onTranslationMessage, routeDownload } from '@/background/translation'
import {
  createBergamotEngine,
  openEngineWorker
} from '@/translate/bergamot/create'
import type { WorkerLike } from '@/translate/bergamot/worker-client'
import {
  type FollowProgress,
  hostDownload,
  HostDownloadError,
  POLL_MS,
  windowDownload
} from '@/translate/client'
import type {
  Availability,
  DownloadProgress,
  TranslationEngine
} from '@/translate/engine'
import {
  FAKE_HOST_BYTES,
  FAKE_HOST_SOURCE,
  FAKE_UNAVAILABLE_SOURCE,
  FakeEngine
} from '@/translate/fake-engine'
import { TranslationHost } from '@/translate/host'
import { hostListener } from '@/translate/host-listener'
import {
  DOWNLOAD,
  type DownloadResponse,
  HOST_DOWNLOAD,
  parseDownloadRequest,
  parseDownloadResponse,
  WINDOW_DOWNLOAD
} from '@/translate/messages'

const pair = { source: 'fr', target: 'en' }
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const ask = (action: string, type: string = DOWNLOAD) => ({
  type,
  action,
  pair
})

describe('download messages', () => {
  it('validates requests', () => {
    for (const action of ['start', 'status', 'cancel'])
      expect(parseDownloadRequest(ask(action), DOWNLOAD)).toEqual(ask(action))
    for (const bad of [
      null,
      ask('pause'),
      { ...ask('start'), extra: 1 },
      { ...ask('start'), pair: { source: 'fr' } },
      ask('start', HOST_DOWNLOAD)
    ])
      expect(parseDownloadRequest(bad, DOWNLOAD)).toBeNull()
  })

  it('validates answers', () => {
    for (const status of [
      { state: 'idle' },
      { state: 'downloading', loaded: 5, total: 10 },
      { state: 'checking' },
      { state: 'done' },
      { state: 'failed' },
      { state: 'cancelled' }
    ])
      expect(parseDownloadResponse({ ok: true, status })).toEqual({
        ok: true,
        status
      })
    expect(parseDownloadResponse({ ok: false, error: 'unavailable' })).toEqual({
      ok: false,
      error: 'unavailable'
    })
    for (const bad of [
      'x',
      { ok: false, error: 'boom' },
      { ok: false, error: 'failed', status: {} },
      { ok: true },
      { ok: true, status: 'done' },
      { ok: true, status: { state: 'paused' } },
      { ok: true, status: { state: 'done', loaded: 1 } },
      { ok: true, status: { state: 'downloading', loaded: 11, total: 10 } },
      { ok: true, status: { state: 'downloading', loaded: -1, total: 10 } },
      { ok: true, status: { state: 'downloading', loaded: 1 } },
      { ok: true, status: { state: 'downloading', loaded: 1, total: 2, x: 1 } },
      { ok: true, status: { state: 'idle' }, extra: true }
    ])
      expect(parseDownloadResponse(bad)).toEqual({ ok: false, error: 'failed' })
  })
})

/** An engine whose host download is driven by the test. */
const controllable = (availability: Availability = 'downloadable') => {
  let report: ((progress: DownloadProgress) => void) | undefined
  let settle:
    { resolve: () => void; reject: (error: Error) => void } | undefined
  let signal: AbortSignal | undefined
  const engine: TranslationEngine & { calls: number } = {
    id: 'local',
    calls: 0,
    availability: () => Promise.resolve(availability),
    translate: () => Promise.resolve([]),
    downloadSize: () => Promise.resolve(100),
    download: (_pair, onProgress, abort) => {
      engine.calls++
      report = onProgress
      signal = abort
      return new Promise<void>((resolve, reject) => {
        settle = { resolve, reject }
        abort.addEventListener('abort', () => {
          reject(new Error('aborted'))
        })
      })
    }
  }
  return {
    engine,
    progress: (step: DownloadProgress) => report?.(step),
    finish: () => settle?.resolve(),
    fail: () => settle?.reject(new Error('network')),
    aborted: () => signal?.aborted ?? false
  }
}

const status = async (host: TranslationHost, action = 'status') =>
  host.download(ask(action), DOWNLOAD)

describe('TranslationHost downloads', () => {
  it('starts a download, reports its progress and its end', async () => {
    const local = controllable()
    const host = new TranslationHost([local.engine])
    expect(await status(host)).toEqual({ ok: true, status: { state: 'idle' } })
    expect(await status(host, 'start')).toEqual({
      ok: true,
      status: { state: 'downloading', loaded: 0, total: 0 }
    })
    await flush()
    local.progress({ phase: 'download', loaded: 40, total: 100 })
    expect(await status(host)).toEqual({
      ok: true,
      status: { state: 'downloading', loaded: 40, total: 100 }
    })
    // A second start joins the running download.
    expect((await status(host, 'start')).ok).toBe(true)
    expect(local.engine.calls).toBe(1)
    // Loaded never goes past the total.
    local.progress({ phase: 'download', loaded: 140, total: 100 })
    expect(await status(host)).toMatchObject({ status: { loaded: 100 } })
    local.progress({ phase: 'check' })
    expect(await status(host)).toEqual({
      ok: true,
      status: { state: 'checking' }
    })
    local.finish()
    await flush()
    expect(await status(host)).toEqual({ ok: true, status: { state: 'done' } })
  })

  it('reports a failed download and starts again on request', async () => {
    const local = controllable()
    const host = new TranslationHost([local.engine])
    await status(host, 'start')
    await flush()
    local.fail()
    await flush()
    expect(await status(host)).toEqual({
      ok: true,
      status: { state: 'failed' }
    })
    await status(host, 'start')
    await flush()
    expect(local.engine.calls).toBe(2)
  })

  it('cancels a running download and ignores its late progress', async () => {
    const local = controllable()
    const host = new TranslationHost([local.engine])
    await status(host, 'start')
    await flush()
    expect(await status(host, 'cancel')).toEqual({
      ok: true,
      status: { state: 'downloading', loaded: 0, total: 0 }
    })
    expect(local.aborted()).toBe(true)
    local.progress({ phase: 'check' })
    await flush()
    expect(await status(host)).toEqual({
      ok: true,
      status: { state: 'cancelled' }
    })
    // Cancelling something that is not running changes nothing.
    expect(await status(host, 'cancel')).toEqual({
      ok: true,
      status: { state: 'cancelled' }
    })
    expect(
      await new TranslationHost([]).download(ask('cancel'), DOWNLOAD)
    ).toEqual({ ok: true, status: { state: 'idle' } })
  })

  it('needs an engine that downloads the pair inside the host', async () => {
    const pageOnly: TranslationEngine = {
      id: 'browser',
      availability: () => Promise.resolve('downloadable'),
      translate: () => Promise.resolve([])
    }
    const noSize = {
      ...controllable().engine,
      downloadSize: () => Promise.resolve(null)
    }
    const ready = controllable('available').engine
    const broken = {
      ...controllable().engine,
      availability: () => Promise.reject(new Error('boom'))
    }
    for (const engines of [[pageOnly], [noSize], [ready], [broken], []]) {
      expect(
        await new TranslationHost(engines).download(ask('start'), DOWNLOAD)
      ).toEqual({ ok: false, error: 'unavailable' })
    }
    // The first engine that can download it is used.
    const local = controllable()
    await new TranslationHost([pageOnly, local.engine]).download(
      ask('start'),
      DOWNLOAD
    )
    await flush()
    expect(local.engine.calls).toBe(1)
    expect(await status(new TranslationHost([]), 'pause')).toEqual({
      ok: false,
      error: 'invalid'
    })
  })

  it('is reached through the offscreen listener', async () => {
    const listen = hostListener(new TranslationHost([]))
    const sendResponse = vi.fn()
    expect(
      listen(
        ask('status', HOST_DOWNLOAD),
        { id: fakeBrowser.runtime.id },
        sendResponse
      )
    ).toBe(true)
    await flush()
    expect(sendResponse).toHaveBeenCalledWith({
      ok: true,
      status: { state: 'idle' }
    })
  })
})

describe('download routing', () => {
  beforeEach(() => {
    delete (fakeBrowser as { offscreen?: unknown }).offscreen
  })

  afterEach(() => {
    delete (fakeBrowser as { offscreen?: unknown }).offscreen
    vi.restoreAllMocks()
  })

  it('answers in the background page on Firefox', async () => {
    const sendResponse = vi.fn()
    expect(
      onTranslationMessage(
        ask('status'),
        { id: fakeBrowser.runtime.id },
        sendResponse
      )
    ).toBe(true)
    await flush()
    expect(sendResponse).toHaveBeenCalledWith({
      ok: true,
      status: { state: 'idle' }
    })
    expect(await routeDownload({ type: DOWNLOAD })).toEqual({
      ok: false,
      error: 'invalid'
    })
  })

  it('asks the offscreen document on Chromium', async () => {
    Object.assign(fakeBrowser, {
      offscreen: {
        hasDocument: () => Promise.resolve(true),
        createDocument: vi.fn()
      }
    })
    const send = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({ ok: true, status: { state: 'done' } } as never)
      .mockRejectedValueOnce(new Error('gone'))
    expect(await routeDownload(ask('start'))).toEqual({
      ok: true,
      status: { state: 'done' }
    })
    expect(send).toHaveBeenCalledWith(ask('start', HOST_DOWNLOAD))
    expect(await routeDownload(ask('start'))).toEqual({
      ok: false,
      error: 'failed'
    })
  })
})

describe('hostDownload', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Answers the content script's download messages from a list, then repeats the last. */
  const answers = (...list: (DownloadResponse | Error)[]) => {
    const sent: unknown[] = []
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(
      (message: unknown) => {
        sent.push(message)
        const next = list.length > 1 ? list.shift() : list[0]
        return next instanceof Error
          ? Promise.reject(next)
          : (Promise.resolve(next) as never)
      }
    )
    return sent
  }
  const noWait = () => Promise.resolve()

  it('follows a download to its end', async () => {
    const sent = answers(
      { ok: true, status: { state: 'downloading', loaded: 0, total: 10 } },
      { ok: true, status: { state: 'downloading', loaded: 6, total: 10 } },
      // Only a download window waits for a click: the host's progress ignores it.
      { ok: true, status: { state: 'waiting' } },
      { ok: true, status: { state: 'checking' } },
      { ok: true, status: { state: 'done' } }
    )
    const steps: DownloadProgress[] = []
    const waits: number[] = []
    await hostDownload(
      pair,
      (step) => steps.push(step),
      undefined,
      (ms) => {
        waits.push(ms)
        return Promise.resolve()
      }
    )
    expect(steps).toEqual([
      { phase: 'download', loaded: 0, total: 10 },
      { phase: 'download', loaded: 6, total: 10 },
      { phase: 'check' }
    ])
    expect(sent[0]).toEqual(ask('start'))
    expect(sent[1]).toEqual(ask('status'))
    expect(waits).toEqual([POLL_MS, POLL_MS, POLL_MS, POLL_MS])
  })

  it('fails when the host fails, refuses or forgets the download', async () => {
    for (const end of [
      { ok: true, status: { state: 'failed' } },
      { ok: true, status: { state: 'idle' } },
      { ok: false, error: 'unavailable' }
    ] as DownloadResponse[]) {
      answers(end)
      const error = await hostDownload(
        pair,
        () => undefined,
        undefined,
        noWait
      ).catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(HostDownloadError)
      expect((error as HostDownloadError).reason).toBe('failed')
      vi.restoreAllMocks()
    }
    answers(new Error('no background'))
    await expect(
      hostDownload(pair, () => undefined, undefined, noWait)
    ).rejects.toThrow('failed')
  })

  it('cancels in the host when the signal aborts', async () => {
    const controller = new AbortController()
    const sent = answers(
      { ok: true, status: { state: 'downloading', loaded: 0, total: 10 } },
      { ok: true, status: { state: 'cancelled' } }
    )
    const error = await hostDownload(
      pair,
      () => {
        controller.abort()
      },
      controller.signal,
      noWait
    ).catch((caught: unknown) => caught)
    expect((error as HostDownloadError).reason).toBe('cancelled')
    expect(sent).toContainEqual(ask('cancel'))
    expect((error as Error).name).toBe('HostDownloadError')
    // Already cancelled: nothing is sent.
    vi.restoreAllMocks()
    const none = answers({ ok: true, status: { state: 'done' } })
    await expect(
      hostDownload(pair, () => undefined, controller.signal, noWait)
    ).rejects.toThrow('cancelled')
    expect(none).toEqual([])
  })

  it('waits between status reads by default', async () => {
    vi.useFakeTimers()
    answers(
      { ok: true, status: { state: 'downloading', loaded: 0, total: 10 } },
      { ok: true, status: { state: 'done' } }
    )
    const done = hostDownload(pair, () => undefined)
    await vi.advanceTimersByTimeAsync(POLL_MS)
    await expect(done).resolves.toBeUndefined()
    vi.useRealTimers()
  })
})

describe('windowDownload', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('follows the download window through the background, and closes it on cancel', async () => {
    const sent: unknown[] = []
    const list: DownloadResponse[] = [
      { ok: true, status: { state: 'waiting' } },
      { ok: true, status: { state: 'downloading', loaded: 400, total: 1000 } },
      { ok: true, status: { state: 'done' } }
    ]
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(
      (message: unknown) => {
        sent.push(message)
        return Promise.resolve(list.shift()) as never
      }
    )
    const steps: FollowProgress[] = []
    await windowDownload(
      pair,
      (step) => steps.push(step),
      undefined,
      () => Promise.resolve()
    )
    expect(sent[0]).toEqual({ type: WINDOW_DOWNLOAD, action: 'start', pair })
    expect(sent[1]).toEqual({ type: WINDOW_DOWNLOAD, action: 'status', pair })
    // The window waits for its click first (ADR 0038).
    expect(steps[0]).toEqual({ phase: 'waiting' })
    expect(steps.at(-1)).toEqual({
      phase: 'download',
      loaded: 400,
      total: 1000
    })

    const controller = new AbortController()
    sent.length = 0
    list.push(
      { ok: true, status: { state: 'downloading', loaded: 0, total: 1000 } },
      { ok: true, status: { state: 'cancelled' } },
      { ok: true, status: { state: 'cancelled' } }
    )
    const error = await windowDownload(
      pair,
      () => {
        controller.abort()
      },
      controller.signal,
      () => Promise.resolve()
    ).catch((caught: unknown) => caught)
    expect((error as HostDownloadError).reason).toBe('cancelled')
    expect(sent).toContainEqual({
      type: WINDOW_DOWNLOAD,
      action: 'cancel',
      pair
    })
  })

  it('waits between status reads by default', async () => {
    vi.useFakeTimers()
    const list: DownloadResponse[] = [
      { ok: true, status: { state: 'downloading', loaded: 0, total: 1000 } },
      { ok: true, status: { state: 'done' } }
    ]
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(
      () => Promise.resolve(list.shift()) as never
    )
    const done = windowDownload(pair, () => undefined)
    await vi.advanceTimersByTimeAsync(POLL_MS)
    await expect(done).resolves.toBeUndefined()
    vi.useRealTimers()
  })
})

describe('FakeEngine host downloads (e2e build)', () => {
  const french = { source: FAKE_HOST_SOURCE, target: 'en' }

  it('downloads French pairs inside the host, then has them', async () => {
    const engine = new FakeEngine(1)
    expect(await engine.availability(french)).toBe('downloadable')
    expect(await engine.downloadSize(french)).toBe(FAKE_HOST_BYTES)
    expect(await engine.downloadSize({ source: 'es', target: 'en' })).toBeNull()
    const steps: DownloadProgress[] = []
    await engine.download(
      french,
      (step) => steps.push(step),
      new AbortController().signal
    )
    expect(steps[0]).toEqual({
      phase: 'download',
      loaded: 0,
      total: FAKE_HOST_BYTES
    })
    expect(steps.at(-2)).toEqual({
      phase: 'download',
      loaded: FAKE_HOST_BYTES,
      total: FAKE_HOST_BYTES
    })
    expect(steps.at(-1)).toEqual({ phase: 'check' })
    expect(await engine.availability(french)).toBe('available')
    expect(
      await engine.availability({
        source: FAKE_UNAVAILABLE_SOURCE,
        target: 'en'
      })
    ).toBe('unavailable')
  })

  it('stops when cancelled, before or during a step', async () => {
    const engine = new FakeEngine(50)
    const before = new AbortController()
    before.abort()
    await expect(
      engine.download(french, () => undefined, before.signal)
    ).rejects.toThrow('Cancelled')
    const during = new AbortController()
    const running = engine.download(french, () => undefined, during.signal)
    during.abort()
    await expect(running).rejects.toThrow('Cancelled')
    expect(await engine.availability(french)).toBe('downloadable')
    expect(new FakeEngine().id).toBe('fake')
  })
})

describe('createBergamotEngine', () => {
  it('builds the engine without opening its worker', async () => {
    const open = vi.fn<() => WorkerLike>()
    const engine = createBergamotEngine(open)
    expect(engine.id).toBe('bergamot')
    expect(await engine.availability({ source: 'en', target: 'fr' })).toBe(
      'unavailable'
    )
    expect(open).not.toHaveBeenCalled()
    expect(createBergamotEngine().id).toBe('bergamot')
  })

  it('opens the shipped worker script', () => {
    const Worker = vi.fn()
    vi.stubGlobal('Worker', Worker)
    openEngineWorker()
    expect(Worker).toHaveBeenCalledWith('/bergamot-worker.js')
    vi.unstubAllGlobals()
  })
})
