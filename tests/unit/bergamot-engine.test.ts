import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { describe, expect, it, vi } from 'vitest'

import { BergamotEngine, type ModelSource } from '@/translate/bergamot/engine'
import { ENGINE_FILES } from '@/translate/bergamot/engine-files'
import {
  type BergamotOptions,
  type EngineScope,
  INITIAL_MEMORY,
  startEngine
} from '@/translate/bergamot/load-engine'
import type { WorkerResponse } from '@/translate/bergamot/protocol'
import {
  EngineWorkerClient,
  type WorkerLike
} from '@/translate/bergamot/worker-client'
import { createWorkerHandler } from '@/translate/bergamot/worker-handler'
import type { DownloadProgress } from '@/translate/engine'

import { fakeBergamot, fakeFiles } from './support/bergamot'

const pair = { source: 'en', target: 'es' }
const other = { source: 'es', target: 'en' }

describe('shipped engine files', () => {
  it.each(Object.entries(ENGINE_FILES))(
    'the %s matches its pinned SHA-256',
    (_name, file) => {
      const bytes = readFileSync(`public${file.path}`)
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(file.sha256)
    }
  )
})

/** A worker scope whose glue defines a fake `loadBergamot`. */
const fakeScope = (
  behavior: 'ok' | 'abort' | 'no-glue' | 'no-wasm' = 'ok'
): EngineScope & { options: BergamotOptions[] } => {
  const { module } = fakeBergamot()
  const scope: EngineScope & { options: BergamotOptions[] } = {
    options: [],
    importScripts: vi.fn(() => {
      if (behavior === 'no-glue') return
      scope.loadBergamot = (options) => {
        scope.options.push(options)
        options.print('engine output')
        options.printErr('engine error')
        if (behavior === 'abort') options.onAbort()
        else options.onRuntimeInitialized()
        return module
      }
    }),
    fetch: vi.fn(() =>
      Promise.resolve({
        ok: behavior !== 'no-wasm',
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(8))
      })
    )
  }
  return scope
}

