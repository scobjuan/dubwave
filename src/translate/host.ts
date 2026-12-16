import { withTimeout } from '@/shared/timeout'

import { createBergamotEngine } from './bergamot/create'
import { BrowserTranslatorEngine } from './browser-engine'
import { IndexedDbTranslationCache, type TranslationCache } from './cache'
import type { Availability, LanguagePair, TranslationEngine } from './engine'
import { FakeEngine } from './fake-engine'
import {
  type AvailabilityRequest,
  type AvailabilityResponse,
  type DownloadPlan,
  type DownloadRequest,
  type DownloadResponse,
  type DownloadStatus,
  parseAvailabilityRequest,
  parseDownloadRequest,
  parseStorageRequest,
  parseTranslateRequest,
  type StorageInfo,
  type StorageRequest,
  type StorageResponse,
  type TranslateRequest,
  type TranslateResponse
} from './messages'

/** Best first: a pair that is ready beats one that needs a download. */
const RANK: Record<Availability, number> = {
  available: 2,
  downloadable: 1,
  unavailable: 0
}

/**
 * Engines of this build, in order of preference: the browser Translator API, then Bergamot
 * (ADR 0004, ADR 0028). The e2e build uses only the fake engine, so tests never download models.
 * @returns the engines
 */
export function defaultEngines(): TranslationEngine[] {
  return import.meta.env.MODE === 'e2e'
    ? [new FakeEngine()]
    : [new BrowserTranslatorEngine(), createBergamotEngine()]
}

/**
 * Longest wait for an engine to answer a batch. The browser translator or the Bergamot worker can
 * stop answering (seen after a paused video, owner's report 2026-12-15); the engine is then reset
 * and the content script tries again.
 */
export const ENGINE_TIMEOUT_MS = 20_000

/** Engine name reported when every line of a request came from the cache. */
export const CACHE_ENGINE = 'cache'

/**
 * The translation host of this build: its engines and the IndexedDB translation cache.
 * @returns a new host
 */
export function createHost(): TranslationHost {
  return new TranslationHost(defaultEngines(), new IndexedDbTranslationCache())
}

const keyOf = (pair: LanguagePair): string => `${pair.source}>${pair.target}`

/** A download running (or finished) in this host. */
interface DownloadJob {
  status: DownloadStatus
  readonly controller: AbortController
}

const isRunning = (status: DownloadStatus): boolean =>
  status.state === 'downloading' || status.state === 'checking'

/**
 * The translation host (ADR 0027): answers translation requests with the first engine that has
 * the pair available. Runs in the offscreen document (Chromium) or the background page (Firefox).
 */
export class TranslationHost {
  private readonly jobs = new Map<string, DownloadJob>()

  /**
   * @param engines - engines in order of preference
   * @param cache - translated lines kept across requests and tabs (ADR 0030); none in tests
   */
  constructor(
    private readonly engines: readonly TranslationEngine[],
    private readonly cache?: TranslationCache
  ) {}

  /**
   * Validates and answers a request: lines in the cache come from there, the rest from the first
   * engine that has the pair available. Never throws.
   * @param raw - untrusted message
   * @param type - message type this context accepts
   * @param privateWindow - the request comes from a private window: store nothing (ADR 0030)
   * @returns the translations or the reason they are missing
   */
  async handle(
    raw: unknown,
    type: TranslateRequest['type'],
    privateWindow = false
  ): Promise<TranslateResponse> {
    const request = parseTranslateRequest(raw, type)
    if (!request) return { ok: false, error: 'invalid' }
    const { pair } = request
    try {
      const found = await this.cached(pair, request.texts)
      const missing = request.texts.filter(
        (_, index) => found[index] === undefined
      )
      if (missing.length === 0)
        return { ok: true, engine: CACHE_ENGINE, texts: found as string[] }
      const answer = await this.translate(request, missing)
      if (!answer) return { ok: false, error: 'unavailable' }
      const { engine, fresh } = answer
      if (fresh.length !== missing.length) return { ok: false, error: 'failed' }
      if (!privateWindow && !request.privateWindow)
        void this.cache?.putMany(pair, missing, fresh).catch(() => undefined)
      let next = 0
      const texts = found.map((text) => text ?? fresh[next++] ?? '')
      return { ok: true, engine: engine.id, texts }
    } catch {
      return { ok: false, error: 'failed' }
    }
  }

  /**
   * Translates the lines with the first engine that has the pair, within
   * {@link ENGINE_TIMEOUT_MS}; an engine that does not answer in time is reset.
   * @returns the engine and its lines, or undefined when no engine has the pair
   */
  private async translate(
    request: TranslateRequest,
    texts: readonly string[]
  ): Promise<{ engine: TranslationEngine; fresh: string[] } | undefined> {
    let engine: TranslationEngine | undefined
    const work = (async () => {
      engine = await this.pick(request)
      if (!engine) return undefined
      return { engine, fresh: await engine.translate(request.pair, texts) }
    })()
    try {
      return await withTimeout(work, ENGINE_TIMEOUT_MS)
    } catch (error) {
      engine?.reset?.()
      throw error
    }
  }

