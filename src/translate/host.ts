import { BrowserTranslatorEngine } from './browser-engine'
import type { Availability, TranslationEngine } from './engine'
import { FakeEngine } from './fake-engine'
import {
  type AvailabilityRequest,
  type AvailabilityResponse,
  parseAvailabilityRequest,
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
 * Engines of this build, in order of preference: the browser Translator API, then Bergamot in a
 * later step (ADR 0004). The e2e build uses only the fake engine, so tests never download models.
 * @returns the engines
 */
export function defaultEngines(): TranslationEngine[] {
  return import.meta.env.MODE === 'e2e'
    ? [new FakeEngine()]
    : [new BrowserTranslatorEngine()]
}

/**
 * The translation host (ADR 0027): answers translation requests with the first engine that has
 * the pair available. Runs in the offscreen document (Chromium) or the background page (Firefox).
 */
export class TranslationHost {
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
    for (const engine of this.engines) {
      try {
        const value = await engine.availability(request.pair)
        if (RANK[value] > RANK[best]) best = value
      } catch {
        // An engine that cannot answer does not count.
      }
    }
    return { ok: true, availability: best }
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
