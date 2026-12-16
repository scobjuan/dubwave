import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { FileStore } from '@/translate/bergamot/file-store'
import {
  DEFAULT_DEPS,
  type DownloadResponse,
  gunzip,
  type ManagerDeps,
  ModelDownloadError,
  ModelManager,
  sha256Hex,
  STALL_MS
} from '@/translate/bergamot/model-manager'
import type { ModelFileEntry, PairModel } from '@/translate/bergamot/models'
import type { DownloadProgress } from '@/translate/engine'

/** A tiny real zstd file (`zstd -19`) and what it holds. */
const ZSTD_SAMPLE = Uint8Array.from(
  atob('KLUv/SQkIQEARHVid2F2ZSBtb2RlbCBmaXh0dXJlOiBob2xhLCBoZWxsby4Kcz48dg=='),
  (char) => char.charCodeAt(0)
)
const ZSTD_TEXT = 'Dubwave model fixture: hola, hello.\n'

/** The same text as a real gzip file (`gzip -9n`). */
const GZIP_SAMPLE = Uint8Array.from(
  atob(
    'H4sIAAAAAAACA3MpTSpPLEtVyM1PSc1RSMusKCktSrVSyMjPSdRRyEjNycnX4wIAsOve8CQAAAA='
  ),
  (char) => char.charCodeAt(0)
)

/** Address of the test model files. */
const BASE = 'https://models.test/'

describe('platform dependencies', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('hashes with SHA-256 in hex', async () => {
    expect(await sha256Hex(ZSTD_SAMPLE)).toBe(
      '613beee6063183bea3086937375c39e6af32df58822da39dcaac08c88cb6ca10'
    )
    expect(await sha256Hex(ZSTD_SAMPLE.subarray(0, 0))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    )
  })

  it('decompresses zstd with the bundled decoder', async () => {
    const out = await DEFAULT_DEPS.decompress(ZSTD_SAMPLE, 'zstd')
    expect(new TextDecoder().decode(out)).toBe(ZSTD_TEXT)
    await expect(
      DEFAULT_DEPS.decompress(ZSTD_SAMPLE.subarray(0, 8), 'zstd')
    ).rejects.toThrow()
  })

  it('decompresses gzip with the browser decoder', async () => {
    const out = await DEFAULT_DEPS.decompress(GZIP_SAMPLE, 'gzip')
    expect(new TextDecoder().decode(out)).toBe(ZSTD_TEXT)
    await expect(gunzip(GZIP_SAMPLE.subarray(0, 20))).rejects.toThrow()
    await expect(gunzip(ZSTD_SAMPLE)).rejects.toThrow()
  })

  it('fetches without cookies', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response('x')))
    vi.stubGlobal('fetch', fetch)
    const controller = new AbortController()
    await DEFAULT_DEPS.fetch('https://example.test/a', {
      signal: controller.signal
    })
    expect(fetch).toHaveBeenCalledWith('https://example.test/a', {
      signal: controller.signal,
      credentials: 'omit'
    })
  })
})

/** Test decompression: every byte twice. */
const double = (data: Uint8Array): Uint8Array =>
  Uint8Array.from([...data].flatMap((byte) => [byte, byte]))

const entryFor = async (
  name: string,
  data: Uint8Array
): Promise<ModelFileEntry> => ({
  name,
  url: `${BASE}files/${name}.zst`,
  compression: 'zstd',
  size: data.byteLength,
  sha256: await sha256Hex(data),
  decompressedSize: data.byteLength * 2,
  decompressedSha256: await sha256Hex(double(data))
})

const pair = { source: 'en', target: 'es' }
const reverse = { source: 'es', target: 'en' }
const content: Record<string, Uint8Array> = {
  model: new Uint8Array([1, 2, 3, 4, 5, 6]),
  lex: new Uint8Array([7, 8]),
  vocab: new Uint8Array([9]),
  model2: new Uint8Array([10, 11, 12])
}
let models: PairModel[] = []