  /** Cached translations of the lines; a cache that fails counts as empty. */
  private async cached(
    pair: LanguagePair,
    texts: readonly string[]
  ): Promise<(string | undefined)[]> {
    try {
      if (this.cache) return await this.cache.getMany(pair, texts)
    } catch {
      // Translate everything again rather than fail.
    }
    return texts.map(() => undefined)
  }

  /**
   * Validates and answers an availability question with the best availability among the
   * engines, so the page knows whether to offer a download. Never throws.
   * @param raw - untrusted message
   * @param type - message type this context accepts
   * @returns the availability or the reason it is unknown
   */
  async availability(
    raw: unknown,
    type: AvailabilityRequest['type']
  ): Promise<AvailabilityResponse> {
    const request = parseAvailabilityRequest(raw, type)
    if (!request) return { ok: false, error: 'invalid' }
    let best: Availability = 'unavailable'
    let chosen: TranslationEngine | undefined
    for (const engine of this.engines) {
      try {
        const value = await engine.availability(request.pair)
        if (RANK[value] > RANK[best]) {
          best = value
          chosen = engine
        }
      } catch {
        // An engine that cannot answer does not count.
      }
    }
    if (best !== 'downloadable' || !chosen)
      return { ok: true, availability: best }
    return {
      ok: true,
      availability: best,
      download: await this.plan(chosen, request.pair)
    }
  }

  /**
   * Validates and answers a download request: starts (or joins) the host download of a pair,
   * reads its status, or cancels it. Never throws.
   * @param raw - untrusted message
   * @param type - message type this context accepts
   * @returns the status of the pair's download, or why there is none
   */
  async download(
    raw: unknown,
    type: DownloadRequest['type']
  ): Promise<DownloadResponse> {
    const request = parseDownloadRequest(raw, type)
    if (!request) return { ok: false, error: 'invalid' }
    const job = this.jobs.get(keyOf(request.pair))
    if (request.action === 'cancel' && job && isRunning(job.status))
      job.controller.abort()
    if (request.action !== 'start' || (job && isRunning(job.status)))
      return { ok: true, status: job?.status ?? { state: 'idle' } }
    const engine = await this.downloader(request.pair)
    if (!engine?.download) return { ok: false, error: 'unavailable' }
    return { ok: true, status: this.start(engine, request.pair).status }
  }

  /**
   * Validates and answers a storage request from the settings page: what is kept on the device,
   * after clearing the saved translations or removing the local model of a pair. Never throws.
   * @param raw - untrusted message
   * @param type - message type this context accepts
   * @returns what is kept after the action, or why it is unknown
   */
  async storage(
    raw: unknown,
    type: StorageRequest['type']
  ): Promise<StorageResponse> {
    const request = parseStorageRequest(raw, type)
    if (!request) return { ok: false, error: 'invalid' }
    try {
      if (request.action === 'clear') await this.cache?.clear()
      if (request.action === 'remove')
        for (const engine of this.engines) await engine.remove?.(request.pair)
      return { ok: true, info: await this.info() }
    } catch {
      return { ok: false, error: 'failed' }
    }
  }

  private async info(): Promise<StorageInfo> {
    const { lines, bytes } = (await this.cache?.stats()) ?? {
      lines: 0,
      bytes: 0
    }
    const models: StorageInfo['models'] = []
    for (const engine of this.engines)
      models.push(...((await engine.storedModels?.()) ?? []))
    return { lines, bytes, models }
  }

  private start(engine: TranslationEngine, pair: LanguagePair): DownloadJob {
    const job: DownloadJob = {
      status: { state: 'downloading', loaded: 0, total: 0 },
      controller: new AbortController()
    }
    const { signal } = job.controller
    this.jobs.set(keyOf(pair), job)
    const finish = (status: DownloadStatus): void => {
      job.status = signal.aborted ? { state: 'cancelled' } : status
    }
    Promise.resolve()
      .then(() =>
        engine.download?.(
          pair,
          (progress) => {
            if (signal.aborted) return
            job.status =
              progress.phase === 'check'
                ? { state: 'checking' }
                : {
                    state: 'downloading',
                    loaded: Math.min(progress.loaded, progress.total),
                    total: progress.total
                  }
          },
          signal
        )
      )
      .then(
        () => {
          finish({ state: 'done' })
        },
        () => {
          finish({ state: 'failed' })
        }
      )
    return job
  }

  /** The first engine that can download the pair inside this host. */
  private async downloader(
    pair: LanguagePair
  ): Promise<TranslationEngine | undefined> {
    for (const engine of this.engines) {
      try {
        if (
          engine.download &&
          (await engine.availability(pair)) === 'downloadable' &&
          (await engine.downloadSize?.(pair)) != null
        )
          return engine
      } catch {
        // An engine that cannot answer does not download.
      }
    }
    return undefined
  }

  private async plan(
    engine: TranslationEngine,
    pair: LanguagePair
  ): Promise<DownloadPlan> {
    try {
      const bytes = await engine.downloadSize?.(pair)
      if (typeof bytes === 'number') return { where: 'host', bytes }
    } catch {
      // Unknown size: the page download is the only safe offer.
    }
    return { where: 'page' }
  }

  private async pick(
    request: TranslateRequest
  ): Promise<TranslationEngine | undefined> {
    for (const engine of this.engines) {
      if ((await engine.availability(request.pair)) === 'available')
        return engine
    }
    return undefined
  }
}
