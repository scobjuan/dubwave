import { createBergamotEngine } from './bergamot/create'
import { BrowserTranslatorEngine } from './browser-engine'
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
  parseTranslateRequest,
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
  /**
   * @param engines - engines in order of preference
   */
  private readonly jobs = new Map<string, DownloadJob>()

  /**
   * @param engines - engines in order of preference
   */
  constructor(private readonly engines: readonly TranslationEngine[]) {}

  /**
   * Validates and answers a request. Never throws.
   * @param raw - untrusted message
   * @param type - message type this context accepts
   * @returns the translations or the reason they are missing
   */
  async handle(
    raw: unknown,
    type: TranslateRequest['type']
  ): Promise<TranslateResponse> {
    const request = parseTranslateRequest(raw, type)
    if (!request) return { ok: false, error: 'invalid' }
    try {
      const engine = await this.pick(request)
      if (!engine) return { ok: false, error: 'unavailable' }
      const texts = await engine.translate(request.pair, request.texts)
      if (texts.length !== request.texts.length)
        return { ok: false, error: 'failed' }
      return { ok: true, engine: engine.id, texts }
    } catch {
      return { ok: false, error: 'failed' }
    }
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
