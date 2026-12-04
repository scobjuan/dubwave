import { BrowserTranslatorEngine } from './browser-engine'
import type { TranslationEngine } from './engine'
import { FakeEngine } from './fake-engine'
import {
  parseTranslateRequest,
  type TranslateRequest,
  type TranslateResponse
} from './messages'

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