beforeAll(async () => {
  const model = await entryFor(
    'model.enes.intgemm.alphas.bin',
    content.model ?? new Uint8Array()
  )
  const lex = await entryFor('lex.enes', content.lex ?? new Uint8Array())
  const vocab = await entryFor('vocab.spm', content.vocab ?? new Uint8Array())
  const model2 = await entryFor(
    'model.esen.intgemm8.bin',
    content.model2 ?? new Uint8Array()
  )
  models = [
    { pair, version: '1', files: { model, lex, vocab } },
    // Shares lex and vocab with the first pair.
    { pair: reverse, version: '1', files: { model: model2, lex, vocab } }
  ]
})

/** A {@link FileStore} in memory, with failure switches. */
class MemoryStore implements FileStore {
  readonly files = new Map<string, ArrayBuffer>()
  failHas = false
  failPut = false

  has(key: string): Promise<boolean> {
    return this.failHas
      ? Promise.reject(new Error('has'))
      : Promise.resolve(this.files.has(key))
  }
  get(key: string): Promise<ArrayBuffer | undefined> {
    return Promise.resolve(this.files.get(key))
  }
  put(key: string, data: ArrayBuffer): Promise<void> {
    if (this.failPut) return Promise.reject(new Error('put'))
    this.files.set(key, data)
    return Promise.resolve()
  }
  delete(key: string): Promise<void> {
    this.files.delete(key)
    return Promise.resolve()
  }
}

/** A response streaming some bytes in chunks of two. */
const streaming = (
  data: Uint8Array,
  options: { failAfter?: number; ok?: boolean; cancelFails?: boolean } = {}
): DownloadResponse & { cancelled: boolean } => {
  let offset = 0
  const response = {
    ok: options.ok ?? true,
    cancelled: false,
    body: {
      getReader: () =>
        ({
          read: () => {
            if (options.failAfter !== undefined && offset >= options.failAfter)
              return Promise.reject(new Error('connection reset'))
            if (offset >= data.byteLength)
              return Promise.resolve({ done: true, value: undefined })
            const value = data.subarray(offset, offset + 2)
            offset += 2
            return Promise.resolve({ done: false, value })
          },
          cancel: () => {
            response.cancelled = true
            return options.cancelFails
              ? Promise.reject(new Error('already closed'))
              : Promise.resolve()
          }
        }) as unknown as ReadableStreamDefaultReader<Uint8Array>
    }
  }
  return response
}

/** Deps that serve the test content by file name, with a log of fetched URLs. */
const fakeDeps = (
  serve: (name: string, data: Uint8Array) => DownloadResponse = (_name, data) =>
    streaming(data)
): ManagerDeps & { urls: string[] } => {
  const urls: string[] = []
  return {
    urls,
    fetch: (url) => {
      urls.push(url)
      const name = /files\/(.+)\.zst$/.exec(url)?.[1] ?? ''
      const key = name.startsWith('model.esen')
        ? 'model2'
        : (name.split('.')[0] ?? '')
      return Promise.resolve(serve(name, content[key] ?? new Uint8Array()))
    },
    sha256: sha256Hex,
    decompress: (data) => Promise.resolve(double(data))
  }
}

const failure = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise
  } catch (error) {
    return error instanceof ModelDownloadError ? error.reason : 'other'
  }
  return 'none'
}