describe('startEngine', () => {
  it('imports the glue, reads the WASM and waits for the runtime', async () => {
    const scope = fakeScope()
    const log = vi.spyOn(console, 'log')
    await expect(startEngine(scope)).resolves.toBeDefined()
    expect(scope.importScripts).toHaveBeenCalledWith(ENGINE_FILES.glue.path)
    expect(scope.fetch).toHaveBeenCalledWith(ENGINE_FILES.wasm.path)
    expect(scope.options[0]?.INITIAL_MEMORY).toBe(INITIAL_MEMORY)
    expect(scope.options[0]?.wasmBinary.byteLength).toBe(8)
    // Engine output never reaches the console.
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it('fails when the glue, the WASM or the runtime fails', async () => {
    await expect(startEngine(fakeScope('no-glue'))).rejects.toThrow('glue')
    await expect(startEngine(fakeScope('no-wasm'))).rejects.toThrow('binary')
    await expect(startEngine(fakeScope('abort'))).rejects.toThrow('aborted')
  })
})

describe('createWorkerHandler', () => {
  it('starts the engine once, loads a pair and translates with it', async () => {
    const { module } = fakeBergamot()
    const start = vi.fn(() => Promise.resolve(module))
    const handle = createWorkerHandler(start)
    expect(await handle({ id: 1, kind: 'init' })).toEqual({ id: 1, ok: true })
    expect(
      await handle({ id: 2, kind: 'translate', pair, texts: ['Hi'] })
    ).toEqual({ id: 2, ok: false, error: 'not-loaded' })
    expect(
      await handle({
        id: 3,
        kind: 'load',
        pair,
        precision: 'int8shiftAlphaAll',
        files: fakeFiles()
      })
    ).toEqual({ id: 3, ok: true })
    expect(
      await handle({ id: 4, kind: 'translate', pair, texts: ['Hi'] })
    ).toEqual({ id: 4, ok: true, texts: ['es(Hi)'] })
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('answers requests in arrival order', async () => {
    const { module } = fakeBergamot()
    const handle = createWorkerHandler(() => Promise.resolve(module))
    const load = handle({
      id: 1,
      kind: 'load',
      pair,
      precision: 'int8shiftAlphaAll',
      files: fakeFiles()
    })
    const translate = handle({ id: 2, kind: 'translate', pair, texts: ['A'] })
    expect(await translate).toEqual({ id: 2, ok: true, texts: ['es(A)'] })
    expect(await load).toEqual({ id: 1, ok: true })
  })

  it('reports invalid messages when it can, and failures', async () => {
    const { module } = fakeBergamot({ drop: true })
    const handle = createWorkerHandler(() => Promise.resolve(module))
    expect(await handle({ id: 5, kind: 'nope' })).toEqual({
      id: 5,
      ok: false,
      error: 'invalid'
    })
    expect(await handle({ id: 'x', kind: 'init' })).toBeNull()
    expect(await handle({ id: -2, kind: 'init' })).toBeNull()
    expect(await handle('init')).toBeNull()
    await handle({
      id: 6,
      kind: 'load',
      pair,
      precision: 'int8shiftAlphaAll',
      files: fakeFiles()
    })
    expect(
      await handle({ id: 7, kind: 'translate', pair, texts: ['A', 'B'] })
    ).toEqual({ id: 7, ok: false, error: 'failed' })
  })

  it('tries to start the engine again after a failed start', async () => {
    const { module } = fakeBergamot()
    const start = vi
      .fn<() => Promise<typeof module>>()
      .mockRejectedValueOnce(new Error('no memory'))
      .mockResolvedValue(module)
    const handle = createWorkerHandler(start)
    expect(await handle({ id: 1, kind: 'init' })).toEqual({
      id: 1,
      ok: false,
      error: 'failed'
    })
    expect(await handle({ id: 2, kind: 'init' })).toEqual({ id: 2, ok: true })
    expect(start).toHaveBeenCalledTimes(2)
  })
})

type Listener = (event: { data?: unknown }) => void

/** A fake worker that answers through a handler, like the real worker script. */
class FakeWorker implements WorkerLike {
  readonly listeners = new Map<string, Listener[]>()
  readonly sent: { message: unknown; transfer: Transferable[] }[] = []
  terminated = false

  constructor(
    private readonly reply: (message: unknown) => Promise<unknown> | null
  ) {}

  postMessage(message: unknown, transfer: Transferable[]): void {
    this.sent.push({ message, transfer })
    void this.reply(message)?.then((data) => {
      this.emit('message', data)
    })
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  terminate(): void {
    this.terminated = true
  }

  emit(type: string, data?: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener({ data })
  }
}

describe('EngineWorkerClient', () => {
  it('opens the worker once, numbers requests and matches answers', async () => {
    const workers: FakeWorker[] = []
    const client = new EngineWorkerClient(() => {
      const worker = new FakeWorker((message) =>
        Promise.resolve({ id: (message as { id: number }).id, ok: true })
      )
      workers.push(worker)
      return worker
    })
    const buffer = new ArrayBuffer(4)
    await expect(client.request({ kind: 'init' })).resolves.toEqual({
      id: 1,
      ok: true
    })
    await expect(client.request({ kind: 'init' }, [buffer])).resolves.toEqual({
      id: 2,
      ok: true
    })
    expect(workers).toHaveLength(1)
    expect(workers[0]?.sent[1]).toEqual({
      message: { kind: 'init', id: 2 },
      transfer: [buffer]
    })
  })

  it('ignores malformed and unknown answers', async () => {
    let worker: FakeWorker | undefined
    const client = new EngineWorkerClient(() => {
      worker = new FakeWorker(() => null)
      return worker
    })
    const pending = client.request({ kind: 'init' })
    worker?.emit('message', { id: 1, ok: 'yes' })
    worker?.emit('message', { id: 99, ok: true })
    worker?.emit('message', { id: 1, ok: true })
    await expect(pending).resolves.toEqual({ id: 1, ok: true })
  })

  it('fails pending requests and opens a new worker after a crash', async () => {
    const workers: FakeWorker[] = []
    const client = new EngineWorkerClient(() => {
      const worker = new FakeWorker(() => null)
      workers.push(worker)
      return worker
    })
    const first = client.request({ kind: 'init' })
    workers[0]?.emit('error')
    await expect(first).rejects.toThrow('stopped')
    expect(workers[0]?.terminated).toBe(true)
    // A late error from the old worker does not touch the new one.
    const second = client.request({ kind: 'init' })
    workers[0]?.emit('messageerror')
    expect(workers).toHaveLength(2)
    workers[1]?.emit('messageerror')
    await expect(second).rejects.toThrow('stopped')
  })

  it('fails a request when the worker cannot be opened or posted to', async () => {
    const client = new EngineWorkerClient(() => {
      throw new Error('blocked')
    })
    await expect(client.request({ kind: 'init' })).rejects.toThrow('blocked')
    const strange = new EngineWorkerClient(() => {
      const worker = new FakeWorker(() => null)
      worker.postMessage = () => {
        // A non-Error throw, as some engines do.
        throw 'DataCloneError' as unknown as Error
      }
      return worker
    })
    await expect(strange.request({ kind: 'init' })).rejects.toThrow(
      'Worker failed'
    )
    strange.close()
  })
})

/** Model source with stored pairs and a call log. */
const fakeModels = (stored: string[] = ['en>es', 'es>en']) => {
  const source: ModelSource & { reads: number } = {
    reads: 0,
    supports: (wanted) =>
      ['en>es', 'es>en'].includes(`${wanted.source}>${wanted.target}`),
    isStored: (wanted) =>
      Promise.resolve(stored.includes(`${wanted.source}>${wanted.target}`)),
    read: () => {
      source.reads++
      return Promise.resolve({
        files: fakeFiles(),
        precision: 'int8shiftAlphaAll' as const
      })
    },
    missingBytes: (wanted) =>
      Promise.resolve(
        stored.includes(`${wanted.source}>${wanted.target}`) ? 0 : 1234
      ),
    download: vi.fn((_wanted, onProgress: (step: DownloadProgress) => void) => {
      onProgress({ phase: 'check' })
      return Promise.resolve()
    }),
    stored: () =>
      Promise.resolve(
        stored.map((key) => {
          const [source = '', target = ''] = key.split('>')
          return { pair: { source, target }, bytes: 100 }
        })
      ),
    remove: vi.fn(() => Promise.resolve())
  }
  return source
}

/** Channel to an in-memory worker handler with the fake module. */
const fakeChannel = (options: { drop?: boolean } = {}) => {
  const { module } = fakeBergamot(options)
  let handle = createWorkerHandler(() => Promise.resolve(module))
  const sent: { kind: string; transfer: Transferable[] }[] = []
  return {
    sent,
    /** Simulates a restarted worker: the loaded pair is gone. */
    restart: () => {
      handle = createWorkerHandler(() => Promise.resolve(module))
    },
    request: async (
      request: { kind: string },
      transfer: Transferable[] = []
    ): Promise<WorkerResponse> => {
      sent.push({ kind: request.kind, transfer })
      const response = await handle({ ...request, id: sent.length })
      if (!response) throw new Error('no answer')
      return response
    }
  }
}

describe('BergamotEngine', () => {
  it('downloads through the model manager and reports the size', async () => {
    const models = fakeModels(['en>es'])
    const engine = new BergamotEngine(models, fakeChannel())
    expect(await engine.downloadSize(pair)).toBe(0)
    expect(await engine.downloadSize(other)).toBe(1234)
    expect(await engine.downloadSize({ source: 'en', target: 'fr' })).toBeNull()
    const steps: DownloadProgress[] = []
    const signal = new AbortController().signal
    await engine.download(other, (step) => steps.push(step), signal)
    expect(models.download).toHaveBeenCalledWith(
      other,
      expect.any(Function),
      signal
    )
    expect(steps).toEqual([{ phase: 'check' }])
  })

  it('lists and removes stored models through the model source', async () => {
    const models = fakeModels(['en>es'])
    const engine = new BergamotEngine(models, fakeChannel())
    expect(await engine.storedModels()).toEqual([{ pair, bytes: 100 }])
    await engine.remove(pair)
    expect(models.remove).toHaveBeenCalledWith(pair)
  })

  it('reports availability from the model source', async () => {
    const engine = new BergamotEngine(fakeModels(['en>es']), fakeChannel())
    expect(engine.id).toBe('bergamot')
    expect(await engine.availability(pair)).toBe('available')
    expect(await engine.availability(other)).toBe('downloadable')
    expect(await engine.availability({ source: 'en', target: 'fr' })).toBe(
      'unavailable'
    )
    const broken = fakeModels()
    broken.isStored = () => Promise.reject(new Error('storage'))
    expect(
      await new BergamotEngine(broken, fakeChannel()).availability(pair)
    ).toBe('unavailable')
  })

  it('loads a pair once, moving its buffers, and reloads on a pair change', async () => {
    const models = fakeModels()
    const channel = fakeChannel()
    const engine = new BergamotEngine(models, channel)
    expect(await engine.translate(pair, ['Hi', ''])).toEqual(['es(Hi)', ''])
    expect(await engine.translate(pair, ['Bye'])).toEqual(['es(Bye)'])
    expect(await engine.translate(other, ['Hola'])).toEqual(['en(Hola)'])
    expect(channel.sent.map((entry) => entry.kind)).toEqual([
      'load',
      'translate',
      'translate',
      'load',
      'translate'
    ])
    expect(channel.sent[0]?.transfer).toHaveLength(3)
    expect(models.reads).toBe(2)
  })

  it('closes a stuck worker on reset and translates again with a new one', async () => {
    const models = fakeModels()
    const channel = fakeChannel()
    let stuck = true
    const close = vi.fn(() => {
      stuck = false
    })
    const engine = new BergamotEngine(models, {
      request: (request, transfer) =>
        stuck && request.kind === 'translate'
          ? new Promise(() => undefined)
          : channel.request(request, transfer),
      close
    })
    void engine.translate(pair, ['Hi'])
    await vi.waitFor(() => {
      expect(channel.sent).toHaveLength(1)
    })
    engine.reset()
    expect(close).toHaveBeenCalledOnce()
    channel.restart()
    expect(await engine.translate(pair, ['Bye'])).toEqual(['es(Bye)'])
    expect(models.reads).toBe(2)
    new BergamotEngine(models, channel).reset()
  })

  it('moves a buffer shared by two files only once', async () => {
    const models = fakeModels()
    const shared = new ArrayBuffer(2)
    models.read = () =>
      Promise.resolve({
        files: { model: new ArrayBuffer(4), lex: shared, vocab: shared },
        precision: 'int8shiftAlphaAll'
      })
    const channel = fakeChannel()
    await new BergamotEngine(models, channel).translate(pair, ['Hi'])
    expect(channel.sent[0]?.transfer).toHaveLength(2)
  })

  it('reloads the pair once when a restarted worker lost it', async () => {
    const models = fakeModels()
    const channel = fakeChannel()
    const engine = new BergamotEngine(models, channel)
    await engine.translate(pair, ['Hi'])
    channel.restart()
    expect(await engine.translate(pair, ['Again'])).toEqual(['es(Again)'])
    expect(models.reads).toBe(2)
  })

  it('fails when the worker keeps losing the pair', async () => {
    const channel = fakeChannel()
    const engine = new BergamotEngine(fakeModels(), {
      request: async (request, transfer) => {
        const answer = await channel.request(request, transfer)
        return request.kind === 'translate'
          ? { id: answer.id, ok: false, error: 'not-loaded' }
          : answer
      }
    })
    await expect(engine.translate(pair, ['Hi'])).rejects.toThrow('lost')
  })

  it('fails on a failed load, a failed batch or a wrong line count, and keeps working', async () => {
    const failingLoad = new BergamotEngine(fakeModels(), {
      request: () => Promise.resolve({ id: 1, ok: false, error: 'failed' })
    })
    await expect(failingLoad.translate(pair, ['Hi'])).rejects.toThrow(
      'did not load'
    )

    const dropping = new BergamotEngine(
      fakeModels(),
      fakeChannel({ drop: true })
    )
    await expect(dropping.translate(pair, ['A', 'B'])).rejects.toThrow(
      'Translation failed'
    )
    // The queue goes on after a failure.
    expect(await dropping.translate(pair, ['', ' '])).toEqual(['', ' '])

    const channel = fakeChannel()
    const short = new BergamotEngine(fakeModels(), {
      request: async (request, transfer) => {
        const answer = await channel.request(request, transfer)
        return answer.ok && answer.texts ? { ...answer, texts: [] } : answer
      }
    })
    await expect(short.translate(pair, ['Hi'])).rejects.toThrow(
      'different number'
    )
    const empty = new BergamotEngine(fakeModels(), {
      request: () => Promise.resolve({ id: 1, ok: true })
    })
    await expect(empty.translate(pair, ['Hi'])).rejects.toThrow(
      'different number'
    )
  })
})