describe('ModelManager', () => {
  it('knows which pairs it supports and has', async () => {
    const manager = new ModelManager(new MemoryStore(), fakeDeps(), models)
    expect(manager.supports(pair)).toBe(true)
    expect(manager.supports({ source: 'en', target: 'fr' })).toBe(false)
    expect(await manager.isStored(pair)).toBe(false)
    expect(await manager.isStored({ source: 'en', target: 'fr' })).toBe(false)
    expect(new ModelManager(new MemoryStore()).supports(pair)).toBe(true)
  })

  it('downloads, verifies and stores a pair, then reads it back decompressed', async () => {
    const store = new MemoryStore()
    const deps = fakeDeps()
    const manager = new ModelManager(store, deps, models)
    expect(await manager.missingBytes(pair)).toBe(9)
    const progress: DownloadProgress[] = []
    await manager.download(pair, (step) => progress.push(step))
    expect(deps.urls).toEqual([
      `${BASE}files/model.enes.intgemm.alphas.bin.zst`,
      `${BASE}files/lex.enes.zst`,
      `${BASE}files/vocab.spm.zst`
    ])
    // Bytes first (two per chunk), then the check of every file.
    expect(progress).toEqual([
      { phase: 'download', loaded: 0, total: 9 },
      { phase: 'download', loaded: 2, total: 9 },
      { phase: 'download', loaded: 4, total: 9 },
      { phase: 'download', loaded: 6, total: 9 },
      { phase: 'download', loaded: 8, total: 9 },
      { phase: 'download', loaded: 9, total: 9 },
      { phase: 'check' }
    ])
    expect(store.files.size).toBe(3)
    expect(await manager.missingBytes(pair)).toBe(0)
    expect(await manager.isStored(pair)).toBe(true)
    const { files, precision } = await manager.read(pair)
    expect(precision).toBe('int8shiftAlphaAll')
    expect([...new Uint8Array(files.lex)]).toEqual([7, 7, 8, 8])
    expect([...new Uint8Array(files.vocab)]).toEqual([9, 9])
    expect(files.model.byteLength).toBe(12)
  })

  it('decompresses each file with its own format', async () => {
    const deps = fakeDeps()
    const formats: string[] = []
    deps.decompress = (data, compression) => {
      formats.push(compression)
      return Promise.resolve(double(data))
    }
    const [first] = models
    if (!first) throw new Error('no model')
    const mixed: PairModel = {
      ...first,
      files: {
        ...first.files,
        model: { ...first.files.model, compression: 'gzip' }
      }
    }
    const manager = new ModelManager(new MemoryStore(), deps, [mixed])
    await manager.download(pair, () => undefined)
    expect(formats).toEqual(['gzip', 'zstd', 'zstd'])
    formats.length = 0
    await manager.read(pair)
    expect(formats).toEqual(['gzip', 'zstd', 'zstd'])
  })

  it('downloads only what is missing, and a shared file once', async () => {
    const store = new MemoryStore()
    const deps = fakeDeps()
    const manager = new ModelManager(store, deps, models)
    await manager.download(pair, () => undefined)
    deps.urls.length = 0
    await manager.download(reverse, () => undefined)
    expect(deps.urls).toEqual([`${BASE}files/model.esen.intgemm8.bin.zst`])
    expect((await manager.read(reverse)).precision).toBe('int8shiftAll')
    deps.urls.length = 0
    const progress: DownloadProgress[] = []
    await manager.download(reverse, (step) => progress.push(step))
    expect(deps.urls).toEqual([])
    expect(progress).toEqual([
      { phase: 'download', loaded: 0, total: 0 },
      { phase: 'check' }
    ])
  })

  it('lists the stored pairs with the size of their own files', async () => {
    const manager = new ModelManager(new MemoryStore(), fakeDeps(), models)
    expect(await manager.stored()).toEqual([])
    await manager.download(pair, () => undefined)
    expect(await manager.stored()).toEqual([{ pair, bytes: 9 }])
    await manager.download(reverse, () => undefined)
    // The shared lex and vocab count in both pairs.
    expect(await manager.stored()).toEqual([
      { pair, bytes: 9 },
      { pair: reverse, bytes: 6 }
    ])
  })

  it('removes a pair but keeps the files another stored pair uses', async () => {
    const store = new MemoryStore()
    const manager = new ModelManager(store, fakeDeps(), models)
    await manager.download(pair, () => undefined)
    await manager.download(reverse, () => undefined)
    expect(store.files.size).toBe(4)
    await manager.remove(pair)
    expect(await manager.isStored(pair)).toBe(false)
    expect(await manager.isStored(reverse)).toBe(true)
    expect(store.files.size).toBe(3)
    await manager.remove(reverse)
    expect(store.files.size).toBe(0)
    await manager.remove({ source: 'en', target: 'fr' })
    expect(await manager.stored()).toEqual([])
  })

  it('stores a file shared by two kinds of the same pair once', async () => {
    const lex = models[0]?.files.lex
    const model = models[0]?.files.model
    if (!lex || !model) throw new Error('fixture')
    const store = new MemoryStore()
    const deps = fakeDeps()
    const manager = new ModelManager(store, deps, [
      { pair, version: '1', files: { model, lex, vocab: lex } }
    ])
    await manager.download(pair, () => undefined)
    expect(deps.urls).toHaveLength(2)
  })

  it('joins a download of the same pair that is already running', async () => {
    const deps = fakeDeps()
    const manager = new ModelManager(new MemoryStore(), deps, models)
    const first = manager.download(pair, () => undefined)
    const second = manager.download(pair, () => undefined)
    expect(second).toBe(first)
    await first
    expect(deps.urls).toHaveLength(3)
    // Once finished, a new call starts a new (empty) job.
    await manager.download(pair, () => undefined)
    expect(deps.urls).toHaveLength(3)
  })

  it('refuses an unsupported pair', async () => {
    const manager = new ModelManager(new MemoryStore(), fakeDeps(), models)
    const other = { source: 'en', target: 'fr' }
    expect(await failure(manager.download(other, () => undefined))).toBe(
      'network'
    )
    await expect(manager.read(other)).rejects.toThrow('not supported')
  })

  it('stops on network failures', async () => {
    const thrown = fakeDeps()
    thrown.fetch = () => Promise.reject(new Error('offline'))
    const cases: ManagerDeps[] = [
      thrown,
      fakeDeps((_name, data) => streaming(data, { ok: false })),
      fakeDeps(() => ({ ok: true, body: null })),
      fakeDeps((_name, data) => streaming(data, { failAfter: 2 }))
    ]
    for (const deps of cases) {
      const store = new MemoryStore()
      const manager = new ModelManager(store, deps, models)
      expect(await failure(manager.download(pair, () => undefined))).toBe(
        'network'
      )
      expect(store.files.size).toBe(0)
    }
  })

  it('stops a download that receives nothing for a while', async () => {
    vi.useFakeTimers()
    try {
      const silent = fakeDeps((_name, data) => {
        const response = streaming(data)
        const reader = response.body?.getReader()
        let reads = 0
        return {
          ok: true,
          body: {
            getReader: () =>
              ({
                // Two bytes arrive, then nothing (owner's report: stuck at the same count).
                read: () =>
                  reads++ === 0 ? reader?.read() : new Promise(() => undefined),
                cancel: () => Promise.resolve()
              }) as unknown as ReadableStreamDefaultReader<Uint8Array>
          }
        }
      })
      const hanging = fakeDeps()
      hanging.fetch = () => new Promise(() => undefined)
      for (const deps of [silent, hanging]) {
        const manager = new ModelManager(new MemoryStore(), deps, models)
        const result = failure(manager.download(pair, () => undefined))
        await vi.advanceTimersByTimeAsync(STALL_MS)
        expect(await result).toBe('network')
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops when a file is longer, shorter or different than pinned', async () => {
    const longer = fakeDeps((_name, data) =>
      streaming(Uint8Array.from([...data, 0]))
    )
    const shorter = fakeDeps((_name, data) => streaming(data.subarray(1)))
    const changed = fakeDeps((_name, data) =>
      streaming(data.map((byte) => byte + 1))
    )
    const badDecompressed = fakeDeps()
    badDecompressed.decompress = (data) =>
      Promise.resolve(data.map((byte) => byte ^ 1))
    const failingDecoder = fakeDeps()
    failingDecoder.decompress = () => Promise.reject(new Error('corrupt frame'))
    const wrongSize = fakeDeps()
    wrongSize.decompress = (data) => Promise.resolve(data)
    for (const deps of [
      longer,
      shorter,
      changed,
      badDecompressed,
      failingDecoder,
      wrongSize
    ]) {
      const store = new MemoryStore()
      const manager = new ModelManager(store, deps, models)
      expect(await failure(manager.download(pair, () => undefined))).toBe(
        'integrity'
      )
      expect(store.files.size).toBe(0)
    }
  })

  it('cancels the stream of a file that is too long', async () => {
    let response: ReturnType<typeof streaming> | undefined
    const deps = fakeDeps((_name, data) => {
      response = streaming(Uint8Array.from([...data, 0, 0, 0]))
      return response
    })
    const manager = new ModelManager(new MemoryStore(), deps, models)
    await failure(manager.download(pair, () => undefined))
    expect(response?.cancelled).toBe(true)
  })

  it('ignores a stream that cannot be cancelled', async () => {
    const deps = fakeDeps((_name, data) =>
      streaming(data, { failAfter: 2, cancelFails: true })
    )
    const manager = new ModelManager(new MemoryStore(), deps, models)
    expect(await failure(manager.download(pair, () => undefined))).toBe(
      'network'
    )
  })

  it('gives the engine buffers of their own when the decoder returns a view', async () => {
    const deps = fakeDeps()
    deps.decompress = (data) => {
      const padded = new Uint8Array(data.byteLength * 2 + 4)
      padded.set(double(data), 2)
      return Promise.resolve(padded.subarray(2, 2 + data.byteLength * 2))
    }
    const manager = new ModelManager(new MemoryStore(), deps, models)
    await manager.download(pair, () => undefined)
    const { files } = await manager.read(pair)
    expect(files.vocab.byteLength).toBe(2)
    expect([...new Uint8Array(files.vocab)]).toEqual([9, 9])
  })

  it('stops on storage failures', async () => {
    const store = new MemoryStore()
    store.failPut = true
    const manager = new ModelManager(store, fakeDeps(), models)
    expect(await failure(manager.download(pair, () => undefined))).toBe(
      'storage'
    )
    store.failPut = false
    store.failHas = true
    expect(await failure(manager.download(pair, () => undefined))).toBe(
      'storage'
    )
  })

  it('can be cancelled before and during a download', async () => {
    const before = new AbortController()
    before.abort()
    const manager = new ModelManager(new MemoryStore(), fakeDeps(), models)
    expect(
      await failure(manager.download(pair, () => undefined, before.signal))
    ).toBe('aborted')
    const during = new AbortController()
    const store = new MemoryStore()
    const cancelling = new ModelManager(store, fakeDeps(), models)
    const result = cancelling.download(
      pair,
      (step) => {
        if (step.phase === 'download' && step.loaded > 0) during.abort()
      },
      during.signal
    )
    expect(await failure(result)).toBe('aborted')
    expect(store.files.size).toBe(0)
    // Cancelled while checking: nothing is stored either.
    const checking = new AbortController()
    const late = new MemoryStore()
    const lateResult = new ModelManager(late, fakeDeps(), models).download(
      pair,
      (step) => {
        if (step.phase === 'check') checking.abort()
      },
      checking.signal
    )
    expect(await failure(lateResult)).toBe('aborted')
    expect(late.files.size).toBe(0)
    // A fetch that rejects because of the abort is reported as aborted too.
    const aborted = new AbortController()
    const deps = fakeDeps()
    deps.fetch = () => {
      aborted.abort()
      return Promise.reject(new DOMException('aborted', 'AbortError'))
    }
    expect(
      await failure(
        new ModelManager(new MemoryStore(), deps, models).download(
          pair,
          () => undefined,
          aborted.signal
        )
      )
    ).toBe('aborted')
  })

  it('fails to read a missing file, and removes a damaged one', async () => {
    const store = new MemoryStore()
    const manager = new ModelManager(store, fakeDeps(), models)
    await expect(manager.read(pair)).rejects.toThrow('missing')
    await manager.download(pair, () => undefined)
    const lexKey = models[0]?.files.lex.sha256 ?? ''
    store.files.set(lexKey, new Uint8Array([7]).buffer)
    await expect(manager.read(pair)).rejects.toThrow('damaged')
    expect(store.files.has(lexKey)).toBe(false)
    expect(await manager.isStored(pair)).toBe(false)
  })

  it('names its error', () => {
    const error = new ModelDownloadError('integrity')
    expect(error.name).toBe('ModelDownloadError')
    expect(error.message).toContain('integrity')
  })
})
